import { APIMessageComponentEmoji } from "discord.js";
import { SECTS, SECT_LIST, SectCode, SectMeta, TEAM_RULES } from "../../../shared/constants";

export { SECTS, SECT_LIST, TEAM_RULES };
export type { SectCode, SectMeta };

export type GuestSlotKey = SectCode | "ANY_DPS";

export const SUPPORT_TANK_SECTS: SectCode[] = ["TO_VAN", "THIET_Y"];
export const DPS_SECT_ORDER: SectCode[] = [
  "HUYET_HA",
  "CUU_LINH",
  "THAN_TUONG",
  "HUYEN_CO",
  "TOAI_MONG",
  "LONG_NGAM",
];
export const DISPLAY_SECT_ORDER: SectCode[] = [...SUPPORT_TANK_SECTS, ...DPS_SECT_ORDER];
export const GUEST_SLOT_ORDER: GuestSlotKey[] = [...DISPLAY_SECT_ORDER, "ANY_DPS"];

export function isDpsSect(code: SectCode): boolean {
  return SECTS[code].role === "DPS";
}

/**
 * Trả về chuỗi emoji để hiển thị trong tin nhắn Discord.
 * Nếu đã cấu hình Application Emoji trong .env thì dùng, chưa có thì fallback về Unicode emoji.
 */
export function getSectEmoji(code: SectCode): string {
  const meta = SECTS[code];
  const fromEnv = process.env[meta.envEmojiKey];
  return fromEnv && fromEnv.trim().length > 0 ? fromEnv.trim() : meta.fallbackEmoji;
}

/**
 * Parse emoji dạng `<:name:id>` hoặc `<a:name:id>` để gắn vào Button / StringSelectMenu option.
 */
export function getSectComponentEmoji(code: SectCode): APIMessageComponentEmoji | string {
  const raw = getSectEmoji(code);
  const match = raw.match(/^<(a?):([a-zA-Z0-9_]+):(\d+)>$/);
  if (match) {
    return {
      animated: match[1] === "a",
      name: match[2],
      id: match[3],
    };
  }
  return SECTS[code].fallbackEmoji;
}

export function formatSectLabel(code: SectCode): string {
  return `${getSectEmoji(code)} ${SECTS[code].name}`;
}

export function getSlotLabel(slotKey: GuestSlotKey): string {
  if (slotKey === "ANY_DPS") return "DPS tự do";
  return SECTS[slotKey].name;
}

export function getSlotEmoji(slotKey: GuestSlotKey): string {
  if (slotKey === "ANY_DPS") return "⚔️";
  return getSectEmoji(slotKey);
}

export function getSlotComponentEmoji(slotKey: GuestSlotKey): APIMessageComponentEmoji | string {
  if (slotKey === "ANY_DPS") return "⚔️";
  return getSectComponentEmoji(slotKey);
}
