/** Chuẩn hoá câu nhắc: không phân biệt hoa thường, khoảng trắng thừa hay cách gõ dấu (NFC/NFD). */
export function normalizeTrigger(text: string): string {
  return text.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

export const MIN_TRIGGER_LENGTH = 6;

// Câu xã giao hay gặp: cho làm câu nhắc thì bot sẽ chen vào chat thường
const COMMON_PHRASES = new Set(
  [
    "đúng rồi", "vip vậy", "hay quá", "chuẩn rồi", "chuẩn luôn", "ok luôn", "đỉnh quá",
    "được rồi", "cảm ơn", "cảm ơn bạn", "cảm ơn nhé", "xin chào", "chào mọi người",
    "không sao", "đi thôi", "ngủ ngon", "vậy hả", "thế à bạn", "tuyệt vời", "hahaha",
  ].map(normalizeTrigger)
);

export function isCommonPhrase(trigger: string): boolean {
  return COMMON_PHRASES.has(trigger);
}
