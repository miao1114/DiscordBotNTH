import { SectCode } from "./constants";

export type DpsSectCode =
  | "CUU_LINH"
  | "THAN_TUONG"
  | "HUYET_HA"
  | "TOAI_MONG"
  | "LONG_NGAM"
  | "HUYEN_CO";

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

export interface FormationTeamConfig {
  teamIndex: number; // 1-based (1..N)
  name: string;
}

export interface FormationDivisionConfig {
  divisionIndex: number; // 1-based (1..D)
  divisionKey: string;
  name: string;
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
}

export const DEFAULT_DIVISIONS: readonly DefaultDivisionPreset[] = [
  {
    divisionKey: "DEF_TOP",
    name: "Đoàn Def Top",
    shortLabel: "Def Top",
    defaultTeamCount: 2,
  },
  {
    divisionKey: "DEF_MID",
    name: "Đoàn Def Mid",
    shortLabel: "Def Mid",
    defaultTeamCount: 2,
  },
  {
    divisionKey: "DEF_BOT",
    name: "Đoàn Def Bot",
    shortLabel: "Def Bot",
    defaultTeamCount: 2,
  },
  {
    divisionKey: "TRU",
    name: "Đoàn Trụ",
    shortLabel: "Trụ",
    defaultTeamCount: 2,
  },
  {
    divisionKey: "FLEX",
    name: "Đoàn Flex",
    shortLabel: "Flex",
    defaultTeamCount: 2,
  },
] as const;

const DPS_SECT_SET = new Set<string>(DPS_SECT_CODES);

export function isDpsSectCode(code: SectCode | string): code is DpsSectCode {
  return DPS_SECT_SET.has(code);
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

/**
 * Preset mặc định cho Bang Chiến: 5 Đoàn × 2 Team = 10 Team (60 người).
 */
export function createDefaultBangChienLayout(): FormationDivisionConfig[] {
  let teamCounter = 1;
  return DEFAULT_DIVISIONS.map((preset, idx) => {
    const teams: FormationTeamConfig[] = [];
    for (let i = 0; i < preset.defaultTeamCount; i += 1) {
      teams.push({
        teamIndex: teamCounter,
        name: `Team ${teamCounter}`,
      });
      teamCounter += 1;
    }
    return {
      divisionIndex: idx + 1,
      divisionKey: preset.divisionKey,
      name: preset.name,
      isCustom: false,
      minThietY: 1,
      requiredDps: [],
      preferredDps: [],
      teams,
    };
  });
}

/**
 * Preset nhanh cho Scrim (2–10 team), phân bổ tối đa 2 team/đoàn theo thứ tự mặc định.
 */
export function createQuickScrimLayout(teamCount = 6): FormationDivisionConfig[] {
  const clamped = Math.max(2, Math.min(10, Math.floor(teamCount || 6)));
  const divisions: FormationDivisionConfig[] = [];
  let remaining = clamped;
  let teamCounter = 1;

  for (let i = 0; i < DEFAULT_DIVISIONS.length && remaining > 0; i += 1) {
    const preset = DEFAULT_DIVISIONS[i];
    const countInDiv = Math.min(2, remaining);
    const teams: FormationTeamConfig[] = [];
    for (let j = 0; j < countInDiv; j += 1) {
      teams.push({
        teamIndex: teamCounter,
        name: `Team ${teamCounter}`,
      });
      teamCounter += 1;
    }
    remaining -= countInDiv;
    divisions.push({
      divisionIndex: i + 1,
      divisionKey: preset.divisionKey,
      name: preset.name,
      isCustom: false,
      minThietY: 1,
      requiredDps: [],
      preferredDps: [],
      teams,
    });
  }

  return divisions;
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
 * cho toàn bộ bố cục Chiến thuật Đoàn.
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

    const safeTeamsInput =
      Array.isArray(div.teams) && div.teams.length > 0
        ? div.teams
        : [{ teamIndex: teamCounter, name: `Team ${teamCounter}` }];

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

    return {
      divisionIndex: dIdx + 1,
      divisionKey,
      name:
        typeof div.name === "string" && div.name.trim().length > 0
          ? div.name.trim().slice(0, 60)
          : `Đoàn ${dIdx + 1}`,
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
 * Trả về `null` nếu không hợp lệ.
 */
export function parseLayoutConfig(raw: unknown): FormationDivisionConfig[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) {
    return null;
  }

  const parsed: FormationDivisionConfig[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") return null;
    const obj = item as Record<string, unknown>;

    if (typeof obj.name !== "string" || obj.name.trim().length === 0) return null;
    if (typeof obj.divisionKey !== "string" || obj.divisionKey.trim().length === 0) return null;
    if (!Array.isArray(obj.teams) || obj.teams.length === 0 || obj.teams.length > 20) {
      return null;
    }

    const teams: FormationTeamConfig[] = [];
    for (let j = 0; j < obj.teams.length; j += 1) {
      const t = obj.teams[j];
      if (!t || typeof t !== "object") return null;
      const tObj = t as Record<string, unknown>;
      teams.push({
        teamIndex: typeof tObj.teamIndex === "number" ? tObj.teamIndex : j + 1,
        name:
          typeof tObj.name === "string" && tObj.name.trim().length > 0
            ? tObj.name.trim()
            : `Team ${j + 1}`,
      });
    }

    parsed.push({
      divisionIndex: typeof obj.divisionIndex === "number" ? obj.divisionIndex : i + 1,
      divisionKey: obj.divisionKey.trim(),
      name: obj.name.trim(),
      isCustom: Boolean(obj.isCustom),
      minThietY: typeof obj.minThietY === "number" ? obj.minThietY : 1,
      requiredDps: Array.isArray(obj.requiredDps) ? (obj.requiredDps as DpsRuleItem[]) : [],
      preferredDps: Array.isArray(obj.preferredDps) ? (obj.preferredDps as DpsRuleItem[]) : [],
      teams,
    });
  }

  return normalizeLayoutConfig(parsed);
}
