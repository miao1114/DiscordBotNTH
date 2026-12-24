/** Chuẩn hoá câu nhắc: không phân biệt hoa thường, khoảng trắng thừa hay cách gõ dấu (NFC/NFD). */
export function normalizeTrigger(text: string): string {
  return text.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}
