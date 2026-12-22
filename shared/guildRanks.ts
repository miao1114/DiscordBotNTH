export type GuildRankTier = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type RankPointSourceType =
  | "BANG_CHIEN"
  | "SCRIM"
  | "KPI_WEEKLY"
  | "KPI_TOP1_GUILD"
  | "KPI_TOP2_GUILD"
  | "KPI_TOP3_GUILD"
  | "KPI_TOP1_SECT";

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
    maxPoints: 299,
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
    minPoints: 300,
    maxPoints: 799,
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
    minPoints: 800,
    maxPoints: 1399,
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
    minPoints: 1400,
    maxPoints: 2099,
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
    minPoints: 2100,
    maxPoints: 2999,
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
    minPoints: 3000,
    maxPoints: 3999,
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
    minPoints: 4000,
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
    minPoints: 4000,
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
    minPoints: 4000,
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
    minPoints: 4000,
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
  DAILY_MSG_CAP: 50,
  VOICE_POINTS_PER_TICK: 2,
  VOICE_TICK_INTERVAL_MS: 60_000,
  VOICE_MIN_ELIGIBLE_MS: 45_000,
  DAILY_VOICE_CAP: 80,
  BANG_CHIEN_POINTS: 200,
  SCRIM_POINTS: 100,
  KPI_WEEKLY_POINTS: 100,
  KPI_TOP1_GUILD_POINTS: 150,
  KPI_TOP2_GUILD_POINTS: 120,
  KPI_TOP3_GUILD_POINTS: 90,
  KPI_TOP1_SECT_POINTS: 80,
} as const;

export function getGuildRankMeta(tier: number): GuildRankMeta {
  const clamped = Math.min(10, Math.max(1, Math.floor(tier || 1))) as GuildRankTier;
  return GUILD_RANK_BY_TIER[clamped];
}

export function calculateBaseRankTier(points: number): GuildRankTier {
  const pts = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0;
  if (pts < 300) return 1;
  if (pts < 800) return 2;
  if (pts < 1400) return 3;
  if (pts < 2100) return 4;
  if (pts < 3000) return 5;
  if (pts < 4000) return 6;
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
      detailLine: `${formatPts(pts)} pts (đạt mốc 4.000 — chờ 00:00 xét Top 30)`,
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
