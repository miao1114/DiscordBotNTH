import {
  RANK_POINT_RULES,
  RankPointSourceType,
  calculateBaseRankTier,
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
 * Cộng điểm Bang Chiến (+200) / Scrim (+100) từ phía Web Dashboard khi publish ảnh đội hình
 * thành công. Chỉ tính formations đạt chuẩn `isCountableFormation` và `is_guest = false`.
 * Chống cộng đúp theo `formation_id` qua bảng `member_rank_point_logs`.
 */
export async function awardFormationRankPointsOnWeb(params: {
  guildId: string;
  formationId: string;
  eventType: "BANG_CHIEN" | "SCRIM";
}): Promise<{ awardedCount: number; pointsPerMember: number }> {
  const supabase = getSupabaseAdmin();

  const { data: formRow, error: formErr } = await supabase
    .from("formations")
    .select("id, event_id, guild_id, is_finalized, announced_message_id, announced_at")
    .eq("id", params.formationId)
    .eq("guild_id", params.guildId)
    .maybeSingle();

  if (formErr || !formRow) {
    return { awardedCount: 0, pointsPerMember: 0 };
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
    return { awardedCount: 0, pointsPerMember: 0 };
  }

  const ev = eventRow as {
    id: string;
    status: string;
    event_type: "BANG_CHIEN" | "SCRIM";
  };

  if (!isCountableFormation(formation, ev.status)) {
    return { awardedCount: 0, pointsPerMember: 0 };
  }

  const effectiveEventType = ev.event_type ?? params.eventType;
  const sourceType: RankPointSourceType =
    effectiveEventType === "BANG_CHIEN" ? "BANG_CHIEN" : "SCRIM";
  const pointsPerMember =
    effectiveEventType === "BANG_CHIEN"
      ? RANK_POINT_RULES.BANG_CHIEN_POINTS
      : RANK_POINT_RULES.SCRIM_POINTS;

  const { data: slotRows, error: slotErr } = await supabase
    .from("formation_slots")
    .select("discord_id")
    .eq("formation_id", formation.id)
    .gt("team_index", 0)
    .not("discord_id", "is", null)
    .eq("is_guest", false);

  if (slotErr) {
    throw new Error(`Không thể đọc formation_slots để cộng điểm rank: ${slotErr.message}`);
  }

  const uniqueMemberIds = Array.from(
    new Set(
      ((slotRows ?? []) as Array<{ discord_id: string | null }>)
        .map((r) => r.discord_id)
        .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    )
  );

  if (uniqueMemberIds.length === 0) {
    return { awardedCount: 0, pointsPerMember };
  }

  const { data: guildRow } = await supabase
    .from("guilds")
    .select("rank_season_label")
    .eq("guild_id", params.guildId)
    .maybeSingle();

  const rawSeason = (guildRow as { rank_season_label?: string | null } | null)?.rank_season_label;
  const seasonLabel = rawSeason && rawSeason.trim().length > 0 ? rawSeason.trim() : "S1";

  const logRows = uniqueMemberIds.map((discordId) => ({
    guild_id: params.guildId,
    discord_id: discordId,
    season_label: seasonLabel,
    source_type: sourceType,
    source_key: formation.id,
    points: pointsPerMember,
  }));

  const { data: insertedLogs, error: logErr } = await supabase
    .from("member_rank_point_logs")
    .upsert(logRows, {
      onConflict: "guild_id,discord_id,season_label,source_type,source_key",
      ignoreDuplicates: true,
    })
    .select("discord_id");

  if (logErr) {
    throw new Error(`Không thể ghi log cộng điểm trận đấu: ${logErr.message}`);
  }

  const newlyAwardedIds = ((insertedLogs ?? []) as Array<{ discord_id: string }>).map(
    (r) => r.discord_id
  );
  if (newlyAwardedIds.length === 0) {
    return { awardedCount: 0, pointsPerMember };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const todayStr = getDateStringInVn(now);

  const { data: existingScores, error: fetchErr } = await supabase
    .from("member_rank_scores")
    .select("*")
    .eq("guild_id", params.guildId)
    .in("discord_id", newlyAwardedIds);

  if (fetchErr) {
    throw new Error(`Không thể đọc member_rank_scores: ${fetchErr.message}`);
  }

  const existingById = new Map<string, MemberRankScoreRow>();
  for (const row of (existingScores ?? []) as MemberRankScoreRow[]) {
    existingById.set(row.discord_id, row);
  }

  const upserts = newlyAwardedIds.map((discordId) => {
    const existing = existingById.get(discordId) ?? null;
    const sameSeason = existing?.season_label === seasonLabel;
    const sameDay = sameSeason && existing?.last_activity_date === todayStr;

    const basePoints = sameSeason ? Math.max(0, existing.season_points) : 0;
    const currentTier = sameSeason
      ? Math.min(10, Math.max(1, existing.current_rank_tier))
      : 1;
    const peakTier = existing
      ? Math.min(10, Math.max(1, existing.peak_rank_tier))
      : 1;

    const newPoints = basePoints + pointsPerMember;
    const newBaseTier = calculateBaseRankTier(newPoints);
    const newCurrentTier = Math.max(currentTier, newBaseTier);
    const newPeakTier = Math.max(peakTier, newCurrentTier);

    return {
      guild_id: params.guildId,
      discord_id: discordId,
      season_label: seasonLabel,
      season_points: newPoints,
      current_rank_tier: newCurrentTier,
      peak_rank_tier: newPeakTier,
      daily_msg_points: sameDay ? Math.max(0, existing.daily_msg_points) : 0,
      daily_voice_points: sameDay ? Math.max(0, existing.daily_voice_points) : 0,
      last_activity_date: todayStr,
      last_msg_at: existing?.last_msg_at ?? null,
      updated_at: nowIso,
    };
  });

  const { error: upsertErr } = await supabase
    .from("member_rank_scores")
    .upsert(upserts, { onConflict: "guild_id,discord_id" });

  if (upsertErr) {
    throw new Error(`Không thể cập nhật member_rank_scores: ${upsertErr.message}`);
  }

  return { awardedCount: upserts.length, pointsPerMember };
}
