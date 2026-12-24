import { isManualTextDiscordId } from "./constants";

export type GuildRankTier = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export const FORMATION_RANK_SOURCE_TYPES = [
  "BANG_CHIEN",
  "SCRIM",
  "BANG_CHIEN_RESERVE",
  "SCRIM_RESERVE",
] as const;

export type FormationRankSourceType = (typeof FORMATION_RANK_SOURCE_TYPES)[number];

export type RankPointSourceType =
  | FormationRankSourceType
  | "KPI_WEEKLY"
  | "KPI_TOP1_GUILD"
  | "KPI_TOP2_GUILD"
  | "KPI_TOP3_GUILD"
  | "KPI_TOP1_SECT"
  | "DAILY_CHECKIN"
  | "DAILY_STREAK"
  | "DAILY_QUIZ"
  | "DAILY_ALL_CLEAR";

export interface GuildRankMeta {
  tier: GuildRankTier;
  name: string;
  minPoints: number;
  maxPoints: number | null;
  topMin: number | null;
  topMax: number | null;
  maxHolders: number | null;
  iconFile: string;
  envEmojiKey: string;
  emojiNames: readonly string[];
  fallbackEmoji: string;
}

export const GUILD_RANKS: readonly GuildRankMeta[] = [
  {
    tier: 1,
    name: "Thanh Đồng",
    minPoints: 0,
    maxPoints: 599,
    topMin: null,
    topMax: null,
    maxHolders: null,
    iconFile: "01_thanh_dong.png",
    envEmojiKey: "EMOJI_RANK_01",
    emojiNames: ["01_thanh_dong", "thanh_dong", "rank_dong"],
    fallbackEmoji: "🥉",
  },
  {
    tier: 2,
    name: "Bạch Ngân",
    minPoints: 600,
    maxPoints: 1599,
    topMin: null,
    topMax: null,
    maxHolders: null,
    iconFile: "02_bach_ngan.png",
    envEmojiKey: "EMOJI_RANK_02",
    emojiNames: ["02_bach_ngan", "bach_ngan", "rank_bac"],
    fallbackEmoji: "🥈",
  },
  {
    tier: 3,
    name: "Hoàng Kim",
    minPoints: 1600,
    maxPoints: 2799,
    topMin: null,
    topMax: null,
    maxHolders: null,
    iconFile: "03_hoang_kim.png",
    envEmojiKey: "EMOJI_RANK_03",
    emojiNames: ["03_hoang_kim", "hoang_kim", "rank_vang"],
    fallbackEmoji: "🥇",
  },
  {
    tier: 4,
    name: "Quỳnh Ngọc",
    minPoints: 2800,
    maxPoints: 4199,
    topMin: null,
    topMax: null,
    maxHolders: null,
    iconFile: "04_quynh_ngoc.png",
    envEmojiKey: "EMOJI_RANK_04",
    emojiNames: ["04_quynh_ngoc", "quynh_ngoc", "rank_quynh_ngoc"],
    fallbackEmoji: "💠",
  },
  {
    tier: 5,
    name: "Lưu Ly",
    minPoints: 4200,
    maxPoints: 5999,
    topMin: null,
    topMax: null,
    maxHolders: null,
    iconFile: "05_luu_ly.png",
    envEmojiKey: "EMOJI_RANK_05",
    emojiNames: ["05_luu_ly", "luu_ly", "rank_luu_ly"],
    fallbackEmoji: "💎",
  },
  {
    tier: 6,
    name: "Tông Sư",
    minPoints: 6000,
    maxPoints: 7999,
    topMin: null,
    topMax: null,
    maxHolders: null,
    iconFile: "06_tong_su.png",
    envEmojiKey: "EMOJI_RANK_06",
    emojiNames: ["06_tong_su", "tong_su", "rank_tong_su"],
    fallbackEmoji: "🔮",
  },
  {
    tier: 7,
    name: "Truyền Thuyết",
    minPoints: 8000,
    maxPoints: null,
    topMin: null,
    topMax: null,
    maxHolders: null,
    iconFile: "07_truyen_thuyet.png",
    envEmojiKey: "EMOJI_RANK_07",
    emojiNames: ["07_truyen_thuyet", "truyen_thuyet", "rank_truyen_thuyet"],
    fallbackEmoji: "🔥",
  },
  {
    tier: 8,
    name: "Cái Thế Tuyệt Luân",
    minPoints: 8000,
    maxPoints: null,
    topMin: 16,
    topMax: 30,
    maxHolders: 15,
    iconFile: "08_cai_the_tuyet_luan.png",
    envEmojiKey: "EMOJI_RANK_08",
    emojiNames: ["08_cai_the_tuyet_luan", "cai_the_tuyet_luan", "rank_cai_the"],
    fallbackEmoji: "⚡",
  },
  {
    tier: 9,
    name: "Thiên Hạ Vô Song",
    minPoints: 8000,
    maxPoints: null,
    topMin: 6,
    topMax: 15,
    maxHolders: 10,
    iconFile: "09_thien_ha_vo_song.png",
    envEmojiKey: "EMOJI_RANK_09",
    emojiNames: ["09_thien_ha_vo_song", "thien_ha_vo_song", "rank_thien_ha"],
    fallbackEmoji: "🌟",
  },
  {
    tier: 10,
    name: "Độc Cô Cầu Bại",
    minPoints: 8000,
    maxPoints: null,
    topMin: 1,
    topMax: 5,
    maxHolders: 5,
    iconFile: "10_doc_co_cau_bai.png",
    envEmojiKey: "EMOJI_RANK_10",
    emojiNames: ["10_doc_co_cau_bai", "doc_co_cau_bai", "rank_doc_co"],
    fallbackEmoji: "👑",
  },
] as const;

export const GUILD_RANK_BY_TIER: Record<GuildRankTier, GuildRankMeta> = {
  1: GUILD_RANKS[0],
  2: GUILD_RANKS[1],
  3: GUILD_RANKS[2],
  4: GUILD_RANKS[3],
  5: GUILD_RANKS[4],
  6: GUILD_RANKS[5],
  7: GUILD_RANKS[6],
  8: GUILD_RANKS[7],
  9: GUILD_RANKS[8],
  10: GUILD_RANKS[9],
};

export const RANK_POINT_RULES = {
  MSG_POINTS_PER_VALID: 5,
  MSG_COOLDOWN_MS: 60_000,
  DAILY_MSG_CAP: 100,
  VOICE_POINTS_PER_TICK: 2,
  VOICE_TICK_INTERVAL_MS: 60_000,
  VOICE_MIN_ELIGIBLE_MS: 45_000,
  DAILY_VOICE_CAP: 240,
  BANG_CHIEN_POINTS: 600,
  SCRIM_POINTS: 300,
  BANG_CHIEN_MANUAL_ADD_PENALTY: 50,
  SCRIM_MANUAL_ADD_PENALTY: 50,
  BANG_CHIEN_MANUAL_ADD_POINTS: 550,
  SCRIM_MANUAL_ADD_POINTS: 250,
  BANG_CHIEN_RESERVE_POINTS: 150,
  SCRIM_RESERVE_POINTS: 75,
  KPI_WEEKLY_POINTS: 250,
  KPI_TOP1_GUILD_POINTS: 300,
  KPI_TOP2_GUILD_POINTS: 240,
  KPI_TOP3_GUILD_POINTS: 180,
  KPI_TOP1_SECT_POINTS: 160,
} as const;

export function getGuildRankMeta(tier: number): GuildRankMeta {
  const clamped = Math.min(10, Math.max(1, Math.floor(tier || 1))) as GuildRankTier;
  return GUILD_RANK_BY_TIER[clamped];
}

export function calculateBaseRankTier(points: number): GuildRankTier {
  const pts = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0;
  if (pts < 600) return 1;
  if (pts < 1600) return 2;
  if (pts < 2800) return 3;
  if (pts < 4200) return 4;
  if (pts < 6000) return 5;
  if (pts < 8000) return 6;
  return 7;
}

export function calculateRankTier(
  points: number,
  rankPositionInGuild?: number | null
): GuildRankTier {
  const base = calculateBaseRankTier(points);
  if (base < 7) return base;

  if (rankPositionInGuild !== null && rankPositionInGuild !== undefined && rankPositionInGuild >= 1) {
    if (rankPositionInGuild <= 5) return 10;
    if (rankPositionInGuild <= 15) return 9;
    if (rankPositionInGuild <= 30) return 8;
  }

  return 7;
}

function formatPts(n: number): string {
  return Math.max(0, Math.floor(n)).toLocaleString("vi-VN");
}

function renderBar(percent: number): string {
  const filled = Math.min(10, Math.max(0, Math.floor(percent / 10)));
  return "▰".repeat(filled) + "▱".repeat(10 - filled);
}

export interface RankProgressParts {
  barLine: string;
  detailLine: string;
}

export function buildRankProgressParts(
  points: number,
  tier: GuildRankTier,
  position: number | null,
  thresholdAbove: number | null,
  thresholdBelow: number | null
): RankProgressParts {
  const pts = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0;

  if (tier < 7) {
    const cur = GUILD_RANK_BY_TIER[tier];
    const next = GUILD_RANK_BY_TIER[(tier + 1) as GuildRankTier];
    const span = next.minPoints - cur.minPoints;
    const ratio = span > 0 ? Math.min(1, Math.max(0, (pts - cur.minPoints) / span)) : 0;
    const percent = Math.round(ratio * 100);
    const remaining = Math.max(0, next.minPoints - pts);
    return {
      barLine: `${renderBar(percent)} **${percent}%**`,
      detailLine: `${formatPts(pts)} / ${formatPts(next.minPoints)} pts (còn ${formatPts(remaining)} pts lên ${next.name})`,
    };
  }

  if (tier === 7) {
    if (thresholdAbove !== null) {
      if (pts > thresholdAbove) {
        return {
          barLine: "▰▰▰▰▰▰▰▰▰▰ **100%**",
          detailLine: `${formatPts(pts)} pts (đủ vượt #30 — chờ 00:00 lên Cái Thế Tuyệt Luân)`,
        };
      }
      const target = thresholdAbove + 1;
      const needed = target - pts;
      const percent = Math.min(99, Math.max(0, Math.round((pts / target) * 100)));
      return {
        barLine: `${renderBar(percent)} **${percent}%**`,
        detailLine: `${formatPts(pts)} / ${formatPts(target)} pts (còn ${formatPts(needed)} pts vượt #30 lên Cái Thế Tuyệt Luân)`,
      };
    }
    return {
      barLine: "▰▰▰▰▰▰▰▰▰▰ **100%**",
      detailLine: `${formatPts(pts)} pts (đạt mốc ${formatPts(GUILD_RANK_BY_TIER[7].minPoints)} — chờ 00:00 xét Top 30)`,
    };
  }

  if (tier === 8 || tier === 9) {
    const targetRankLabel = tier === 8 ? "#15" : "#5";
    const nextTierName = tier === 8 ? "Thiên Hạ Vô Song" : "Độc Cô Cầu Bại";
    if (thresholdAbove !== null) {
      if (pts > thresholdAbove) {
        return {
          barLine: "▰▰▰▰▰▰▰▰▰▰ **100%**",
          detailLine: `${formatPts(pts)} pts (đủ vượt ${targetRankLabel} — chờ 00:00 lên ${nextTierName})`,
        };
      }
      const target = thresholdAbove + 1;
      const needed = target - pts;
      const percent = Math.min(99, Math.max(0, Math.round((pts / target) * 100)));
      return {
        barLine: `${renderBar(percent)} **${percent}%**`,
        detailLine: `${formatPts(pts)} / ${formatPts(target)} pts (còn ${formatPts(needed)} pts vượt ${targetRankLabel} lên ${nextTierName})`,
      };
    }
    return {
      barLine: "▰▰▰▰▰▰▰▰▰▰ **100%**",
      detailLine: `${formatPts(pts)} pts (đang giữ Top #${position ?? "?"} • chờ 00:00 cập nhật)`,
    };
  }

  const posText = position ?? 1;
  if (thresholdBelow !== null) {
    const diff = pts - thresholdBelow;
    const diffText =
      diff >= 0 ? `+${diff.toLocaleString("vi-VN")}` : diff.toLocaleString("vi-VN");
    return {
      barLine: "▰▰▰▰▰▰▰▰▰▰ **Đỉnh Cao**",
      detailLine: `Đang giữ Top #${posText} (hơn #6: ${diffText} pts)`,
    };
  }

  return {
    barLine: "▰▰▰▰▰▰▰▰▰▰ **Đỉnh Cao**",
    detailLine: `Đang giữ Top #${posText} (${formatPts(pts)} pts)`,
  };
}

export function buildRankProgressBar(
  points: number,
  tier: GuildRankTier,
  position: number | null,
  thresholdAbove: number | null,
  thresholdBelow: number | null
): string {
  const parts = buildRankProgressParts(points, tier, position, thresholdAbove, thresholdBelow);
  return `${parts.barLine}\n\u00A0\u00A0↳ ${parts.detailLine}`;
}

export interface FormationRankLogInput {
  discord_id: string;
  source_type: FormationRankSourceType;
  points: number;
}

export interface FormationRankSyncAction {
  discordId: string;
  oldPoints: number;
  newPoints: number;
  delta: number;
  nextLog: {
    sourceType: FormationRankSourceType;
    points: number;
  } | null;
  hadExistingLogs: boolean;
}

/**
 * Tính bậc rank hiện tại & đỉnh cao sau khi cộng hoặc trừ điểm.
 * - Khi cộng điểm (delta >= 0): cho phép thăng hạng ngay tới bậc 7, không hạ bậc 8..10 trước 00:00.
 * - Khi trừ điểm (delta < 0): hạ bậc ngay nếu tụt xuống dưới mốc 8.000 (bậc 1..6), giữ nguyên peak_rank_tier lịch sử.
 */
export function computeNextRankTiersAfterDelta(params: {
  currentRankTier: number;
  peakRankTier: number;
  newPoints: number;
  delta: number;
}): { currentRankTier: GuildRankTier; peakRankTier: GuildRankTier } {
  const clampedCurrent = Math.min(10, Math.max(1, Math.floor(params.currentRankTier || 1))) as GuildRankTier;
  const clampedPeak = Math.min(10, Math.max(1, Math.floor(params.peakRankTier || 1))) as GuildRankTier;
  const newBaseTier = calculateBaseRankTier(params.newPoints);

  if (params.delta >= 0) {
    const nextCurrent = Math.max(clampedCurrent, newBaseTier) as GuildRankTier;
    const nextPeak = Math.max(clampedPeak, nextCurrent) as GuildRankTier;
    return { currentRankTier: nextCurrent, peakRankTier: nextPeak };
  }

  const nextCurrent = (newBaseTier < 7 ? newBaseTier : Math.max(7, clampedCurrent)) as GuildRankTier;
  return { currentRankTier: nextCurrent, peakRankTier: clampedPeak };
}

/**
 * Lập kế hoạch đối soát điểm 2 chiều (idempotent) cho 1 trận Bang Chiến / Scrim:
 * - Thành viên trong team chính (`mainDiscordIds`): nhận 200 (BC) / 100 (Scrim).
 * - Thành viên báo danh JOIN nhưng không vào team chính (`reserveDiscordIds`): nhận 50 (BC) / 25 (Scrim).
 * - Thành viên từng có log nhưng không còn trong cả 2 tập (VD bị đánh dấu vắng `/vang-tran`): thu hồi về 0.
 */
export function computeFormationRankSyncPlan(params: {
  eventType: "BANG_CHIEN" | "SCRIM";
  mainDiscordIds: readonly string[];
  reserveDiscordIds: readonly string[];
  manualAddDiscordIds?: readonly string[];
  existingLogs: readonly FormationRankLogInput[];
}): {
  mainSourceType: FormationRankSourceType;
  mainPoints: number;
  manualMainPoints: number;
  reserveSourceType: FormationRankSourceType;
  reservePoints: number;
  actions: FormationRankSyncAction[];
} {
  const mainSourceType: FormationRankSourceType =
    params.eventType === "BANG_CHIEN" ? "BANG_CHIEN" : "SCRIM";
  const mainPoints =
    params.eventType === "BANG_CHIEN"
      ? RANK_POINT_RULES.BANG_CHIEN_POINTS
      : RANK_POINT_RULES.SCRIM_POINTS;
  const manualMainPoints =
    params.eventType === "BANG_CHIEN"
      ? RANK_POINT_RULES.BANG_CHIEN_MANUAL_ADD_POINTS
      : RANK_POINT_RULES.SCRIM_MANUAL_ADD_POINTS;
  const reserveSourceType: FormationRankSourceType =
    params.eventType === "BANG_CHIEN" ? "BANG_CHIEN_RESERVE" : "SCRIM_RESERVE";
  const reservePoints =
    params.eventType === "BANG_CHIEN"
      ? RANK_POINT_RULES.BANG_CHIEN_RESERVE_POINTS
      : RANK_POINT_RULES.SCRIM_RESERVE_POINTS;

  const manualAddSet = new Set<string>();
  for (const id of params.manualAddDiscordIds ?? []) {
    const trimmed = id.trim();
    if (trimmed && !isManualTextDiscordId(trimmed)) {
      manualAddSet.add(trimmed);
    }
  }

  const mainSet = new Set<string>();
  for (const id of params.mainDiscordIds) {
    const trimmed = id.trim();
    if (trimmed && !isManualTextDiscordId(trimmed)) mainSet.add(trimmed);
  }

  const reserveSet = new Set<string>();
  for (const id of params.reserveDiscordIds) {
    const trimmed = id.trim();
    if (
      trimmed &&
      !isManualTextDiscordId(trimmed) &&
      !mainSet.has(trimmed) &&
      !manualAddSet.has(trimmed)
    ) {
      reserveSet.add(trimmed);
    }
  }

  const logsByUser = new Map<string, FormationRankLogInput[]>();
  for (const log of params.existingLogs) {
    const trimmed = log.discord_id.trim();
    if (!trimmed) continue;
    const list = logsByUser.get(trimmed) ?? [];
    list.push(log);
    logsByUser.set(trimmed, list);
  }

  const allUserIds = new Set<string>([
    ...mainSet,
    ...reserveSet,
    ...logsByUser.keys(),
  ]);

  const actions: FormationRankSyncAction[] = [];

  for (const discordId of allUserIds) {
    const userLogs = logsByUser.get(discordId) ?? [];
    const oldPoints = userLogs.reduce(
      (sum, row) => sum + (Number.isFinite(row.points) ? row.points : 0),
      0
    );

    const target: FormationRankSyncAction["nextLog"] = isManualTextDiscordId(discordId)
      ? null
      : mainSet.has(discordId)
        ? {
            sourceType: mainSourceType,
            points: manualAddSet.has(discordId) ? manualMainPoints : mainPoints,
          }
        : reserveSet.has(discordId)
          ? { sourceType: reserveSourceType, points: reservePoints }
          : null;

    if (target === null) {
      if (userLogs.length === 0) continue;
      actions.push({
        discordId,
        oldPoints,
        newPoints: 0,
        delta: -oldPoints,
        nextLog: null,
        hadExistingLogs: true,
      });
      continue;
    }

    if (
      userLogs.length === 1 &&
      userLogs[0].source_type === target.sourceType &&
      userLogs[0].points === target.points
    ) {
      continue;
    }

    actions.push({
      discordId,
      oldPoints,
      newPoints: target.points,
      delta: target.points - oldPoints,
      nextLog: target,
      hadExistingLogs: userLogs.length > 0,
    });
  }

  return {
    mainSourceType,
    mainPoints,
    manualMainPoints,
    reserveSourceType,
    reservePoints,
    actions,
  };
}
