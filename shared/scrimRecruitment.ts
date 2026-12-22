import {
  GUEST_SLOT_ORDER,
  GuestSlotKey,
  SECTS,
  SectCode,
  TEAM_RULES,
} from "./constants";
import {
  FormationDivisionConfig,
  REQUIRED_TEAM_COUNT,
  getDivisionMode,
} from "./divisionConfig";

export interface ScrimShortageResult {
  totalTeams: number;
  requiredPlayers: number;
  currentPlayers: number;
  totalMissing: number;
  isTeamCountShort: boolean;
  hasCoreSectShortage: boolean;
  missingBySect: Record<GuestSlotKey, number>;
  rawDeficitBySect: Record<SectCode, number>;
  coreExcessWarnings: string[];
  summaryLines: string[];
  suggestedCommand: string;
}

const SLOT_OPTION_CLI_MAP: Record<GuestSlotKey, string> = {
  TO_VAN: "to_van",
  THIET_Y: "thiet_y",
  CUU_LINH: "cuu_linh",
  THAN_TUONG: "than_tuong",
  HUYET_HA: "huyet_ha",
  TOAI_MONG: "toai_mong",
  LONG_NGAM: "long_ngam",
  HUYEN_CO: "huyen_co",
  ANY_DPS: "any_dps",
};

const PRIORITY_RECRUIT_ORDER: readonly SectCode[] = [
  "TO_VAN",
  "THIET_Y",
  "CUU_LINH",
  "TOAI_MONG",
  "HUYEN_CO",
  "LONG_NGAM",
  "HUYET_HA",
];

function createEmptySlotMap(): Record<GuestSlotKey, number> {
  return {
    TO_VAN: 0,
    THIET_Y: 0,
    CUU_LINH: 0,
    THAN_TUONG: 0,
    HUYET_HA: 0,
    TOAI_MONG: 0,
    LONG_NGAM: 0,
    HUYEN_CO: 0,
    ANY_DPS: 0,
  };
}

function createEmptySectCounts(): Record<SectCode, number> {
  return {
    TO_VAN: 0,
    THIET_Y: 0,
    CUU_LINH: 0,
    THAN_TUONG: 0,
    HUYET_HA: 0,
    TOAI_MONG: 0,
    LONG_NGAM: 0,
    HUYEN_CO: 0,
  };
}

/**
 * Tính toán chi tiết quân số thiếu cho đội hình 10 team (60 người)
 * và phân bổ slot gợi ý mở bảng Tuyển Scrim theo đúng thứ tự ưu tiên:
 * 1. TO_VAN (20) -> 2. THIET_Y -> 3. CUU_LINH -> 4. TOAI_MONG -> 5. HUYEN_CO -> 6. LONG_NGAM -> 7. HUYET_HA -> 8. ANY_DPS.
 */
export function computeScrimShortage(
  layout: readonly FormationDivisionConfig[],
  roster: ReadonlyArray<{
    sectCode?: SectCode;
    sect_code?: SectCode;
    status?: string;
  }>
): ScrimShortageResult {
  const activeDivisions = layout.filter((d) => d.teams.length > 0);
  const totalTeams = activeDivisions.reduce((sum, d) => sum + d.teams.length, 0);
  const requiredPlayers = REQUIRED_TEAM_COUNT * TEAM_RULES.TEAM_SIZE;

  const counts = createEmptySectCounts();
  let currentPlayers = 0;

  for (const item of roster) {
    if (item.status && item.status !== "JOIN") continue;
    const sect = item.sectCode ?? item.sect_code;
    if (!sect || !Object.prototype.hasOwnProperty.call(counts, sect)) continue;
    counts[sect] += 1;
    currentPlayers += 1;
  }

  const totalMissing = Math.max(0, requiredPlayers - currentPlayers);
  const isTeamCountShort = totalTeams < REQUIRED_TEAM_COUNT;

  const combatDivs = activeDivisions.filter((d) => getDivisionMode(d) === "COMBAT");
  const towerDivs = activeDivisions.filter((d) => getDivisionMode(d) === "TOWER");
  const activeCombatDivs = combatDivs.length;
  const hasTower = towerDivs.length > 0;
  const towerTeamCount = towerDivs.reduce((sum, d) => sum + d.teams.length, 0);
  const combatTeamCount = combatDivs.reduce((sum, d) => sum + d.teams.length, 0);

  const targets: Record<SectCode, number> = {
    TO_VAN: REQUIRED_TEAM_COUNT * TEAM_RULES.REQUIRED_TO_VAN_PER_TEAM, // 20
    THIET_Y: activeCombatDivs + (hasTower ? 1 : 0),
    CUU_LINH: combatTeamCount,
    TOAI_MONG: activeCombatDivs,
    HUYEN_CO: 2 * towerTeamCount,
    LONG_NGAM: towerTeamCount,
    HUYET_HA: combatTeamCount,
    THAN_TUONG: 0,
  };

  const rawDeficitBySect = createEmptySectCounts();
  for (const code of Object.keys(targets) as SectCode[]) {
    rawDeficitBySect[code] = Math.max(0, targets[code] - counts[code]);
  }

  const hasCoreSectShortage =
    rawDeficitBySect.TO_VAN > 0 ||
    rawDeficitBySect.THIET_Y > 0 ||
    rawDeficitBySect.CUU_LINH > 0 ||
    rawDeficitBySect.TOAI_MONG > 0 ||
    rawDeficitBySect.HUYEN_CO > 0 ||
    rawDeficitBySect.LONG_NGAM > 0;

  // Phân bổ totalMissing theo thứ tự ưu tiên vào missingBySect
  const missingBySect = createEmptySlotMap();
  let remainingToAllocate = totalMissing;

  for (const sect of PRIORITY_RECRUIT_ORDER) {
    if (remainingToAllocate <= 0) break;
    const need = rawDeficitBySect[sect];
    if (need <= 0) continue;
    const take = Math.min(need, remainingToAllocate);
    missingBySect[sect] = take;
    remainingToAllocate -= take;
  }

  if (remainingToAllocate > 0) {
    missingBySect.ANY_DPS = remainingToAllocate;
  }

  // Cảnh báo nếu thiếu phái lõi (TV, TY...) vượt quá số slot trống tổng
  const coreExcessWarnings: string[] = [];
  const totalRawPriorityNeed = PRIORITY_RECRUIT_ORDER.reduce(
    (sum, sect) => sum + rawDeficitBySect[sect],
    0
  );

  if (totalRawPriorityNeed > totalMissing) {
    const unallocatedParts: string[] = [];
    for (const sect of ["TO_VAN", "THIET_Y", "CUU_LINH", "TOAI_MONG", "HUYEN_CO", "LONG_NGAM"] as SectCode[]) {
      const unallocated = rawDeficitBySect[sect] - missingBySect[sect];
      if (unallocated > 0) {
        unallocatedParts.push(`${unallocated} ${SECTS[sect].shortName}`);
      }
    }
    const currentDps = Math.max(0, currentPlayers - counts.TO_VAN - counts.THIET_Y);
    const targetDpsCap = Math.max(0, requiredPlayers - targets.TO_VAN - targets.THIET_Y);
    const surplusDps = Math.max(0, currentDps - targetDpsCap);
    if (unallocatedParts.length > 0) {
      coreExcessWarnings.push(
        surplusDps > 0
          ? `Thiếu thêm ${unallocatedParts.join(" & ")}, đang dư ${surplusDps} DPS so với khung chuẩn.`
          : `Thiếu thêm ${unallocatedParts.join(" & ")} so với khung chuẩn.`
      );
    }
  }

  // Tóm tắt tiếng Việt ngắn gọn
  const summaryLines: string[] = [];
  if (isTeamCountShort) {
    summaryLines.push(
      `Bố cục hiện có ${totalTeams}/${REQUIRED_TEAM_COUNT} team — cần đủ ${REQUIRED_TEAM_COUNT} team (${requiredPlayers} người).`
    );
  }

  if (totalMissing > 0) {
    const slotBadges = GUEST_SLOT_ORDER.filter((k) => missingBySect[k] > 0).map((k) => {
      const label = k === "ANY_DPS" ? "DPS tự do" : SECTS[k].shortName;
      return `${missingBySect[k]} ${label}`;
    });
    summaryLines.push(
      `${currentPlayers}/${requiredPlayers} người — thiếu ${totalMissing}: ${slotBadges.join(" · ")}.`
    );
  } else if (hasCoreSectShortage) {
    const coreParts = (["TO_VAN", "THIET_Y", "CUU_LINH", "TOAI_MONG", "HUYEN_CO", "LONG_NGAM"] as SectCode[])
      .filter((s) => rawDeficitBySect[s] > 0)
      .map((s) => `${rawDeficitBySect[s]} ${SECTS[s].shortName}`);
    summaryLines.push(
      `Đủ ${currentPlayers}/${requiredPlayers} người nhưng đang lệch phái (thiếu ${coreParts.join(" · ")}).`
    );
  }

  for (const w of coreExcessWarnings) {
    summaryLines.push(w);
  }

  const cmdParts = GUEST_SLOT_ORDER.filter((k) => missingBySect[k] > 0).map(
    (k) => `${SLOT_OPTION_CLI_MAP[k]}:${missingBySect[k]}`
  );
  const suggestedCommand =
    cmdParts.length > 0
      ? `/tuyen-scrim ${cmdParts.join(" ")}`
      : `/tuyen-scrim any_dps:1`;

  return {
    totalTeams,
    requiredPlayers,
    currentPlayers,
    totalMissing,
    isTeamCountShort,
    hasCoreSectShortage,
    missingBySect,
    rawDeficitBySect,
    coreExcessWarnings,
    summaryLines,
    suggestedCommand,
  };
}
