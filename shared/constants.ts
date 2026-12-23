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
