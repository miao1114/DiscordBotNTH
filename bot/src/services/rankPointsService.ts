import { isManualTextDiscordId } from "../../../shared/constants";
import {
  FORMATION_RANK_SOURCE_TYPES,
  FormationRankLogInput,
  RANK_POINT_RULES,
  RankPointSourceType,
  calculateBaseRankTier,
  computeFormationRankSyncPlan,
  computeNextRankTiersAfterDelta,
} from "../../../shared/guildRanks";
import { isCountableFormation } from "../../../shared/rosterPriority";
import { env } from "../config/env";
import { SECTS } from "../config/sects";
import { supabase } from "../config/supabase";
import { EventType, MemberRankScoreRecord } from "../types/db";
import { getDailyResetDateString, getIsoWeekKeyInTimeZone } from "../utils/datetime";
import {
  PvpKpiTitleRecord,
  PvpMemberProfileLite,
  RankedPvpEntry,
  buildRankedEntries,
  buildTopBySect,
} from "../utils/pvpTitles";

const SEASON_CACHE_TTL_MS = 120_000;
const LEADERBOARD_PAGE_SIZE = 1000;

const seasonCache = new Map<string, { label: string; expiresAt: number }>();
const userUpdateQueues = new Map<string, Promise<unknown>>();
const lastMsgMsByKey = new Map<string, number>();
const msgCapReachedDateByKey = new Map<string, string>();
const voiceCapReachedDateByKey = new Map<string, string>();

export type ActivityUpdatedHook = (params: {
  guildId: string;
  discordId: string;
  dailyMsgPoints: number;
  dailyVoicePoints: number;
  now: Date;
}) => Promise<void>;

let activityUpdatedHook: ActivityUpdatedHook | null = null;
const cacheInvalidateListeners = new Set<(guildId: string) => void>();

export function registerActivityUpdatedHook(hook: ActivityUpdatedHook): void {
  activityUpdatedHook = hook;
}

export function registerRankCacheInvalidateListener(listener: (guildId: string) => void): void {
  cacheInvalidateListeners.add(listener);
}

function makeUserKey(guildId: string, discordId: string): string {
  return `${guildId}:${discordId}`;
}

function enqueueUserRankUpdate<T>(
  guildId: string,
  discordId: string,
  task: () => Promise<T>
): Promise<T> {
  const key = makeUserKey(guildId, discordId);
  const previous = userUpdateQueues.get(key) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);

  const tracked = next.finally(() => {
    if (userUpdateQueues.get(key) === tracked) {
      userUpdateQueues.delete(key);
    }
  });
  userUpdateQueues.set(key, tracked);
  return next;
}

export async function getGuildRankSeasonLabel(guildId: string): Promise<string> {
  const now = Date.now();
  const cached = seasonCache.get(guildId);
  if (cached && cached.expiresAt > now) {
    return cached.label;
  }

  const { data, error } = await supabase
    .from("guilds")
    .select("rank_season_label")
    .eq("guild_id", guildId)
    .maybeSingle();

  if (error) {
    console.error("[RankPoints] Lỗi đọc rank_season_label:", error.message);
    return cached?.label ?? "S1";
  }

  const raw = (data as { rank_season_label?: string | null } | null)?.rank_season_label;
  const label = raw && raw.trim().length > 0 ? raw.trim() : "S1";
  seasonCache.set(guildId, { label, expiresAt: now + SEASON_CACHE_TTL_MS });
  return label;
}

export function invalidateGuildRankCache(guildId: string, newSeasonLabel?: string): void {
  const trimmed = newSeasonLabel?.trim();
  if (trimmed) {
    seasonCache.set(guildId, { label: trimmed, expiresAt: Date.now() + SEASON_CACHE_TTL_MS });
  } else {
    seasonCache.delete(guildId);
  }

  const prefix = `${guildId}:`;
  for (const key of msgCapReachedDateByKey.keys()) {
    if (key.startsWith(prefix)) {
      msgCapReachedDateByKey.delete(key);
    }
  }
  for (const key of voiceCapReachedDateByKey.keys()) {
    if (key.startsWith(prefix)) {
      voiceCapReachedDateByKey.delete(key);
    }
  }
  for (const listener of cacheInvalidateListeners) {
    listener(guildId);
  }
}

function normalizeScoreRowForSeason(
  existing: MemberRankScoreRecord | null,
  seasonLabel: string,
  todayStr: string
): {
  seasonPoints: number;
  currentRankTier: number;
  peakRankTier: number;
  dailyMsgPoints: number;
  dailyVoicePoints: number;
  lastMsgAt: string | null;
} {
  if (!existing) {
    return {
      seasonPoints: 0,
      currentRankTier: 1,
      peakRankTier: 1,
      dailyMsgPoints: 0,
      dailyVoicePoints: 0,
      lastMsgAt: null,
    };
  }

  const sameSeason = existing.season_label === seasonLabel;
  const sameDay = sameSeason && existing.last_activity_date === todayStr;

  return {
    seasonPoints: sameSeason ? Math.max(0, existing.season_points) : 0,
    currentRankTier: sameSeason
      ? Math.min(10, Math.max(1, existing.current_rank_tier))
      : 1,
    peakRankTier: Math.min(10, Math.max(1, existing.peak_rank_tier)),
    dailyMsgPoints: sameDay ? Math.max(0, existing.daily_msg_points) : 0,
    dailyVoicePoints: sameDay ? Math.max(0, existing.daily_voice_points) : 0,
    lastMsgAt: existing.last_msg_at,
  };
}

interface AddPointsResult {
  applied: number;
  dailyMsgPoints: number;
  dailyVoicePoints: number;
}

async function addPointsToMemberScoreInternal(params: {
  guildId: string;
  discordId: string;
  seasonLabel: string;
  pointsToAdd: number;
  now?: Date;
  kind?: "msg" | "voice" | "bonus";
}): Promise<AddPointsResult> {
  if (params.pointsToAdd <= 0) {
    return { applied: 0, dailyMsgPoints: 0, dailyVoicePoints: 0 };
  }

  return enqueueUserRankUpdate(params.guildId, params.discordId, async () => {
    const now = params.now ?? new Date();
    const nowIso = now.toISOString();
    const todayStr = getDailyResetDateString(now, env.TIMEZONE);
    const key = makeUserKey(params.guildId, params.discordId);

    const { data: existingData, error: fetchErr } = await supabase
      .from("member_rank_scores")
      .select("*")
      .eq("guild_id", params.guildId)
      .eq("discord_id", params.discordId)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(`Không thể đọc member_rank_scores: ${fetchErr.message}`);
    }

    const existing = (existingData ?? null) as MemberRankScoreRecord | null;
    const state = normalizeScoreRowForSeason(existing, params.seasonLabel, todayStr);

    let applied = Math.floor(params.pointsToAdd);
    let nextDailyMsg = state.dailyMsgPoints;
    let nextDailyVoice = state.dailyVoicePoints;
    let nextLastMsgAt = state.lastMsgAt;

    if (params.kind === "msg") {
      if (state.lastMsgAt) {
        const lastMs = Date.parse(state.lastMsgAt);
        if (!Number.isNaN(lastMs) && now.getTime() - lastMs < RANK_POINT_RULES.MSG_COOLDOWN_MS) {
          lastMsgMsByKey.set(key, lastMs);
          return {
            applied: 0,
            dailyMsgPoints: state.dailyMsgPoints,
            dailyVoicePoints: state.dailyVoicePoints,
          };
        }
      }
      const remaining = RANK_POINT_RULES.DAILY_MSG_CAP - state.dailyMsgPoints;
      if (remaining <= 0) {
        msgCapReachedDateByKey.set(key, todayStr);
        return {
          applied: 0,
          dailyMsgPoints: state.dailyMsgPoints,
          dailyVoicePoints: state.dailyVoicePoints,
        };
      }
      applied = Math.min(applied, remaining);
      nextDailyMsg += applied;
      nextLastMsgAt = nowIso;
      if (nextDailyMsg >= RANK_POINT_RULES.DAILY_MSG_CAP) {
        msgCapReachedDateByKey.set(key, todayStr);
      }
      lastMsgMsByKey.set(key, now.getTime());
    } else if (params.kind === "voice") {
      const remaining = RANK_POINT_RULES.DAILY_VOICE_CAP - state.dailyVoicePoints;
      if (remaining <= 0) {
        voiceCapReachedDateByKey.set(key, todayStr);
        return {
          applied: 0,
          dailyMsgPoints: state.dailyMsgPoints,
          dailyVoicePoints: state.dailyVoicePoints,
        };
      }
      applied = Math.min(applied, remaining);
      nextDailyVoice += applied;
      if (nextDailyVoice >= RANK_POINT_RULES.DAILY_VOICE_CAP) {
        voiceCapReachedDateByKey.set(key, todayStr);
      }
    }

    const newPoints = state.seasonPoints + applied;
    const newBaseTier = calculateBaseRankTier(newPoints);
    // Cho phép thăng hạng ngay tới bậc 7; bậc 8..10 không bị hạ trước đợt xét 00:00
    const newCurrentTier = Math.max(state.currentRankTier, newBaseTier);
    const newPeakTier = Math.max(state.peakRankTier, newCurrentTier);

    const { error: upsertErr } = await supabase.from("member_rank_scores").upsert(
      {
        guild_id: params.guildId,
        discord_id: params.discordId,
        season_label: params.seasonLabel,
        season_points: newPoints,
        current_rank_tier: newCurrentTier,
        peak_rank_tier: newPeakTier,
        daily_msg_points: nextDailyMsg,
        daily_voice_points: nextDailyVoice,
        last_activity_date: todayStr,
        last_msg_at: nextLastMsgAt,
        updated_at: nowIso,
      },
      { onConflict: "guild_id,discord_id" }
    );

    if (upsertErr) {
      throw new Error(`Không thể cập nhật member_rank_scores: ${upsertErr.message}`);
    }

    return {
      applied,
      dailyMsgPoints: nextDailyMsg,
      dailyVoicePoints: nextDailyVoice,
    };
  });
}

async function addPointsToMemberScore(params: {
  guildId: string;
  discordId: string;
  seasonLabel: string;
  pointsToAdd: number;
  now?: Date;
  kind?: "msg" | "voice" | "bonus";
}): Promise<number> {
  const result = await addPointsToMemberScoreInternal(params);
  return result.applied;
}

async function adjustMemberRankPoints(params: {
  guildId: string;
  discordId: string;
  seasonLabel: string;
  deltaPoints: number;
  now?: Date;
}): Promise<number> {
  const delta = Math.trunc(params.deltaPoints);
  if (delta === 0) return 0;

  return enqueueUserRankUpdate(params.guildId, params.discordId, async () => {
    const now = params.now ?? new Date();
    const nowIso = now.toISOString();
    const todayStr = getDailyResetDateString(now, env.TIMEZONE);

    const { data: existingData, error: fetchErr } = await supabase
      .from("member_rank_scores")
      .select("*")
      .eq("guild_id", params.guildId)
      .eq("discord_id", params.discordId)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(`Không thể đọc member_rank_scores: ${fetchErr.message}`);
    }

    const existing = (existingData ?? null) as MemberRankScoreRecord | null;
    if (!existing && delta < 0) {
      return 0;
    }

    const state = normalizeScoreRowForSeason(existing, params.seasonLabel, todayStr);
    const newPoints = Math.max(0, state.seasonPoints + delta);
    const appliedDelta = newPoints - state.seasonPoints;

    const { currentRankTier, peakRankTier } = computeNextRankTiersAfterDelta({
      currentRankTier: state.currentRankTier,
      peakRankTier: state.peakRankTier,
      newPoints,
      delta: appliedDelta,
    });

    const { error: upsertErr } = await supabase.from("member_rank_scores").upsert(
      {
        guild_id: params.guildId,
        discord_id: params.discordId,
        season_label: params.seasonLabel,
        season_points: newPoints,
        current_rank_tier: currentRankTier,
        peak_rank_tier: peakRankTier,
        daily_msg_points: state.dailyMsgPoints,
        daily_voice_points: state.dailyVoicePoints,
        last_activity_date: existing?.last_activity_date ?? todayStr,
        last_msg_at: state.lastMsgAt,
        updated_at: nowIso,
      },
      { onConflict: "guild_id,discord_id" }
    );

    if (upsertErr) {
      throw new Error(`Không thể cập nhật member_rank_scores: ${upsertErr.message}`);
    }

    return appliedDelta;
  });
}

export async function deductKpiTrollRankPoints(
  guildId: string,
  discordId: string,
  penaltyPoints = 50,
  now: Date = new Date()
): Promise<{ deductedPoints: number; seasonLabel: string }> {
  const safePenalty = Math.max(0, Math.trunc(penaltyPoints));
  const seasonLabel = await getGuildRankSeasonLabel(guildId);
  if (safePenalty === 0) {
    return { deductedPoints: 0, seasonLabel };
  }

  const appliedDelta = await adjustMemberRankPoints({
    guildId,
    discordId,
    seasonLabel,
    deltaPoints: -safePenalty,
    now,
  });

  return {
    deductedPoints: Math.abs(appliedDelta),
    seasonLabel,
  };
}

export async function awardMessageActivityPoints(
  guildId: string,
  discordId: string,
  now: Date = new Date()
): Promise<number> {
  const key = makeUserKey(guildId, discordId);
  const nowMs = now.getTime();
  const todayStr = getDailyResetDateString(now, env.TIMEZONE);

  if (msgCapReachedDateByKey.get(key) === todayStr) return 0;

  const lastMs = lastMsgMsByKey.get(key);
  if (lastMs !== undefined && nowMs - lastMs < RANK_POINT_RULES.MSG_COOLDOWN_MS) {
    return 0;
  }

  // Đặt tạm cooldown ngay để tránh nhiều tin liên tiếp gọi Supabase song song
  lastMsgMsByKey.set(key, nowMs);

  try {
    const seasonLabel = await getGuildRankSeasonLabel(guildId);
    const res = await addPointsToMemberScoreInternal({
      guildId,
      discordId,
      seasonLabel,
      pointsToAdd: RANK_POINT_RULES.MSG_POINTS_PER_VALID,
      now,
      kind: "msg",
    });
    if (res.applied > 0 && activityUpdatedHook) {
      void activityUpdatedHook({
        guildId,
        discordId,
        dailyMsgPoints: res.dailyMsgPoints,
        dailyVoicePoints: res.dailyVoicePoints,
        now,
      }).catch((hookErr) => {
        console.error(
          "[RankPoints] Lỗi kiểm tra thưởng 3/3 sau chat:",
          hookErr instanceof Error ? hookErr.message : hookErr
        );
      });
    }
    return res.applied;
  } catch (err) {
    console.error("[RankPoints] Lỗi cộng điểm tin nhắn:", err instanceof Error ? err.message : err);
    return 0;
  }
}

export async function awardVoiceActivityPoints(
  guildId: string,
  discordId: string,
  now: Date = new Date()
): Promise<number> {
  const key = makeUserKey(guildId, discordId);
  const todayStr = getDailyResetDateString(now, env.TIMEZONE);

  if (voiceCapReachedDateByKey.get(key) === todayStr) return 0;

  try {
    const seasonLabel = await getGuildRankSeasonLabel(guildId);
    const res = await addPointsToMemberScoreInternal({
      guildId,
      discordId,
      seasonLabel,
      pointsToAdd: RANK_POINT_RULES.VOICE_POINTS_PER_TICK,
      now,
      kind: "voice",
    });
    if (res.applied > 0 && activityUpdatedHook) {
      void activityUpdatedHook({
        guildId,
        discordId,
        dailyMsgPoints: res.dailyMsgPoints,
        dailyVoicePoints: res.dailyVoicePoints,
        now,
      }).catch((hookErr) => {
        console.error(
          "[RankPoints] Lỗi kiểm tra thưởng 3/3 sau voice:",
          hookErr instanceof Error ? hookErr.message : hookErr
        );
      });
    }
    return res.applied;
  } catch (err) {
    console.error("[RankPoints] Lỗi cộng điểm voice:", err instanceof Error ? err.message : err);
    return 0;
  }
}

async function tryInsertPointLog(params: {
  guildId: string;
  discordId: string;
  seasonLabel: string;
  sourceType: RankPointSourceType;
  sourceKey: string;
  points: number;
}): Promise<boolean> {
  const { data, error } = await supabase
    .from("member_rank_point_logs")
    .upsert(
      {
        guild_id: params.guildId,
        discord_id: params.discordId,
        season_label: params.seasonLabel,
        source_type: params.sourceType,
        source_key: params.sourceKey,
        points: params.points,
      },
      {
        onConflict: "guild_id,discord_id,season_label,source_type,source_key",
        ignoreDuplicates: true,
      }
    )
    .select("discord_id");

  if (error) {
    throw new Error(`Không thể ghi member_rank_point_logs: ${error.message}`);
  }

  return Array.isArray(data) && data.length > 0;
}

/**
 * Đối soát điểm 2 chiều (idempotent) cho 1 trận Bang Chiến / Scrim:
 * - Thành viên bang đánh chính (`formation_slots.team_index > 0`, `is_guest = false`): +200 (BC) / +100 (Scrim).
 * - Thành viên bang bị thêm tay (`is_manual_add = true`): +150 (BC) / +50 (Scrim) (phạt -50).
 * - Người nhập chay (`manual:*`): 0 điểm.
 * - Thành viên bang báo danh JOIN (không thêm tay) nhưng không vào team chính (Dự bị nhiệt tình): +50 (BC) / +25 (Scrim).
 * - Thành viên từng có log nhưng bị gỡ / đánh dấu `DECLINE`: tự động thu hồi điểm cũ.
 * Chỉ đồng bộ khi formation thỏa `isCountableFormation(formation, ev.status)`.
 */
export async function awardFormationRankPoints(params: {
  guildId: string;
  formationId: string;
  eventType: EventType;
}): Promise<{
  awardedCount: number;
  reserveAwardedCount: number;
  revokedCount: number;
  pointsPerMember: number;
  reservePointsPerMember: number;
  userDeltas: Record<string, number>;
}> {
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
      userDeltas: {},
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
      userDeltas: {},
    };
  }

  const ev = eventRow as { id: string; status: string; event_type: EventType };
  if (!isCountableFormation(formation, ev.status)) {
    return {
      awardedCount: 0,
      reserveAwardedCount: 0,
      revokedCount: 0,
      pointsPerMember: 0,
      reservePointsPerMember: 0,
      userDeltas: {},
    };
  }

  const effectiveEventType = ev.event_type ?? params.eventType;
  const seasonLabel = await getGuildRankSeasonLabel(params.guildId);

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
      userDeltas: {},
    };
  }

  const now = new Date();
  let awardedCount = 0;
  let reserveAwardedCount = 0;
  let revokedCount = 0;
  const userDeltas: Record<string, number> = {};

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

    if (action.delta !== 0) {
      const applied = await adjustMemberRankPoints({
        guildId: params.guildId,
        discordId: action.discordId,
        seasonLabel,
        deltaPoints: action.delta,
        now,
      });
      userDeltas[action.discordId] = applied;
      if (applied < 0) {
        revokedCount += 1;
      } else if (applied > 0) {
        if (action.nextLog?.sourceType === plan.reserveSourceType) {
          reserveAwardedCount += 1;
        } else {
          awardedCount += 1;
        }
      }
    }
  }

  return {
    awardedCount,
    reserveAwardedCount,
    revokedCount,
    pointsPerMember: plan.mainPoints,
    reservePointsPerMember: plan.reservePoints,
    userDeltas,
  };
}

/**
 * Trừ thêm điểm phạt bùng kèo (nếu Leader chọn `phat_them > 0` trong `/vang-tran`).
 * Trả về số điểm thực tế đã trừ (số dương).
 */
export async function applyAbsentPenaltyPoints(params: {
  guildId: string;
  discordId: string;
  penaltyPoints: number;
  now?: Date;
}): Promise<number> {
  const penalty = Math.floor(params.penaltyPoints);
  if (penalty <= 0) return 0;

  const seasonLabel = await getGuildRankSeasonLabel(params.guildId);
  const appliedDelta = await adjustMemberRankPoints({
    guildId: params.guildId,
    discordId: params.discordId,
    seasonLabel,
    deltaPoints: -penalty,
    now: params.now,
  });

  return Math.abs(appliedDelta);
}

/**
 * Cộng điểm khi Leader bấm `[✅ Duyệt]` KPI Thí Kiếm tuần:
 * - CHỈ cộng KPI tuần: +100 pts (chống cộng đúp theo tuần ISO).
 * - Thưởng Top 1/2/3 Bang và Top 1 của 8 Môn Phái được chốt tự động lúc 23:59 Chủ Nhật
 *   và vinh danh lúc 00:00 Thứ 2 qua `awardWeeklyKpiTopRewards`.
 */
export async function awardKpiApprovalRankPoints(
  guildId: string,
  targetDiscordId: string,
  now: Date = new Date()
): Promise<{ totalAwarded: number; breakdown: string[] }> {
  const seasonLabel = await getGuildRankSeasonLabel(guildId);
  const weekKey = getIsoWeekKeyInTimeZone(now, env.TIMEZONE);
  const breakdown: string[] = [];
  let totalAwarded = 0;

  // +100 điểm duyệt KPI tuần
  const insertedWeekly = await tryInsertPointLog({
    guildId,
    discordId: targetDiscordId,
    seasonLabel,
    sourceType: "KPI_WEEKLY",
    sourceKey: weekKey,
    points: RANK_POINT_RULES.KPI_WEEKLY_POINTS,
  });

  if (insertedWeekly) {
    const added = await addPointsToMemberScore({
      guildId,
      discordId: targetDiscordId,
      seasonLabel,
      pointsToAdd: RANK_POINT_RULES.KPI_WEEKLY_POINTS,
      now,
      kind: "bonus",
    });
    if (added > 0) {
      totalAwarded += added;
      breakdown.push(`KPI tuần +${added}`);
    }
  }

  return { totalAwarded, breakdown };
}

export interface WeeklyKpiTopSettlement {
  hasData: boolean;
  guildId: string;
  weekKey: string;
  pvpSeasonLabel: string;
  rankSeasonLabel: string;
  targetChannelId: string | null;
  top3Guild: RankedPvpEntry[];
  topBySect: Record<string, RankedPvpEntry | null>;
  awardedCount: number;
  totalPointsAwarded: number;
}

/**
 * Chốt thưởng cuối tuần (23:59 Chủ Nhật, giờ VN):
 * - Top 1 / 2 / 3 toàn bang: +150 / +120 / +90 pts
 * - Top 1 từng môn phái (8 phái): +80 pts
 * Idempotent theo `(guild_id, discord_id, season_label, source_type, source_key = weekKey)`.
 * Người vừa Top Bang vừa Top Phái vẫn nhận đủ cả 2 khoản thưởng.
 */
export async function awardWeeklyKpiTopRewards(
  guildId: string,
  weekKey: string,
  now: Date = new Date()
): Promise<WeeklyKpiTopSettlement> {
  const [guildRes, kpisRes, profilesRes] = await Promise.all([
    supabase
      .from("guilds")
      .select("pvp_season_label, rank_season_label, announce_channel_id, signup_channel_id")
      .eq("guild_id", guildId)
      .maybeSingle(),
    supabase
      .from("pvp_kpi_records")
      .select("discord_id, score, matches_played, win_rate, status, updated_at")
      .eq("guild_id", guildId)
      .eq("status", "APPROVED")
      .not("score", "is", null),
    supabase
      .from("member_profiles")
      .select("discord_id, ingame_name, sect_code, guild_position")
      .eq("guild_id", guildId),
  ]);

  if (guildRes.error) {
    throw new Error(`Không thể đọc cấu hình guild ${guildId}: ${guildRes.error.message}`);
  }
  if (kpisRes.error) {
    throw new Error(`Không thể đọc pvp_kpi_records guild ${guildId}: ${kpisRes.error.message}`);
  }
  if (profilesRes.error) {
    throw new Error(`Không thể đọc member_profiles guild ${guildId}: ${profilesRes.error.message}`);
  }

  const guildData = guildRes.data as {
    pvp_season_label?: string | null;
    rank_season_label?: string | null;
    announce_channel_id?: string | null;
    signup_channel_id?: string | null;
  } | null;

  const pvpSeasonLabel = guildData?.pvp_season_label?.trim() || "S1";
  const rankSeasonLabel = guildData?.rank_season_label?.trim() || "S1";
  const targetChannelId =
    guildData?.announce_channel_id ?? guildData?.signup_channel_id ?? null;

  const approvedKpis = (kpisRes.data ?? []) as PvpKpiTitleRecord[];
  const profiles = (profilesRes.data ?? []) as PvpMemberProfileLite[];

  const ranked = buildRankedEntries(approvedKpis, profiles);
  const top3Guild = ranked.slice(0, 3);
  const topBySect = buildTopBySect(approvedKpis, profiles);

  if (ranked.length === 0) {
    return {
      hasData: false,
      guildId,
      weekKey,
      pvpSeasonLabel,
      rankSeasonLabel,
      targetChannelId,
      top3Guild: [],
      topBySect,
      awardedCount: 0,
      totalPointsAwarded: 0,
    };
  }

  const awardedUsers = new Set<string>();
  let totalPointsAwarded = 0;

  // 1. Thưởng Top 1/2/3 Bang (+150 / +120 / +90)
  for (let i = 0; i < top3Guild.length; i += 1) {
    const entry = top3Guild[i];
    const guildRank = i + 1;
    const points =
      guildRank === 1
        ? RANK_POINT_RULES.KPI_TOP1_GUILD_POINTS
        : guildRank === 2
          ? RANK_POINT_RULES.KPI_TOP2_GUILD_POINTS
          : RANK_POINT_RULES.KPI_TOP3_GUILD_POINTS;
    const sourceType: RankPointSourceType =
      guildRank === 1
        ? "KPI_TOP1_GUILD"
        : guildRank === 2
          ? "KPI_TOP2_GUILD"
          : "KPI_TOP3_GUILD";

    const inserted = await tryInsertPointLog({
      guildId,
      discordId: entry.discordId,
      seasonLabel: rankSeasonLabel,
      sourceType,
      sourceKey: weekKey,
      points,
    });
    if (inserted) {
      const added = await addPointsToMemberScore({
        guildId,
        discordId: entry.discordId,
        seasonLabel: rankSeasonLabel,
        pointsToAdd: points,
        now,
        kind: "bonus",
      });
      if (added > 0) {
        awardedUsers.add(entry.discordId);
        totalPointsAwarded += added;
      }
    }
  }

  // 2. Thưởng Top 1 từng môn phái (8 phái, +80 pts)
  for (const sectCode of Object.keys(SECTS) as Array<keyof typeof SECTS>) {
    const sectTop = topBySect[sectCode];
    if (!sectTop) continue;

    const inserted = await tryInsertPointLog({
      guildId,
      discordId: sectTop.discordId,
      seasonLabel: rankSeasonLabel,
      sourceType: "KPI_TOP1_SECT",
      sourceKey: weekKey,
      points: RANK_POINT_RULES.KPI_TOP1_SECT_POINTS,
    });
    if (inserted) {
      const added = await addPointsToMemberScore({
        guildId,
        discordId: sectTop.discordId,
        seasonLabel: rankSeasonLabel,
        pointsToAdd: RANK_POINT_RULES.KPI_TOP1_SECT_POINTS,
        now,
        kind: "bonus",
      });
      if (added > 0) {
        awardedUsers.add(sectTop.discordId);
        totalPointsAwarded += added;
      }
    }
  }

  return {
    hasData: true,
    guildId,
    weekKey,
    pvpSeasonLabel,
    rankSeasonLabel,
    targetChannelId,
    top3Guild,
    topBySect,
    awardedCount: awardedUsers.size,
    totalPointsAwarded,
  };
}

/**
 * Cộng điểm thưởng mini-game Dự đoán vui (+100 Bang Chiến / +50 Scrim)
 * trực tiếp vào `member_rank_scores.season_points` (tự upsert nếu chưa có dòng).
 * Việc chống cộng đúp được đảm bảo ở tầng trạng thái `match_predictions.status`
 * (chỉ chuyển sang `RESOLVED` một lần nguyên tử trước khi gọi hàm này).
 */
export async function awardPredictionRankPoints(params: {
  guildId: string;
  discordIds: string[];
  pointsPerWinner: number;
  now?: Date;
}): Promise<{ awardedIds: string[]; failedIds: string[] }> {
  const uniqueIds = Array.from(
    new Set(
      params.discordIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    )
  );

  if (uniqueIds.length === 0 || params.pointsPerWinner <= 0) {
    return { awardedIds: [], failedIds: [] };
  }

  const seasonLabel = await getGuildRankSeasonLabel(params.guildId);
  const now = params.now ?? new Date();
  const awardedIds: string[] = [];
  const failedIds: string[] = [];

  for (const discordId of uniqueIds) {
    try {
      const added = await addPointsToMemberScore({
        guildId: params.guildId,
        discordId,
        seasonLabel,
        pointsToAdd: params.pointsPerWinner,
        now,
        kind: "bonus",
      });
      if (added > 0) {
        awardedIds.push(discordId);
      }
    } catch (err) {
      console.error(
        `[RankPoints] Lỗi cộng điểm dự đoán cho ${discordId}:`,
        err instanceof Error ? err.message : err
      );
      failedIds.push(discordId);
    }
  }

  return { awardedIds, failedIds };
}

export type DailyRankSourceType =
  | "DAILY_CHECKIN"
  | "DAILY_STREAK"
  | "DAILY_QUIZ"
  | "DAILY_ALL_CLEAR";

/**
 * Cộng điểm thưởng Daily idempotent theo `(guild_id, discord_id, season_label, source_type, source_key)`.
 */
export async function awardDailySourceBonusPoints(params: {
  guildId: string;
  discordId: string;
  sourceType: DailyRankSourceType;
  sourceKey: string;
  points: number;
  now?: Date;
}): Promise<{ inserted: boolean; added: number; seasonLabel: string }> {
  const safePoints = Math.max(0, Math.floor(params.points));
  const seasonLabel = await getGuildRankSeasonLabel(params.guildId);
  if (safePoints <= 0) {
    return { inserted: false, added: 0, seasonLabel };
  }

  const inserted = await tryInsertPointLog({
    guildId: params.guildId,
    discordId: params.discordId,
    seasonLabel,
    sourceType: params.sourceType,
    sourceKey: params.sourceKey,
    points: safePoints,
  });

  if (!inserted) {
    return { inserted: false, added: 0, seasonLabel };
  }

  const added = await addPointsToMemberScore({
    guildId: params.guildId,
    discordId: params.discordId,
    seasonLabel,
    pointsToAdd: safePoints,
    now: params.now ?? new Date(),
    kind: "bonus",
  });

  return { inserted: true, added, seasonLabel };
}

export interface MemberTodayActivityPoints {
  seasonLabel: string;
  seasonPoints: number;
  currentRankTier: number;
  dailyMsgPoints: number;
  dailyVoicePoints: number;
}

/**
 * Đọc điểm chat/voice hôm nay và tổng điểm mùa hiện tại của thành viên.
 */
export async function getMemberTodayActivityPoints(
  guildId: string,
  discordId: string,
  now: Date = new Date()
): Promise<MemberTodayActivityPoints> {
  const seasonLabel = await getGuildRankSeasonLabel(guildId);
  const todayStr = getDailyResetDateString(now, env.TIMEZONE);

  const { data, error } = await supabase
    .from("member_rank_scores")
    .select("*")
    .eq("guild_id", guildId)
    .eq("discord_id", discordId)
    .maybeSingle();

  if (error) {
    throw new Error(`Không thể đọc điểm hoạt động hôm nay: ${error.message}`);
  }

  const state = normalizeScoreRowForSeason(
    (data ?? null) as MemberRankScoreRecord | null,
    seasonLabel,
    todayStr
  );

  return {
    seasonLabel,
    seasonPoints: state.seasonPoints,
    currentRankTier: state.currentRankTier,
    dailyMsgPoints: state.dailyMsgPoints,
    dailyVoicePoints: state.dailyVoicePoints,
  };
}

/**
 * Tải toàn bộ bảng xếp hạng `member_rank_scores` của 1 guild (có phân trang).
 */
export async function loadGuildRankLeaderboard(
  guildId: string
): Promise<MemberRankScoreRecord[]> {
  const rows: MemberRankScoreRecord[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from("member_rank_scores")
      .select("*")
      .eq("guild_id", guildId)
      .order("season_points", { ascending: false })
      .order("updated_at", { ascending: true })
      .range(offset, offset + LEADERBOARD_PAGE_SIZE - 1);

    if (error) {
      throw new Error(`Không thể tải bảng xếp hạng rank: ${error.message}`);
    }

    const batch = (data ?? []) as MemberRankScoreRecord[];
    rows.push(...batch);
    if (batch.length < LEADERBOARD_PAGE_SIZE) break;
    offset += LEADERBOARD_PAGE_SIZE;
  }

  return rows;
}
