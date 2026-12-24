import { DAILY_RESET_HOUR_VN } from "../../../shared/dailyTasks";

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export type ParseVnDateTimeResult =
  | { ok: true; date: Date; unixSec: number }
  | { ok: false; error: string };

/**
 * Parse chuỗi ngày giờ định dạng chuẩn `DD/MM/YYYY HH:mm` theo múi giờ Việt Nam (UTC+7).
 * Bắt buộc năm 4 chữ số (2024-2100), tháng 01-12, ngày hợp lệ trong lịch dương.
 */
export function parseVnDateTime(input: string): ParseVnDateTimeResult {
  const trimmed = input.trim();
  const match = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/);

  if (!match) {
    return {
      ok: false,
      error:
        "❌ Sai định dạng ngày giờ! Vui lòng nhập đúng dạng `DD/MM/YYYY HH:mm` (năm đủ 4 chữ số).\n• Ví dụ đúng: `25/12/2026 20:30`",
    };
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);

  if (year < 2024 || year > 2100) {
    return {
      ok: false,
      error: `❌ Năm \`${year}\` không hợp lệ (chỉ chấp nhận từ 2024 đến 2100). Ví dụ đúng: \`25/12/2026 20:30\``,
    };
  }

  if (month < 1 || month > 12) {
    return {
      ok: false,
      error: `❌ Tháng \`${match[2]}\` không hợp lệ (phải từ 01 đến 12). Ví dụ đúng: \`25/12/2026 20:30\``,
    };
  }

  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return {
      ok: false,
      error: `❌ Giờ/phút \`${match[4]}:${match[5]}\` không hợp lệ (HH: 00-23, mm: 00-59). Ví dụ đúng: \`25/12/2026 20:30\``,
    };
  }

  // Kiểm tra ngày có tồn tại thực tế không (chống 30/02, 31/04...)
  const checkDate = new Date(Date.UTC(year, month - 1, day));
  if (
    checkDate.getUTCFullYear() !== year ||
    checkDate.getUTCMonth() !== month - 1 ||
    checkDate.getUTCDate() !== day
  ) {
    return {
      ok: false,
      error: `❌ Ngày \`${match[1]}/${match[2]}/${year}\` không tồn tại trong lịch! Ví dụ đúng: \`25/12/2026 20:30\``,
    };
  }

  const utcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0) - VN_OFFSET_MS;
  const date = new Date(utcMs);

  return {
    ok: true,
    date,
    unixSec: Math.floor(utcMs / 1000),
  };
}

export function toDiscordTimestamp(
  date: Date | string,
  style: "F" | "R" | "f" | "t" | "d" = "F"
): string {
  const ms = typeof date === "string" ? Date.parse(date) : date.getTime();
  const unix = Math.floor(ms / 1000);
  return `<t:${unix}:${style}>`;
}

function getVnComponents(date: Date) {
  const shifted = new Date(date.getTime() + VN_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    dayOfWeek: shifted.getUTCDay(), // 0 = CN, 6 = T7
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatVnDate(date: Date): string {
  const c = getVnComponents(date);
  return `${pad2(c.day)}/${pad2(c.month)}/${c.year}`;
}

export function formatVnDateTime(date: Date): string {
  const c = getVnComponents(date);
  return `${pad2(c.day)}/${pad2(c.month)}/${c.year} ${pad2(c.hour)}:${pad2(c.minute)}`;
}

/**
 * Tính thời gian trận Bang Chiến Thứ 7 gần nhất (20:00 Thứ 7 VN) và giờ chốt (17:00 Thứ 7 VN).
 * Nếu hiện tại đang là Thứ 7 nhưng trước 20:00 VN thì lấy luôn Thứ 7 hôm nay; từ 20:00 trở đi lấy Thứ 7 tuần kế.
 */
export function getNextSaturdayBangChienTimes(now = new Date()): {
  startTime: Date;
  lockTime: Date;
  dateLabel: string;
  dayStartIso: string;
  dayEndIso: string;
} {
  const vnNow = getVnComponents(now);
  let daysToAdd = (6 - vnNow.dayOfWeek + 7) % 7;
  if (daysToAdd === 0 && vnNow.hour >= 20) {
    daysToAdd = 7;
  }

  const targetMidnightUtc =
    Date.UTC(vnNow.year, vnNow.month - 1, vnNow.day + daysToAdd, 0, 0, 0, 0) - VN_OFFSET_MS;
  const targetDate = new Date(targetMidnightUtc);
  const targetParts = getVnComponents(targetDate);

  const startMs =
    Date.UTC(targetParts.year, targetParts.month - 1, targetParts.day, 20, 0, 0, 0) - VN_OFFSET_MS;
  const lockMs =
    Date.UTC(targetParts.year, targetParts.month - 1, targetParts.day, 17, 0, 0, 0) -
    VN_OFFSET_MS;
  const dayStartMs =
    Date.UTC(targetParts.year, targetParts.month - 1, targetParts.day, 0, 0, 0, 0) - VN_OFFSET_MS;
  const dayEndMs =
    Date.UTC(targetParts.year, targetParts.month - 1, targetParts.day, 23, 59, 59, 999) -
    VN_OFFSET_MS;

  return {
    startTime: new Date(startMs),
    lockTime: new Date(lockMs),
    dateLabel: `${pad2(targetParts.day)}/${pad2(targetParts.month)}/${targetParts.year}`,
    dayStartIso: new Date(dayStartMs).toISOString(),
    dayEndIso: new Date(dayEndMs).toISOString(),
  };
}

/**
 * Tính giờ chốt mặc định cho Scrim khi Leader bỏ trống `gio_chot`:
 * - Mặc định là 17:00:00 cùng ngày với `startTime` (giờ VN).
 * - Nếu 17:00 cùng ngày >= `startTime` (VD kèo sáng/trưa lúc 14:00): lùi về trước `startTime` 2 tiếng
 *   (hoặc 30 phút nếu sát giờ).
 * - Nếu mốc dự kiến đã qua so với `now` (VD tạo gấp lúc 17:30 cho trận 20:30 tối nay):
 *   chuyển sang trước `startTime` 30 phút nếu còn kịp, hoặc đặt bằng `startTime`, kèm cảnh báo rõ ràng.
 */
export function resolveDefaultScrimLockTime(
  startTime: Date,
  now = new Date()
): { lockTime: Date; warning?: string } {
  const startVn = getVnComponents(startTime);
  const sameDay17Ms =
    Date.UTC(startVn.year, startVn.month - 1, startVn.day, 17, 0, 0, 0) - VN_OFFSET_MS;

  const startMs = startTime.getTime();
  const nowMs = now.getTime();
  const twoHoursBeforeMs = startMs - 2 * 60 * 60 * 1000;
  const thirtyMinsBeforeMs = startMs - 30 * 60 * 1000;

  if (sameDay17Ms < startMs) {
    if (sameDay17Ms > nowMs) {
      return { lockTime: new Date(sameDay17Ms) };
    }
    if (thirtyMinsBeforeMs > nowMs) {
      return {
        lockTime: new Date(thirtyMinsBeforeMs),
        warning:
          "⚠️ Mốc mặc định **17:00 cùng ngày** đã qua nên hệ thống tạm đặt chốt sổ trước giờ đánh **30 phút** (bạn có thể nhập `gio_chot` thủ công hoặc dùng `/chot-bao-danh` bất cứ lúc nào).",
      };
    }
    return {
      lockTime: new Date(startMs),
      warning:
        "⚠️ Mốc mặc định **17:00 cùng ngày** đã qua và quá sát giờ đánh nên chốt sổ được đặt trùng giờ đánh (không khóa sớm ở quá khứ).",
    };
  }

  // Trường hợp 17:00 cùng ngày >= giờ đánh (VD đánh 14:00)
  if (twoHoursBeforeMs > nowMs) {
    return { lockTime: new Date(twoHoursBeforeMs) };
  }
  if (thirtyMinsBeforeMs > nowMs) {
    return {
      lockTime: new Date(thirtyMinsBeforeMs),
      warning:
        "⚠️ Kèo diễn ra trước 17:00 và sát giờ nên hệ thống đặt chốt sổ trước giờ đánh **30 phút**.",
    };
  }
  return {
    lockTime: new Date(startMs),
    warning:
      "⚠️ Kèo diễn ra quá sát giờ hiện tại nên chốt sổ được đặt trùng giờ đánh.",
  };
}

/**
 * Trả về ngày lịch `YYYY-MM-DD` theo múi giờ chỉ định (mặc định `Asia/Ho_Chi_Minh`).
 */
export function getDateStringInTimeZone(
  date: Date = new Date(),
  timeZone: string = "Asia/Ho_Chi_Minh"
): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Trả về ngày game `YYYY-MM-DD` theo mốc reset Daily của game (mặc định 05:00 sáng `Asia/Ho_Chi_Minh`).
 * Từ 00:00:00 đến 04:59:59 giờ VN vẫn tính là ngày game hôm trước; từ 05:00:00 trở đi sang ngày mới.
 */
export function getDailyResetDateString(
  date: Date = new Date(),
  timeZone: string = "Asia/Ho_Chi_Minh",
  resetHour: number = DAILY_RESET_HOUR_VN
): string {
  const shifted = new Date(date.getTime() - resetHour * 60 * 60 * 1000);
  return getDateStringInTimeZone(shifted, timeZone);
}

/**
 * Trả về khóa tuần ISO 8601 dạng `YYYY-Www` theo múi giờ chỉ định (dùng chống cộng đúp thưởng KPI tuần).
 */
export function getIsoWeekKeyInTimeZone(
  date: Date = new Date(),
  timeZone: string = "Asia/Ho_Chi_Minh"
): string {
  const dateStr = getDateStringInTimeZone(date, timeZone);
  const [y, m, d] = dateStr.split("-").map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  const dayNum = utcDate.getUTCDay() || 7;
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
  const isoYear = utcDate.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const isoWeek = Math.ceil(((utcDate.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${isoYear}-W${String(isoWeek).padStart(2, "0")}`;
}
