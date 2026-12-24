import {
  ButtonInteraction,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import { COUNTABLE_EVENT_STATUSES, EventStatus, isCountableFormation } from "../../../shared/rosterPriority";
import {
  GuildRankTier,
  buildRankProgressParts,
  getGuildRankMeta,
  getRankEmoji,
} from "../config/guildRanks";
import { SECTS, SectCode, getSectEmoji } from "../config/sects";
import { supabase } from "../config/supabase";
import { loadGuildRankLeaderboard } from "../services/rankPointsService";
import { EventType, GuildConfig, MemberRankScoreRecord } from "../types/db";
import { EMBED_COLORS, sanitizeDisplayName } from "../utils/embedBuilders";
import { hasFriendRole, isGuildMemberOrLeader } from "../utils/permissions";
import {
  PvpKpiTitleRecord,
  PvpMemberProfileLite,
  computePvpTitles,
  toFiniteNumber,
} from "../utils/pvpTitles";

const QUERY_CHUNK_SIZE = 200;

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export const pnthCommand = new SlashCommandBuilder()
  .setName("pnth")
  .setDescription("Xem hồ sơ nhân vật (/pNTH), thành tích PvP và dấu ấn Bang Chiến")
  .addUserOption((opt) =>
    opt
      .setName("nguoi_dung")
      .setDescription("Chọn thành viên muốn xem (bỏ trống để xem của chính mình)")
      .setRequired(false)
  );

interface ParticipatedMatchCounts {
  bcMatches: number;
  scrimMatches: number;
  totalMatches: number;
}

const EMPTY_MATCH_COUNTS: ParticipatedMatchCounts = {
  bcMatches: 0,
  scrimMatches: 0,
  totalMatches: 0,
};

/**
 * Đếm riêng số trận duy nhất (formation_id) user đã tham chiến (team_index > 0)
 * theo event_type BANG_CHIEN và SCRIM, thỏa điều kiện chuẩn isCountableFormation.
 */
async function countParticipatedMatches(
  guildId: string,
  discordId: string
): Promise<ParticipatedMatchCounts> {
  const { data: slotRows, error: slotErr } = await supabase
    .from("formation_slots")
    .select("formation_id")
    .eq("discord_id", discordId)
    .gt("team_index", 0);

  if (slotErr) {
    console.error("[pnth] Lỗi truy vấn formation_slots:", slotErr.message);
    return EMPTY_MATCH_COUNTS;
  }

  const formationIds = Array.from(
    new Set(
      ((slotRows ?? []) as Array<{ formation_id: string | null }>)
        .map((r) => r.formation_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    )
  );
  if (formationIds.length === 0) return EMPTY_MATCH_COUNTS;

  const candidateFormations: Array<{
    id: string;
    event_id: string;
    is_finalized: boolean;
    announced_message_id: string | null;
    announced_at: string | null;
  }> = [];

  for (const chunk of chunkArray(formationIds, QUERY_CHUNK_SIZE)) {
    const { data: formRows, error: formErr } = await supabase
      .from("formations")
      .select("id, event_id, is_finalized, announced_message_id, announced_at")
      .eq("guild_id", guildId)
      .eq("is_finalized", true)
      .not("announced_message_id", "is", null)
      .not("announced_at", "is", null)
      .in("id", chunk);

    if (formErr) {
      console.error("[pnth] Lỗi truy vấn formations:", formErr.message);
      return EMPTY_MATCH_COUNTS;
    }

    for (const row of (formRows ?? []) as typeof candidateFormations) {
      candidateFormations.push(row);
    }
  }

  if (candidateFormations.length === 0) return EMPTY_MATCH_COUNTS;

  const eventIds = Array.from(new Set(candidateFormations.map((f) => f.event_id)));
  const eventById = new Map<string, { status: EventStatus; event_type: EventType }>();

  for (const chunk of chunkArray(eventIds, QUERY_CHUNK_SIZE)) {
    const { data: eventRows, error: evErr } = await supabase
      .from("events")
      .select("id, status, event_type")
      .eq("guild_id", guildId)
      .in("status", [...COUNTABLE_EVENT_STATUSES])
      .in("id", chunk);

    if (evErr) {
      console.error("[pnth] Lỗi truy vấn events:", evErr.message);
      return EMPTY_MATCH_COUNTS;
    }

    for (const ev of (eventRows ?? []) as Array<{
      id: string;
      status: EventStatus;
      event_type: EventType;
    }>) {
      eventById.set(ev.id, { status: ev.status, event_type: ev.event_type });
    }
  }

  const bcFormationIds = new Set<string>();
  const scrimFormationIds = new Set<string>();
  for (const formation of candidateFormations) {
    const ev = eventById.get(formation.event_id);
    if (!ev || !isCountableFormation(formation, ev.status)) continue;
    if (ev.event_type === "BANG_CHIEN") {
      bcFormationIds.add(formation.id);
    } else if (ev.event_type === "SCRIM") {
      scrimFormationIds.add(formation.id);
    }
  }

  return {
    bcMatches: bcFormationIds.size,
    scrimMatches: scrimFormationIds.size,
    totalMatches: bcFormationIds.size + scrimFormationIds.size,
  };
}

function formatGuildPosition(position?: string | null, isFriendOnly = false): string {
  if (isFriendOnly) return "🌿 Bằng Hữu";
  if (position === "Đương Gia") return "👑 Đương Gia";
  if (position === "Lead Đoàn") return "⭐ Lead Đoàn";
  return "🔹 Bang Chúng";
}

interface TitleTier {
  tier: number;
  label: string;
}

function getBangChienTitleTier(bcMatches: number): TitleTier {
  if (bcMatches >= 18) return { tier: 10, label: "🏆 Đỉnh Cao Sa Trường" };
  if (bcMatches >= 15) return { tier: 9, label: "🌌 Huyền Thoại Công Thành" };
  if (bcMatches >= 12) return { tier: 8, label: "🐉 Vạn Nhân Địch" };
  if (bcMatches >= 10) return { tier: 7, label: "👑 Trấn Bang Danh Tướng" };
  if (bcMatches >= 8) return { tier: 6, label: "⚡ Phá Trận Tiên Phong" };
  if (bcMatches >= 6) return { tier: 5, label: "🦅 Cột Trụ Sa Trường" };
  if (bcMatches >= 4) return { tier: 4, label: "🏯 Tinh Nhuệ Công Thành" };
  if (bcMatches >= 3) return { tier: 3, label: "🔥 Dũng Sĩ Bang Chiến" };
  if (bcMatches >= 2) return { tier: 2, label: "⚔️ Hộ Thành Binh" };
  if (bcMatches >= 1) return { tier: 1, label: "🛡️ Sơ Nhập Công Thành" };
  return { tier: 0, label: "🌱 Tân Binh Giang Hồ" };
}

function getScrimTitleTier(scrimMatches: number): TitleTier {
  if (scrimMatches >= 36) return { tier: 10, label: "🏆 Bất Bại Đấu Trường" };
  if (scrimMatches >= 30) return { tier: 9, label: "🌌 Huyền Thoại Scrim" };
  if (scrimMatches >= 23) return { tier: 8, label: "🐉 Kiếm Thần Luyện Trận" };
  if (scrimMatches >= 19) return { tier: 7, label: "👑 Chúa Tể Giao Hữu" };
  if (scrimMatches >= 15) return { tier: 6, label: "⚡ Phong Vân Đấu Trường" };
  if (scrimMatches >= 11) return { tier: 5, label: "🦅 Bách Chiến Scrim" };
  if (scrimMatches >= 7) return { tier: 4, label: "🎯 Tinh Nhuệ Luyện Binh" };
  if (scrimMatches >= 5) return { tier: 3, label: "🔥 Dũng Sĩ Tập Trận" };
  if (scrimMatches >= 3) return { tier: 2, label: "⚔️ Võ Sinh Diễn Tập" };
  if (scrimMatches >= 1) return { tier: 1, label: "🗡️ Sơ Nhập Luyện Binh" };
  return { tier: 0, label: "🌱 Tân Binh Giang Hồ" };
}

function getDefaultTitleByMatches(counts: ParticipatedMatchCounts): string {
  const bc = getBangChienTitleTier(counts.bcMatches);
  const scrim = getScrimTitleTier(counts.scrimMatches);
  return bc.tier >= scrim.tier ? bc.label : scrim.label;
}

export async function handlePnthCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;

  const guildId = interaction.guildId;
  const targetUser = interaction.options.getUser("nguoi_dung") ?? interaction.user;

  const [guildRes, profilesRes, kpiRes, synergyRes, matchCounts, rankRows] =
    await Promise.all([
      supabase
        .from("guilds")
        .select("pvp_season_label, rank_season_label, leader_role_id, bc_role_id, friend_role_id")
        .eq("guild_id", guildId)
        .maybeSingle(),
      supabase
        .from("member_profiles")
        .select("discord_id, ingame_name, sect_code, guild_position")
        .eq("guild_id", guildId),
      supabase
        .from("pvp_kpi_records")
        .select("discord_id, score, matches_played, win_rate, status, updated_at")
        .eq("guild_id", guildId)
        .eq("status", "APPROVED")
        .not("score", "is", null),
      supabase
        .from("player_synergy")
        .select("player_a_discord_id, player_b_discord_id, matches_together, last_played_at")
        .eq("guild_id", guildId)
        .or(`player_a_discord_id.eq.${targetUser.id},player_b_discord_id.eq.${targetUser.id}`)
        .order("matches_together", { ascending: false })
        .order("last_played_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      countParticipatedMatches(guildId, targetUser.id),
      loadGuildRankLeaderboard(guildId).catch((err) => {
        console.error("[pnth] Lỗi tải bảng xếp hạng rank:", err instanceof Error ? err.message : err);
        return [] as MemberRankScoreRecord[];
      }),
    ]);

  const guildData = guildRes.data as {
    pvp_season_label?: string | null;
    rank_season_label?: string | null;
    leader_role_id?: string | null;
    bc_role_id?: string | null;
    friend_role_id?: string | null;
  } | null;
  const guildConfigLite = guildData as GuildConfig | null;
  const targetMember =
    interaction.guild?.members.cache.get(targetUser.id) ??
    (await interaction.guild?.members.fetch(targetUser.id).catch(() => null)) ??
    null;
  const isFriendOnly =
    targetMember !== null &&
    !isGuildMemberOrLeader(targetMember, guildConfigLite) &&
    hasFriendRole(targetMember, guildConfigLite);
  const seasonLabel = guildData?.pvp_season_label?.trim() || "S1";
  const rankSeasonLabel = guildData?.rank_season_label?.trim() || "S1";
  const allProfiles = (profilesRes.data ?? []) as PvpMemberProfileLite[];
  const profileById = new Map<string, PvpMemberProfileLite>();
  for (const p of allProfiles) {
    profileById.set(p.discord_id, p);
  }

  const profile = profileById.get(targetUser.id);

  if (!profile) {
    const emptyEmbed = new EmbedBuilder()
      .setAuthor({ name: targetUser.displayName })
      .setThumbnail(targetUser.displayAvatarURL({ size: 256 }))
      .setColor(EMBED_COLORS.PROFILE)
      .setDescription(
        `<@${targetUser.id}> chưa đăng ký hồ sơ bang.\nHãy dùng lệnh \`/hoso\` hoặc nút trên **bảng ghim Hồ sơ** để tạo hồ sơ ngay.`
      )
      .setFooter({ text: `@${targetUser.username} • Mùa ${seasonLabel}` })
      .setTimestamp();

    await interaction.editReply({
      embeds: [emptyEmbed],
    });
    return;
  }

  const sectCode = profile.sect_code as SectCode;
  const sectMeta = SECTS[sectCode];
  const sectEmoji = getSectEmoji(sectCode);
  const colorInt = sectMeta ? parseInt(sectMeta.colorHex.replace("#", ""), 16) : EMBED_COLORS.PROFILE;

  const approvedKpis = (kpiRes.data ?? []) as PvpKpiTitleRecord[];
  const titlesMap = computePvpTitles(approvedKpis, allProfiles);
  const titleInfo = titlesMap.get(targetUser.id);
  const targetKpi = approvedKpis.find((r) => r.discord_id === targetUser.id);

  const displayTitle =
    titleInfo && titleInfo.titles.length > 0
      ? titleInfo.titles.join(" • ")
      : getDefaultTitleByMatches(matchCounts);

  // Chuẩn hóa bảng xếp hạng Rank Bang Hội theo mùa hiện tại
  const normalizedLeaderboard = rankRows
    .map((row) => {
      const sameSeason = row.season_label === rankSeasonLabel;
      const effectivePoints = sameSeason ? Math.max(0, row.season_points) : 0;
      const updatedAtMs = Date.parse(row.updated_at);
      return {
        row,
        sameSeason,
        effectivePoints,
        updatedAtMs: Number.isNaN(updatedAtMs) ? Number.MAX_SAFE_INTEGER : updatedAtMs,
      };
    })
    .sort((a, b) => {
      if (b.effectivePoints !== a.effectivePoints) return b.effectivePoints - a.effectivePoints;
      if (a.updatedAtMs !== b.updatedAtMs) return a.updatedAtMs - b.updatedAtMs;
      return a.row.discord_id.localeCompare(b.row.discord_id);
    });

  const targetRankIdx = normalizedLeaderboard.findIndex(
    (entry) => entry.row.discord_id === targetUser.id
  );
  const targetRankEntry = targetRankIdx >= 0 ? normalizedLeaderboard[targetRankIdx] : null;
  const seasonPoints = targetRankEntry ? targetRankEntry.effectivePoints : 0;
  const rawCurrentTier = targetRankEntry && targetRankEntry.sameSeason
    ? targetRankEntry.row.current_rank_tier
    : 1;
  const currentRankTier = Math.min(10, Math.max(1, Math.floor(rawCurrentTier || 1))) as GuildRankTier;
  const rawPeakTier = targetRankEntry ? targetRankEntry.row.peak_rank_tier : 1;
  const peakRankTier = Math.min(
    10,
    Math.max(currentRankTier, Math.floor(rawPeakTier || 1))
  ) as GuildRankTier;
  const rankPosition = targetRankIdx >= 0 ? targetRankIdx + 1 : null;

  let thresholdAbove: number | null = null;
  let thresholdBelow: number | null = null;
  if (currentRankTier === 7) {
    thresholdAbove = normalizedLeaderboard[29]?.effectivePoints ?? null;
  } else if (currentRankTier === 8) {
    thresholdAbove = normalizedLeaderboard[14]?.effectivePoints ?? null;
    thresholdBelow = normalizedLeaderboard[30]?.effectivePoints ?? null;
  } else if (currentRankTier === 9) {
    thresholdAbove = normalizedLeaderboard[4]?.effectivePoints ?? null;
    thresholdBelow = normalizedLeaderboard[15]?.effectivePoints ?? null;
  } else if (currentRankTier === 10) {
    thresholdBelow = normalizedLeaderboard[5]?.effectivePoints ?? null;
  }

  const currentRankMeta = getGuildRankMeta(currentRankTier);
  const peakRankMeta = getGuildRankMeta(peakRankTier);
  const progressParts = buildRankProgressParts(
    seasonPoints,
    currentRankTier,
    rankPosition,
    thresholdAbove,
    thresholdBelow
  );

  const lines: string[] = [
    `« ${displayTitle} »`,
    "",
    `**🏆 Rank Bang Hội (Mùa ${rankSeasonLabel})**`,
    `• Rank hiện tại: ${getRankEmoji(currentRankTier)} **${currentRankMeta.name}** (${seasonPoints.toLocaleString("vi-VN")} pts • ${rankPosition !== null ? `#${rankPosition}` : "Chưa xếp hạng"})`,
    `• Rank cao nhất: ${getRankEmoji(peakRankTier)} **${peakRankMeta.name}**`,
    `• Tiến độ: ${progressParts.barLine}`,
    `\u00A0\u00A0↳ ${progressParts.detailLine}`,
    "",
  ];

  // Thông tin cơ bản (KHÔNG hiện vai trò hỗ trợ/chống chịu/dps, KHÔNG hiện chữ ký)
  lines.push(
    "**👤 Thông tin cơ bản**",
    `• Môn phái: ${sectEmoji} **${sectMeta.name}**`,
    `• Chức vụ: ${formatGuildPosition(profile.guild_position, isFriendOnly)}`,
    ""
  );

  // Thành tích PvP
  lines.push(`**⚔️ Thành tích PvP (Mùa ${seasonLabel})**`);
  const scoreVal = targetKpi ? toFiniteNumber(targetKpi.score) : null;
  if (scoreVal !== null && titleInfo?.guildRank !== null && titleInfo?.guildRank !== undefined) {
    lines.push(
      `• 🏅 Điểm Rank: **${scoreVal.toLocaleString("vi-VN")} pts** • Hạng bang: **#${titleInfo.guildRank}**`
    );

    const matchesVal = targetKpi ? toFiniteNumber(targetKpi.matches_played) : null;
    const winRateVal = targetKpi ? toFiniteNumber(targetKpi.win_rate) : null;
    if (matchesVal !== null) {
      lines.push(`• 🎮 Số trận: **${matchesVal}**`);
    }
    if (winRateVal !== null) {
      lines.push(`• 📈 Tỉ lệ thắng: **${winRateVal}%**`);
    }
  } else {
    lines.push("• 💤 *Chưa nộp KPI — gõ `/nop-kpi` để ghi danh!*");
  }

  // Dấu ấn Bang Chiến (tách riêng Bang Chiến / Scrim + Đồng đội ăn ý)
  lines.push(
    "",
    "**🏯 Dấu ấn Bang Chiến**",
    `• 🏯 Bang Chiến: **${matchCounts.bcMatches} trận**`,
    `• ⚔️ Scrim: **${matchCounts.scrimMatches} trận**`
  );

  const synergy = synergyRes.data as {
    player_a_discord_id: string;
    player_b_discord_id: string;
    matches_together: number;
  } | null;

  if (synergy && synergy.matches_together > 0) {
    const partnerId =
      synergy.player_a_discord_id === targetUser.id
        ? synergy.player_b_discord_id
        : synergy.player_a_discord_id;
    const partnerProfile = profileById.get(partnerId);
    const partnerDisplay = partnerProfile
      ? `**${sanitizeDisplayName(partnerProfile.ingame_name)}**`
      : `<@${partnerId}>`;
    lines.push(`• 🤝 Đồng đội ăn ý: ${partnerDisplay} (${synergy.matches_together} trận chung)`);
  } else {
    lines.push("• 🤝 Đồng đội ăn ý: *Chưa có dữ liệu*");
  }

  const embed = new EmbedBuilder()
    .setTitle(`${sectEmoji} HỒ SƠ • ${sanitizeDisplayName(profile.ingame_name)}`.slice(0, 256))
    .setThumbnail(targetUser.displayAvatarURL({ size: 256 }))
    .setColor(colorInt)
    .setDescription(lines.join("\n"))
    .setFooter({ text: `@${targetUser.username} • Mùa ${seasonLabel}` })
    .setTimestamp();

  await interaction.editReply({
    embeds: [embed],
  });
}

export async function handlePnthEditButton(interaction: ButtonInteraction) {
  await interaction.reply({
    content: "ℹ️ Nút này đã được gỡ. Vui lòng dùng lệnh `/hoso` để tự cập nhật hồ sơ của bạn.",
    flags: MessageFlags.Ephemeral,
  });
}
