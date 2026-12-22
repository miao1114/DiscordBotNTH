import { SECTS, SectCode, TEAM_RULES, ToVanSkillType } from "./constants";
import {
  DpsRuleItem,
  FormationDivisionConfig,
  REQUIRED_TEAM_COUNT,
  getDivisionMode,
} from "./divisionConfig";

export type ValidationLevel = "error" | "warning";
export type ValidationScope = "TEAM" | "DIVISION" | "FORMATION";

export interface FormationValidationIssue {
  level: ValidationLevel;
  scope: ValidationScope;
  divisionIndex: number;
  teamIndex?: number;
  code: string;
  message: string;
}

export interface FormationSlotInput {
  divisionIndex: number;
  teamIndex: number;
  slotIndex: number;
  discordId: string | null;
  sectCode: SectCode | null;
  assignedSkill?: string | null;
}

export function normalizeToVanSkill(raw?: string | null): ToVanSkillType | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "luu_phong" || normalized === "lưu phong" || normalized === "luu phong") {
    return "LUU_PHONG";
  }
  if (
    normalized === "truong_ca_diep_vu" ||
    normalized.includes("trường ca") ||
    normalized.includes("điệp vũ") ||
    normalized.includes("truong ca")
  ) {
    return "TRUONG_CA_DIEP_VU";
  }
  return null;
}

function formatDpsRuleTarget(rule: DpsRuleItem, level: ValidationLevel): string {
  const sectName = SECTS[rule.sectCode].name;
  const kind = level === "error" ? "Bắt buộc" : "Ưu tiên";
  return `${kind} tối thiểu ${rule.count} ${sectName}`;
}

const COMBAT_EXTRA_DPS_CHECK: readonly SectCode[] = [
  "CUU_LINH",
  "THAN_TUONG",
  "HUYET_HA",
  "HUYEN_CO",
];

/**
 * Kiểm tra toàn bộ luật cứng & khuyến nghị chiến thuật trên bố cục 1-based.
 * - Bắt buộc tổng team hoạt động === 10 (60 người) cho cả Bang Chiến & Scrim.
 * - Bỏ qua các đoàn có 0 team (VD: Flex (0) khi chọn 4 Trụ).
 * - Phân tách luật `TOWER` (miễn trùng Huyền Cơ, miễn Cửu Linh mặc định) và `COMBAT`
 *   (chống trùng cả 6 phái DPS trong cùng 1 team, Cửu Linh cấp đoàn/team, Sát thủ cấp đoàn).
 */
export function validateFormation(
  layout: readonly FormationDivisionConfig[],
  slots: readonly FormationSlotInput[]
): FormationValidationIssue[] {
  const issues: FormationValidationIssue[] = [];

  const activeTeams = layout.reduce((sum, d) => sum + d.teams.length, 0);
  if (activeTeams !== REQUIRED_TEAM_COUNT) {
    issues.push({
      level: "error",
      scope: "FORMATION",
      divisionIndex: 0,
      code: "FORMATION_TEAM_COUNT_INVALID",
      message: `Đội hình Bang Chiến & Scrim bắt buộc đủ ${REQUIRED_TEAM_COUNT} team (${
        REQUIRED_TEAM_COUNT * TEAM_RULES.TEAM_SIZE
      } người) — hiện có ${activeTeams}/${REQUIRED_TEAM_COUNT} team.`,
    });
  }

  const activeSlots = slots.filter(
    (s) =>
      typeof s.discordId === "string" &&
      s.discordId.trim().length > 0 &&
      s.divisionIndex >= 1 &&
      s.teamIndex >= 1 &&
      s.sectCode !== null
  );

  for (const division of layout) {
    if (division.teams.length === 0) {
      continue;
    }

    const mode = getDivisionMode(division);
    const teamIndices = new Set(division.teams.map((t) => t.teamIndex));
    const divSlots = activeSlots.filter(
      (s) => s.divisionIndex === division.divisionIndex && teamIndices.has(s.teamIndex)
    );

    if (divSlots.length === 0) {
      continue;
    }

    // 1. Kiểm tra cấp Đoàn: tối thiểu Thiết Y
    const minThietY = Math.max(TEAM_RULES.MIN_THIET_Y_PER_DIVISION, division.minThietY || 1);
    const thietYCount = divSlots.filter((s) => s.sectCode === "THIET_Y").length;
    if (thietYCount < minThietY) {
      issues.push({
        level: "error",
        scope: "DIVISION",
        divisionIndex: division.divisionIndex,
        code: "DIVISION_MIN_THIET_Y",
        message:
          minThietY === 1
            ? `${division.name}: Bắt buộc ít nhất 1 Thiết Y (hiện có ${thietYCount}).`
            : `${division.name}: Bắt buộc ít nhất ${minThietY} Thiết Y (hiện có ${thietYCount}).`,
      });
    }

    // 2. DPS Bắt buộc & Ưu tiên phạm vi Cả Đoàn
    let hasCustomDivClReq = false;
    for (const rule of division.requiredDps) {
      if (rule.scope !== "PER_DIVISION") continue;
      if (rule.sectCode === "CUU_LINH") hasCustomDivClReq = true;
      const count = divSlots.filter((s) => s.sectCode === rule.sectCode).length;
      if (count < rule.count) {
        issues.push({
          level: "error",
          scope: "DIVISION",
          divisionIndex: division.divisionIndex,
          code: "DIVISION_REQUIRED_DPS",
          message: `${division.name}: ${formatDpsRuleTarget(rule, "error")} (hiện có ${count}/${rule.count}).`,
        });
      }
    }

    for (const rule of division.preferredDps) {
      if (rule.scope !== "PER_DIVISION") continue;
      const count = divSlots.filter((s) => s.sectCode === rule.sectCode).length;
      if (count < rule.count) {
        issues.push({
          level: "warning",
          scope: "DIVISION",
          divisionIndex: division.divisionIndex,
          code: "DIVISION_PREFERRED_DPS",
          message: `${division.name}: ${formatDpsRuleTarget(rule, "warning")} (hiện có ${count}/${rule.count}).`,
        });
      }
    }

    // Luật mặc định cấp Đoàn cho COMBAT: Cửu Linh & Sát thủ cấp đoàn
    if (mode === "COMBAT") {
      if (!hasCustomDivClReq) {
        const divClCount = divSlots.filter((s) => s.sectCode === "CUU_LINH").length;
        if (divClCount === 0) {
          issues.push({
            level: "error",
            scope: "DIVISION",
            divisionIndex: division.divisionIndex,
            code: "COMBAT_DIVISION_MISSING_CUU_LINH",
            message: `${division.name}: Đoàn Đánh bắt buộc có ít nhất 1 Cửu Linh.`,
          });
        }
      }

      const tmCount = divSlots.filter((s) => s.sectCode === "TOAI_MONG").length;
      const overflowAssassinCount = divSlots.filter(
        (s) => s.sectCode === "LONG_NGAM" || s.sectCode === "HUYEN_CO"
      ).length;

      if (tmCount + overflowAssassinCount === 0) {
        issues.push({
          level: "warning",
          scope: "DIVISION",
          divisionIndex: division.divisionIndex,
          code: "COMBAT_DIVISION_MISSING_ASSASSIN",
          message: `${division.name}: Đoàn Đánh chưa có Sát thủ nào (nên có ít nhất 1 Toái Mộng hoặc Long Ngâm / Huyền Cơ).`,
        });
      } else if (tmCount === 0 && overflowAssassinCount > 0) {
        issues.push({
          level: "warning",
          scope: "DIVISION",
          divisionIndex: division.divisionIndex,
          code: "COMBAT_DIVISION_NO_TOAI_MONG",
          message: `${division.name}: Chưa có Toái Mộng (đang dùng ${overflowAssassinCount} Long Ngâm / Huyền Cơ thay thế).`,
        });
      }
    }

    // 3. Kiểm tra cấp Team
    for (const team of division.teams) {
      const teamSlots = divSlots.filter((s) => s.teamIndex === team.teamIndex);
      if (teamSlots.length === 0) continue;

      if (teamSlots.length > TEAM_RULES.TEAM_SIZE) {
        issues.push({
          level: "error",
          scope: "TEAM",
          divisionIndex: division.divisionIndex,
          teamIndex: team.teamIndex,
          code: "TEAM_OVER_CAPACITY",
          message: `${team.name}: Vượt quá ${TEAM_RULES.TEAM_SIZE} người (${teamSlots.length}).`,
        });
      } else if (teamSlots.length < TEAM_RULES.TEAM_SIZE) {
        issues.push({
          level: "warning",
          scope: "TEAM",
          divisionIndex: division.divisionIndex,
          teamIndex: team.teamIndex,
          code: "TEAM_INCOMPLETE",
          message: `${team.name}: Mới xếp ${teamSlots.length}/${TEAM_RULES.TEAM_SIZE} người.`,
        });
      }

      const toVanSlots = teamSlots.filter((s) => s.sectCode === "TO_VAN");
      if (toVanSlots.length > TEAM_RULES.REQUIRED_TO_VAN_PER_TEAM) {
        issues.push({
          level: "error",
          scope: "TEAM",
          divisionIndex: division.divisionIndex,
          teamIndex: team.teamIndex,
          code: "TEAM_TOO_MANY_TO_VAN",
          message: `${team.name}: Bắt buộc đúng 2 Tố Vấn (hiện có ${toVanSlots.length}).`,
        });
      } else if (toVanSlots.length < TEAM_RULES.REQUIRED_TO_VAN_PER_TEAM) {
        issues.push({
          level: "warning",
          scope: "TEAM",
          divisionIndex: division.divisionIndex,
          teamIndex: team.teamIndex,
          code: "TEAM_MISSING_TO_VAN",
          message: `${team.name}: Bắt buộc 2 Tố Vấn (hiện có ${toVanSlots.length}/2).`,
        });
      } else {
        const skills = toVanSlots.map((s) => normalizeToVanSkill(s.assignedSkill));
        const hasMissing = skills.some((sk) => sk === null);
        const isDuplicate = skills[0] !== null && skills[0] === skills[1];
        if (hasMissing || isDuplicate) {
          issues.push({
            level: "warning",
            scope: "TEAM",
            divisionIndex: division.divisionIndex,
            teamIndex: team.teamIndex,
            code: "TEAM_TO_VAN_SKILL_CONFLICT",
            message: `${team.name}: Cần đủ 1 Lưu Phong và 1 Trường Ca / Điệp Vũ cho 2 Tố Vấn.`,
          });
        }
      }

      const toaiMongCount = teamSlots.filter((s) => s.sectCode === "TOAI_MONG").length;
      if (toaiMongCount > TEAM_RULES.MAX_TOAI_MONG_PER_TEAM) {
        issues.push({
          level: "error",
          scope: "TEAM",
          divisionIndex: division.divisionIndex,
          teamIndex: team.teamIndex,
          code: "TEAM_DUPLICATE_TOAI_MONG",
          message: `${team.name}: Tối đa 1 Toái Mộng mỗi team (hiện có ${toaiMongCount}).`,
        });
      }

      const longNgamCount = teamSlots.filter((s) => s.sectCode === "LONG_NGAM").length;
      if (longNgamCount > TEAM_RULES.MAX_LONG_NGAM_PER_TEAM) {
        issues.push({
          level: "error",
          scope: "TEAM",
          divisionIndex: division.divisionIndex,
          teamIndex: team.teamIndex,
          code: "TEAM_DUPLICATE_LONG_NGAM",
          message: `${team.name}: Tối đa 1 Long Ngâm mỗi team (hiện có ${longNgamCount}).`,
        });
      }

      // Chống trùng cả 6 phái DPS ở COMBAT (miễn trừ Huyền Cơ & Cửu Linh mặc định ở TOWER)
      if (mode === "COMBAT") {
        for (const dpsCode of COMBAT_EXTRA_DPS_CHECK) {
          const cnt = teamSlots.filter((s) => s.sectCode === dpsCode).length;
          if (cnt > 1) {
            issues.push({
              level: "warning",
              scope: "TEAM",
              divisionIndex: division.divisionIndex,
              teamIndex: team.teamIndex,
              code: "TEAM_DUPLICATE_DPS",
              message: `${team.name}: Đang trùng ${cnt} ${SECTS[dpsCode].name} trong team Đánh (khuyến nghị tối đa 1 mỗi phái DPS).`,
            });
          }
        }
      }

      for (const rule of division.requiredDps) {
        if (rule.scope !== "PER_TEAM") continue;
        const count = teamSlots.filter((s) => s.sectCode === rule.sectCode).length;
        if (count < rule.count) {
          issues.push({
            level: "error",
            scope: "TEAM",
            divisionIndex: division.divisionIndex,
            teamIndex: team.teamIndex,
            code: "TEAM_REQUIRED_DPS",
            message: `${team.name}: ${formatDpsRuleTarget(rule, "error")} (hiện có ${count}/${rule.count}).`,
          });
        }
      }

      let hasCustomTeamClPref = false;
      for (const rule of division.preferredDps) {
        if (rule.scope !== "PER_TEAM") continue;
        if (rule.sectCode === "CUU_LINH") hasCustomTeamClPref = true;
        const count = teamSlots.filter((s) => s.sectCode === rule.sectCode).length;
        if (count < rule.count) {
          issues.push({
            level: "warning",
            scope: "TEAM",
            divisionIndex: division.divisionIndex,
            teamIndex: team.teamIndex,
            code: "TEAM_PREFERRED_DPS",
            message: `${team.name}: ${formatDpsRuleTarget(rule, "warning")} (hiện có ${count}/${rule.count}).`,
          });
        }
      }

      if (mode === "COMBAT" && !hasCustomTeamClPref) {
        const teamClCount = teamSlots.filter((s) => s.sectCode === "CUU_LINH").length;
        if (teamClCount === 0) {
          issues.push({
            level: "warning",
            scope: "TEAM",
            divisionIndex: division.divisionIndex,
            teamIndex: team.teamIndex,
            code: "TEAM_MISSING_CUU_LINH",
            message: `${team.name}: Team Đánh đang thiếu Cửu Linh (ưu tiên tối thiểu 1).`,
          });
        }
      }
    }
  }

  return issues;
}
