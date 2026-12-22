import { NextRequest, NextResponse } from "next/server";
import { buildFormationAnnouncePayload } from "@shared/formationMention";
import { getDiscordBotToken, verifyLeaderAccessForGuild } from "@/lib/discordAuth";
import { saveFormationDraft } from "@/lib/formationPersist";
import { createAndPostMatchPredictionOnWeb } from "@/lib/matchPredictionServer";
import { getSessionFromCookies } from "@/lib/session";
import { awardFormationRankPointsOnWeb } from "@/lib/rankPointsServer";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { recomputeGuildPlayerSynergy } from "@/lib/synergyServer";

const MAX_PNG_BYTES = 8 * 1024 * 1024; // 8 MB
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function hasPngSignature(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_MAGIC.length) return false;
  for (let i = 0; i < PNG_MAGIC.length; i += 1) {
    if (bytes[i] !== PNG_MAGIC[i]) return false;
  }
  return true;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ eventId: string }> }
) {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const { eventId } = await context.params;
  const supabase = getSupabaseAdmin();
  const { data: event } = await supabase
    .from("events")
    .select("id, guild_id, event_type, title, start_time, status")
    .eq("id", eventId)
    .maybeSingle();

  if (!event) {
    return NextResponse.json({ error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const access = await verifyLeaderAccessForGuild(
    event.guild_id as string,
    session.discordId
  );
  if (!access.ok) {
    return NextResponse.json(
      { error: access.message, code: access.code },
      { status: access.status }
    );
  }

  // 1. Parse & validate multipart/form-data
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Yêu cầu phải ở định dạng multipart/form-data." },
      { status: 400 }
    );
  }

  const imageEntry = formData.get("image");
  const payloadEntry = formData.get("payload");

  if (!(imageEntry instanceof File)) {
    return NextResponse.json({ error: "Thiếu file ảnh đội hình (image)." }, { status: 400 });
  }
  if (imageEntry.type !== "image/png") {
    return NextResponse.json({ error: "Ảnh đội hình bắt buộc phải là PNG (image/png)." }, { status: 400 });
  }
  if (imageEntry.size <= 0 || imageEntry.size > MAX_PNG_BYTES) {
    return NextResponse.json(
      { error: "Dung lượng ảnh PNG phải lớn hơn 0 và không vượt quá 8MB." },
      { status: 400 }
    );
  }

  const imageBytes = new Uint8Array(await imageEntry.arrayBuffer());
  if (!hasPngSignature(imageBytes)) {
    return NextResponse.json({ error: "File gửi lên không đúng chuẩn PNG." }, { status: 400 });
  }

  if (typeof payloadEntry !== "string") {
    return NextResponse.json({ error: "Thiếu JSON payload đội hình." }, { status: 400 });
  }

  let parsedPayload: Record<string, unknown>;
  try {
    parsedPayload = JSON.parse(payloadEntry) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "payload JSON không hợp lệ." }, { status: 400 });
  }

  // 2. Lưu nháp formations + formation_slots (CHƯA set is_finalized, CHƯA set announced_*, CHƯA PUBLISHED)
  const saveRes = await saveFormationDraft({
    eventId,
    guildId: access.guild.guild_id,
    layoutConfig: parsedPayload.layoutConfig,
    slots: parsedPayload.slots,
    globalNotes:
      typeof parsedPayload.globalNotes === "string" ? parsedPayload.globalNotes : null,
    updatedByDiscordId: session.discordId,
  });

  if (!saveRes.ok) {
    return NextResponse.json({ error: saveRes.error }, { status: saveRes.status });
  }

  // 3. Nếu chưa cấu hình announce_channel_id -> trả saved: true, discordSent: false
  const announceChannelId = access.guild.announce_channel_id;
  if (!announceChannelId) {
    return NextResponse.json({
      saved: true,
      discordSent: false,
      warning:
        "Đã lưu đội hình nhưng server chưa cấu hình kênh công bố (`kenh_thong_bao`). Hãy chạy `/setup-bang kenh_thong_bao:...` trên Discord rồi gửi lại.",
    });
  }

  const botToken = getDiscordBotToken();
  if (!botToken) {
    return NextResponse.json({
      saved: true,
      discordSent: false,
      error: "Thiếu biến môi trường DISCORD_TOKEN ở server Web nên chưa thể gửi ảnh về Discord.",
    });
  }

  // 4. Gửi trực tiếp Discord REST API (FormData: files[0] + payload_json)
  const mentionPayload = buildFormationAnnouncePayload({
    eventTitle: event.title as string,
    bcRoleId: access.guild.bc_role_id,
    startTime: event.start_time as string,
  });

  const discordForm = new FormData();
  const pngBlob = new Blob([imageBytes], { type: "image/png" });
  discordForm.append("files[0]", pngBlob, "doi-hinh.png");
  discordForm.append(
    "payload_json",
    JSON.stringify({
      content: mentionPayload.content,
      allowed_mentions: mentionPayload.allowedMentionsRest,
    })
  );

  let discordRes: Response;
  try {
    discordRes = await fetch(
      `https://discord.com/api/v10/channels/${announceChannelId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bot ${botToken}`,
        },
        body: discordForm,
        cache: "no-store",
      }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Lỗi kết nối Discord API";
    return NextResponse.json({
      saved: true,
      discordSent: false,
      error: `Đã lưu đội hình, nhưng gửi ảnh về Discord thất bại: ${msg}`,
    });
  }

  if (!discordRes.ok) {
    const detail = await discordRes.text().catch(() => "");
    return NextResponse.json({
      saved: true,
      discordSent: false,
      error: `Đã lưu đội hình, nhưng Discord trả về HTTP ${discordRes.status}${
        detail ? `: ${detail.slice(0, 200)}` : ""
      }`,
    });
  }

  const discordJson = (await discordRes.json().catch(() => null)) as {
    id?: string;
    channel_id?: string;
  } | null;

  if (!discordJson?.id) {
    return NextResponse.json({
      saved: true,
      discordSent: false,
      error: "Đã lưu đội hình, nhưng Discord không trả về message.id hợp lệ.",
    });
  }

  // 5. CHỈ khi Discord API HTTP 2xx kèm message.id -> cập nhật finalized, announced_*, PUBLISHED & synergy
  const nowIso = new Date().toISOString();
  let warning = mentionPayload.warning;

  const { data: currentForm } = await supabase
    .from("formations")
    .select("finalized_at")
    .eq("id", saveRes.formationId)
    .maybeSingle();

  const { error: finalizeErr } = await supabase
    .from("formations")
    .update({
      is_finalized: true,
      finalized_at: (currentForm?.finalized_at as string | null) ?? nowIso,
      announced_channel_id: discordJson.channel_id ?? announceChannelId,
      announced_message_id: discordJson.id,
      announced_at: nowIso,
      updated_by_discord_id: session.discordId,
      updated_at: nowIso,
    })
    .eq("id", saveRes.formationId);

  if (finalizeErr) {
    warning = warning
      ? `${warning} | Lỗi cập nhật trạng thái finalized trong DB.`
      : "Đã gửi ảnh Discord thành công nhưng lỗi cập nhật trạng thái finalized trong DB.";
  }

  const { error: pubErr } = await supabase
    .from("events")
    .update({
      status: "PUBLISHED",
      updated_at: nowIso,
    })
    .eq("id", eventId)
    .eq("guild_id", access.guild.guild_id);

  if (pubErr) {
    warning = warning
      ? `${warning} | Lỗi cập nhật events.status = PUBLISHED.`
      : "Đã gửi ảnh Discord thành công nhưng lỗi cập nhật events.status = PUBLISHED.";
  }

  // Best-effort đóng các bảng Tuyển Scrim đang OPEN của sự kiện khi đã công bố đội hình
  await supabase
    .from("guest_recruitments")
    .update({ status: "CLOSED", updated_at: nowIso })
    .eq("event_id", eventId)
    .eq("status", "OPEN");

  try {
    await recomputeGuildPlayerSynergy(access.guild.guild_id);
  } catch (err) {
    console.error("[Publish] Cảnh báo recompute player_synergy:", err);
    warning = warning
      ? `${warning} | Tính lại player_synergy gặp cảnh báo.`
      : "Đã gửi ảnh Discord thành công nhưng tính lại player_synergy gặp cảnh báo.";
  }

  try {
    await awardFormationRankPointsOnWeb({
      guildId: access.guild.guild_id,
      formationId: saveRes.formationId,
      eventType: event.event_type as "BANG_CHIEN" | "SCRIM",
    });
  } catch (err) {
    console.error("[Publish] Cảnh báo cộng điểm Rank Bang Hội:", err);
    warning = warning
      ? `${warning} | Cộng điểm Rank Bang Hội gặp cảnh báo.`
      : "Đã gửi ảnh Discord thành công nhưng cộng điểm Rank Bang Hội gặp cảnh báo.";
  }

  try {
    const predRes = await createAndPostMatchPredictionOnWeb({
      guildId: access.guild.guild_id,
      eventId,
      eventTitle: event.title as string,
      eventType: event.event_type as "BANG_CHIEN" | "SCRIM",
      eventStatus: "PUBLISHED",
      startTimeIso: event.start_time as string,
      channelId: discordJson.channel_id ?? announceChannelId,
      botToken,
    });
    if (!predRes.created && predRes.error) {
      console.error("[Publish] Cảnh báo mini-game dự đoán vui:", predRes.error);
      warning = warning
        ? `${warning} | Đăng mini-game dự đoán vui gặp cảnh báo.`
        : "Đã gửi ảnh Discord thành công nhưng đăng mini-game dự đoán vui gặp cảnh báo.";
    }
  } catch (err) {
    console.error("[Publish] Cảnh báo mini-game dự đoán vui:", err);
    warning = warning
      ? `${warning} | Đăng mini-game dự đoán vui gặp cảnh báo.`
      : "Đã gửi ảnh Discord thành công nhưng đăng mini-game dự đoán vui gặp cảnh báo.";
  }

  const messageUrl = `https://discord.com/channels/${access.guild.guild_id}/${
    discordJson.channel_id ?? announceChannelId
  }/${discordJson.id}`;

  return NextResponse.json({
    saved: true,
    discordSent: true,
    messageId: discordJson.id,
    channelId: discordJson.channel_id ?? announceChannelId,
    messageUrl,
    announcedAt: nowIso,
    warning,
  });
}
