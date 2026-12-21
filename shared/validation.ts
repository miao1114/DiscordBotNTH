import { SECTS, SectCode, TEAM_RULES, ToVanSkillType } from "./constants";
import { DpsRuleItem, FormationDivisionConfig } from "./divisionConfig";

export type ValidationLevel = "error" | "warning";
export type ValidationScope = "TEAM" | "DIVISION";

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

/**
 * Kiểm tra toàn bộ luật cứng & khuyến nghị chiến thuật trên bố cục 1-based.
 * - `error`: Vi phạm luật cứng hoặc DPS bắt buộc.
 * - `warning`: Team chưa đủ 6 người, thiếu/trùng skill Tố Vấn, hoặc chưa đạt DPS ưu tiên.
 */
export function validateFormation(
  layout: readonly FormationDivisionConfig[],
  slots: readonly FormationSlotInput[]
): FormationValidationIssue[] {
  const issues: FormationValidationIssue[] = [];

  const activeSlots = slots.filter(
    (s) =>
      typeof s.discordId === "string" &&
      s.discordId.trim().length > 0 &&
      s.divisionIndex >= 1 &&
      s.teamIndex >= 1 &&
      s.sectCode !== null
  );

  for (const division of layout) {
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
    for (const rule of division.requiredDps) {
      if (rule.scope !== "PER_DIVISION") continue;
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

      for (const rule of division.preferredDps) {
        if (rule.scope !== "PER_TEAM") continue;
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
    }
  }

  return issues;
}
