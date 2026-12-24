import { AttachmentBuilder, ChannelType, Client, PermissionFlagsBits } from "discord.js";
import { buildFormationAnnouncePayload } from "../../../shared/formationMention";
import { supabase } from "../config/supabase";
import { getEventById, getGuildConfig } from "../services/eventService";
import { createAndPostMatchPrediction } from "../services/predictionService";
import { awardFormationRankPoints } from "../services/rankPointsService";
import { recomputeGuildPlayerSynergy } from "../services/synergyService";

export interface AnnounceFormationParams {
  guildId: string;
  eventTitle: string;
  imageBuffer: Buffer;
  fileName?: string;
  startTime?: string | Date;
  channelId?: string | null;
  extraText?: string | null;
}

export type AnnounceFormationResult =
  | {
      ok: true;
      channelId: string;
      messageId: string;
      messageUrl: string;
      announcedAt?: string;
      warning?: string;
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Helper công bố ảnh đội hình chính thức về Discord (Giai đoạn 2).
 *
 * Quy chuẩn tag duy nhất:
 * - CHỈ tag duy nhất Role bang chúng (`guilds.bc_role_id`) với `allowedMentions: { parse: [], roles: [bcRoleId] }`.
 * - Tuyệt đối không dùng `@everyone`, `@here` hay tag danh sách từng cá nhân.
 * - Nếu chưa cấu hình `bc_role_id`, vẫn gửi ảnh bình thường (`allowedMentions: { parse: [] }`) kèm cảnh báo nhắc Leader.
 */
export async function announceFormationImage(
  client: Client,
  params: AnnounceFormationParams
): Promise<AnnounceFormationResult> {
  const guildConfig = await getGuildConfig(params.guildId);
  const targetChannelId = params.channelId ?? guildConfig?.announce_channel_id;

  if (!targetChannelId) {
    return {
      ok: false,
      error:
        "Server chưa cấu hình kênh công bố ảnh đội hình (`kenh_thong_bao`). Vui lòng chạy `/setup-bang` trước.",
    };
  }

  const channel = await client.channels.fetch(targetChannelId).catch(() => null);
  const isSupportedChannel =
    channel !== null &&
    channel.isTextBased() &&
    "send" in channel &&
    (channel.type === ChannelType.GuildText ||
      channel.type === ChannelType.GuildAnnouncement);

  if (!isSupportedChannel || channel.guildId !== params.guildId) {
    return {
      ok: false,
      error:
        "Kênh công bố ảnh đội hình không hợp lệ (chỉ hỗ trợ kênh văn bản hoặc kênh thông báo dạng loa trong server này) hoặc Bot không thể truy cập.",
    };
  }

  const botMember =
    channel.guild.members.me ??
    (client.user
      ? await channel.guild.members.fetch(client.user.id).catch(() => null)
      : null);
  if (botMember) {
    const botPerms = channel.permissionsFor(botMember);
    const missingPerms: string[] = [];
    if (!botPerms.has(PermissionFlagsBits.ViewChannel)) missingPerms.push("ViewChannel (Xem kênh)");
    if (!botPerms.has(PermissionFlagsBits.SendMessages)) missingPerms.push("SendMessages (Gửi tin nhắn)");
    if (!botPerms.has(PermissionFlagsBits.AttachFiles)) missingPerms.push("AttachFiles (Đính kèm tệp)");

    if (missingPerms.length > 0) {
      return {
        ok: false,
        error: `Bot thiếu quyền tại <#${targetChannelId}>: **${missingPerms.join(", ")}**. Hãy cấp quyền cho Bot ở kênh này rồi thử lại.`,
      };
    }
  }

  const bcRoleId = guildConfig?.bc_role_id ?? null;
  const payload = buildFormationAnnouncePayload({
    eventTitle: params.eventTitle,
    bcRoleId,
    startTime: params.startTime,
    extraText: params.extraText,
  });

  const attachment = new AttachmentBuilder(params.imageBuffer, {
    name: params.fileName ?? "doi-hinh.png",
  });

  try {
    const sent = await channel.send({
      content: payload.content,
      files: [attachment],
      allowedMentions: payload.allowedMentions,
    });

    if (!sent?.id) {
      return {
        ok: false,
        error: "Discord không trả về message.id hợp lệ sau khi gửi ảnh đội hình.",
      };
    }

    return {
      ok: true,
      channelId: sent.channelId,
      messageId: sent.id,
      messageUrl: sent.url,
      warning: payload.warning,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown Discord API error";
    console.error("[FormationAnnounce] Lỗi gửi ảnh đội hình lên Discord:", message);
    return {
      ok: false,
      error: `Không thể gửi ảnh đội hình lên kênh Discord: ${message}`,
    };
  }
}

function appendWarning(base: string | undefined, extra: string): string {
  return base ? `${base} | ${extra}` : extra;
}

/**
 * Tiện ích gọi công bố ảnh đội hình theo `eventId` (dành cho API/Webhook Giai đoạn 2).
 *
 * Thứ tự bắt buộc:
 * 1. Gửi ảnh lên Discord trước. Nếu thất bại -> KHÔNG đánh dấu finalized, KHÔNG đổi status PUBLISHED, KHÔNG tính synergy.
 * 2. Chỉ khi Discord trả về `message.id` hợp lệ mới cập nhật `formations` (`is_finalized`, `announced_*`),
 *    `events.status = 'PUBLISHED'`, và recompute idempotent `player_synergy`.
 */
export async function announceFormationByEventId(
  client: Client,
  params: {
    eventId: string;
    imageBuffer: Buffer;
    fileName?: string;
    channelId?: string | null;
    extraText?: string | null;
    updatedByDiscordId?: string | null;
  }
): Promise<AnnounceFormationResult> {
  const event = await getEventById(params.eventId);
  if (!event) {
    return { ok: false, error: "Không tìm thấy sự kiện để công bố ảnh đội hình." };
  }

  const sendResult = await announceFormationImage(client, {
    guildId: event.guild_id,
    eventTitle: event.title,
    startTime: event.start_time,
    imageBuffer: params.imageBuffer,
    fileName: params.fileName,
    channelId: params.channelId,
    extraText: params.extraText,
  });

  if (!sendResult.ok || !sendResult.messageId) {
    return sendResult;
  }

  const nowIso = new Date().toISOString();
  let warning = sendResult.warning;
  let formationId: string | null = null;

  const { data: existingFormation, error: fetchErr } = await supabase
    .from("formations")
    .select("id, finalized_at")
    .eq("event_id", event.id)
    .maybeSingle();

  if (fetchErr) {
    console.error("[FormationAnnounce] Lỗi đọc formation hiện tại:", fetchErr.message);
    warning = appendWarning(
      warning,
      "Đã gửi ảnh Discord thành công nhưng không đọc được trạng thái bảng đội hình trong DB."
    );
    return { ...sendResult, announcedAt: nowIso, warning };
  }

  if (existingFormation) {
    const existing = existingFormation as { id: string; finalized_at: string | null };
    formationId = existing.id;
    const { error: updateFormErr } = await supabase
      .from("formations")
      .update({
        is_finalized: true,
        finalized_at: existing.finalized_at ?? nowIso,
        announced_channel_id: sendResult.channelId,
        announced_message_id: sendResult.messageId,
        announced_at: nowIso,
        updated_at: nowIso,
        ...(params.updatedByDiscordId !== undefined
          ? { updated_by_discord_id: params.updatedByDiscordId }
          : {}),
      })
      .eq("id", existing.id);

    if (updateFormErr) {
      console.error("[FormationAnnounce] Lỗi cập nhật formations:", updateFormErr.message);
      warning = appendWarning(
        warning,
        "Đã gửi ảnh Discord thành công nhưng lỗi cập nhật trạng thái chốt trong `formations`."
      );
    }
  } else {
    const { data: insertedForm, error: insertFormErr } = await supabase
      .from("formations")
      .insert({
        event_id: event.id,
        guild_id: event.guild_id,
        is_finalized: true,
        finalized_at: nowIso,
        announced_channel_id: sendResult.channelId,
        announced_message_id: sendResult.messageId,
        announced_at: nowIso,
        updated_by_discord_id: params.updatedByDiscordId ?? null,
        updated_at: nowIso,
      })
      .select("id")
      .single();

    if (insertFormErr) {
      console.error("[FormationAnnounce] Lỗi tạo mới formations:", insertFormErr.message);
      warning = appendWarning(
        warning,
        "Đã gửi ảnh Discord thành công nhưng lỗi lưu bản ghi `formations`."
      );
    } else if (insertedForm) {
      formationId = (insertedForm as { id: string }).id;
    }
  }

  const { error: updateEventErr } = await supabase
    .from("events")
    .update({
      status: "PUBLISHED",
      updated_at: nowIso,
    })
    .eq("id", event.id)
    .eq("guild_id", event.guild_id);

  if (updateEventErr) {
    console.error("[FormationAnnounce] Lỗi cập nhật events.status = PUBLISHED:", updateEventErr.message);
    warning = appendWarning(
      warning,
      "Đã gửi ảnh Discord thành công nhưng lỗi cập nhật `events.status = PUBLISHED`."
    );
  }

  try {
    await recomputeGuildPlayerSynergy(event.guild_id);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("[FormationAnnounce] Cảnh báo recompute player_synergy:", msg);
    warning = appendWarning(
      warning,
      "Đã gửi ảnh Discord thành công nhưng tính lại `player_synergy` gặp cảnh báo."
    );
  }

  if (formationId) {
    try {
      await awardFormationRankPoints({
        guildId: event.guild_id,
        formationId,
        eventType: event.event_type,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      console.error("[FormationAnnounce] Cảnh báo cộng điểm Rank Bang Hội:", msg);
      warning = appendWarning(
        warning,
        "Đã gửi ảnh Discord thành công nhưng cộng điểm Rank Bang Hội gặp cảnh báo."
      );
    }
  }

  try {
    const predRes = await createAndPostMatchPrediction(client, {
      event,
      channelId: sendResult.channelId,
    });
    if (!predRes.created && predRes.error) {
      console.error("[FormationAnnounce] Cảnh báo mini-game dự đoán vui:", predRes.error);
      warning = appendWarning(
        warning,
        "Đã gửi ảnh Discord thành công nhưng đăng mini-game dự đoán vui gặp cảnh báo."
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("[FormationAnnounce] Cảnh báo mini-game dự đoán vui:", msg);
    warning = appendWarning(
      warning,
      "Đã gửi ảnh Discord thành công nhưng đăng mini-game dự đoán vui gặp cảnh báo."
    );
  }

  return {
    ...sendResult,
    announcedAt: nowIso,
    warning,
  };
}
