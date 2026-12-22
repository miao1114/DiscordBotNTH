import { SECTS, SectCode } from "../config/sects";

export interface PvpKpiTitleRecord {
  discord_id: string;
  score: number | null;
  matches_played: number | null;
  win_rate?: number | string | null;
  status?: string;
  updated_at: string;
}

export interface PvpMemberProfileLite {
  discord_id: string;
  ingame_name: string;
  sect_code: SectCode;
  guild_position?: string | null;
}

export interface PlayerPvpTitleInfo {
  titles: string[];
  guildRank: number | null;
}

export interface RankedPvpEntry {
  discordId: string;
  ingameName: string;
  sectCode: SectCode | null;
  score: number;
  matchesPlayed: number | null;
  winRate: number | null;
  guildRank: number;
  titles: string[];
  updatedAt: string;
}

interface NormalizedApprovedRecord {
  discord_id: string;
  score: number;
  matches_played: number | null;
  win_rate: number | null;
  updated_at: string;
  updated_at_ms: number;
}

const ALL_SECT_CODES = Object.keys(SECTS) as SectCode[];

export function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toTimestampMs(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? Number.MAX_SAFE_INTEGER : ms;
}

function normalizeAndSortApproved(
  records: readonly PvpKpiTitleRecord[]
): NormalizedApprovedRecord[] {
  const approved: NormalizedApprovedRecord[] = [];

  for (const r of records) {
    if (r.status !== undefined && r.status !== "APPROVED") continue;
    const score = toFiniteNumber(r.score);
    if (score === null) continue;
    const matchesPlayed = toFiniteNumber(r.matches_played);
    const winRate = toFiniteNumber(r.win_rate);

    approved.push({
      discord_id: r.discord_id,
      score,
      matches_played: matchesPlayed,
      win_rate: winRate,
      updated_at: r.updated_at,
      updated_at_ms: toTimestampMs(r.updated_at),
    });
  }

  approved.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const matchesA = a.matches_played ?? -1;
    const matchesB = b.matches_played ?? -1;
    if (matchesB !== matchesA) return matchesB - matchesA;
    if (a.updated_at_ms !== b.updated_at_ms) return a.updated_at_ms - b.updated_at_ms;
    return a.discord_id.localeCompare(b.discord_id);
  });

  return approved;
}

export function sortApprovedKpiRecords<T extends PvpKpiTitleRecord>(records: readonly T[]): T[] {
  const byId = new Map<string, T>();
  for (const r of records) {
    if (r.status !== undefined && r.status !== "APPROVED") continue;
    const score = toFiniteNumber(r.score);
    if (score === null) continue;
    byId.set(r.discord_id, r);
  }

  return normalizeAndSortApproved(records)
    .map((n) => byId.get(n.discord_id))
    .filter((item): item is T => item !== undefined);
}

/**
 * Tính danh hiệu PvP tự động và hạng toàn bang cho từng thành viên.
 * - Top 3 Bang: 🥇 Top 1 Bang / 🥈 Top 2 Bang / 🥉 Top 3 Bang
 * - Top 1 từng môn phái (8 phái): 👑 Top 1 <Tên Phái>
 * - Top 1 nhiều trận nhất (matches_played > 0): 🔥 Đánh Nhiều Trận Nhất
 */
export function computePvpTitles(
  records: readonly PvpKpiTitleRecord[],
  profiles: readonly PvpMemberProfileLite[]
): Map<string, PlayerPvpTitleInfo> {
  const sorted = normalizeAndSortApproved(records);
  const profileMap = new Map<string, PvpMemberProfileLite>();
  for (const p of profiles) {
    profileMap.set(p.discord_id, p);
  }

  const result = new Map<string, PlayerPvpTitleInfo>();
  const ensure = (discordId: string): PlayerPvpTitleInfo => {
    let info = result.get(discordId);
    if (!info) {
      info = { titles: [], guildRank: null };
      result.set(discordId, info);
    }
    return info;
  };

  // Gán hạng toàn bang & Top 3 Bang
  sorted.forEach((rec, index) => {
    const rank = index + 1;
    const info = ensure(rec.discord_id);
    info.guildRank = rank;

    if (rank === 1) info.titles.push("🥇 Top 1 Bang");
    else if (rank === 2) info.titles.push("🥈 Top 2 Bang");
    else if (rank === 3) info.titles.push("🥉 Top 3 Bang");
  });

  // Top 1 mỗi môn phái (8 sect_code)
  for (const sectCode of ALL_SECT_CODES) {
    const topOfSect = sorted.find((rec) => profileMap.get(rec.discord_id)?.sect_code === sectCode);
    if (topOfSect) {
      ensure(topOfSect.discord_id).titles.push(`👑 Top 1 ${SECTS[sectCode].name}`);
    }
  }

  // Top 1 nhiều trận nhất (chỉ xét matches_played > 0)
  const withMatches = sorted.filter(
    (rec) => rec.matches_played !== null && rec.matches_played > 0
  );
  if (withMatches.length > 0) {
    withMatches.sort((a, b) => {
      const mA = a.matches_played ?? 0;
      const mB = b.matches_played ?? 0;
      if (mB !== mA) return mB - mA;
      if (b.score !== a.score) return b.score - a.score;
      if (a.updated_at_ms !== b.updated_at_ms) return a.updated_at_ms - b.updated_at_ms;
      return a.discord_id.localeCompare(b.discord_id);
    });
    ensure(withMatches[0].discord_id).titles.push("🔥 Đánh Nhiều Trận Nhất");
  }

  return result;
}

export function buildRankedEntries(
  records: readonly PvpKpiTitleRecord[],
  profiles: readonly PvpMemberProfileLite[]
): RankedPvpEntry[] {
  const sorted = normalizeAndSortApproved(records);
  const titlesMap = computePvpTitles(records, profiles);
  const profileMap = new Map<string, PvpMemberProfileLite>();
  for (const p of profiles) {
    profileMap.set(p.discord_id, p);
  }

  return sorted.map((rec, index) => {
    const profile = profileMap.get(rec.discord_id);
    const info = titlesMap.get(rec.discord_id);
    return {
      discordId: rec.discord_id,
      ingameName: profile?.ingame_name ?? `<@${rec.discord_id}>`,
      sectCode: profile?.sect_code ?? null,
      score: rec.score,
      matchesPlayed: rec.matches_played,
      winRate: rec.win_rate,
      guildRank: info?.guildRank ?? index + 1,
      titles: info?.titles ?? [],
      updatedAt: rec.updated_at,
    };
  });
}

/**
 * Lọc danh sách Bảng Vàng: chỉ lấy người có ít nhất 1 danh hiệu,
 * sắp xếp theo score DESC (giữ thứ tự tie-breaker chuẩn).
 */
export function buildHallOfFame(
  records: readonly PvpKpiTitleRecord[],
  profiles: readonly PvpMemberProfileLite[]
): RankedPvpEntry[] {
  return buildRankedEntries(records, profiles).filter((entry) => entry.titles.length > 0);
}

/**
 * Trả Top 1 của từng môn phái trong đủ 8 môn phái (null nếu phái chưa có ai).
 */
export function buildTopBySect(
  records: readonly PvpKpiTitleRecord[],
  profiles: readonly PvpMemberProfileLite[]
): Record<SectCode, RankedPvpEntry | null> {
  const ranked = buildRankedEntries(records, profiles);
  const result = {} as Record<SectCode, RankedPvpEntry | null>;

  for (const sectCode of ALL_SECT_CODES) {
    result[sectCode] = ranked.find((entry) => entry.sectCode === sectCode) ?? null;
  }

  return result;
}
