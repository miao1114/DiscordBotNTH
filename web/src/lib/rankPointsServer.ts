import { isManualTextDiscordId } from "@shared/constants";
import {
  FORMATION_RANK_SOURCE_TYPES,
  FormationRankLogInput,
  computeFormationRankSyncPlan,
  computeNextRankTiersAfterDelta,
} from "@shared/guildRanks";
import { isCountableFormation } from "@shared/rosterPriority";
import { getSupabaseAdmin } from "./supabaseAdmin";

const DEFAULT_TIMEZONE = "Asia/Ho_Chi_Minh";

function getDateStringInVn(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DEFAULT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

interface MemberRankScoreRow {
  guild_id: string;
  discord_id: string;
  season_label: string;
  season_points: number;
  current_rank_tier: number;
  peak_rank_tier: number;
  daily_msg_points: number;
  daily_voice_points: number;
  last_activity_date: string | null;
  last_msg_at: string | null;
  updated_at: string;
}

/**
 * Đối soát điểm 2 chiều (idempotent) trên Web Dashboard:
 * - Thành viên bang đánh chính (`team_index > 0`, `is_guest = false`): +600 (BC) / +300 (Scrim).
 * - Thành viên bang bị thêm tay (`is_manual_add = true`): +550 (BC) / +250 (Scrim) (phạt -50).
 * - Người nhập chay (`manual:*`): 0 điểm.
 * - Thành viên bang báo danh JOIN (không thêm tay) nhưng không vào team chính (Dự bị nhiệt tình): +150 (BC) / +75 (Scrim).
 * - Thành viên từng có log nhưng bị gỡ khỏi đội hình / đánh dấu `DECLINE`: tự động thu hồi điểm cũ.
 * Chỉ chạy khi formation đạt chuẩn `isCountableFormation`.
 */
export async function awardFormationRankPointsOnWeb(params: {
  guildId: string;
  formationId: string;
  eventType: "BANG_CHIEN" | "SCRIM";
}): Promise<{
  awardedCount: number;
  reserveAwardedCount: number;
  revokedCount: number;
  pointsPerMember: number;
  reservePointsPerMember: number;
}> {
  const supabase = getSupabaseAdmin();

  const { data: formRow, error: formErr } = await supabase
    .from("formations")
    .select("id, event_id, guild_id, is_finalized, announced_message_id, announced_at")
    .eq("id", params.formationId)
    .eq("guild_id", params.guildId)
    .maybeSingle();

  if (formErr || !formRow) {
    return {
      awardedCount: 0,
      reserveAwardedCount: 0,
      revokedCount: 0,
      pointsPerMember: 0,
      reservePointsPerMember: 0,
    };
  }

  const formation = formRow as {
    id: string;
    event_id: string;
    guild_id: string;
    is_finalized: boolean;
    announced_message_id: string | null;
    announced_at: string | null;
  };

  const { data: eventRow, error: evErr } = await supabase
    .from("events")
    .select("id, status, event_type")
    .eq("id", formation.event_id)
    .eq("guild_id", params.guildId)
    .maybeSingle();

  if (evErr || !eventRow) {
    return {
      awardedCount: 0,
      reserveAwardedCount: 0,
      revokedCount: 0,
      pointsPerMember: 0,
      reservePointsPerMember: 0,
    };
  }

  const ev = eventRow as {
    id: string;
    status: string;
    event_type: "BANG_CHIEN" | "SCRIM";
  };

  if (!isCountableFormation(formation, ev.status)) {
    return {
      awardedCount: 0,
      reserveAwardedCount: 0,
      revokedCount: 0,
      pointsPerMember: 0,
      reservePointsPerMember: 0,
    };
  }

  const effectiveEventType = ev.event_type ?? params.eventType;

  const { data: guildRow } = await supabase
    .from("guilds")
    .select("rank_season_label")
    .eq("guild_id", params.guildId)
    .maybeSingle();

  const rawSeason = (guildRow as { rank_season_label?: string | null } | null)?.rank_season_label;
  const seasonLabel = rawSeason && rawSeason.trim().length > 0 ? rawSeason.trim() : "S1";

  const [slotRes, signupRes, logRes] = await Promise.all([
    supabase
      .from("formation_slots")
      .select("discord_id")
      .eq("formation_id", formation.id)
      .gt("team_index", 0)
      .not("discord_id", "is", null)
      .eq("is_guest", false),
    supabase
      .from("event_signups")
      .select("discord_id, status, is_guest, is_manual_add")
      .eq("event_id", formation.event_id)
      .eq("guild_id", params.guildId),
    supabase
      .from("member_rank_point_logs")
      .select("discord_id, source_type, points")
      .eq("guild_id", params.guildId)
      .eq("season_label", seasonLabel)
      .eq("source_key", formation.id)
      .in("source_type", [...FORMATION_RANK_SOURCE_TYPES]),
  ]);

  if (slotRes.error) {
    throw new Error(`Không thể đọc formation_slots để cộng điểm rank: ${slotRes.error.message}`);
  }
  if (signupRes.error) {
    throw new Error(`Không thể đọc event_signups để cộng điểm dự bị: ${signupRes.error.message}`);
  }
  if (logRes.error) {
    throw new Error(`Không thể đọc log điểm rank hiện tại: ${logRes.error.message}`);
  }

  const mainDiscordIds = ((slotRes.data ?? []) as Array<{ discord_id: string | null }>)
    .map((r) => r.discord_id)
    .filter(
      (id): id is string =>
        typeof id === "string" && id.trim().length > 0 && !isManualTextDiscordId(id)
    );

  const signupRows = (signupRes.data ?? []) as Array<{
    discord_id: string | null;
    status: string | null;
    is_guest: boolean | null;
    is_manual_add: boolean | null;
  }>;

  const manualAddDiscordIds = signupRows
    .filter(
      (r) =>
        r.is_manual_add === true &&
        typeof r.discord_id === "string" &&
        r.discord_id.trim().length > 0 &&
        !isManualTextDiscordId(r.discord_id)
    )
    .map((r) => r.discord_id!.trim());

  const reserveDiscordIds = signupRows
    .filter(
      (r) =>
        r.status === "JOIN" &&
        r.is_guest === false &&
        r.is_manual_add !== true &&
        typeof r.discord_id === "string" &&
        r.discord_id.trim().length > 0 &&
        !isManualTextDiscordId(r.discord_id)
    )
    .map((r) => r.discord_id!.trim());

  const existingLogs = (logRes.data ?? []) as FormationRankLogInput[];

  const plan = computeFormationRankSyncPlan({
    eventType: effectiveEventType,
    mainDiscordIds,
    reserveDiscordIds,
    manualAddDiscordIds,
    existingLogs,
  });

  if (plan.actions.length === 0) {
    return {
      awardedCount: 0,
      reserveAwardedCount: 0,
      revokedCount: 0,
      pointsPerMember: plan.mainPoints,
      reservePointsPerMember: plan.reservePoints,
    };
  }

  // Cập nhật member_rank_point_logs cho từng user có thay đổi
  for (const action of plan.actions) {
    if (action.hadExistingLogs) {
      const { error: delErr } = await supabase
        .from("member_rank_point_logs")
        .delete()
        .eq("guild_id", params.guildId)
        .eq("discord_id", action.discordId)
        .eq("season_label", seasonLabel)
        .eq("source_key", formation.id)
        .in("source_type", [...FORMATION_RANK_SOURCE_TYPES]);

      if (delErr) {
        throw new Error(`Không thể xóa log điểm cũ cho ${action.discordId}: ${delErr.message}`);
      }
    }

    if (action.nextLog) {
      const { error: insErr } = await supabase.from("member_rank_point_logs").insert({
        guild_id: params.guildId,
        discord_id: action.discordId,
        season_label: seasonLabel,
        source_type: action.nextLog.sourceType,
        source_key: formation.id,
        points: action.nextLog.points,
      });

      if (insErr) {
        throw new Error(`Không thể ghi log điểm mới cho ${action.discordId}: ${insErr.message}`);
      }
    }
  }

  const actionsWithDelta = plan.actions.filter((a) => a.delta !== 0);
  if (actionsWithDelta.length === 0) {
    return {
      awardedCount: 0,
      reserveAwardedCount: 0,
      revokedCount: 0,
      pointsPerMember: plan.mainPoints,
      reservePointsPerMember: plan.reservePoints,
    };
  }

  const targetIds = actionsWithDelta.map((a) => a.discordId);
  const { data: existingScores, error: fetchErr } = await supabase
    .from("member_rank_scores")
    .select("*")
    .eq("guild_id", params.guildId)
    .in("discord_id", targetIds);

  if (fetchErr) {
    throw new Error(`Không thể đọc member_rank_scores: ${fetchErr.message}`);
  }

  const existingById = new Map<string, MemberRankScoreRow>();
  for (const row of (existingScores ?? []) as MemberRankScoreRow[]) {
    existingById.set(row.discord_id, row);
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const todayStr = getDateStringInVn(now);

  let awardedCount = 0;
  let reserveAwardedCount = 0;
  let revokedCount = 0;
  const upserts: MemberRankScoreRow[] = [];

  for (const action of actionsWithDelta) {
    const existing = existingById.get(action.discordId) ?? null;
    if (!existing && action.delta < 0) continue;

    const sameSeason = existing?.season_label === seasonLabel;
    const sameDay = sameSeason && existing?.last_activity_date === todayStr;
    const basePoints = sameSeason ? Math.max(0, existing.season_points) : 0;
    const currentTier = sameSeason
      ? Math.min(10, Math.max(1, existing.current_rank_tier))
      : 1;
    const peakTier = existing
      ? Math.min(10, Math.max(1, existing.peak_rank_tier))
      : 1;

    const newPoints = Math.max(0, basePoints + action.delta);
    const appliedDelta = newPoints - basePoints;
    const { currentRankTier, peakRankTier } = computeNextRankTiersAfterDelta({
      currentRankTier: currentTier,
      peakRankTier: peakTier,
      newPoints,
      delta: appliedDelta,
    });

    upserts.push({
      guild_id: params.guildId,
      discord_id: action.discordId,
      season_label: seasonLabel,
      season_points: newPoints,
      current_rank_tier: currentRankTier,
      peak_rank_tier: peakRankTier,
      daily_msg_points: sameDay ? Math.max(0, existing.daily_msg_points) : 0,
      daily_voice_points: sameDay ? Math.max(0, existing.daily_voice_points) : 0,
      last_activity_date: existing?.last_activity_date ?? todayStr,
      last_msg_at: existing?.last_msg_at ?? null,
      updated_at: nowIso,
    });

    if (appliedDelta < 0) {
      revokedCount += 1;
    } else if (appliedDelta > 0) {
      if (action.nextLog?.sourceType === plan.reserveSourceType) {
        reserveAwardedCount += 1;
      } else {
        awardedCount += 1;
      }
    }
  }

  if (upserts.length > 0) {
    const { error: upsertErr } = await supabase
      .from("member_rank_scores")
      .upsert(upserts, { onConflict: "guild_id,discord_id" });

    if (upsertErr) {
      throw new Error(`Không thể cập nhật member_rank_scores: ${upsertErr.message}`);
    }
  }

  return {
    awardedCount,
    reserveAwardedCount,
    revokedCount,
    pointsPerMember: plan.mainPoints,
    reservePointsPerMember: plan.reservePoints,
  };
}
