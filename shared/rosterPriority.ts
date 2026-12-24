import {
  SectCode,
  SkillCode,
  TEAM_RULES,
  isManualTextDiscordId,
  normalizeSkillCode,
} from "./constants";
import { DivisionMode, getDivisionMode } from "./divisionConfig";

export const COUNTABLE_EVENT_STATUSES = ["PUBLISHED", "ARCHIVED"] as const;

export type EventStatus = "OPEN" | "LOCKED" | "PUBLISHED" | "ARCHIVED";
export type CountableEventStatus = (typeof COUNTABLE_EVENT_STATUSES)[number];

export interface FormationCountabilityInput {
  is_finalized?: boolean | null;
  announced_message_id?: string | null;
  announced_at?: string | Date | null;
}

export interface HistoricalFormationRecord extends FormationCountabilityInput {
  id: string;
  event_id?: string;
  guild_id?: string;
  finalized_at?: string | null;
  announced_at?: string | null;
  event_status?: EventStatus | null;
  layout_config?: unknown;
}

export interface HistoricalFormationSlot {
  formation_id: string;
  division_index?: number | null;
  division_key?: string | null;
  team_index: number;
  slot_index?: number | null;
  discord_id: string | null;
  sect_code?: SectCode | null;
  assigned_skill?: string | null;
}

export interface SkillMemoryEntry {
  skill: SkillCode;
  count: number;
  lastPlayedAt: string;
}

export interface PlayerSkillMemory {
  byDivision: Record<string, SkillMemoryEntry[]>;
  byMode: Partial<Record<DivisionMode, SkillMemoryEntry[]>>;
  overall: SkillMemoryEntry[];
}

export interface SolverMemoryResult {
  divisionHistory: Record<string, Record<string, number>>;
  teamHistory: Record<string, Record<string, number>>;
  pairSynergy: Record<string, number>;
  skillMemory: Record<string, PlayerSkillMemory>;
  countedFormationIds: string[];
}

export interface PlayerHistoryStats {
  discordId: string;
  matchesPlayed: number;
  uniquePartners: number;
  poolPartnerPairs: number;
  partnerMatches: Record<string, number>;
  divisionCounts: Record<string, number>;
}

export interface PoolPartnerPair {
  playerA: string;
  playerB: string;
  matchesTogether: number;
  synergyScore: number;
  lastPlayedAt: string;
}

export interface PlayerSynergyRow {
  guild_id: string;
  player_a_discord_id: string;
  player_b_discord_id: string;
  matches_together: number;
  synergy_score: number;
  last_played_at: string;
}

export interface RosterCandidate {
  discordId: string;
  ingameName?: string;
  sectCode?: SectCode;
  isGuest?: boolean;
  signedAt?: string | Date | null;
}

export interface RankedRosterEntry<T extends RosterCandidate> {
  candidate: T;
  matchesPlayed: number;
  uniquePartners: number;
  poolPartnerPairs: number;
  priorityScore: number;
  isMainRoster: boolean;
  isRoleProtected: boolean;
  divisionCounts: Record<string, number>;
  topDivision: { divisionKey: string; count: number } | null;
}

export interface RosterPrioritySplitResult<T extends RosterCandidate> {
  mainRoster: RankedRosterEntry<T>[];
  reserveRoster: RankedRosterEntry<T>[];
  poolPartnerPairs: PoolPartnerPair[];
  countedFormationIds: string[];
  divisionHistory: Record<string, Record<string, number>>;
}

export interface SplitRosterPriorityOptions {
  protectMinSupportRoles?: boolean;
  minToVan?: number;
  minThietY?: number;
}

export interface GuildSynergyStore {
  loadCountableFormationData(guildId: string): Promise<{
    formations: HistoricalFormationRecord[];
    slots: HistoricalFormationSlot[];
  }>;
  replaceGuildSynergyRows(guildId: string, rows: PlayerSynergyRow[]): Promise<void>;
}

export interface RecomputeSynergyResult {
  guildId: string;
  countedFormationCount: number;
  pairCount: number;
  rows: PlayerSynergyRow[];
}

function isValidTimestamp(value: string | Date | null | undefined): boolean {
  if (value instanceof Date) {
    return !Number.isNaN(value.getTime());
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) return false;
    return !Number.isNaN(Date.parse(trimmed));
  }
  return false;
}

function toTimestampMs(value: string | Date | null | undefined): number {
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isNaN(ms) ? Number.MAX_SAFE_INTEGER : ms;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? Number.MAX_SAFE_INTEGER : ms;
  }
  return Number.MAX_SAFE_INTEGER;
}

function toIsoTimestamp(value: string | Date | null | undefined): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const ms = Date.parse(value);
    if (!Number.isNaN(ms)) {
      return new Date(ms).toISOString();
    }
  }
  return new Date(0).toISOString();
}

function getFormationTimestampIso(formation: HistoricalFormationRecord): string {
  if (isValidTimestamp(formation.announced_at)) {
    return toIsoTimestamp(formation.announced_at);
  }
  if (isValidTimestamp(formation.finalized_at)) {
    return toIsoTimestamp(formation.finalized_at);
  }
  return new Date(0).toISOString();
}

/**
 * Kiểm tra một bảng đội hình có đủ điều kiện tính vào lịch sử đánh,
 * điểm ưu tiên 60 suất chính / 61+ dự bị và `player_synergy` hay không.
 *
 * Chỉ hợp lệ khi hội đủ:
 * 1. `is_finalized === true`
 * 2. `announced_message_id` khác rỗng
 * 3. `announced_at` hợp lệ
 * 4. Nếu truyền `eventStatus`, phải thuộc `['PUBLISHED', 'ARCHIVED']`
 */
export function isCountableFormation(
  formation: FormationCountabilityInput | null | undefined,
  eventStatus?: string | null
): boolean {
  if (!formation) return false;
  if (formation.is_finalized !== true) return false;
  if (
    typeof formation.announced_message_id !== "string" ||
    formation.announced_message_id.trim().length === 0
  ) {
    return false;
  }
  if (!isValidTimestamp(formation.announced_at)) {
    return false;
  }
  if (eventStatus !== undefined) {
    return eventStatus === "PUBLISHED" || eventStatus === "ARCHIVED";
  }
  return true;
}

/**
 * Lọc và khử trùng theo `formation.id` danh sách formations hợp lệ.
 */
export function filterCountableFormations(
  formations: readonly HistoricalFormationRecord[],
  guildId?: string
): HistoricalFormationRecord[] {
  const uniqueById = new Map<string, HistoricalFormationRecord>();

  for (const formation of formations) {
    if (!formation || typeof formation.id !== "string" || formation.id.trim().length === 0) {
      continue;
    }
    if (guildId !== undefined && formation.guild_id !== undefined && formation.guild_id !== guildId) {
      continue;
    }
    const statusArg = formation.event_status !== undefined ? formation.event_status : undefined;
    if (!isCountableFormation(formation, statusArg)) {
      continue;
    }
    if (!uniqueById.has(formation.id)) {
      uniqueById.set(formation.id, formation);
    }
  }

  return Array.from(uniqueById.values());
}

function makePairKey(playerA: string, playerB: string): string {
  return `${playerA}::${playerB}`;
}

function splitPairKey(pairKey: string): [string, string] {
  const sepIndex = pairKey.indexOf("::");
  return [pairKey.slice(0, sepIndex), pairKey.slice(sepIndex + 2)];
}

function extractDivisionKeyMap(
  layoutConfig: unknown
): Map<number, string> {
  const map = new Map<number, string>();
  if (!Array.isArray(layoutConfig)) return map;
  for (let i = 0; i < layoutConfig.length; i += 1) {
    const item = layoutConfig[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const divIndex =
      typeof obj.divisionIndex === "number" && obj.divisionIndex >= 1
        ? obj.divisionIndex
        : i + 1;
    const divKey =
      typeof obj.divisionKey === "string" && obj.divisionKey.trim().length > 0
        ? obj.divisionKey.trim()
        : null;
    if (divKey) {
      map.set(divIndex, divKey);
    }
  }
  return map;
}

function resolveSlotDivisionKey(
  slot: HistoricalFormationSlot,
  layoutDivMap: Map<number, string> | undefined
): string | null {
  if (typeof slot.division_key === "string" && slot.division_key.trim().length > 0) {
    return slot.division_key.trim();
  }
  if (
    layoutDivMap &&
    typeof slot.division_index === "number" &&
    slot.division_index >= 1
  ) {
    return layoutDivMap.get(slot.division_index) ?? null;
  }
  return null;
}

/**
 * Tính lịch sử đánh (`matchesPlayed`, `uniquePartners`, `poolPartnerPairs`, `divisionHistory`)
 * chỉ từ các formation hợp lệ (`isCountableFormation`), chỉ xét slot `team_index >= 1`
 * và `discord_id IS NOT NULL`, đồng thời khử trùng theo `formation_id` để việc
 * Leader chỉnh sửa và gửi lại ảnh cùng 1 trận không bị cộng đúp.
 */
export function computePlayerHistory(
  formations: readonly HistoricalFormationRecord[],
  slots: readonly HistoricalFormationSlot[],
  candidatePoolDiscordIds?: ReadonlySet<string>
): {
  byPlayer: Map<string, PlayerHistoryStats>;
  allPairs: PoolPartnerPair[];
  poolPartnerPairs: PoolPartnerPair[];
  countedFormationIds: string[];
  divisionHistory: Record<string, Record<string, number>>;
} {
  const countableFormations = filterCountableFormations(formations);
  const countableById = new Map<string, HistoricalFormationRecord>();
  const layoutDivKeyByFormation = new Map<string, Map<number, string>>();

  for (const formation of countableFormations) {
    countableById.set(formation.id, formation);
    layoutDivKeyByFormation.set(formation.id, extractDivisionKeyMap(formation.layout_config));
  }

  // Group slots: formation_id -> teamKey ("division:team") -> Set<discordId>
  const formationTeams = new Map<string, Map<string, Set<string>>>();
  const formationPlayers = new Map<string, Set<string>>();
  // Khử trùng theo (formation_id, discord_id) khi đếm lịch sử đi Đoàn
  const formationPlayerDivision = new Map<string, Map<string, string>>();

  for (const slot of slots) {
    if (!countableById.has(slot.formation_id)) continue;
    if (slot.team_index <= 0) continue;
    if (typeof slot.discord_id !== "string" || slot.discord_id.trim().length === 0) continue;

    const discordId = slot.discord_id.trim();
    if (isManualTextDiscordId(discordId)) continue;

    let playersInFormation = formationPlayers.get(slot.formation_id);
    if (!playersInFormation) {
      playersInFormation = new Set<string>();
      formationPlayers.set(slot.formation_id, playersInFormation);
    }
    playersInFormation.add(discordId);

    const resolvedDivKey = resolveSlotDivisionKey(
      slot,
      layoutDivKeyByFormation.get(slot.formation_id)
    );
    if (resolvedDivKey) {
      let divMap = formationPlayerDivision.get(slot.formation_id);
      if (!divMap) {
        divMap = new Map<string, string>();
        formationPlayerDivision.set(slot.formation_id, divMap);
      }
      if (!divMap.has(discordId)) {
        divMap.set(discordId, resolvedDivKey);
      }
    }

    const teamKey = `${slot.division_index ?? 1}:${slot.team_index}`;
    let teamsMap = formationTeams.get(slot.formation_id);
    if (!teamsMap) {
      teamsMap = new Map<string, Set<string>>();
      formationTeams.set(slot.formation_id, teamsMap);
    }
    let teamMembers = teamsMap.get(teamKey);
    if (!teamMembers) {
      teamMembers = new Set<string>();
      teamsMap.set(teamKey, teamMembers);
    }
    teamMembers.add(discordId);
  }

  const matchesPlayedMap = new Map<string, number>();
  const partnerSetMap = new Map<string, Set<string>>();
  const partnerMatchCounts = new Map<string, Map<string, number>>();
  const pairAggregation = new Map<string, { matchesTogether: number; lastPlayedAt: string }>();
  const divisionHistory: Record<string, Record<string, number>> = {};

  for (const [formationId, players] of formationPlayers.entries()) {
    for (const discordId of players) {
      matchesPlayedMap.set(discordId, (matchesPlayedMap.get(discordId) ?? 0) + 1);
    }

    const divMap = formationPlayerDivision.get(formationId);
    if (divMap) {
      for (const [discordId, divKey] of divMap.entries()) {
        if (!divisionHistory[discordId]) {
          divisionHistory[discordId] = {};
        }
        divisionHistory[discordId][divKey] = (divisionHistory[discordId][divKey] ?? 0) + 1;
      }
    }

    const teamsMap = formationTeams.get(formationId);
    const formation = countableById.get(formationId);
    if (!teamsMap || !formation) continue;

    const playedAtIso = getFormationTimestampIso(formation);
    const pairsSeenInFormation = new Set<string>();

    for (const members of teamsMap.values()) {
      const sortedMembers = Array.from(members).sort();
      for (let i = 0; i < sortedMembers.length; i += 1) {
        for (let j = i + 1; j < sortedMembers.length; j += 1) {
          const playerA = sortedMembers[i];
          const playerB = sortedMembers[j];
          const pairKey = makePairKey(playerA, playerB);

          if (pairsSeenInFormation.has(pairKey)) continue;
          pairsSeenInFormation.add(pairKey);

          let setA = partnerSetMap.get(playerA);
          if (!setA) {
            setA = new Set<string>();
            partnerSetMap.set(playerA, setA);
          }
          setA.add(playerB);

          let setB = partnerSetMap.get(playerB);
          if (!setB) {
            setB = new Set<string>();
            partnerSetMap.set(playerB, setB);
          }
          setB.add(playerA);

          let mapA = partnerMatchCounts.get(playerA);
          if (!mapA) {
            mapA = new Map<string, number>();
            partnerMatchCounts.set(playerA, mapA);
          }
          mapA.set(playerB, (mapA.get(playerB) ?? 0) + 1);

          let mapB = partnerMatchCounts.get(playerB);
          if (!mapB) {
            mapB = new Map<string, number>();
            partnerMatchCounts.set(playerB, mapB);
          }
          mapB.set(playerA, (mapB.get(playerA) ?? 0) + 1);

          const existingPair = pairAggregation.get(pairKey);
          if (!existingPair) {
            pairAggregation.set(pairKey, {
              matchesTogether: 1,
              lastPlayedAt: playedAtIso,
            });
          } else {
            existingPair.matchesTogether += 1;
            if (playedAtIso > existingPair.lastPlayedAt) {
              existingPair.lastPlayedAt = playedAtIso;
            }
          }
        }
      }
    }
  }

  const byPlayer = new Map<string, PlayerHistoryStats>();
  const allPlayerIds = new Set<string>([...matchesPlayedMap.keys(), ...partnerSetMap.keys()]);

  for (const discordId of allPlayerIds) {
    const partners = partnerSetMap.get(discordId) ?? new Set<string>();
    const counts = partnerMatchCounts.get(discordId) ?? new Map<string, number>();
    const partnerMatches: Record<string, number> = {};

    let poolPartnerCount = 0;
    for (const partnerId of partners) {
      partnerMatches[partnerId] = counts.get(partnerId) ?? 0;
      if (candidatePoolDiscordIds && partnerId !== discordId && candidatePoolDiscordIds.has(partnerId)) {
        poolPartnerCount += 1;
      }
    }

    byPlayer.set(discordId, {
      discordId,
      matchesPlayed: matchesPlayedMap.get(discordId) ?? 0,
      uniquePartners: partners.size,
      poolPartnerPairs: poolPartnerCount,
      partnerMatches,
      divisionCounts: { ...(divisionHistory[discordId] ?? {}) },
    });
  }

  const allPairs: PoolPartnerPair[] = [];
  const poolPartnerPairs: PoolPartnerPair[] = [];

  const sortedPairKeys = Array.from(pairAggregation.keys()).sort();
  for (const pairKey of sortedPairKeys) {
    const agg = pairAggregation.get(pairKey);
    if (!agg) continue;
    const [playerA, playerB] = splitPairKey(pairKey);
    const pair: PoolPartnerPair = {
      playerA,
      playerB,
      matchesTogether: agg.matchesTogether,
      synergyScore: Number((agg.matchesTogether * 10).toFixed(2)),
      lastPlayedAt: agg.lastPlayedAt,
    };
    allPairs.push(pair);
    if (
      candidatePoolDiscordIds &&
      candidatePoolDiscordIds.has(playerA) &&
      candidatePoolDiscordIds.has(playerB)
    ) {
      poolPartnerPairs.push(pair);
    }
  }

  return {
    byPlayer,
    allPairs,
    poolPartnerPairs,
    countedFormationIds: countableFormations.map((f) => f.id),
    divisionHistory,
  };
}

function getTopDivisionFromCounts(
  counts: Record<string, number>
): { divisionKey: string; count: number } | null {
  let best: { divisionKey: string; count: number } | null = null;
  for (const [divisionKey, count] of Object.entries(counts)) {
    if (count <= 0) continue;
    if (
      !best ||
      count > best.count ||
      (count === best.count && divisionKey.localeCompare(best.divisionKey) < 0)
    ) {
      best = { divisionKey, count };
    }
  }
  return best;
}

/**
 * Xếp hạng và tách danh sách thành 60 suất chính (`mainRoster`) và Dự bị 61+ (`reserveRoster`)
 * dựa trên lịch sử trận hợp lệ (đã chốt VÀ đã gửi Discord thành công).
 * - Ưu tiên thành viên bang (`isGuest = false`) trước khách `[Scrim]` (`isGuest = true`).
 * - Tùy chọn `protectMinSupportRoles` (mặc định `true`): giữ tối thiểu suất Tố Vấn & Thiết Y trong nhóm chính.
 */
export function splitRosterByPriority<T extends RosterCandidate>(
  candidates: readonly T[],
  formations: readonly HistoricalFormationRecord[],
  slots: readonly HistoricalFormationSlot[],
  maxMainSlots: number = TEAM_RULES.DEFAULT_MAX_PARTICIPANTS,
  options?: SplitRosterPriorityOptions
): RosterPrioritySplitResult<T> {
  const poolIds = new Set<string>();
  for (const candidate of candidates) {
    const trimmedId = candidate.discordId.trim();
    if (trimmedId.length > 0 && !isManualTextDiscordId(trimmedId)) {
      poolIds.add(trimmedId);
    }
  }

  const history = computePlayerHistory(formations, slots, poolIds);

  const scored = candidates.map((candidate) => {
    const trimmedId = candidate.discordId.trim();
    const stats = history.byPlayer.get(trimmedId);
    const matchesPlayed = stats?.matchesPlayed ?? 0;
    const uniquePartners = stats?.uniquePartners ?? 0;
    const poolPartnerPairs = stats?.poolPartnerPairs ?? 0;
    const priorityScore = matchesPlayed * 10 + poolPartnerPairs * 3 + uniquePartners;
    const divisionCounts = { ...(history.divisionHistory[trimmedId] ?? {}) };

    return {
      candidate,
      isGuest: Boolean(candidate.isGuest),
      matchesPlayed,
      uniquePartners,
      poolPartnerPairs,
      priorityScore,
      signedAtMs: toTimestampMs(candidate.signedAt),
      divisionCounts,
      topDivision: getTopDivisionFromCounts(divisionCounts),
    };
  });

  scored.sort((a, b) => {
    if (a.isGuest !== b.isGuest) return a.isGuest ? 1 : -1;
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    if (b.matchesPlayed !== a.matchesPlayed) return b.matchesPlayed - a.matchesPlayed;
    if (b.poolPartnerPairs !== a.poolPartnerPairs) return b.poolPartnerPairs - a.poolPartnerPairs;
    if (b.uniquePartners !== a.uniquePartners) return b.uniquePartners - a.uniquePartners;
    if (a.signedAtMs !== b.signedAtMs) return a.signedAtMs - b.signedAtMs;
    return a.candidate.discordId.localeCompare(b.candidate.discordId);
  });

  const safeCap = Math.max(0, Math.floor(maxMainSlots));
  const mainItems = scored.slice(0, safeCap);
  const reserveItems = scored.slice(safeCap);
  const protectedIds = new Set<string>();

  const protectSupport = options?.protectMinSupportRoles !== false;
  if (protectSupport && reserveItems.length > 0 && mainItems.length > 0) {
    const minToVan =
      options?.minToVan ??
      Math.max(0, Math.floor(safeCap / TEAM_RULES.TEAM_SIZE) * TEAM_RULES.REQUIRED_TO_VAN_PER_TEAM);
    const minThietY =
      options?.minThietY ??
      Math.max(1, Math.min(5, Math.ceil(safeCap / 12)));

    const promoteSupportRole = (sect: "TO_VAN" | "THIET_Y", minRequired: number) => {
      let currentCount = mainItems.filter((item) => item.candidate.sectCode === sect).length;
      while (currentCount < minRequired) {
        const reserveIdx = reserveItems.findIndex((item) => item.candidate.sectCode === sect);
        if (reserveIdx === -1) break;

        // Tìm ứng viên không phải TV/TY ở cuối mainRoster để hoán đổi
        let demoteIdx = -1;
        for (let i = mainItems.length - 1; i >= 0; i -= 1) {
          const code = mainItems[i].candidate.sectCode;
          if (code !== "TO_VAN" && code !== "THIET_Y") {
            demoteIdx = i;
            break;
          }
        }
        if (demoteIdx === -1) break;

        const promoted = reserveItems.splice(reserveIdx, 1)[0];
        const demoted = mainItems.splice(demoteIdx, 1, promoted)[0];
        reserveItems.push(demoted);
        protectedIds.add(promoted.candidate.discordId.trim());
        currentCount += 1;
      }
    };

    promoteSupportRole("TO_VAN", minToVan);
    promoteSupportRole("THIET_Y", minThietY);
  }

  const mainRoster: RankedRosterEntry<T>[] = mainItems.map((item) => ({
    candidate: item.candidate,
    matchesPlayed: item.matchesPlayed,
    uniquePartners: item.uniquePartners,
    poolPartnerPairs: item.poolPartnerPairs,
    priorityScore: item.priorityScore,
    isMainRoster: true,
    isRoleProtected: protectedIds.has(item.candidate.discordId.trim()),
    divisionCounts: item.divisionCounts,
    topDivision: item.topDivision,
  }));

  const reserveRoster: RankedRosterEntry<T>[] = reserveItems.map((item) => ({
    candidate: item.candidate,
    matchesPlayed: item.matchesPlayed,
    uniquePartners: item.uniquePartners,
    poolPartnerPairs: item.poolPartnerPairs,
    priorityScore: item.priorityScore,
    isMainRoster: false,
    isRoleProtected: false,
    divisionCounts: item.divisionCounts,
    topDivision: item.topDivision,
  }));

  return {
    mainRoster,
    reserveRoster,
    poolPartnerPairs: history.poolPartnerPairs,
    countedFormationIds: history.countedFormationIds,
    divisionHistory: history.divisionHistory,
  };
}

/**
 * Tạo danh sách dòng `player_synergy` idempotent theo `guild_id`
 * chỉ từ các formation hợp lệ (`isCountableFormation`) và slot `team_index > 0`.
 */
export function buildGuildPlayerSynergyRows(
  guildId: string,
  formations: readonly HistoricalFormationRecord[],
  slots: readonly HistoricalFormationSlot[]
): PlayerSynergyRow[] {
  const guildFormations = filterCountableFormations(formations, guildId);
  const history = computePlayerHistory(guildFormations, slots);

  return history.allPairs.map((pair) => ({
    guild_id: guildId,
    player_a_discord_id: pair.playerA,
    player_b_discord_id: pair.playerB,
    matches_together: pair.matchesTogether,
    synergy_score: pair.synergyScore,
    last_played_at: pair.lastPlayedAt,
  }));
}

/**
 * Recompute idempotent bảng `player_synergy` cho một `guild_id` thông qua store trừu tượng.
 */
export async function recomputeGuildPlayerSynergyWithStore(
  guildId: string,
  store: GuildSynergyStore
): Promise<RecomputeSynergyResult> {
  const { formations, slots } = await store.loadCountableFormationData(guildId);
  const countableFormations = filterCountableFormations(formations, guildId);
  const rows = buildGuildPlayerSynergyRows(guildId, countableFormations, slots);

  await store.replaceGuildSynergyRows(guildId, rows);

  return {
    guildId,
    countedFormationCount: countableFormations.length,
    pairCount: rows.length,
    rows,
  };
}

function extractDivisionModeMap(layoutConfig: unknown): Map<number, DivisionMode> {
  const map = new Map<number, DivisionMode>();
  if (!Array.isArray(layoutConfig)) return map;
  for (let i = 0; i < layoutConfig.length; i += 1) {
    const item = layoutConfig[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const divIndex =
      typeof obj.divisionIndex === "number" && obj.divisionIndex >= 1
        ? obj.divisionIndex
        : i + 1;
    const divKey =
      typeof obj.divisionKey === "string" && obj.divisionKey.trim().length > 0
        ? obj.divisionKey.trim()
        : `DIV_${divIndex}`;
    const rawMode =
      obj.divisionMode === "TOWER" || obj.divisionMode === "COMBAT"
        ? obj.divisionMode
        : undefined;
    map.set(divIndex, getDivisionMode({ divisionKey: divKey, divisionMode: rawMode }));
  }
  return map;
}

function addSkillAgg(
  bucket: Map<SkillCode, { count: number; lastPlayedAt: string }>,
  skill: SkillCode,
  playedAtIso: string
) {
  const existing = bucket.get(skill);
  if (!existing) {
    bucket.set(skill, { count: 1, lastPlayedAt: playedAtIso });
  } else {
    existing.count += 1;
    if (playedAtIso > existing.lastPlayedAt) {
      existing.lastPlayedAt = playedAtIso;
    }
  }
}

function sortSkillBucket(
  bucket: Map<SkillCode, { count: number; lastPlayedAt: string }>
): SkillMemoryEntry[] {
  return Array.from(bucket.entries())
    .map(([skill, agg]) => ({
      skill,
      count: agg.count,
      lastPlayedAt: agg.lastPlayedAt,
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (b.lastPlayedAt !== a.lastPlayedAt) {
        return b.lastPlayedAt.localeCompare(a.lastPlayedAt);
      }
      return a.skill.localeCompare(b.skill);
    });
}

/**
 * Xây dựng trí nhớ cho Auto-Solver (Đoàn hay đi, Team hay đi, Đồng đội hay đi cùng,
 * và Tuyệt kĩ hay dùng theo Đoàn / Chế độ / Người cầm) **có lọc chặt theo môn phái hiện tại**:
 * - Chỉ học từ các formation hợp lệ (`isCountableFormation`).
 * - Nếu `slot.sect_code` khác môn phái hiện tại của người chơi (hoặc thiếu `sect_code`),
 *   bỏ qua hoàn toàn slot đó để khi đổi phái sẽ xếp và gợi ý tuyệt kĩ theo luật bình thường.
 */
export function computeSolverMemoryFromHistory(
  formations: readonly HistoricalFormationRecord[],
  slots: readonly HistoricalFormationSlot[],
  currentSectByDiscordId: ReadonlyMap<string, SectCode> | Record<string, SectCode>
): SolverMemoryResult {
  const getCurrentSect = (discordId: string): SectCode | null => {
    if (currentSectByDiscordId instanceof Map) {
      return currentSectByDiscordId.get(discordId) ?? null;
    }
    return (currentSectByDiscordId as Record<string, SectCode | undefined>)[discordId] ?? null;
  };

  const countableFormations = filterCountableFormations(formations);
  const countableById = new Map<string, HistoricalFormationRecord>();
  const layoutDivKeyByFormation = new Map<string, Map<number, string>>();
  const layoutDivModeByFormation = new Map<string, Map<number, DivisionMode>>();

  for (const formation of countableFormations) {
    countableById.set(formation.id, formation);
    layoutDivKeyByFormation.set(formation.id, extractDivisionKeyMap(formation.layout_config));
    layoutDivModeByFormation.set(formation.id, extractDivisionModeMap(formation.layout_config));
  }

  // Khử trùng theo (formation_id, discord_id)
  const seenInFormation = new Map<string, Set<string>>();
  // formation_id -> teamKey -> Set<discordId> (chỉ gồm người giữ nguyên phái hiện tại)
  const formationTeams = new Map<string, Map<string, Set<string>>>();

  const divisionHistory: Record<string, Record<string, number>> = {};
  const teamHistory: Record<string, Record<string, number>> = {};
  const pairMatches = new Map<string, number>();

  interface PlayerSkillAgg {
    byDivision: Map<string, Map<SkillCode, { count: number; lastPlayedAt: string }>>;
    byMode: Partial<Record<DivisionMode, Map<SkillCode, { count: number; lastPlayedAt: string }>>>;
    overall: Map<SkillCode, { count: number; lastPlayedAt: string }>;
  }
  const skillAggByPlayer = new Map<string, PlayerSkillAgg>();

  const ensureSkillAgg = (discordId: string): PlayerSkillAgg => {
    let agg = skillAggByPlayer.get(discordId);
    if (!agg) {
      agg = {
        byDivision: new Map(),
        byMode: {},
        overall: new Map(),
      };
      skillAggByPlayer.set(discordId, agg);
    }
    return agg;
  };

  for (const slot of slots) {
    const formation = countableById.get(slot.formation_id);
    if (!formation) continue;
    if (slot.team_index <= 0) continue;
    if (typeof slot.discord_id !== "string" || slot.discord_id.trim().length === 0) continue;

    const discordId = slot.discord_id.trim();
    if (isManualTextDiscordId(discordId)) continue;

    const currentSect = getCurrentSect(discordId);
    if (!currentSect) continue;
    // Bỏ qua hoàn toàn lịch sử nếu không rõ phái cũ hoặc người chơi đã đổi phái
    if (!slot.sect_code || slot.sect_code !== currentSect) continue;

    let seenPlayers = seenInFormation.get(slot.formation_id);
    if (!seenPlayers) {
      seenPlayers = new Set<string>();
      seenInFormation.set(slot.formation_id, seenPlayers);
    }
    if (seenPlayers.has(discordId)) continue;
    seenPlayers.add(discordId);

    const playedAtIso = getFormationTimestampIso(formation);
    const resolvedDivKey = resolveSlotDivisionKey(
      slot,
      layoutDivKeyByFormation.get(slot.formation_id)
    );
    const modeMap = layoutDivModeByFormation.get(slot.formation_id);
    const resolvedMode: DivisionMode =
      (typeof slot.division_index === "number" && modeMap?.get(slot.division_index)) ||
      (resolvedDivKey === "TRU" ? "TOWER" : "COMBAT");

    if (resolvedDivKey) {
      if (!divisionHistory[discordId]) {
        divisionHistory[discordId] = {};
      }
      divisionHistory[discordId][resolvedDivKey] =
        (divisionHistory[discordId][resolvedDivKey] ?? 0) + 1;

      const teamHistKey = `${resolvedDivKey}::${slot.team_index}`;
      if (!teamHistory[discordId]) {
        teamHistory[discordId] = {};
      }
      teamHistory[discordId][teamHistKey] =
        (teamHistory[discordId][teamHistKey] ?? 0) + 1;
    }

    const skillCode = normalizeSkillCode(slot.assigned_skill);
    if (skillCode) {
      const pAgg = ensureSkillAgg(discordId);
      addSkillAgg(pAgg.overall, skillCode, playedAtIso);

      let modeBucket = pAgg.byMode[resolvedMode];
      if (!modeBucket) {
        modeBucket = new Map();
        pAgg.byMode[resolvedMode] = modeBucket;
      }
      addSkillAgg(modeBucket, skillCode, playedAtIso);

      if (resolvedDivKey) {
        let divBucket = pAgg.byDivision.get(resolvedDivKey);
        if (!divBucket) {
          divBucket = new Map();
          pAgg.byDivision.set(resolvedDivKey, divBucket);
        }
        addSkillAgg(divBucket, skillCode, playedAtIso);
      }
    }

    const teamKey = `${slot.division_index ?? 1}:${slot.team_index}`;
    let teamsMap = formationTeams.get(slot.formation_id);
    if (!teamsMap) {
      teamsMap = new Map();
      formationTeams.set(slot.formation_id, teamsMap);
    }
    let members = teamsMap.get(teamKey);
    if (!members) {
      members = new Set();
      teamsMap.set(teamKey, members);
    }
    members.add(discordId);
  }

  for (const [, teamsMap] of formationTeams.entries()) {
    const pairsSeenInFormation = new Set<string>();
    for (const members of teamsMap.values()) {
      const sorted = Array.from(members).sort();
      for (let i = 0; i < sorted.length; i += 1) {
        for (let j = i + 1; j < sorted.length; j += 1) {
          const pk = makePairKey(sorted[i], sorted[j]);
          if (pairsSeenInFormation.has(pk)) continue;
          pairsSeenInFormation.add(pk);
          pairMatches.set(pk, (pairMatches.get(pk) ?? 0) + 1);
        }
      }
    }
  }

  const pairSynergy: Record<string, number> = {};
  for (const [pk, count] of pairMatches.entries()) {
    pairSynergy[pk] = Number((count * 10).toFixed(2));
  }

  const skillMemory: Record<string, PlayerSkillMemory> = {};
  for (const [discordId, pAgg] of skillAggByPlayer.entries()) {
    const byDivision: Record<string, SkillMemoryEntry[]> = {};
    for (const [divKey, bucket] of pAgg.byDivision.entries()) {
      byDivision[divKey] = sortSkillBucket(bucket);
    }
    const byMode: Partial<Record<DivisionMode, SkillMemoryEntry[]>> = {};
    if (pAgg.byMode.TOWER) {
      byMode.TOWER = sortSkillBucket(pAgg.byMode.TOWER);
    }
    if (pAgg.byMode.COMBAT) {
      byMode.COMBAT = sortSkillBucket(pAgg.byMode.COMBAT);
    }
    skillMemory[discordId] = {
      byDivision,
      byMode,
      overall: sortSkillBucket(pAgg.overall),
    };
  }

  return {
    divisionHistory,
    teamHistory,
    pairSynergy,
    skillMemory,
    countedFormationIds: countableFormations.map((f) => f.id),
  };
}
