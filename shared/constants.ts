export type SectCode =
  | "TO_VAN"
  | "THIET_Y"
  | "CUU_LINH"
  | "THAN_TUONG"
  | "HUYET_HA"
  | "TOAI_MONG"
  | "LONG_NGAM"
  | "HUYEN_CO";

export type SectRole = "HEALER" | "TANK" | "DPS";

export type ToVanSkillType = "LUU_PHONG" | "TRUONG_CA_DIEP_VU";

export type SkillCode =
  | "LUU_PHONG"
  | "TRUONG_CA"
  | "DIEP_VU"
  | "QUAN_THIEN"
  | "KIEM_PHA"
  | "THAI_CUC_DO"
  | "QUAN_QUANG"
  | "PHAP_THIEN"
  | "CUU_THIEN"
  | "TUYET_KI_PHAI"
  | "VAN_KIEM_QUYET"
  | "BANG_HOA"
  | "GAY_KHI";

export type SkillGroup = "TO_VAN" | "PRIORITY" | "OPTIONAL";

export interface SkillMeta {
  code: SkillCode;
  label: string;
  group: SkillGroup;
  colorHex: string;
  borderHex: string;
  bgRgba: string;
  bgGradient?: string;
  textHex: string;
}

export const SKILLS: Record<SkillCode, SkillMeta> = {
  // Nhóm Tố Vấn (nhẹ nhàng, tách rõ với Vạn Kiếm Quyết)
  LUU_PHONG: {
    code: "LUU_PHONG",
    label: "Lưu Phong",
    group: "TO_VAN",
    colorHex: "#F472B6",
    borderHex: "#F472B6",
    bgRgba: "rgba(244, 114, 182, 0.16)",
    textHex: "#FBCFE8",
  },
  TRUONG_CA: {
    code: "TRUONG_CA",
    label: "Trường Ca",
    group: "TO_VAN",
    colorHex: "#E879F9",
    borderHex: "#E879F9",
    bgRgba: "rgba(232, 121, 249, 0.16)",
    textHex: "#F5D0FE",
  },
  DIEP_VU: {
    code: "DIEP_VU",
    label: "Điệp Vũ",
    group: "TO_VAN",
    colorHex: "#E879F9",
    borderHex: "#E879F9",
    bgRgba: "rgba(232, 121, 249, 0.16)",
    textHex: "#F5D0FE",
  },
  // Nhóm ưu tiên theo Đoàn (TOWER / COMBAT)
  QUAN_THIEN: {
    code: "QUAN_THIEN",
    label: "Quần Thiên",
    group: "PRIORITY",
    colorHex: "#F59E0B",
    borderHex: "#F59E0B",
    bgRgba: "rgba(245, 158, 11, 0.22)",
    textHex: "#FDE68A",
  },
  KIEM_PHA: {
    code: "KIEM_PHA",
    label: "Kiếm Phá",
    group: "PRIORITY",
    colorHex: "#7DD3FC",
    borderHex: "#7DD3FC",
    bgRgba: "rgba(125, 211, 252, 0.20)",
    textHex: "#E0F2FE",
  },
  THAI_CUC_DO: {
    code: "THAI_CUC_DO",
    label: "Thái Cực Đồ",
    group: "PRIORITY",
    colorHex: "#EAB308",
    borderHex: "#EAB308",
    bgRgba: "rgba(234, 179, 8, 0.22)",
    textHex: "#FEF08A",
  },
  QUAN_QUANG: {
    code: "QUAN_QUANG",
    label: "Quân Quang",
    group: "PRIORITY",
    colorHex: "#F87171",
    borderHex: "#F87171",
    bgRgba: "rgba(248, 113, 113, 0.18)",
    textHex: "#FECACA",
  },
  PHAP_THIEN: {
    code: "PHAP_THIEN",
    label: "Pháp Thiên",
    group: "PRIORITY",
    colorHex: "#DC2626",
    borderHex: "#DC2626",
    bgRgba: "rgba(220, 38, 38, 0.34)",
    textHex: "#FEE2E2",
  },
  CUU_THIEN: {
    code: "CUU_THIEN",
    label: "Cửu Thiên",
    group: "PRIORITY",
    colorHex: "#B45309",
    borderHex: "#D97706",
    bgRgba: "rgba(180, 83, 9, 0.32)",
    textHex: "#FED7AA",
  },
  TUYET_KI_PHAI: {
    code: "TUYET_KI_PHAI",
    label: "Tuyệt Kĩ Phái",
    group: "PRIORITY",
    colorHex: "#E11D48",
    borderHex: "#F43F5E",
    bgRgba: "rgba(159, 18, 57, 0.38)",
    textHex: "#FFE4E6",
  },
  // Nhóm tùy chọn (không ưu tiên phái, không áp luật ràng buộc)
  VAN_KIEM_QUYET: {
    code: "VAN_KIEM_QUYET",
    label: "Vạn Kiếm Quyết",
    group: "OPTIONAL",
    colorHex: "#DB2777",
    borderHex: "#EC4899",
    bgRgba: "rgba(219, 39, 119, 0.34)",
    textHex: "#FCE7F3",
  },
  BANG_HOA: {
    code: "BANG_HOA",
    label: "Băng Hỏa",
    group: "OPTIONAL",
    colorHex: "#06B6D4",
    borderHex: "#22D3EE",
    bgRgba: "rgba(6, 182, 212, 0.22)",
    textHex: "#CFFAFE",
  },
  GAY_KHI: {
    code: "GAY_KHI",
    label: "Gậy Khỉ",
    group: "OPTIONAL",
    colorHex: "#EA580C",
    borderHex: "#FB923C",
    bgRgba: "rgba(234, 88, 12, 0.28)",
    bgGradient:
      "linear-gradient(135deg, rgba(234, 88, 12, 0.36), rgba(220, 38, 38, 0.28), rgba(234, 179, 8, 0.28))",
    textHex: "#FFEDD5",
  },
};

export const SKILL_LIST: SkillMeta[] = Object.values(SKILLS);

export const TO_VAN_SKILL_CODES: readonly SkillCode[] = [
  "LUU_PHONG",
  "TRUONG_CA",
  "DIEP_VU",
] as const;

export const PRIORITY_SKILL_CODES: readonly SkillCode[] = [
  "QUAN_THIEN",
  "KIEM_PHA",
  "THAI_CUC_DO",
  "QUAN_QUANG",
  "PHAP_THIEN",
  "CUU_THIEN",
  "TUYET_KI_PHAI",
] as const;

export const OPTIONAL_SKILL_CODES: readonly SkillCode[] = [
  "VAN_KIEM_QUYET",
  "BANG_HOA",
  "GAY_KHI",
] as const;

export function isTruongCaGroupSkill(
  code: SkillCode | null | undefined
): boolean {
  return code === "TRUONG_CA" || code === "DIEP_VU";
}

function normalizeSkillToken(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Chuẩn hóa chuỗi skill cũ/mới (enum hoặc nhãn tiếng Việt có/không dấu) về `SkillCode`.
 * Tương thích ngược: `TRUONG_CA_DIEP_VU` hoặc `"Trường Ca / Điệp Vũ"` -> `"TRUONG_CA"`.
 */
export function normalizeSkillCode(raw?: string | null): SkillCode | null {
  if (!raw) return null;
  const token = normalizeSkillToken(raw);
  if (!token) return null;

  if (token === "luu_phong" || token.includes("luu_phong")) {
    return "LUU_PHONG";
  }
  // Kiểm tra truong_ca trước diep_vu để dữ liệu cũ "Trường Ca / Điệp Vũ" luôn map về TRUONG_CA
  if (
    token === "truong_ca_diep_vu" ||
    token === "truong_ca" ||
    token.includes("truong_ca")
  ) {
    return "TRUONG_CA";
  }
  if (token === "diep_vu" || token.includes("diep_vu")) {
    return "DIEP_VU";
  }
  if (token === "quan_thien" || token.includes("quan_thien")) {
    return "QUAN_THIEN";
  }
  if (token === "kiem_pha" || token.includes("kiem_pha")) {
    return "KIEM_PHA";
  }
  if (token === "thai_cuc_do" || token.includes("thai_cuc_do")) {
    return "THAI_CUC_DO";
  }
  if (token === "quan_quang" || token.includes("quan_quang")) {
    return "QUAN_QUANG";
  }
  if (token === "phap_thien" || token.includes("phap_thien")) {
    return "PHAP_THIEN";
  }
  if (token === "cuu_thien" || token.includes("cuu_thien")) {
    return "CUU_THIEN";
  }
  if (
    token === "tuyet_ki_phai" ||
    token === "tuyet_ky_phai" ||
    token.includes("tuyet_ki_phai") ||
    token.includes("tuyet_ky_phai")
  ) {
    return "TUYET_KI_PHAI";
  }
  if (token === "van_kiem_quyet" || token.includes("van_kiem_quyet")) {
    return "VAN_KIEM_QUYET";
  }
  if (token === "bang_hoa" || token.includes("bang_hoa")) {
    return "BANG_HOA";
  }
  if (token === "gay_khi" || token.includes("gay_khi")) {
    return "GAY_KHI";
  }

  return null;
}

export const MAX_CUSTOM_SKILL_LENGTH = 18;
export const MAX_SLOT_NOTE_LENGTH = 40;

export function getSkillMeta(raw?: string | null): SkillMeta | null {
  const code = normalizeSkillCode(raw);
  return code ? SKILLS[code] : null;
}

export function getSkillLabel(raw?: string | null): string | null {
  const meta = getSkillMeta(raw);
  return meta ? meta.label : null;
}

export function isCustomSkill(raw?: string | null): boolean {
  return (
    typeof raw === "string" &&
    raw.trim().length > 0 &&
    normalizeSkillCode(raw) === null
  );
}

export function normalizeAssignedSkill(raw?: string | null): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const builtIn = normalizeSkillCode(trimmed);
  if (builtIn) return builtIn;
  return trimmed.slice(0, MAX_CUSTOM_SKILL_LENGTH);
}

export function normalizeSlotNote(raw?: string | null): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, MAX_SLOT_NOTE_LENGTH);
}

export interface SkillDisplayInfo {
  label: string;
  isCustom: boolean;
  meta: SkillMeta | null;
}

export function getSkillDisplay(raw?: string | null): SkillDisplayInfo | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const meta = getSkillMeta(trimmed);
  if (meta) {
    return {
      label: meta.label,
      isCustom: false,
      meta,
    };
  }
  return {
    label: trimmed.slice(0, MAX_CUSTOM_SKILL_LENGTH),
    isCustom: true,
    meta: null,
  };
}

export interface SectMeta {
  code: SectCode;
  name: string;
  shortName: string;
  role: SectRole;
  colorHex: string;
  iconFile: string;
  maxPerTeam: number | null; // null = không giới hạn cứng
  envEmojiKey: string;
  fallbackEmoji: string;
}

export const SECTS: Record<SectCode, SectMeta> = {
  TO_VAN: {
    code: "TO_VAN",
    name: "Tố Vấn",
    shortName: "TV",
    role: "HEALER",
    colorHex: "#E3778E",
    iconFile: "Icon_ToVan.png",
    maxPerTeam: 2,
    envEmojiKey: "EMOJI_TO_VAN",
    fallbackEmoji: "🌸",
  },
  THIET_Y: {
    code: "THIET_Y",
    name: "Thiết Y",
    shortName: "TY",
    role: "TANK",
    colorHex: "#D5872A",
    iconFile: "Icon_ThietY.png",
    maxPerTeam: null,
    envEmojiKey: "EMOJI_THIET_Y",
    fallbackEmoji: "🛡️",
  },
  CUU_LINH: {
    code: "CUU_LINH",
    name: "Cửu Linh",
    shortName: "CL",
    role: "DPS",
    colorHex: "#884495",
    iconFile: "Icon_CuuLinh.png",
    maxPerTeam: null,
    envEmojiKey: "EMOJI_CUU_LINH",
    fallbackEmoji: "🔮",
  },
  THAN_TUONG: {
    code: "THAN_TUONG",
    name: "Thần Tương",
    shortName: "TT",
    role: "DPS",
    colorHex: "#3A77DF",
    iconFile: "Icon_ThanTuong.png",
    maxPerTeam: null,
    envEmojiKey: "EMOJI_THAN_TUONG",
    fallbackEmoji: "🎻",
  },
  HUYET_HA: {
    code: "HUYET_HA",
    name: "Huyết Hà",
    shortName: "HH",
    role: "DPS",
    colorHex: "#B63223",
    iconFile: "Icon_HuyetHa.png",
    maxPerTeam: null,
    envEmojiKey: "EMOJI_HUYET_HA",
    fallbackEmoji: "🔥",
  },
  TOAI_MONG: {
    code: "TOAI_MONG",
    name: "Toái Mộng",
    shortName: "TM",
    role: "DPS",
    colorHex: "#6BB0C6",
    iconFile: "Icon_ToaiMong.png",
    maxPerTeam: 1,
    envEmojiKey: "EMOJI_TOAI_MONG",
    fallbackEmoji: "🗡️",
  },
  LONG_NGAM: {
    code: "LONG_NGAM",
    name: "Long Ngâm",
    shortName: "LN",
    role: "DPS",
    colorHex: "#3CB69F",
    iconFile: "Icon_LongNgam.png",
    maxPerTeam: 1,
    envEmojiKey: "EMOJI_LONG_NGAM",
    fallbackEmoji: "⚔️",
  },
  HUYEN_CO: {
    code: "HUYEN_CO",
    name: "Huyền Cơ",
    shortName: "HC",
    role: "DPS",
    colorHex: "#AF9445",
    iconFile: "Icon_HuyenCo.png",
    maxPerTeam: null,
    envEmojiKey: "EMOJI_HUYEN_CO",
    fallbackEmoji: "🦅",
  },
};

export const SECT_LIST: SectMeta[] = Object.values(SECTS);

export const TEAM_RULES = {
  TEAM_SIZE: 6,
  DEFAULT_TEAMS_COUNT: 10,
  DEFAULT_MAX_PARTICIPANTS: 60,
  REQUIRED_TO_VAN_PER_TEAM: 2,
  MIN_THIET_Y_PER_DIVISION: 1, // Mỗi Đoàn cùng vai trò tối thiểu 1 Thiết Y
  MAX_TOAI_MONG_PER_TEAM: 1,
  MAX_LONG_NGAM_PER_TEAM: 1,
} as const;

export type GuestSlotKey = SectCode | "ANY_DPS";

export const GUEST_SLOT_ORDER: readonly GuestSlotKey[] = [
  "TO_VAN",
  "THIET_Y",
  "HUYET_HA",
  "CUU_LINH",
  "THAN_TUONG",
  "HUYEN_CO",
  "TOAI_MONG",
  "LONG_NGAM",
  "ANY_DPS",
] as const;

export const MANUAL_DISCORD_ID_PREFIX = "manual:";

export function isManualTextDiscordId(
  discordId: string | null | undefined
): boolean {
  return (
    typeof discordId === "string" &&
    discordId.trim().startsWith(MANUAL_DISCORD_ID_PREFIX)
  );
}
