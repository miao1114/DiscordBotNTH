export type MatchOutcome = "WIN" | "LOSS";

export interface MatchResultDto {
  result: MatchOutcome;
  opponentName: string | null;
  notes: string | null;
  screenshotUrl: string | null;
}

export const MATCH_BUCKET = "match-results";
export const MAX_SCREENSHOT_BYTES = 2 * 1024 * 1024;

/** Nhận dạng ảnh bằng magic bytes, không tin MIME do client khai. */
export function sniffImage(bytes: Uint8Array): { ext: string; mime: string } | null {
  const starts = (sig: number[], at = 0) => sig.every((b, i) => bytes[at + i] === b);
  if (starts([0x89, 0x50, 0x4e, 0x47])) return { ext: "png", mime: "image/png" };
  if (starts([0xff, 0xd8, 0xff])) return { ext: "jpg", mime: "image/jpeg" };
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

/** Tỉ lệ thắng chỉ tính trên các trận đã nhập kết quả. */
export function winStats(events: ReadonlyArray<{ matchResult?: { result: MatchOutcome } | null }>) {
  const played = events.filter((e) => e.matchResult);
  const wins = played.filter((e) => e.matchResult!.result === "WIN").length;
  return {
    total: played.length,
    wins,
    losses: played.length - wins,
    rate: played.length ? Math.round((wins / played.length) * 100) : null,
  };
}
