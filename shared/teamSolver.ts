import {
  SECTS,
  SectCode,
  SkillCode,
  TEAM_RULES,
  ToVanSkillType,
  isTruongCaGroupSkill,
} from "./constants";
import {
  DPS_SECT_CODES,
  DivisionMode,
  DpsSectCode,
  FormationDivisionConfig,
  REQUIRED_TEAM_COUNT,
  SOLVER_PRIORITY_ORDER,
  getDivisionMode,
  isDpsSectCode,
} from "./divisionConfig";
import { PlayerSkillMemory, SkillMemoryEntry } from "./rosterPriority";
import { ScrimShortageResult, computeScrimShortage } from "./scrimRecruitment";

export interface SolverRosterPlayer {
  discordId: string;
  ingameName: string;
  sectCode: SectCode;
  isGuest?: boolean;
  preferredToVanSkill?: ToVanSkillType | null;
}

export interface SolverStaticGroup {
  id: string;
  groupName: string;
  preferredRole?: string | null;
  memberDiscordIds: string[];
}

export interface SolveFormationOptions {
  allowSameHuyenCoStaticInTower?: boolean;
  seed?: number;
}

export interface SolveFormationInput {
  layout: readonly FormationDivisionConfig[];
  roster: readonly SolverRosterPlayer[];
  staticGroups?: readonly SolverStaticGroup[];
  divisionHistory?: Record<string, Record<string, number>>;
  teamHistory?: Record<string, Record<string, number>>;
  pairSynergy?: Record<string, number>;
  skillMemory?: Record<string, PlayerSkillMemory>;
  preferredToVanSkill?: Record<string, ToVanSkillType | null | undefined>;
  options?: SolveFormationOptions;
}

export interface SolvedSlotOutput {
  divisionIndex: number;
  divisionKey: string;
  teamIndex: number;
  slotIndex: number;
  discordId: string;
  ingameName: string;
  sectCode: SectCode;
  isGuest: boolean;
  assignedSkill: string | null;
  isTeamLead: boolean;
  isTowerOverflow: boolean;
  isTowerFiller: boolean;
}

export interface SplitStaticNotice {
  groupId: string;
  groupName: string;
  sectCode: SectCode;
  memberNames: string[];
  reason: string;
}

export interface TaggedSlotDiagnostic {
  discordId: string;
  ingameName: string;
  sectCode: SectCode;
  divisionIndex: number;
  divisionName: string;
  teamIndex: number;
  teamName: string;
}

export interface TeamScoreSummary {
  divisionIndex: number;
  divisionKey: string;
  divisionMode: DivisionMode;
  teamIndex: number;
  teamName: string;
  filledCount: number;
  score: number;
}

export interface SolverDiagnostics {
  priorityOrder: readonly string[];
  scrimShortage: ScrimShortageResult;
  warnings: string[];
  supplyChecks: string[];
  splitStaticNotices: SplitStaticNotice[];
  overflowSlots: TaggedSlotDiagnostic[];
  towerFillerSlots: TaggedSlotDiagnostic[];
  teamScores: TeamScoreSummary[];
  emptySlotCount: number;
  rememberedSkillCount: number;
  elapsedMs: number;
}

export interface SolveFormationResult {
  slots: SolvedSlotOutput[];
  unassigned: SolverRosterPlayer[];
  reservePool: SolverRosterPlayer[];
  diagnostics: SolverDiagnostics;
}

interface ActiveTeamMeta {
  id: number; // 0..T-1
  divisionIndex: number;
  divisionKey: string;
  divisionName: string;
  divisionMode: DivisionMode;
  teamIndex: number; // 1-based
  teamName: string;
  divisionRef: FormationDivisionConfig;
  toVanSects: Array<SolverRosterPlayer | null>; // length 2
  thietYSects: SolverRosterPlayer[];
  dpsSlots: Array<DpsSectCode | null>; // length 4 - thietYSects.length
  dpsTags: Array<"NORMAL" | "OVERFLOW" | "FILLER">;
}

interface ActiveDivisionMeta {
  divisionIndex: number;
  divisionKey: string;
  divisionName: string;
  divisionMode: DivisionMode;
  config: FormationDivisionConfig;
  teamIds: number[];
}

interface DpsUnit {
  sectCode: DpsSectCode;
  isTowerOverflow: boolean;
  isTowerFiller: boolean;
}

function makePairKey(a: string, b: string): string {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface TeamSkillSuggestionMember {
  discordId: string;
  sectCode: SectCode;
  preferredToVanSkill?: ToVanSkillType | null;
}

const QUAN_THIEN_PRIORITY: readonly SectCode[] = [
  "HUYEN_CO",
  "THAN_TUONG",
  "CUU_LINH",
] as const;

const KIEM_PHA_PRIORITY: readonly SectCode[] = [
  "TOAI_MONG",
  "THAN_TUONG",
  "LONG_NGAM",
  "HUYEN_CO",
] as const;

function pickToVanPairSkillCodes(
  p1: TeamSkillSuggestionMember,
  p2: TeamSkillSuggestionMember,
  prefMap?: Record<string, ToVanSkillType | null | undefined>
): [SkillCode, SkillCode] {
  const pref1 = prefMap?.[p1.discordId] ?? p1.preferredToVanSkill ?? null;
  const pref2 = prefMap?.[p2.discordId] ?? p2.preferredToVanSkill ?? null;

  if (pref1 === "LUU_PHONG" && pref2 !== "LUU_PHONG") {
    return ["LUU_PHONG", "TRUONG_CA"];
  }
  if (pref1 === "TRUONG_CA_DIEP_VU" && pref2 !== "TRUONG_CA_DIEP_VU") {
    return ["TRUONG_CA", "LUU_PHONG"];
  }
  if (pref2 === "LUU_PHONG") {
    return ["TRUONG_CA", "LUU_PHONG"];
  }
  if (pref2 === "TRUONG_CA_DIEP_VU") {
    return ["LUU_PHONG", "TRUONG_CA"];
  }
  return ["LUU_PHONG", "TRUONG_CA"];
}

const TOWER_ONLY_SKILLS = new Set<SkillCode>([
  "QUAN_THIEN",
  "PHAP_THIEN",
  "QUAN_QUANG",
]);
const COMBAT_ONLY_SKILLS = new Set<SkillCode>(["KIEM_PHA", "CUU_THIEN"]);
const TO_VAN_SKILL_SET = new Set<SkillCode>(["LUU_PHONG", "TRUONG_CA", "DIEP_VU"]);

function isSkillCompatibleWithMode(skill: SkillCode, mode: DivisionMode): boolean {
  if (mode === "TOWER" && COMBAT_ONLY_SKILLS.has(skill)) return false;
  if (mode === "COMBAT" && TOWER_ONLY_SKILLS.has(skill)) return false;
  return true;
}

/**
 * Lấy danh sách tuyệt kĩ ghi nhớ (đã lọc đúng phái hiện tại ở `computeSolverMemoryFromHistory`)
 * theo thứ tự ưu tiên: đúng Đoàn (`byDivision`) -> đúng chế độ Trụ/Công (`byMode`) -> tổng thể (`overall`).
 */
export function getOrderedRememberedSkills(
  memory: PlayerSkillMemory | undefined,
  divisionMode: DivisionMode,
  divisionKey?: string
): SkillMemoryEntry[] {
  if (!memory) return [];
  const merged: SkillMemoryEntry[] = [];
  const seen = new Set<SkillCode>();

  const pushEntries = (list: readonly SkillMemoryEntry[] | undefined) => {
    if (!list) return;
    for (const entry of list) {
      if (seen.has(entry.skill)) continue;
      if (!isSkillCompatibleWithMode(entry.skill, divisionMode)) continue;
      seen.add(entry.skill);
      merged.push(entry);
    }
  };

  if (divisionKey) {
    pushEntries(memory.byDivision[divisionKey]);
  }
  pushEntries(memory.byMode[divisionMode]);
  pushEntries(memory.overall);
  return merged;
}

function compareSkillStrength(a: SkillMemoryEntry | null, b: SkillMemoryEntry | null): number {
  if (!a && !b) return 0;
  if (a && !b) return -1;
  if (!a && b) return 1;
  if (b!.count !== a!.count) return b!.count - a!.count;
  return b!.lastPlayedAt.localeCompare(a!.lastPlayedAt);
}

/**
 * Tự động gợi ý tuyệt kĩ (mỗi người tối đa 1 skill, không ghi đè lẫn nhau)
 * cho 1 team, ưu tiên giữ lại tuyệt kĩ quen dùng (nếu có `skillMemory` đúng phái hiện tại):
 * 1. TO_VAN: ưu tiên cặp 1 LUU_PHONG + 1 (TRUONG_CA | DIEP_VU) theo lịch sử/thói quen
 * 2. THIET_Y: ưu tiên người quen cầm THAI_CUC_DO, nếu chưa ai nhớ thì gán cho THIET_Y
 * 3. TOWER: 1 QUAN_THIEN (ưu tiên người nhớ > HUYEN_CO > THAN_TUONG > CUU_LINH),
 *    người còn lại giữ skill nhớ (nếu có) hoặc fallback HC -> PHAP_THIEN, LN -> QUAN_QUANG
 * 4. COMBAT: 1 KIEM_PHA (ưu tiên người nhớ > TOAI_MONG > THAN_TUONG > LONG_NGAM > HUYEN_CO),
 *    người còn lại giữ skill nhớ (nếu có) hoặc fallback CL -> CUU_THIEN
 */
export function suggestTeamSkills(
  members: readonly TeamSkillSuggestionMember[],
  divisionMode: DivisionMode,
  preferredToVanSkillMap?: Record<string, ToVanSkillType | null | undefined>,
  options?: {
    divisionKey?: string;
    skillMemory?: Record<string, PlayerSkillMemory>;
  }
): Map<string, SkillCode> {
  const assigned = new Map<string, SkillCode>();
  const skillMemory = options?.skillMemory;
  const divisionKey = options?.divisionKey;

  const rememberedByMember = new Map<string, SkillMemoryEntry[]>();
  for (const m of members) {
    rememberedByMember.set(
      m.discordId,
      getOrderedRememberedSkills(skillMemory?.[m.discordId], divisionMode, divisionKey)
    );
  }

  // 1. Tố Vấn
  const toVanMembers = members.filter((m) => m.sectCode === "TO_VAN");
  const getToVanRemembered = (m: TeamSkillSuggestionMember): SkillMemoryEntry | null => {
    const list = rememberedByMember.get(m.discordId) ?? [];
    return list.find((e) => TO_VAN_SKILL_SET.has(e.skill)) ?? null;
  };
  const getToVanFallbackSkill = (m: TeamSkillSuggestionMember): SkillCode | null => {
    const pref = preferredToVanSkillMap?.[m.discordId] ?? m.preferredToVanSkill ?? null;
    if (pref === "LUU_PHONG") return "LUU_PHONG";
    if (pref === "TRUONG_CA_DIEP_VU") return "TRUONG_CA";
    return null;
  };

  if (toVanMembers.length >= 2) {
    const m0 = toVanMembers[0];
    const m1 = toVanMembers[1];
    const rem0 = getToVanRemembered(m0);
    const rem1 = getToVanRemembered(m1);

    const s0Cand = rem0?.skill ?? getToVanFallbackSkill(m0);
    const s1Cand = rem1?.skill ?? getToVanFallbackSkill(m1);

    const is0Lp = s0Cand === "LUU_PHONG";
    const is0Tc = isTruongCaGroupSkill(s0Cand);
    const is1Lp = s1Cand === "LUU_PHONG";
    const is1Tc = isTruongCaGroupSkill(s1Cand);

    if (is0Lp && is1Tc) {
      assigned.set(m0.discordId, s0Cand!);
      assigned.set(m1.discordId, s1Cand!);
    } else if (is0Tc && is1Lp) {
      assigned.set(m0.discordId, s0Cand!);
      assigned.set(m1.discordId, s1Cand!);
    } else if (is0Lp && is1Lp) {
      if (compareSkillStrength(rem0, rem1) <= 0) {
        assigned.set(m0.discordId, "LUU_PHONG");
        assigned.set(m1.discordId, "TRUONG_CA");
      } else {
        assigned.set(m1.discordId, "LUU_PHONG");
        assigned.set(m0.discordId, "TRUONG_CA");
      }
    } else if (is0Tc && is1Tc) {
      if (compareSkillStrength(rem0, rem1) <= 0) {
        assigned.set(m0.discordId, s0Cand!);
        assigned.set(m1.discordId, "LUU_PHONG");
      } else {
        assigned.set(m1.discordId, s1Cand!);
        assigned.set(m0.discordId, "LUU_PHONG");
      }
    } else if (is0Lp) {
      assigned.set(m0.discordId, "LUU_PHONG");
      assigned.set(m1.discordId, "TRUONG_CA");
    } else if (is0Tc) {
      assigned.set(m0.discordId, s0Cand!);
      assigned.set(m1.discordId, "LUU_PHONG");
    } else if (is1Lp) {
      assigned.set(m0.discordId, "TRUONG_CA");
      assigned.set(m1.discordId, "LUU_PHONG");
    } else if (is1Tc) {
      assigned.set(m0.discordId, "LUU_PHONG");
      assigned.set(m1.discordId, s1Cand!);
    } else {
      const [s1, s2] = pickToVanPairSkillCodes(m0, m1, preferredToVanSkillMap);
      assigned.set(m0.discordId, s1);
      assigned.set(m1.discordId, s2);
    }
  } else if (toVanMembers.length === 1) {
    const tv = toVanMembers[0];
    const rem = getToVanRemembered(tv);
    assigned.set(tv.discordId, rem?.skill ?? getToVanFallbackSkill(tv) ?? "LUU_PHONG");
  }

  // 2. Thiết Y -> Thái Cực Đồ (ưu tiên người nhớ THAI_CUC_DO nếu có)
  const thietYMembers = members.filter(
    (m) => m.sectCode === "THIET_Y" && !assigned.has(m.discordId)
  );
  if (thietYMembers.length > 0) {
    let thaiCucAssigned = false;
    const tyWhoRemembered = thietYMembers.find((m) =>
      (rememberedByMember.get(m.discordId) ?? []).some((e) => e.skill === "THAI_CUC_DO")
    );
    if (tyWhoRemembered) {
      assigned.set(tyWhoRemembered.discordId, "THAI_CUC_DO");
      thaiCucAssigned = true;
    } else {
      const otherWhoRemembered = members.find(
        (m) =>
          !assigned.has(m.discordId) &&
          (rememberedByMember.get(m.discordId) ?? [])[0]?.skill === "THAI_CUC_DO"
      );
      if (otherWhoRemembered) {
        assigned.set(otherWhoRemembered.discordId, "THAI_CUC_DO");
        thaiCucAssigned = true;
      }
    }

    if (!thaiCucAssigned) {
      assigned.set(thietYMembers[0].discordId, "THAI_CUC_DO");
    }

    for (const ty of thietYMembers) {
      if (assigned.has(ty.discordId)) continue;
      const topRem = (rememberedByMember.get(ty.discordId) ?? []).find(
        (e) => e.skill !== "QUAN_THIEN" && e.skill !== "KIEM_PHA"
      );
      assigned.set(ty.discordId, topRem ? topRem.skill : "THAI_CUC_DO");
    }
  }

  // 3. Phân nhánh theo chế độ Đoàn (TOWER / COMBAT)
  const assignUniqueTeamSkill = (
    requiredSkill: "QUAN_THIEN" | "KIEM_PHA",
    prioritySects: readonly SectCode[]
  ) => {
    const rememberedCandidates = members
      .filter((m) => !assigned.has(m.discordId))
      .map((m) => {
        const entry = (rememberedByMember.get(m.discordId) ?? []).find(
          (e) => e.skill === requiredSkill
        );
        return entry ? { member: m, entry } : null;
      })
      .filter((x): x is { member: TeamSkillSuggestionMember; entry: SkillMemoryEntry } => x !== null)
      .sort((a, b) => compareSkillStrength(a.entry, b.entry));

    if (rememberedCandidates.length > 0) {
      assigned.set(rememberedCandidates[0].member.discordId, requiredSkill);
      return;
    }

    // Fallback theo thứ tự phái, ưu tiên người CHƯA có skill ghi nhớ riêng trước
    for (const sect of prioritySects) {
      const candidates = members.filter(
        (m) => m.sectCode === sect && !assigned.has(m.discordId)
      );
      if (candidates.length === 0) continue;
      const withoutRemembered = candidates.find(
        (m) => (rememberedByMember.get(m.discordId) ?? []).length === 0
      );
      assigned.set((withoutRemembered ?? candidates[0]).discordId, requiredSkill);
      return;
    }
  };

  if (divisionMode === "TOWER") {
    assignUniqueTeamSkill("QUAN_THIEN", QUAN_THIEN_PRIORITY);

    // Gán skill ghi nhớ (tránh trùng QUAN_THIEN) cho các thành viên còn lại
    for (const m of members) {
      if (assigned.has(m.discordId)) continue;
      const remembered = (rememberedByMember.get(m.discordId) ?? []).find(
        (e) => e.skill !== "QUAN_THIEN"
      );
      if (remembered) {
        assigned.set(m.discordId, remembered.skill);
      } else if (m.sectCode === "HUYEN_CO") {
        assigned.set(m.discordId, "PHAP_THIEN");
      } else if (m.sectCode === "LONG_NGAM") {
        assigned.set(m.discordId, "QUAN_QUANG");
      } else if (m.sectCode === "HUYET_HA") {
        assigned.set(m.discordId, "TUYET_KI_PHAI");
      }
    }
  } else {
    assignUniqueTeamSkill("KIEM_PHA", KIEM_PHA_PRIORITY);

    // Gán skill ghi nhớ (tránh trùng KIEM_PHA) cho các thành viên còn lại
    for (const m of members) {
      if (assigned.has(m.discordId)) continue;
      const remembered = (rememberedByMember.get(m.discordId) ?? []).find(
        (e) => e.skill !== "KIEM_PHA"
      );
      if (remembered) {
        assigned.set(m.discordId, remembered.skill);
      } else if (m.sectCode === "CUU_LINH") {
        assigned.set(m.discordId, "CUU_THIEN");
      } else if (m.sectCode === "HUYET_HA") {
        assigned.set(m.discordId, "TUYET_KI_PHAI");
      }
    }
  }

  return assigned;
}

/**
 * Tự động gợi ý lại tuyệt kĩ cho toàn bộ các team đang có người trong đội hình.
 */
export function suggestFormationSkills<
  T extends {
    divisionIndex: number;
    teamIndex: number;
    discordId: string;
    sectCode: SectCode;
    assignedSkill?: string | null;
  },
>(
  layout: readonly FormationDivisionConfig[],
  slots: readonly T[],
  preferredToVanSkillMap?: Record<string, ToVanSkillType | null | undefined>,
  skillMemory?: Record<string, PlayerSkillMemory>
): Array<T & { assignedSkill: SkillCode | null }> {
  const divInfoByIndex = new Map<number, { mode: DivisionMode; key: string }>();
  for (const div of layout) {
    divInfoByIndex.set(div.divisionIndex, {
      mode: getDivisionMode(div),
      key: div.divisionKey,
    });
  }

  const byTeam = new Map<string, T[]>();
  for (const s of slots) {
    const key = `${s.divisionIndex}:${s.teamIndex}`;
    const arr = byTeam.get(key) ?? [];
    arr.push(s);
    byTeam.set(key, arr);
  }

  const skillBySlotKey = new Map<string, SkillCode>();
  for (const [teamKey, teamSlots] of byTeam.entries()) {
    const divIdx = teamSlots[0].divisionIndex;
    const divInfo = divInfoByIndex.get(divIdx) ?? { mode: "COMBAT" as DivisionMode, key: "" };
    const suggested = suggestTeamSkills(
      teamSlots.map((s) => ({
        discordId: s.discordId,
        sectCode: s.sectCode,
        preferredToVanSkill: preferredToVanSkillMap?.[s.discordId] ?? null,
      })),
      divInfo.mode,
      preferredToVanSkillMap,
      { divisionKey: divInfo.key, skillMemory }
    );
    for (const [discordId, skill] of suggested.entries()) {
      skillBySlotKey.set(`${teamKey}:${discordId}`, skill);
    }
  }

  return slots.map((s) => ({
    ...s,
    assignedSkill:
      skillBySlotKey.get(`${s.divisionIndex}:${s.teamIndex}:${s.discordId}`) ?? null,
  }));
}

/**
 * Thuật toán Auto-Solver 4 bước thuần TypeScript:
 * - Bước 0: Tiền xử lý STATIC_GROUP (tách cứng cặp trùng phái DPS, giữ cặp khác phái làm softStaticPairs)
 * - Bước 1: Phân bổ TO_VAN, THIET_Y và khung TOWER trước; tách HC/LN dư sang COMBAT
 * - Bước 2: Multi-start Simulated Annealing + Hill-climb giải khung môn phái COMBAT
 * - Bước 3: Ghép người thật vào khung môn phái theo đúng thứ tự ưu tiên:
 *           DIVISION_HISTORY > STATIC_GROUP > PAIR_SYNERGY, kèm tự gán skill Tố Vấn.
 */
export function solveFormation(input: SolveFormationInput): SolveFormationResult {
  const startedAt =
    typeof performance !== "undefined" ? performance.now() : Date.now();

  const activeDivisionsLayout = input.layout.filter((d) => d.teams.length > 0);
  const maxCapacity = Math.min(
    REQUIRED_TEAM_COUNT * TEAM_RULES.TEAM_SIZE,
    activeDivisionsLayout.reduce((sum, d) => sum + d.teams.length, 0) * TEAM_RULES.TEAM_SIZE
  );

  const mainCandidates = input.roster.slice(0, maxCapacity);
  const reservePool = input.roster.slice(maxCapacity);
  const scrimShortage = computeScrimShortage(input.layout, mainCandidates);

  const warnings: string[] = [];
  const supplyChecks: string[] = [];
  const splitStaticNotices: SplitStaticNotice[] = [];
  const overflowSlots: TaggedSlotDiagnostic[] = [];
  const towerFillerSlots: TaggedSlotDiagnostic[] = [];

  if (scrimShortage.isTeamCountShort) {
    warnings.push(
      `Bố cục hiện chỉ có ${scrimShortage.totalTeams}/${REQUIRED_TEAM_COUNT} team — khuyến nghị dùng đủ 10 team (60 người).`
    );
  }
  if (mainCandidates.length < REQUIRED_TEAM_COUNT * TEAM_RULES.TEAM_SIZE) {
    warnings.push(
      `Đang có ${mainCandidates.length}/${REQUIRED_TEAM_COUNT * TEAM_RULES.TEAM_SIZE} người — các ô thiếu sẽ giữ [Trống — Cần tuyển].`
    );
  }

  // Xây cấu trúc team & đoàn đang hoạt động
  const teams: ActiveTeamMeta[] = [];
  const divisions: ActiveDivisionMeta[] = [];
  for (const div of activeDivisionsLayout) {
    const mode = getDivisionMode(div);
    const teamIds: number[] = [];
    for (const t of div.teams) {
      const id = teams.length;
      teamIds.push(id);
      teams.push({
        id,
        divisionIndex: div.divisionIndex,
        divisionKey: div.divisionKey,
        divisionName: div.name,
        divisionMode: mode,
        teamIndex: t.teamIndex,
        teamName: t.name,
        divisionRef: div,
        toVanSects: [null, null],
        thietYSects: [],
        dpsSlots: [],
        dpsTags: [],
      });
    }
    divisions.push({
      divisionIndex: div.divisionIndex,
      divisionKey: div.divisionKey,
      divisionName: div.name,
      divisionMode: mode,
      config: div,
      teamIds,
    });
  }

  const teamCount = teams.length;
  if (teamCount === 0) {
    return {
      slots: [],
      unassigned: [...mainCandidates],
      reservePool,
      diagnostics: {
        priorityOrder: SOLVER_PRIORITY_ORDER,
        scrimShortage,
        warnings: ["Không có team nào đang hoạt động để xếp đội hình."],
        supplyChecks,
        splitStaticNotices,
        overflowSlots,
        towerFillerSlots,
        teamScores: [],
        emptySlotCount: 0,
        rememberedSkillCount: 0,
        elapsedMs: 0,
      },
    };
  }

  const playerById = new Map<string, SolverRosterPlayer>();
  for (const p of mainCandidates) {
    playerById.set(p.discordId, p);
  }

  // ============================================================================
  // BƯỚC 0: Tiền xử lý STATIC_GROUP (tách cứng trùng phái DPS)
  // ============================================================================
  const forbiddenStaticPairs = new Set<string>();
  const softStaticPairs = new Set<string>();
  const hasTowerDivision = divisions.some((d) => d.divisionMode === "TOWER");
  const allowSameHcInTower = Boolean(input.options?.allowSameHuyenCoStaticInTower) && hasTowerDivision;

  for (const group of input.staticGroups ?? []) {
    const membersInRoster = group.memberDiscordIds
      .map((id) => playerById.get(id))
      .filter((p): p is SolverRosterPlayer => Boolean(p));

    if (membersInRoster.length < 2) continue;

    // Nhóm theo sectCode để phát hiện trùng phái DPS
    const bySect = new Map<SectCode, SolverRosterPlayer[]>();
    for (const m of membersInRoster) {
      const list = bySect.get(m.sectCode) ?? [];
      list.push(m);
      bySect.set(m.sectCode, list);
    }

    const forbiddenWithinGroup = new Set<string>();
    for (const [sectCode, list] of bySect.entries()) {
      if (list.length < 2) continue;
      if (!isDpsSectCode(sectCode)) continue;
      if (sectCode === "HUYEN_CO" && allowSameHcInTower) continue;

      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          const pk = makePairKey(list[i].discordId, list[j].discordId);
          forbiddenStaticPairs.add(pk);
          forbiddenWithinGroup.add(pk);
        }
      }

      splitStaticNotices.push({
        groupId: group.id,
        groupName: group.groupName,
        sectCode,
        memberNames: list.map((m) => m.ingameName),
        reason: `Nhóm cố định "${group.groupName}" có ${list.length} ${SECTS[sectCode].name} trùng phái DPS — tách cứng sang các team khác nhau.`,
      });
    }

    for (let i = 0; i < membersInRoster.length; i += 1) {
      for (let j = i + 1; j < membersInRoster.length; j += 1) {
        const pk = makePairKey(
          membersInRoster[i].discordId,
          membersInRoster[j].discordId
        );
        if (!forbiddenWithinGroup.has(pk)) {
          softStaticPairs.add(pk);
        }
      }
    }
  }

  // ============================================================================
  // BƯỚC 1: Phân bổ TO_VAN, THIET_Y và TOWER trước
  // ============================================================================
  const toVanPool = mainCandidates.filter((p) => p.sectCode === "TO_VAN");
  const thietYPool = mainCandidates.filter((p) => p.sectCode === "THIET_Y");
  const dpsPlayers = mainCandidates.filter((p) => isDpsSectCode(p.sectCode));

  // Kiểm tra cung cầu cơ bản
  const reqToVan = teamCount * TEAM_RULES.REQUIRED_TO_VAN_PER_TEAM;
  if (toVanPool.length < reqToVan) {
    supplyChecks.push(
      `Thiếu Tố Vấn: có ${toVanPool.length}/${reqToVan} — ưu tiên rải đều mỗi team tối thiểu 1 Tố Vấn trước.`
    );
  }
  const reqThietY = divisions.length;
  if (thietYPool.length < reqThietY) {
    supplyChecks.push(
      `Thiếu Thiết Y: có ${thietYPool.length}/${reqThietY} Đoàn — ưu tiên cấp Thiết Y cho Đoàn Trụ và các Đoàn Đánh trước.`
    );
  }

  // 1a. Rải TO_VAN (vòng 1: mỗi team 1 TV trước, vòng 2: mỗi team 2 TV)
  const unassignedList: SolverRosterPlayer[] = [];
  let tvCursor = 0;
  for (let round = 0; round < 2; round += 1) {
    for (let t = 0; t < teamCount && tvCursor < toVanPool.length; t += 1) {
      teams[t].toVanSects[round] = toVanPool[tvCursor];
      tvCursor += 1;
    }
  }
  while (tvCursor < toVanPool.length) {
    unassignedList.push(toVanPool[tvCursor]);
    tvCursor += 1;
  }

  // 1b. Rải THIET_Y: 1 TY cho cụm TOWER trước, rồi tối thiểu 1 TY mỗi đoàn COMBAT, dư rải thêm
  const towerDivisions = divisions.filter((d) => d.divisionMode === "TOWER");
  const combatDivisions = divisions.filter((d) => d.divisionMode === "COMBAT");
  let tyCursor = 0;

  if (towerDivisions.length > 0 && tyCursor < thietYPool.length) {
    const firstTowerTeamId = towerDivisions[0].teamIds[0];
    if (firstTowerTeamId !== undefined) {
      teams[firstTowerTeamId].thietYSects.push(thietYPool[tyCursor]);
      tyCursor += 1;
    }
  }

  for (const cDiv of combatDivisions) {
    if (tyCursor >= thietYPool.length) break;
    const firstTeamId = cDiv.teamIds[0];
    if (firstTeamId !== undefined) {
      teams[firstTeamId].thietYSects.push(thietYPool[tyCursor]);
      tyCursor += 1;
    }
  }

  // Phần Thiết Y dư: ưu tiên team COMBAT chưa có TY (trừ team đã có 4 DPS nếu có thể)
  let tyPass = 0;
  while (tyCursor < thietYPool.length && tyPass < 4) {
    let placedAny = false;
    for (const cDiv of combatDivisions) {
      for (const tid of cDiv.teamIds) {
        if (tyCursor >= thietYPool.length) break;
        if (teams[tid].thietYSects.length === tyPass) {
          teams[tid].thietYSects.push(thietYPool[tyCursor]);
          tyCursor += 1;
          placedAny = true;
        }
      }
    }
    if (!placedAny) {
      for (const tDiv of towerDivisions) {
        for (const tid of tDiv.teamIds) {
          if (tyCursor >= thietYPool.length) break;
          if (teams[tid].thietYSects.length === tyPass) {
            teams[tid].thietYSects.push(thietYPool[tyCursor]);
            tyCursor += 1;
            placedAny = true;
          }
        }
      }
    }
    if (!placedAny) break;
    tyPass += 1;
  }
  while (tyCursor < thietYPool.length) {
    unassignedList.push(thietYPool[tyCursor]);
    tyCursor += 1;
  }

  // Khởi tạo sức chứa khung DPS cho từng team = 4 - số TY (luôn giữ 2 ô cho TV)
  for (const team of teams) {
    const dpsCap = Math.max(0, TEAM_RULES.TEAM_SIZE - 2 - team.thietYSects.length);
    team.dpsSlots = new Array<DpsSectCode | null>(dpsCap).fill(null);
    team.dpsTags = new Array<"NORMAL" | "OVERFLOW" | "FILLER">(dpsCap).fill("NORMAL");
  }

  // 1c. Lấp khung TOWER trước
  const towerTeamIds = teams
    .filter((t) => t.divisionMode === "TOWER")
    .map((t) => t.id);
  const combatTeamIds = teams
    .filter((t) => t.divisionMode === "COMBAT")
    .map((t) => t.id);

  const dpsCountBySect: Record<DpsSectCode, number> = {
    CUU_LINH: 0,
    THAN_TUONG: 0,
    HUYET_HA: 0,
    TOAI_MONG: 0,
    LONG_NGAM: 0,
    HUYEN_CO: 0,
  };
  for (const p of dpsPlayers) {
    if (isDpsSectCode(p.sectCode)) {
      dpsCountBySect[p.sectCode] += 1;
    }
  }

  const combatDpsCap = combatTeamIds.reduce(
    (sum, tid) => sum + teams[tid].dpsSlots.length,
    0
  );
  const towerDpsCap = towerTeamIds.reduce(
    (sum, tid) => sum + teams[tid].dpsSlots.length,
    0
  );

  // Chia đều HUYEN_CO vào TOWER
  let remainingHc = dpsCountBySect.HUYEN_CO;
  let remainingLn = dpsCountBySect.LONG_NGAM;
  let remainingTt = dpsCountBySect.THAN_TUONG;
  let remainingCl = dpsCountBySect.CUU_LINH;

  const pushDpsToTeam = (
    teamId: number,
    sect: DpsSectCode,
    tag: "NORMAL" | "OVERFLOW" | "FILLER"
  ): boolean => {
    const team = teams[teamId];
    const emptyIdx = team.dpsSlots.findIndex((x) => x === null);
    if (emptyIdx === -1) return false;
    team.dpsSlots[emptyIdx] = sect;
    team.dpsTags[emptyIdx] = tag;
    return true;
  };

  // Chia đều Huyền Cơ cho các team Trụ (ưu tiên team còn nhiều ô trống nhất để chừa chỗ cho Long Ngâm)
  if (towerTeamIds.length > 0) {
    let added = true;
    while (remainingHc > 0 && added) {
      added = false;
      const sortedByFree = [...towerTeamIds].sort(
        (a, b) =>
          teams[b].dpsSlots.filter((x) => x === null).length -
          teams[a].dpsSlots.filter((x) => x === null).length
      );
      if (sortedByFree.length > 0 && pushDpsToTeam(sortedByFree[0], "HUYEN_CO", "NORMAL")) {
        remainingHc -= 1;
        added = true;
      }
    }

    // Long Ngâm tối đa 1 / team Trụ
    for (const tid of towerTeamIds) {
      if (remainingLn <= 0) break;
      const hasLn = teams[tid].dpsSlots.includes("LONG_NGAM");
      if (!hasLn && pushDpsToTeam(tid, "LONG_NGAM", "NORMAL")) {
        remainingLn -= 1;
      }
    }

    // Bù TOWER bằng THAN_TUONG rồi CUU_LINH CHỈ khi tổng DPS còn lại dư so với sức chứa COMBAT
    const nonTowerDpsCount =
      dpsCountBySect.CUU_LINH +
      dpsCountBySect.THAN_TUONG +
      dpsCountBySect.HUYET_HA +
      dpsCountBySect.TOAI_MONG +
      remainingHc +
      remainingLn;
    let surplusForTower = Math.max(0, nonTowerDpsCount - combatDpsCap);

    // Ưu tiên Thần Tương bù Trụ trước
    while (surplusForTower > 0 && remainingTt > 0) {
      let filled = false;
      // Chọn team Trụ còn nhiều ô trống nhất
      const sortedTower = [...towerTeamIds].sort(
        (a, b) =>
          teams[b].dpsSlots.filter((x) => x === null).length -
          teams[a].dpsSlots.filter((x) => x === null).length
      );
      for (const tid of sortedTower) {
        if (surplusForTower <= 0 || remainingTt <= 0) break;
        if (pushDpsToTeam(tid, "THAN_TUONG", "FILLER")) {
          remainingTt -= 1;
          surplusForTower -= 1;
          filled = true;
        }
      }
      if (!filled) break;
    }

    // Sau đó mới đến Cửu Linh bù Trụ (chỉ khi vẫn dư so với COMBAT)
    while (surplusForTower > 0 && remainingCl > 0) {
      let filled = false;
      const sortedTower = [...towerTeamIds].sort(
        (a, b) =>
          teams[b].dpsSlots.filter((x) => x === null).length -
          teams[a].dpsSlots.filter((x) => x === null).length
      );
      for (const tid of sortedTower) {
        if (surplusForTower <= 0 || remainingCl <= 0) break;
        if (pushDpsToTeam(tid, "CUU_LINH", "FILLER")) {
          remainingCl -= 1;
          surplusForTower -= 1;
          filled = true;
        }
      }
      if (!filled) break;
    }
  }

  if (remainingHc > 0 || remainingLn > 0) {
    supplyChecks.push(
      `Dư từ Đoàn Trụ chuyển sang Đánh: ${remainingHc} Huyền Cơ, ${remainingLn} Long Ngâm.`
    );
  }
  if (towerDpsCap > 0) {
    const filledTower = towerTeamIds.reduce(
      (sum, tid) => sum + teams[tid].dpsSlots.filter((x) => x !== null).length,
      0
    );
    if (filledTower < towerDpsCap) {
      supplyChecks.push(
        `Đoàn Trụ đã xếp ${filledTower}/${towerDpsCap} DPS (giữ ưu tiên lấp đủ khung Đánh trước khi bù Trụ).`
      );
    }
  }

  // ============================================================================
  // BƯỚC 2: Giải khung môn phái cho COMBAT (Multi-start Simulated Annealing)
  // ============================================================================
  const combatUnits: Array<DpsUnit | null> = [];
  const pushUnits = (sect: DpsSectCode, count: number, isOverflow: boolean) => {
    for (let i = 0; i < count; i += 1) {
      combatUnits.push({ sectCode: sect, isTowerOverflow: isOverflow, isTowerFiller: false });
    }
  };

  pushUnits("CUU_LINH", remainingCl, false);
  pushUnits("HUYET_HA", dpsCountBySect.HUYET_HA, false);
  pushUnits("THAN_TUONG", remainingTt, false);
  pushUnits("TOAI_MONG", dpsCountBySect.TOAI_MONG, false);
  pushUnits("LONG_NGAM", remainingLn, true);
  pushUnits("HUYEN_CO", remainingHc, true);

  // Cắt nếu tổng DPS vượt quá combatDpsCap (trường hợp hiếm dư DPS thiếu TV/TY)
  const overflowExtraUnits = combatUnits.splice(combatDpsCap);
  while (combatUnits.length < combatDpsCap) {
    combatUnits.push(null);
  }

  interface CombatTeamSlice {
    teamId: number;
    divisionIndex: number;
    divisionRef: FormationDivisionConfig;
    start: number;
    length: number;
  }

  const combatSlices: CombatTeamSlice[] = [];
  let flatOffset = 0;
  for (const tid of combatTeamIds) {
    const len = teams[tid].dpsSlots.length;
    combatSlices.push({
      teamId: tid,
      divisionIndex: teams[tid].divisionIndex,
      divisionRef: teams[tid].divisionRef,
      start: flatOffset,
      length: len,
    });
    flatOffset += len;
  }

  const slicesByDiv = new Map<number, CombatTeamSlice[]>();
  for (const sl of combatSlices) {
    const arr = slicesByDiv.get(sl.divisionIndex) ?? [];
    arr.push(sl);
    slicesByDiv.set(sl.divisionIndex, arr);
  }

  const totalToaiMongForCombat = dpsCountBySect.TOAI_MONG;

  const evaluateCombatArrangement = (arr: ReadonlyArray<DpsUnit | null>): number => {
    let score = 0;
    let divsWithTm = 0;
    let divsWithOverflowAssassinWhenNoTm = 0;

    for (const [, divSlices] of slicesByDiv.entries()) {
      const divConfig = divSlices[0].divisionRef;
      let divCl = 0;
      let divTm = 0;
      let divOverflowAssassin = 0;
      const divCounts: Record<DpsSectCode, number> = {
        CUU_LINH: 0,
        THAN_TUONG: 0,
        HUYET_HA: 0,
        TOAI_MONG: 0,
        LONG_NGAM: 0,
        HUYEN_CO: 0,
      };

      for (const sl of divSlices) {
        const teamCounts: Record<DpsSectCode, number> = {
          CUU_LINH: 0,
          THAN_TUONG: 0,
          HUYET_HA: 0,
          TOAI_MONG: 0,
          LONG_NGAM: 0,
          HUYEN_CO: 0,
        };
        let overflowUsedInTeam = 0;

        for (let i = 0; i < sl.length; i += 1) {
          const u = arr[sl.start + i];
          if (!u) continue;
          teamCounts[u.sectCode] += 1;
          divCounts[u.sectCode] += 1;
          if (u.isTowerOverflow && (u.sectCode === "LONG_NGAM" || u.sectCode === "HUYEN_CO")) {
            overflowUsedInTeam += 1;
          }
        }

        divCl += teamCounts.CUU_LINH;
        divTm += teamCounts.TOAI_MONG;
        divOverflowAssassin += teamCounts.LONG_NGAM + teamCounts.HUYEN_CO;

        // Trùng bất kỳ phái DPS nào trong 1 team COMBAT
        for (const sect of DPS_SECT_CODES) {
          const k = teamCounts[sect];
          if (k >= 2) {
            score -= 1000 * (k - 1) * (k - 1);
            if (sect === "TOAI_MONG" || sect === "LONG_NGAM") {
              score -= 500 * (k - 1);
            }
          }
        }

        // Team thiếu Cửu Linh (4 DPS phạt -400, 3 DPS phạt -280)
        if (teamCounts.CUU_LINH === 0) {
          score -= sl.length >= 4 ? 400 : 280;
        }

        // Team thiếu Huyết Hà
        if (teamCounts.HUYET_HA === 0) {
          score -= 250;
        }

        // Phạt nhẹ nếu dùng LN/HC dư trong cùng team với TM hoặc dùng LN/HC dư khi chưa ưu tiên TM
        if (overflowUsedInTeam > 0 && teamCounts.TOAI_MONG > 0) {
          score -= 40 * overflowUsedInTeam;
        }

        // Luật tùy chỉnh PER_TEAM
        for (const rule of divConfig.requiredDps) {
          if (rule.scope !== "PER_TEAM") continue;
          if (teamCounts[rule.sectCode] < rule.count) {
            score -= 300 * (rule.count - teamCounts[rule.sectCode]);
          }
        }
        for (const rule of divConfig.preferredDps) {
          if (rule.scope !== "PER_TEAM") continue;
          if (teamCounts[rule.sectCode] < rule.count) {
            score -= 80 * (rule.count - teamCounts[rule.sectCode]);
          }
        }
      }

      // Đoàn COMBAT có 0 Cửu Linh
      if (divCl === 0) {
        score -= 800;
      }

      // Đoàn COMBAT chưa có Sát thủ nào (TM / LN / HC)
      if (divTm + divOverflowAssassin === 0) {
        score -= 500;
      } else if (divTm > 0) {
        divsWithTm += 1;
      } else if (divOverflowAssassin > 0) {
        divsWithOverflowAssassinWhenNoTm += 1;
      }

      // Luật tùy chỉnh PER_DIVISION
      for (const rule of divConfig.requiredDps) {
        if (rule.scope !== "PER_DIVISION") continue;
        if (divCounts[rule.sectCode] < rule.count) {
          score -= 300 * (rule.count - divCounts[rule.sectCode]);
        }
      }
      for (const rule of divConfig.preferredDps) {
        if (rule.scope !== "PER_DIVISION") continue;
        if (divCounts[rule.sectCode] < rule.count) {
          score -= 80 * (rule.count - divCounts[rule.sectCode]);
        }
      }
    }

    // Dùng LN/HC dư khi vẫn còn đoàn chưa có Toái Mộng hoặc còn TM chưa rải đều
    const maxPossibleTmDivs = Math.min(slicesByDiv.size, totalToaiMongForCombat);
    if (divsWithTm < maxPossibleTmDivs) {
      score -= 120 * (maxPossibleTmDivs - divsWithTm);
    }
    if (divsWithOverflowAssassinWhenNoTm > 0 && divsWithTm < maxPossibleTmDivs) {
      score -= 120 * divsWithOverflowAssassinWhenNoTm;
    }

    return score;
  };

  if (combatUnits.length > 1 && combatSlices.length > 1) {
    const rng = createMulberry32(input.options?.seed ?? 20261222);
    let bestArr = [...combatUnits];
    let bestScore = evaluateCombatArrangement(bestArr);

    const starts = 5;
    const stepsPerStart = 4500;

    for (let s = 0; s < starts; s += 1) {
      const curr = [...combatUnits];
      if (s > 0) {
        for (let i = curr.length - 1; i > 0; i -= 1) {
          const j = Math.floor(rng() * (i + 1));
          const tmp = curr[i];
          curr[i] = curr[j];
          curr[j] = tmp;
        }
      }

      let currScore = evaluateCombatArrangement(curr);
      if (currScore > bestScore) {
        bestScore = currScore;
        bestArr = [...curr];
      }

      for (let step = 0; step < stepsPerStart; step += 1) {
        const i = Math.floor(rng() * curr.length);
        const j = Math.floor(rng() * curr.length);
        if (i === j) continue;
        const uI = curr[i];
        const uJ = curr[j];
        if (
          uI?.sectCode === uJ?.sectCode &&
          uI?.isTowerOverflow === uJ?.isTowerOverflow
        ) {
          continue;
        }

        curr[i] = uJ;
        curr[j] = uI;
        const nextScore = evaluateCombatArrangement(curr);
        const temp = Math.max(0.5, 80 * (1 - step / stepsPerStart));
        const delta = nextScore - currScore;

        if (delta >= 0 || rng() < Math.exp(delta / temp)) {
          currScore = nextScore;
          if (currScore > bestScore) {
            bestScore = currScore;
            bestArr = [...curr];
          }
        } else {
          curr[i] = uI;
          curr[j] = uJ;
        }
      }
    }

    // Hill-climb cuối để không bỏ sót swap cải thiện trực tiếp
    let improved = true;
    for (let pass = 0; pass < 3 && improved; pass += 1) {
      improved = false;
      for (let i = 0; i < bestArr.length; i += 1) {
        for (let j = i + 1; j < bestArr.length; j += 1) {
          if (bestArr[i]?.sectCode === bestArr[j]?.sectCode) continue;
          const tmp = bestArr[i];
          bestArr[i] = bestArr[j];
          bestArr[j] = tmp;
          const nextScore = evaluateCombatArrangement(bestArr);
          if (nextScore > bestScore) {
            bestScore = nextScore;
            improved = true;
          } else {
            bestArr[j] = bestArr[i];
            bestArr[i] = tmp;
          }
        }
      }
    }

    for (const sl of combatSlices) {
      const team = teams[sl.teamId];
      for (let i = 0; i < sl.length; i += 1) {
        const unit = bestArr[sl.start + i];
        team.dpsSlots[i] = unit ? unit.sectCode : null;
        team.dpsTags[i] = unit && unit.isTowerOverflow ? "OVERFLOW" : "NORMAL";
      }
    }
  }

  // ============================================================================
  // BƯỚC 3: Ghép người thật vào khung môn phái (giữ nguyên sectCode từng ô)
  // ============================================================================
  interface TemplateSlotRef {
    teamId: number;
    teamIndex: number;
    divisionIndex: number;
    divisionKey: string;
    kind: "TO_VAN" | "THIET_Y" | "DPS";
    localIndex: number;
    sectCode: SectCode;
    isTowerOverflow: boolean;
    isTowerFiller: boolean;
    player: SolverRosterPlayer | null;
  }

  const slotRefs: TemplateSlotRef[] = [];
  const usedIds = new Set<string>();

  // Lưu ý: TO_VAN và THIET_Y giữ người đã phân bổ tạm ở bước 1 làm khởi tạo
  // nhưng vẫn được phép hoán đổi cùng sectCode để tối ưu DIVISION_HISTORY / STATIC_GROUP / PAIR_SYNERGY!
  for (const team of teams) {
    for (let i = 0; i < 2; i += 1) {
      const p = team.toVanSects[i];
      if (p) usedIds.add(p.discordId);
      slotRefs.push({
        teamId: team.id,
        teamIndex: team.teamIndex,
        divisionIndex: team.divisionIndex,
        divisionKey: team.divisionKey,
        kind: "TO_VAN",
        localIndex: i,
        sectCode: "TO_VAN",
        isTowerOverflow: false,
        isTowerFiller: false,
        player: p,
      });
    }

    for (let i = 0; i < team.thietYSects.length; i += 1) {
      const p = team.thietYSects[i];
      usedIds.add(p.discordId);
      slotRefs.push({
        teamId: team.id,
        teamIndex: team.teamIndex,
        divisionIndex: team.divisionIndex,
        divisionKey: team.divisionKey,
        kind: "THIET_Y",
        localIndex: i,
        sectCode: "THIET_Y",
        isTowerOverflow: false,
        isTowerFiller: false,
        player: p,
      });
    }
  }

  // Ghép DPS vào khung DPS đã giải (ưu tiên người có lịch sử đi Đoàn đó trước)
  const dpsPoolBySect = new Map<DpsSectCode, SolverRosterPlayer[]>();
  for (const sect of DPS_SECT_CODES) {
    dpsPoolBySect.set(
      sect,
      dpsPlayers.filter((p) => p.sectCode === sect)
    );
  }

  const divHistory = input.divisionHistory ?? {};
  const teamHistory = input.teamHistory ?? {};
  const pairSynergy = input.pairSynergy ?? {};

  const dpsSlotRefs: TemplateSlotRef[] = [];
  for (const team of teams) {
    for (let i = 0; i < team.dpsSlots.length; i += 1) {
      const sect = team.dpsSlots[i];
      if (!sect) continue;
      const ref: TemplateSlotRef = {
        teamId: team.id,
        teamIndex: team.teamIndex,
        divisionIndex: team.divisionIndex,
        divisionKey: team.divisionKey,
        kind: "DPS",
        localIndex: i,
        sectCode: sect,
        isTowerOverflow: team.dpsTags[i] === "OVERFLOW",
        isTowerFiller: team.dpsTags[i] === "FILLER",
        player: null,
      };
      dpsSlotRefs.push(ref);
      slotRefs.push(ref);
    }
  }

  // Khởi tạo tham lam cho DPS dựa trên lịch sử đi Đoàn & Team
  for (const ref of dpsSlotRefs) {
    const pool = dpsPoolBySect.get(ref.sectCode as DpsSectCode) ?? [];
    let bestIdx = -1;
    let bestScore = -1;
    const teamHistKey = `${ref.divisionKey}::${ref.teamIndex}`;
    for (let i = 0; i < pool.length; i += 1) {
      const cand = pool[i];
      if (usedIds.has(cand.discordId)) continue;
      const hist = divHistory[cand.discordId]?.[ref.divisionKey] ?? 0;
      const tHist = teamHistory[cand.discordId]?.[teamHistKey] ?? 0;
      const initScore = hist * 10 + tHist * 3;
      if (initScore > bestScore) {
        bestScore = initScore;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      ref.player = pool[bestIdx];
      usedIds.add(pool[bestIdx].discordId);
    }
  }

  // Gom các người chưa được xếp (nếu dư DPS so với combatDpsCap)
  for (const p of mainCandidates) {
    if (!usedIds.has(p.discordId) && !unassignedList.some((u) => u.discordId === p.discordId)) {
      unassignedList.push(p);
    }
  }

  // Tối ưu hóa cặp hoán đổi cùng sectCode theo SOLVER_PRIORITY_ORDER
  const refsByTeam = new Map<number, TemplateSlotRef[]>();
  const refsBySect = new Map<SectCode, TemplateSlotRef[]>();
  for (const ref of slotRefs) {
    if (!ref.player) continue;
    const tList = refsByTeam.get(ref.teamId) ?? [];
    tList.push(ref);
    refsByTeam.set(ref.teamId, tList);

    const sList = refsBySect.get(ref.sectCode) ?? [];
    sList.push(ref);
    refsBySect.set(ref.sectCode, sList);
  }

  const scorePlayerAtSlot = (
    player: SolverRosterPlayer,
    targetRef: TemplateSlotRef,
    ignoringPlayerId?: string
  ): number => {
    let total = 0;

    // 1. DIVISION_HISTORY (+100 base + cap nhẹ theo số trận)
    const histCount = divHistory[player.discordId]?.[targetRef.divisionKey] ?? 0;
    if (histCount > 0) {
      total += 100 + Math.min(75, histCount * 15);
    }

    // 1b. TEAM_HISTORY (+25 base + cap +15 để giữ đúng Team quen thuộc trong cùng Đoàn)
    const teamHistCount =
      teamHistory[player.discordId]?.[`${targetRef.divisionKey}::${targetRef.teamIndex}`] ?? 0;
    if (teamHistCount > 0) {
      total += 25 + Math.min(15, teamHistCount * 5);
    }

    const teammates = refsByTeam.get(targetRef.teamId) ?? [];
    for (const mateRef of teammates) {
      const mate = mateRef.player;
      if (!mate || mate.discordId === player.discordId || mate.discordId === ignoringPlayerId) {
        continue;
      }
      const pk = makePairKey(player.discordId, mate.discordId);

      // Tách cứng cặp STATIC_GROUP trùng phái DPS (-5000)
      if (forbiddenStaticPairs.has(pk)) {
        total -= 5000;
        continue;
      }

      // 2. STATIC_GROUP khác phái hợp lệ (+80)
      if (softStaticPairs.has(pk)) {
        total += 80;
      }

      // 3. PAIR_SYNERGY (+5 đến +30)
      const synRaw = pairSynergy[pk] ?? 0;
      if (synRaw > 0) {
        total += Math.min(30, Math.max(5, synRaw * 0.5));
      }
    }

    return total;
  };

  for (let pass = 0; pass < 8; pass += 1) {
    let swappedAny = false;
    for (const [, sameSectRefs] of refsBySect.entries()) {
      if (sameSectRefs.length < 2) continue;
      for (let i = 0; i < sameSectRefs.length; i += 1) {
        for (let j = i + 1; j < sameSectRefs.length; j += 1) {
          const refA = sameSectRefs[i];
          const refB = sameSectRefs[j];
          if (refA.teamId === refB.teamId) continue;
          const pA = refA.player;
          const pB = refB.player;
          if (!pA || !pB) continue;

          const before =
            scorePlayerAtSlot(pA, refA) + scorePlayerAtSlot(pB, refB);
          const after =
            scorePlayerAtSlot(pB, refA, pA.discordId) +
            scorePlayerAtSlot(pA, refB, pB.discordId);

          if (after > before + 0.001) {
            refA.player = pB;
            refB.player = pA;
            swappedAny = true;
          }
        }
      }
    }
    if (!swappedAny) break;
  }

  // Xuất kết quả slots 1-based + tự gán Skill Tố Vấn + Team Lead
  const solvedSlots: SolvedSlotOutput[] = [];
  const teamScores: TeamScoreSummary[] = [];
  let emptySlotCount = 0;
  let rememberedSkillCount = 0;

  for (const team of teams) {
    const teamRefs = (refsByTeam.get(team.id) ?? []).filter((r) => r.player !== null);
    const toVanRefs = teamRefs.filter((r) => r.kind === "TO_VAN");
    const thietYRefs = teamRefs.filter((r) => r.kind === "THIET_Y");
    const dpsRefs = teamRefs.filter((r) => r.kind === "DPS");

    const orderedRefs = [...toVanRefs, ...thietYRefs, ...dpsRefs];
    const teamSkills = suggestTeamSkills(
      orderedRefs
        .map((r) => r.player)
        .filter((p): p is SolverRosterPlayer => p !== null)
        .map((p) => ({
          discordId: p.discordId,
          sectCode: p.sectCode,
          preferredToVanSkill: p.preferredToVanSkill ?? null,
        })),
      team.divisionMode,
      input.preferredToVanSkill,
      {
        divisionKey: team.divisionKey,
        skillMemory: input.skillMemory,
      }
    );

    let slotCounter = 1;
    let teamTotalScore = 0;
    let hasLead = false;

    for (const ref of orderedRefs) {
      const p = ref.player;
      if (!p || slotCounter > TEAM_RULES.TEAM_SIZE) continue;

      teamTotalScore += scorePlayerAtSlot(p, ref);

      const makeLead = !hasLead && ref.kind === "THIET_Y";
      if (makeLead) hasLead = true;

      if (ref.isTowerOverflow) {
        overflowSlots.push({
          discordId: p.discordId,
          ingameName: p.ingameName,
          sectCode: p.sectCode,
          divisionIndex: team.divisionIndex,
          divisionName: team.divisionName,
          teamIndex: team.teamIndex,
          teamName: team.teamName,
        });
      }
      if (ref.isTowerFiller) {
        towerFillerSlots.push({
          discordId: p.discordId,
          ingameName: p.ingameName,
          sectCode: p.sectCode,
          divisionIndex: team.divisionIndex,
          divisionName: team.divisionName,
          teamIndex: team.teamIndex,
          teamName: team.teamName,
        });
      }

      const assignedSkill = teamSkills.get(p.discordId) ?? null;
      if (assignedSkill && input.skillMemory?.[p.discordId]) {
        const rememberedList = getOrderedRememberedSkills(
          input.skillMemory[p.discordId],
          team.divisionMode,
          team.divisionKey
        );
        if (rememberedList.some((e) => e.skill === assignedSkill)) {
          rememberedSkillCount += 1;
        }
      }

      solvedSlots.push({
        divisionIndex: team.divisionIndex,
        divisionKey: team.divisionKey,
        teamIndex: team.teamIndex,
        slotIndex: slotCounter,
        discordId: p.discordId,
        ingameName: p.ingameName,
        sectCode: p.sectCode,
        isGuest: Boolean(p.isGuest),
        assignedSkill,
        isTeamLead: makeLead,
        isTowerOverflow: ref.isTowerOverflow,
        isTowerFiller: ref.isTowerFiller,
      });
      slotCounter += 1;
    }

    const filledCount = orderedRefs.length;
    emptySlotCount += Math.max(0, TEAM_RULES.TEAM_SIZE - filledCount);
    teamScores.push({
      divisionIndex: team.divisionIndex,
      divisionKey: team.divisionKey,
      divisionMode: team.divisionMode,
      teamIndex: team.teamIndex,
      teamName: team.teamName,
      filledCount,
      score: Math.round(teamTotalScore),
    });
  }

  const endedAt = typeof performance !== "undefined" ? performance.now() : Date.now();

  return {
    slots: solvedSlots,
    unassigned: unassignedList,
    reservePool,
    diagnostics: {
      priorityOrder: SOLVER_PRIORITY_ORDER,
      scrimShortage,
      warnings,
      supplyChecks,
      splitStaticNotices,
      overflowSlots,
      towerFillerSlots,
      teamScores,
      emptySlotCount,
      rememberedSkillCount,
      elapsedMs: Math.round((endedAt - startedAt) * 100) / 100,
    },
  };
}
