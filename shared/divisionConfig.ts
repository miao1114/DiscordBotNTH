import { SectCode } from "./constants";

export type DpsSectCode =
  | "CUU_LINH"
  | "THAN_TUONG"
  | "HUYET_HA"
  | "TOAI_MONG"
  | "LONG_NGAM"
  | "HUYEN_CO";

export type DivisionMode = "COMBAT" | "TOWER";

export const REQUIRED_TEAM_COUNT = 10;
export const DEFAULT_TOWER_TEAM_COUNT = 2;
export const QUICK_TOWER_TEAM_OPTIONS = [2, 3, 4] as const;

export const TOWER_DPS_PRIORITY = [
  "HUYEN_CO",
  "LONG_NGAM",
  "THAN_TUONG",
  "CUU_LINH",
] as const;

export const COMBAT_ASSASSIN_PRIMARY = ["TOAI_MONG"] as const;
export const COMBAT_ASSASSIN_OVERFLOW = ["LONG_NGAM", "HUYEN_CO"] as const;

export const DPS_SECT_CODES: readonly DpsSectCode[] = [
  "HUYET_HA",
  "CUU_LINH",
  "THAN_TUONG",
  "HUYEN_CO",
  "TOAI_MONG",
  "LONG_NGAM",
] as const;

export const SOLVER_PRIORITY_ORDER = [
  "DIVISION_HISTORY",
  "STATIC_GROUP",
  "PAIR_SYNERGY",
] as const;

export type DpsRuleScope = "PER_TEAM" | "PER_DIVISION";

export interface DpsRuleItem {
  sectCode: DpsSectCode;
  count: number;
  scope: DpsRuleScope;
}

export const DEFAULT_COMBAT_CL_RULES: {
  requiredDps: readonly DpsRuleItem[];
  preferredDps: readonly DpsRuleItem[];
} = {
  requiredDps: [{ sectCode: "CUU_LINH", count: 1, scope: "PER_DIVISION" }],
  preferredDps: [{ sectCode: "CUU_LINH", count: 1, scope: "PER_TEAM" }],
};

export interface FormationTeamConfig {
  teamIndex: number; // 1-based (1..N)
  name: string;
}

export interface FormationDivisionConfig {
  divisionIndex: number; // 1-based (1..D)
  divisionKey: string;
  name: string;
  divisionMode?: DivisionMode;
  isCustom?: boolean;
  minThietY: number;
  requiredDps: DpsRuleItem[];
  preferredDps: DpsRuleItem[];
  teams: FormationTeamConfig[];
}

export interface DefaultDivisionPreset {
  divisionKey: string;
  name: string;
  shortLabel: string;
  defaultTeamCount: number;
  divisionMode: DivisionMode;
}

export const DEFAULT_DIVISIONS: readonly DefaultDivisionPreset[] = [
  {
    divisionKey: "DEF_TOP",
    name: "Đoàn Def Top",
    shortLabel: "Def Top",
    defaultTeamCount: 2,
    divisionMode: "COMBAT",
  },
  {
    divisionKey: "DEF_MID",
    name: "Đoàn Def Mid",
    shortLabel: "Def Mid",
    defaultTeamCount: 2,
    divisionMode: "COMBAT",
  },
  {
    divisionKey: "DEF_BOT",
    name: "Đoàn Def Bot",
    shortLabel: "Def Bot",
    defaultTeamCount: 2,
    divisionMode: "COMBAT",
  },
  {
    divisionKey: "TRU",
    name: "Đoàn Trụ",
    shortLabel: "Trụ",
    defaultTeamCount: 2,
    divisionMode: "TOWER",
  },
  {
    divisionKey: "FLEX",
    name: "Đoàn Flex",
    shortLabel: "Flex",
    defaultTeamCount: 2,
    divisionMode: "COMBAT",
  },
] as const;

const DPS_SECT_SET = new Set<string>(DPS_SECT_CODES);

export function isDpsSectCode(code: SectCode | string): code is DpsSectCode {
  return DPS_SECT_SET.has(code);
}

/**
 * Xác định chế độ Đoàn ("COMBAT" | "TOWER"): mặc định `divisionKey === "TRU"` là `"TOWER"`.
 */
export function getDivisionMode(div: {
  divisionKey: string;
  divisionMode?: DivisionMode;
}): DivisionMode {
  if (div.divisionMode === "TOWER" || div.divisionMode === "COMBAT") {
    return div.divisionMode;
  }
  return div.divisionKey === "TRU" ? "TOWER" : "COMBAT";
}

function cloneDefaultCombatClRules(): {
  requiredDps: DpsRuleItem[];
  preferredDps: DpsRuleItem[];
} {
  return {
    requiredDps: DEFAULT_COMBAT_CL_RULES.requiredDps.map((r) => ({ ...r })),
    preferredDps: DEFAULT_COMBAT_CL_RULES.preferredDps.map((r) => ({ ...r })),
  };
}

/**
 * Lấy nhãn ngắn gọn của Đoàn để hiển thị trên badge lịch sử (VD: "Def Mid", "Trụ").
 */
export function getDivisionShortLabel(
  divisionKey: string,
  layout?: readonly FormationDivisionConfig[]
): string {
  const preset = DEFAULT_DIVISIONS.find((d) => d.divisionKey === divisionKey);
  if (preset) return preset.shortLabel;

  const fromLayout = layout?.find((d) => d.divisionKey === divisionKey);
  if (fromLayout?.name) {
    return fromLayout.name.replace(/^Đoàn\s+/i, "").trim() || fromLayout.name;
  }

  return divisionKey.replace(/^CUSTOM_/, "").replace(/_/g, " ").trim() || divisionKey;
}

function stripVietnameseTones(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

/**
 * Tạo `divisionKey` chuẩn an toàn cho Đoàn tự thêm của Leader
 * (VD: "Đoàn Ép Cổng" -> "CUSTOM_EP_CONG"), tự chống trùng với `existingKeys`.
 */
export function slugifyDivisionKey(
  name: string,
  existingKeys?: Iterable<string>
): string {
  const used = new Set<string>(existingKeys ?? []);
  const ascii = stripVietnameseTones(name)
    .trim()
    .replace(/^doan\s+/i, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  const base = `CUSTOM_${ascii || "DOAN"}`;
  if (!used.has(base)) return base;

  let suffix = 2;
  while (used.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

export interface TowerHintResult {
  suggestedTowerTeams: 2 | 3 | 4;
  huyenCoCount: number;
  longNgamCount: number;
  reason: string | null;
}

/**
 * Gợi ý số team Trụ dựa trên số lượng Huyền Cơ / Long Ngâm báo danh.
 * Không bao giờ tự gợi ý hạ dưới 2 team Trụ.
 */
export function suggestTowerHint(
  signups: ReadonlyArray<{
    sectCode?: SectCode;
    sect_code?: SectCode;
    status?: string;
  }>
): TowerHintResult {
  let huyenCoCount = 0;
  let longNgamCount = 0;

  for (const s of signups) {
    if (s.status && s.status !== "JOIN") continue;
    const sect = s.sectCode ?? s.sect_code;
    if (sect === "HUYEN_CO") huyenCoCount += 1;
    else if (sect === "LONG_NGAM") longNgamCount += 1;
  }

  if (huyenCoCount >= 10) {
    return {
      suggestedTowerTeams: 4,
      huyenCoCount,
      longNgamCount,
      reason: `Hiện có ${huyenCoCount} Huyền Cơ (và ${longNgamCount} Long Ngâm) — có thể cân nhắc nâng lên 4 team Trụ.`,
    };
  }

  if (huyenCoCount >= 7) {
    return {
      suggestedTowerTeams: 3,
      huyenCoCount,
      longNgamCount,
      reason: `Hiện có ${huyenCoCount} Huyền Cơ (và ${longNgamCount} Long Ngâm) — có thể cân nhắc nâng lên 3 team Trụ.`,
    };
  }

  return {
    suggestedTowerTeams: 2,
    huyenCoCount,
    longNgamCount,
    reason: null,
  };
}

/**
 * Tạo bố cục chuẩn 10 team (60 người) theo số team Trụ (2, 3, hoặc 4):
 * - 2 Trụ: Def Top (2) · Def Mid (2) · Def Bot (2) · Trụ (2) · Flex (2)
 * - 3 Trụ: Def Top (2) · Def Mid (2) · Def Bot (2) · Trụ (3) · Flex (1)
 * - 4 Trụ: Def Top (2) · Def Mid (2) · Def Bot (2) · Trụ (4) · Flex (0)
 */
export function createLayoutByTowerCount(
  towerTeamCount: number,
  totalTeams = REQUIRED_TEAM_COUNT
): FormationDivisionConfig[] {
  const safeTotal = Math.max(DEFAULT_TOWER_TEAM_COUNT, Math.floor(totalTeams || REQUIRED_TEAM_COUNT));
  const clampedTower = Math.max(
    DEFAULT_TOWER_TEAM_COUNT,
    Math.min(safeTotal, Math.floor(towerTeamCount || DEFAULT_TOWER_TEAM_COUNT))
  );

  let remainingCombat = safeTotal - clampedTower;
  const combatKeys = ["DEF_TOP", "DEF_MID", "DEF_BOT"] as const;
  const counts = new Map<string, number>();

  for (const key of combatKeys) {
    const take = Math.min(2, remainingCombat);
    counts.set(key, take);
    remainingCombat -= take;
  }

  counts.set("TRU", clampedTower);
  counts.set("FLEX", remainingCombat);

  let teamCounter = 1;
  return DEFAULT_DIVISIONS.map((preset, idx) => {
    const teamCount = counts.get(preset.divisionKey) ?? 0;
    const teams: FormationTeamConfig[] = [];
    for (let i = 0; i < teamCount; i += 1) {
      teams.push({
        teamIndex: teamCounter,
        name: `Team ${teamCounter}`,
      });
      teamCounter += 1;
    }

    const isTower = preset.divisionMode === "TOWER";
    const clRules = isTower
      ? { requiredDps: [], preferredDps: [] }
      : cloneDefaultCombatClRules();

    return {
      divisionIndex: idx + 1,
      divisionKey: preset.divisionKey,
      name: preset.name,
      divisionMode: preset.divisionMode,
      isCustom: false,
      minThietY: 1,
      requiredDps: clRules.requiredDps,
      preferredDps: clRules.preferredDps,
      teams,
    };
  });
}

/**
 * Preset mặc định cho Bang Chiến: 5 Đoàn × 2 Team = 10 Team (60 người).
 */
export function createDefaultBangChienLayout(): FormationDivisionConfig[] {
  return createLayoutByTowerCount(DEFAULT_TOWER_TEAM_COUNT, REQUIRED_TEAM_COUNT);
}

/**
 * Preset cho Scrim: bắt buộc đủ 10 team (60 người), mặc định 2 team Trụ.
 */
export function createQuickScrimLayout(): FormationDivisionConfig[] {
  return createLayoutByTowerCount(DEFAULT_TOWER_TEAM_COUNT, REQUIRED_TEAM_COUNT);
}

const DEFAULT_TEAM_NAME_RE = /^Team\s+\d+$/i;

function resizeTeamList(
  existingTeams: readonly FormationTeamConfig[],
  targetCount: number
): FormationTeamConfig[] {
  const safeTarget = Math.max(0, targetCount);
  if (safeTarget === existingTeams.length) {
    return existingTeams.map((t) => ({ ...t }));
  }
  if (safeTarget < existingTeams.length) {
    return existingTeams.slice(0, safeTarget).map((t) => ({ ...t }));
  }
  const next = existingTeams.map((t) => ({ ...t }));
  while (next.length < safeTarget) {
    next.push({
      teamIndex: next.length + 1,
      name: `Team ${next.length + 1}`,
    });
  }
  return next;
}

/**
 * Khi Leader đổi số team Trụ (2 -> 3 -> 4 -> 2), giữ nguyên tên đoàn tùy chỉnh,
 * luật DPS riêng và tên team tùy chỉnh, tự điều chỉnh lại số team các đoàn COMBAT
 * để tổng số team luôn bằng `totalTeams` (mặc định 10).
 */
export function rebalanceRemainingDivisions(
  currentLayout: readonly FormationDivisionConfig[],
  newTowerTeamCount: number,
  totalTeams = REQUIRED_TEAM_COUNT
): FormationDivisionConfig[] {
  const safeTotal = Math.max(DEFAULT_TOWER_TEAM_COUNT, Math.floor(totalTeams || REQUIRED_TEAM_COUNT));
  const clampedTower = Math.max(
    DEFAULT_TOWER_TEAM_COUNT,
    Math.min(safeTotal, Math.floor(newTowerTeamCount || DEFAULT_TOWER_TEAM_COUNT))
  );

  const cloned: FormationDivisionConfig[] = currentLayout.map((div) => ({
    ...div,
    divisionMode: getDivisionMode(div),
    requiredDps: div.requiredDps.map((r) => ({ ...r })),
    preferredDps: div.preferredDps.map((r) => ({ ...r })),
    teams: div.teams.map((t) => ({ ...t })),
  }));

  const towerIndices = cloned
    .map((d, idx) => (getDivisionMode(d) === "TOWER" ? idx : -1))
    .filter((idx) => idx >= 0);
  const combatIndices = cloned
    .map((d, idx) => (getDivisionMode(d) === "COMBAT" ? idx : -1))
    .filter((idx) => idx >= 0);

  if (towerIndices.length === 0 || combatIndices.length === 0) {
    return createLayoutByTowerCount(clampedTower, safeTotal);
  }

  // Gán toàn bộ clampedTower vào đoàn TOWER đầu tiên (nếu có nhiều đoàn TOWER thì các đoàn sau giữ nguyên nếu hợp lý)
  const primaryTowerIdx = towerIndices[0];
  let otherTowerCount = 0;
  for (let i = 1; i < towerIndices.length; i += 1) {
    otherTowerCount += cloned[towerIndices[i]].teams.length;
  }
  const primaryTowerTarget = Math.max(0, clampedTower - otherTowerCount);
  cloned[primaryTowerIdx].teams = resizeTeamList(
    cloned[primaryTowerIdx].teams,
    primaryTowerTarget
  );

  const targetCombatTotal = Math.max(0, safeTotal - clampedTower);
  const counts = combatIndices.map((idx) => cloned[idx].teams.length);
  let curCombatTotal = counts.reduce((sum, c) => sum + c, 0);

  // Giảm bớt: ưu tiên trừ FLEX trước xuống tới 0, rồi trừ ngược các đoàn COMBAT cuối
  if (curCombatTotal > targetCombatTotal) {
    let excess = curCombatTotal - targetCombatTotal;
    const flexPos = combatIndices.findIndex(
      (idx) => cloned[idx].divisionKey === "FLEX"
    );
    if (flexPos >= 0 && counts[flexPos] > 0) {
      const cut = Math.min(counts[flexPos], excess);
      counts[flexPos] -= cut;
      excess -= cut;
      curCombatTotal -= cut;
    }

    while (excess > 0) {
      let reduced = false;
      for (let i = combatIndices.length - 1; i >= 0 && excess > 0; i -= 1) {
        if (counts[i] > 0) {
          counts[i] -= 1;
          excess -= 1;
          reduced = true;
        }
      }
      if (!reduced) break;
    }
  }

  // Tăng thêm: ưu tiên bù các đoàn COMBAT (không phải FLEX) < 2, rồi FLEX lên tối đa 2, rồi chia đều
  if (curCombatTotal < targetCombatTotal) {
    let deficit = targetCombatTotal - curCombatTotal;

    for (let i = 0; i < combatIndices.length && deficit > 0; i += 1) {
      if (cloned[combatIndices[i]].divisionKey === "FLEX") continue;
      while (counts[i] < 2 && deficit > 0) {
        counts[i] += 1;
        deficit -= 1;
      }
    }

    const flexPos = combatIndices.findIndex(
      (idx) => cloned[idx].divisionKey === "FLEX"
    );
    if (flexPos >= 0) {
      while (counts[flexPos] < 2 && deficit > 0) {
        counts[flexPos] += 1;
        deficit -= 1;
      }
    }

    let cursor = 0;
    while (deficit > 0 && combatIndices.length > 0) {
      counts[cursor % combatIndices.length] += 1;
      deficit -= 1;
      cursor += 1;
    }
  }

  combatIndices.forEach((divIdx, pos) => {
    cloned[divIdx].teams = resizeTeamList(cloned[divIdx].teams, counts[pos]);
  });

  // Đánh số lại teamIndex 1-based, chỉ cập nhật tên nếu là tên mặc định "Team X"
  let teamCounter = 1;
  for (const div of cloned) {
    div.teams = div.teams.map((t) => {
      const idx = teamCounter;
      teamCounter += 1;
      const keepCustom =
        t.name.trim().length > 0 && !DEFAULT_TEAM_NAME_RE.test(t.name.trim());
      return {
        teamIndex: idx,
        name: keepCustom ? t.name.trim() : `Team ${idx}`,
      };
    });
  }

  return normalizeLayoutConfig(cloned);
}

function sanitizeDpsRules(rules: readonly DpsRuleItem[] | undefined): DpsRuleItem[] {
  if (!Array.isArray(rules)) return [];
  const result: DpsRuleItem[] = [];
  for (const r of rules) {
    if (!r || !isDpsSectCode(r.sectCode)) continue;
    const count = Math.max(1, Math.min(60, Math.floor(Number(r.count) || 0)));
    if (count < 1) continue;
    const scope: DpsRuleScope = r.scope === "PER_DIVISION" ? "PER_DIVISION" : "PER_TEAM";
    result.push({
      sectCode: r.sectCode,
      count,
      scope,
    });
  }
  return result;
}

/**
 * Chuẩn hóa lại chỉ số 1-based (`divisionIndex: 1..D`, `teamIndex: 1..N`)
 * cho toàn bộ bố cục Chiến thuật Đoàn. Cho phép đoàn có `teams: []` (VD: `Flex (0)` khi 4 Trụ).
 */
export function normalizeLayoutConfig(
  divisions: readonly FormationDivisionConfig[]
): FormationDivisionConfig[] {
  let teamCounter = 1;
  const usedKeys = new Set<string>();

  return divisions.map((div, dIdx) => {
    let divisionKey = typeof div.divisionKey === "string" ? div.divisionKey.trim() : "";
    if (!divisionKey || usedKeys.has(divisionKey)) {
      divisionKey = slugifyDivisionKey(div.name || `Đoàn ${dIdx + 1}`, usedKeys);
    }
    usedKeys.add(divisionKey);

    const safeTeamsInput = Array.isArray(div.teams) ? div.teams : [];

    const teams: FormationTeamConfig[] = safeTeamsInput.map((t) => {
      const currentIdx = teamCounter;
      teamCounter += 1;
      const cleanName =
        typeof t.name === "string" && t.name.trim().length > 0
          ? t.name.trim().slice(0, 50)
          : `Team ${currentIdx}`;
      return {
        teamIndex: currentIdx,
        name: cleanName,
      };
    });

    const divisionMode = getDivisionMode({
      divisionKey,
      divisionMode: div.divisionMode,
    });

    return {
      divisionIndex: dIdx + 1,
      divisionKey,
      name:
        typeof div.name === "string" && div.name.trim().length > 0
          ? div.name.trim().slice(0, 60)
          : `Đoàn ${dIdx + 1}`,
      divisionMode,
      isCustom: Boolean(div.isCustom),
      minThietY: Math.max(1, Math.min(10, Math.floor(Number(div.minThietY) || 1))),
      requiredDps: sanitizeDpsRules(div.requiredDps),
      preferredDps: sanitizeDpsRules(div.preferredDps),
      teams,
    };
  });
}

/**
 * Kiểm tra chặt dữ liệu `layout_config` từ DB hoặc API request.
 * Cho phép đoàn có `teams: []` (miễn tổng số team toàn layout >= 1).
 * Trả về `null` nếu không hợp lệ.
 */
export function parseLayoutConfig(raw: unknown): FormationDivisionConfig[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) {
    return null;
  }

  let totalTeams = 0;
  const parsed: FormationDivisionConfig[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") return null;
    const obj = item as Record<string, unknown>;

    if (typeof obj.name !== "string" || obj.name.trim().length === 0) return null;
    if (typeof obj.divisionKey !== "string" || obj.divisionKey.trim().length === 0) return null;
    if (!Array.isArray(obj.teams) || obj.teams.length > 20) {
      return null;
    }

    const teams: FormationTeamConfig[] = [];
    for (let j = 0; j < obj.teams.length; j += 1) {
      const t = obj.teams[j];
      if (!t || typeof t !== "object") return null;
      const tObj = t as Record<string, unknown>;
      teams.push({
        teamIndex: typeof tObj.teamIndex === "number" ? tObj.teamIndex : totalTeams + j + 1,
        name:
          typeof tObj.name === "string" && tObj.name.trim().length > 0
            ? tObj.name.trim()
            : `Team ${totalTeams + j + 1}`,
      });
    }
    totalTeams += teams.length;

    const rawMode =
      obj.divisionMode === "TOWER" || obj.divisionMode === "COMBAT"
        ? obj.divisionMode
        : undefined;

    parsed.push({
      divisionIndex: typeof obj.divisionIndex === "number" ? obj.divisionIndex : i + 1,
      divisionKey: obj.divisionKey.trim(),
      name: obj.name.trim(),
      divisionMode: rawMode,
      isCustom: Boolean(obj.isCustom),
      minThietY: typeof obj.minThietY === "number" ? obj.minThietY : 1,
      requiredDps: Array.isArray(obj.requiredDps) ? (obj.requiredDps as DpsRuleItem[]) : [],
      preferredDps: Array.isArray(obj.preferredDps) ? (obj.preferredDps as DpsRuleItem[]) : [],
      teams,
    });
  }

  if (totalTeams < 1) {
    return null;
  }

  return normalizeLayoutConfig(parsed);
}
