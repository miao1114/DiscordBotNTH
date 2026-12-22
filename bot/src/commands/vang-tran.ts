import {
  ChatInputCommandInteraction,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  User,
} from "discord.js";
import { isValidUuid } from "../../../shared/matchPredictions";
import { isCountableFormation } from "../../../shared/rosterPriority";
import { SectCode, formatSectLabel } from "../config/sects";
import { supabase } from "../config/supabase";
import { getEventGuildConfigOrDeny } from "../handlers/sharedChecks";
import {
  applyAbsentPenaltyPoints,
  awardFormationRankPoints,
} from "../services/rankPointsService";
import { recomputeGuildPlayerSynergy } from "../services/synergyService";
import { EventType } from "../types/db";

export const vangTranCommand = new SlashCommandBuilder()
  .setName("vang-tran")
  .setDescription("[Leader] Đánh dấu người bùng trận: gỡ suất đánh, thu hồi điểm trận & phạt thêm")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageEvents)
  .addStringOption((opt) =>
    opt
      .setName("su_kien")
      .setDescription("Chọn trận đã công bố đội hình")
      .setAutocomplete(true)
      .setRequired(true)
  )
  .addUserOption((opt) =>
    opt
      .setName("thanh_vien")
      .setDescription("Thành viên bùng trận")
      .setRequired(true)
  )
  .addUserOption((opt) =>
    opt
      .setName("nguoi_thay")
      .setDescription("Người vào đánh thay đúng vị trí của thanh_vien (tùy chọn)")
      .setRequired(false)
  )
  .addIntegerOption((opt) =>
    opt
      .setName("phat_them")
      .setDescription("Trừ thêm điểm phạt bùng kèo ngoài điểm trận thu hồi (0-500)")
      .setMinValue(0)
      .setMaxValue(500)
      .setRequired(false)
  )
  .addUserOption((opt) =>
    opt
      .setName("thanh_vien_2")
      .setDescription("Thành viên bùng trận thứ 2 (tùy chọn)")
      .setRequired(false)
  )
  .addUserOption((opt) =>
    opt
      .setName("thanh_vien_3")
      .setDescription("Thành viên bùng trận thứ 3 (tùy chọn)")
      .setRequired(false)
  )
  .addUserOption((opt) =>
    opt
      .setName("thanh_vien_4")
      .setDescription("Thành viên bùng trận thứ 4 (tùy chọn)")
      .setRequired(false)
  )
  .addUserOption((opt) =>
    opt
      .setName("thanh_vien_5")
      .setDescription("Thành viên bùng trận thứ 5 (tùy chọn)")
      .setRequired(false)
  );

export async function handleVangTranCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;
  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const guildConfig = await getEventGuildConfigOrDeny(interaction);
  if (!guildConfig) return;

  const guildId = interaction.guildId;
  const eventId = interaction.options.getString("su_kien", true).trim();
  const primaryAbsent = interaction.options.getUser("thanh_vien", true);
  const replacementUser = interaction.options.getUser("nguoi_thay");
  const extraPenalty = interaction.options.getInteger("phat_them") ?? 0;

  if (!isValidUuid(eventId)) {
    await interaction.editReply({
      content: "❌ Mã sự kiện không hợp lệ. Vui lòng chọn từ danh sách gợi ý.",
    });
    return;
  }

  const extraUsers = [
    interaction.options.getUser("thanh_vien_2"),
    interaction.options.getUser("thanh_vien_3"),
    interaction.options.getUser("thanh_vien_4"),
    interaction.options.getUser("thanh_vien_5"),
  ].filter((u): u is User => u !== null);

  const absentUserMap = new Map<string, User>();
  absentUserMap.set(primaryAbsent.id, primaryAbsent);
  for (const u of extraUsers) {
    absentUserMap.set(u.id, u);
  }
  const absentIds = Array.from(absentUserMap.keys());

  if (replacementUser && absentUserMap.has(replacementUser.id)) {
    await interaction.editReply({
      content: "⚠️ `nguoi_thay` không được trùng với người đang bị đánh dấu vắng trận.",
    });
    return;
  }

  const [eventRes, formationRes] = await Promise.all([
    supabase
      .from("events")
      .select("id, guild_id, event_type, title, status")
      .eq("id", eventId)
      .eq("guild_id", guildId)
      .maybeSingle(),
    supabase
      .from("formations")
      .select("id, is_finalized, announced_message_id, announced_at")
      .eq("event_id", eventId)
      .eq("guild_id", guildId)
      .maybeSingle(),
  ]);

  if (eventRes.error || !eventRes.data) {
    await interaction.editReply({ content: "❌ Không tìm thấy sự kiện này trong server." });
    return;
  }

  const event = eventRes.data as {
    id: string;
    guild_id: string;
    event_type: EventType;
    title: string;
    status: string;
  };

  const formation = formationRes.data as {
    id: string;
    is_finalized: boolean;
    announced_message_id: string | null;
    announced_at: string | null;
  } | null;

  if (!formation || !isCountableFormation(formation, event.status)) {
    await interaction.editReply({
      content:
        "⚠️ Trận này chưa công bố ảnh đội hình chính thức nên chưa phát sinh điểm trận để thu hồi. Bạn có thể sửa trực tiếp trên Web Dashboard.",
    });
    return;
  }

  // Đọc trạng thái slot & báo danh hiện tại của những người liên quan
  const checkIds = replacementUser ? [...absentIds, replacementUser.id] : absentIds;
  const [slotsRes, signupsRes] = await Promise.all([
    supabase
      .from("formation_slots")
      .select("id, discord_id, division_index, team_index, slot_index, assigned_skill")
      .eq("formation_id", formation.id)
      .in("discord_id", checkIds),
    supabase
      .from("event_signups")
      .select("discord_id, ingame_name, sect_code, status, is_guest")
      .eq("event_id", event.id)
      .eq("guild_id", guildId)
      .in("discord_id", checkIds),
  ]);

  if (slotsRes.error || signupsRes.error) {
    await interaction.editReply({
      content: "❌ Lỗi đọc dữ liệu đội hình / báo danh hiện tại.",
    });
    return;
  }

  const slotRows = (slotsRes.data ?? []) as Array<{
    id: string;
    discord_id: string | null;
    division_index: number;
    team_index: number;
    slot_index: number;
    assigned_skill: string | null;
  }>;

  const signupById = new Map<
    string,
    {
      discord_id: string;
      ingame_name: string;
      sect_code: SectCode;
      status: string;
      is_guest: boolean;
    }
  >();
  for (const s of (signupsRes.data ?? []) as Array<{
    discord_id: string;
    ingame_name: string;
    sect_code: SectCode;
    status: string;
    is_guest: boolean;
  }>) {
    signupById.set(s.discord_id, s);
  }

  const primarySlot = slotRows.find((s) => s.discord_id === primaryAbsent.id);
  let replacementInfo: {
    ingameName: string;
    sectCode: SectCode;
    isGuest: boolean;
  } | null = null;

  if (replacementUser) {
    if (!primarySlot) {
      await interaction.editReply({
        content: `⚠️ <@${primaryAbsent.id}> hiện không có vị trí trong đội hình chính nên không thể thay trực tiếp bằng <@${replacementUser.id}>.`,
      });
      return;
    }
    const existingReplacementSlot = slotRows.find(
      (s) => s.discord_id === replacementUser.id
    );
    if (existingReplacementSlot) {
      await interaction.editReply({
        content: `⚠️ <@${replacementUser.id}> đã có tên trong đội hình chính (Team ${existingReplacementSlot.team_index}) rồi.`,
      });
      return;
    }

    const repSignup = signupById.get(replacementUser.id);
    if (repSignup) {
      replacementInfo = {
        ingameName: repSignup.ingame_name,
        sectCode: repSignup.sect_code,
        isGuest: repSignup.is_guest,
      };
    } else {
      const { data: repProfile } = await supabase
        .from("member_profiles")
        .select("ingame_name, sect_code")
        .eq("guild_id", guildId)
        .eq("discord_id", replacementUser.id)
        .maybeSingle();

      if (!repProfile) {
        await interaction.editReply({
          content: `⚠️ <@${replacementUser.id}> chưa đăng ký hồ sơ bang. Vui lòng nhờ bạn đó chạy \`/hoso\` trước.`,
        });
        return;
      }

      const p = repProfile as { ingame_name: string; sect_code: SectCode };
      replacementInfo = {
        ingameName: p.ingame_name,
        sectCode: p.sect_code,
        isGuest: false,
      };
    }
  }

  // Xác định những ai mới bị đánh dấu vắng lần này để tránh phạt đúp `phat_them`
  const newlyMarkedAbsentIds = absentIds.filter((id) => {
    const hasSlot = slotRows.some((s) => s.discord_id === id);
    const signup = signupById.get(id);
    return hasSlot || (signup !== undefined && signup.status !== "DECLINE");
  });

  const nowIso = new Date().toISOString();

  // 1. Thay thế slot của primaryAbsent nếu có nguoi_thay
  if (replacementUser && replacementInfo && primarySlot) {
    const { error: repSlotErr } = await supabase
      .from("formation_slots")
      .update({
        discord_id: replacementUser.id,
        ingame_name: replacementInfo.ingameName,
        sect_code: replacementInfo.sectCode,
        is_guest: replacementInfo.isGuest,
        assigned_skill:
          replacementInfo.sectCode === "TO_VAN" ? primarySlot.assigned_skill : null,
        is_team_lead: false,
      })
      .eq("id", primarySlot.id);

    if (repSlotErr) {
      await interaction.editReply({
        content: `❌ Lỗi cập nhật vị trí cho người đánh thay: ${repSlotErr.message}`,
      });
      return;
    }

    const repSignup = signupById.get(replacementUser.id);
    if (repSignup) {
      await supabase
        .from("event_signups")
        .update({ status: "JOIN", updated_at: nowIso })
        .eq("event_id", event.id)
        .eq("guild_id", guildId)
        .eq("discord_id", replacementUser.id);
    } else {
      await supabase.from("event_signups").insert({
        event_id: event.id,
        guild_id: guildId,
        discord_id: replacementUser.id,
        ingame_name: replacementInfo.ingameName,
        sect_code: replacementInfo.sectCode,
        status: "JOIN",
        is_guest: replacementInfo.isGuest,
        note: "Đánh thay (Leader cập nhật)",
        signed_at: nowIso,
        updated_at: nowIso,
      });
    }
  }

  // 2. Xóa slot đội hình chính của những người vắng còn lại
  const idsToDeleteSlot =
    replacementUser && primarySlot
      ? absentIds.filter((id) => id !== primaryAbsent.id)
      : absentIds;

  if (idsToDeleteSlot.length > 0) {
    const { error: delSlotErr } = await supabase
      .from("formation_slots")
      .delete()
      .eq("formation_id", formation.id)
      .in("discord_id", idsToDeleteSlot);

    if (delSlotErr) {
      await interaction.editReply({
        content: `❌ Lỗi gỡ slot đội hình của người vắng: ${delSlotErr.message}`,
      });
      return;
    }
  }

  // 3. Chuyển event_signups của toàn bộ người vắng sang DECLINE (để không nhận điểm Dự bị B1)
  const absentIdsWithSignup = absentIds.filter((id) => signupById.has(id));
  if (absentIdsWithSignup.length > 0) {
    const { error: declineErr } = await supabase
      .from("event_signups")
      .update({
        status: "DECLINE",
        note: "Vắng mặt (Leader đánh dấu)",
        updated_at: nowIso,
      })
      .eq("event_id", event.id)
      .eq("guild_id", guildId)
      .in("discord_id", absentIdsWithSignup);

    if (declineErr) {
      console.error("[VangTran] Lỗi chuyển status sang DECLINE:", declineErr.message);
    }
  }

  // 4. Tính lại synergy & đối soát điểm 2 chiều
  let synergyWarning = false;
  try {
    await recomputeGuildPlayerSynergy(guildId);
  } catch (err) {
    synergyWarning = true;
    console.error("[VangTran] Cảnh báo recompute player_synergy:", err);
  }

  let syncDeltas: Record<string, number> = {};
  try {
    const syncRes = await awardFormationRankPoints({
      guildId,
      formationId: formation.id,
      eventType: event.event_type,
    });
    syncDeltas = syncRes.userDeltas;
  } catch (err) {
    console.error("[VangTran] Lỗi đối soát điểm Rank Bang Hội:", err);
    await interaction.editReply({
      content:
        "⚠️ Đã cập nhật đội hình và đánh dấu vắng, nhưng gặp lỗi khi thu hồi/đối soát điểm Rank Bang Hội.",
    });
    return;
  }

  // 5. Trừ thêm điểm phạt nếu có `phat_them > 0` (chỉ áp cho người mới bị đánh dấu vắng)
  const penaltyAppliedById = new Map<string, number>();
  if (extraPenalty > 0 && newlyMarkedAbsentIds.length > 0) {
    for (const id of newlyMarkedAbsentIds) {
      try {
        const applied = await applyAbsentPenaltyPoints({
          guildId,
          discordId: id,
          penaltyPoints: extraPenalty,
        });
        if (applied > 0) {
          penaltyAppliedById.set(id, applied);
        }
      } catch (err) {
        console.error(`[VangTran] Lỗi trừ phạt thêm cho ${id}:`, err);
      }
    }
  }

  const lines: string[] = [
    `✅ Đã xử lý vắng trận cho **${event.title}**!`,
    "",
    "**Danh sách người vắng mặt:**",
  ];

  for (const id of absentIds) {
    const syncDelta = syncDeltas[id] ?? 0;
    const penalty = penaltyAppliedById.get(id) ?? 0;
    const parts: string[] = [];
    if (syncDelta < 0) parts.push(`thu hồi **${syncDelta} pts** trận`);
    if (penalty > 0) parts.push(`phạt thêm **-${penalty} pts**`);
    if (parts.length === 0) {
      parts.push("đã gỡ khỏi suất đánh (không có điểm trận mới để thu hồi)");
    }
    lines.push(`• <@${id}> — ${parts.join(" • ")}`);
  }

  if (replacementUser && replacementInfo && primarySlot) {
    const repDelta = syncDeltas[replacementUser.id] ?? 0;
    const repPointText =
      repDelta > 0
        ? ` (**+${repDelta} pts**)`
        : repDelta < 0
          ? ` (**${repDelta} pts**)`
          : "";
    lines.push(
      "",
      `**Người đánh thay:**`,
      `• <@${replacementUser.id}> (**${replacementInfo.ingameName}** • ${formatSectLabel(
        replacementInfo.sectCode
      )}) vào Team ${primarySlot.team_index}${repPointText}`
    );
  }

  lines.push(
    "",
    "• Lịch sử số trận (`/pnth`) và điểm ăn ý (`player_synergy`) đã được cập nhật lại."
  );
  if (synergyWarning) {
    lines.push("• ⚠️ Cảnh báo: tính lại `player_synergy` gặp lỗi, vui lòng kiểm tra log.");
  }

  await interaction.editReply({
    content: lines.join("\n"),
    allowedMentions: { parse: [] },
  });
}
