import { RANK_POINT_RULES } from "./guildRanks";

export type FortuneTier =
  | "DAI_CAT"
  | "CAT"
  | "TIEU_CAT"
  | "BINH_AN"
  | "THU_THACH";

export interface FortuneMeta {
  tier: FortuneTier;
  emoji: string;
  label: string;
  shortLabel: string;
  weight: number;
  points: number;
  color: number;
  messages: readonly string[];
}

export interface RolledFortune {
  tier: FortuneTier;
  emoji: string;
  label: string;
  points: number;
  color: number;
  message: string;
}

export const DAILY_RESET_HOUR_VN = 5;

export const DAILY_TASK_RULES = {
  CHAT_TASK_TARGET_POINTS: 50,
  CHAT_MAX_POINTS: RANK_POINT_RULES.DAILY_MSG_CAP,
  VOICE_TASK_TARGET_POINTS: 60,
  VOICE_MAX_POINTS: RANK_POINT_RULES.DAILY_VOICE_CAP,
  QUIZ_CORRECT_POINTS: 30,
  QUIZ_WRONG_POINTS: 10,
  ALL_CLEAR_BONUS_POINTS: 50,
} as const;

export const FORTUNE_TIERS: readonly FortuneMeta[] = [
  {
    tier: "DAI_CAT",
    emoji: "🌟",
    label: "Thượng Thượng Quẻ (Đại Cát)",
    shortLabel: "Đại Cát",
    weight: 10,
    points: 35,
    color: 0xf59e0b,
    messages: [
      "Tử khí đông lai! Hôm nay đi Vũ Dương Thành cẩn thận nổ tóc trắng!",
      "Tay thơm khí vượng — rèn đặc kỹ dễ ra Kim, mở rương dễ gặp Độc Trân!",
      "Vận đỏ như son: cầu nguyện Đại Tổ Quốc Tự cũng không bằng nhân phẩm hôm nay.",
      "Tố Vấn buff thẳng tay, đánh cọc gỗ phá kỷ lục, Bang Chiến toàn thắng!",
      "Lộc trời rơi trúng đầu: hôm nay nên thử ghép Nội Công ô thứ 6.",
      "Đại Cát lâm môn — đi đâu cũng gặp cao nhân dẫn đường, đánh đâu thắng đó!",
    ],
  },
  {
    tier: "CAT",
    emoji: "✨",
    label: "Thượng Quẻ (Cát)",
    shortLabel: "Cát",
    weight: 25,
    points: 25,
    color: 0x10b981,
    messages: [
      "Gió thuận buồm xuôi, hôm nay đi phó bản nhóm cực mượt không wipe!",
      "Sát khí thanh tịnh, PvP 6v6 gặp toàn đồng đội biết phối hợp.",
      "Tài vận hanh thông, dạo Hàng Châu dễ kích hoạt Kỳ Ngộ bất ngờ.",
      "Hôm nay đốt hương 'Chư Sự Như Ý' lại càng thêm son phấn!",
      "Chí Mạng ổn định, Chính Xác vừa khít — đánh boss sướng tay cả ngày.",
      "Bằng hữu sum vầy, lên voice chém gió một lát là đủ năng lượng.",
      "Mọi sự tốt lành, nhớ kiểm tra bảng báo danh Bang Chiến nhé!",
    ],
  },
  {
    tier: "TIEU_CAT",
    emoji: "🎋",
    label: "Trung Quẻ (Tiểu Cát)",
    shortLabel: "Tiểu Cát",
    weight: 35,
    points: 20,
    color: 0x3b82f6,
    messages: [
      "Vận khí bình ổn, chăm chỉ cày Daily là tích tiểu thành đại!",
      "Hôm nay hợp trồng cà tím Trang Viên, thu hoạch đều tay.",
      "Đừng vội all-in rèn đồ, giữ nguyên liệu mai thử lại càng chắc.",
      "Ra Hồng Kiều Biện Kinh dạo một vòng biết đâu gặp quý nhân.",
      "Tiến độ đều đặn, Bang Chiến cứ bám sát lệnh Lead Đoàn là đẹp.",
      "Tâm an thì chiêu chuẩn, hôm nay hợp luyện combo trên Cọc Gỗ.",
      "Đi từ từ mà chắc, góp đủ 3/3 hôm nay là lời to rồi!",
    ],
  },
  {
    tier: "BINH_AN",
    emoji: "🍃",
    label: "Bình An Quẻ (Bình)",
    shortLabel: "Bình An",
    weight: 20,
    points: 15,
    color: 0x8b5cf6,
    messages: [
      "Giang hồ sóng yên biển lặng — ngày đẹp để nghỉ ngơi, chụp ảnh ở Tây Hồ.",
      "Không sóng gió là phúc: làm xong 3/3 rồi ung dung thưởng trà.",
      "Hôm nay hợp đi thám hiểm mở rương nhẹ nhàng, không áp lực.",
      "Giữ tâm bình lặng, né vòng đỏ đúng nhịp là qua ải nhẹ nhàng.",
      "Đôi khi bình an là quẻ tốt nhất để tích lực chờ cuối tuần công thành!",
      "Nhớ ghé tặng quà Hiệp Duyên, biết đâu sớm đủ Ngọc Tri Tâm.",
    ],
  },
  {
    tier: "THU_THACH",
    emoji: "🌪️",
    label: "Quẻ Thử Thách (Tiểu Hung)",
    shortLabel: "Tiểu Hung",
    weight: 10,
    points: 15,
    color: 0xf97316,
    messages: [
      "Hôm nay hơi xui nhẹ: né xa lò rèn, nhưng bot vẫn tặng +15 pts an ủi!",
      "Cẩn thận nhảy dây ở Phượng Thiên Cẩm đừng đạp trúng dây nhé!",
      "Đề phòng Toái Mộng móc lốp khi đi một mình — bám sát Tố Vấn cho lành.",
      "Chưa gặp vận may thì gặp may mắn từ đồng đội: bí câu đố cứ hỏi anh em!",
      "Tiểu Hung chẳng đáng ngại, cày đủ 3/3 lấy +50 pts là lật kèo ngay.",
      "Hôm nay nhớ mang theo Kim Cang Thiết Bích tinh thần, bình tĩnh vượt khó!",
    ],
  },
] as const;

export const FORTUNE_BY_TIER: Record<FortuneTier, FortuneMeta> = {
  DAI_CAT: FORTUNE_TIERS[0],
  CAT: FORTUNE_TIERS[1],
  TIEU_CAT: FORTUNE_TIERS[2],
  BINH_AN: FORTUNE_TIERS[3],
  THU_THACH: FORTUNE_TIERS[4],
};

export function getFortuneMetaByTier(tier: string | null | undefined): FortuneMeta {
  if (tier && tier in FORTUNE_BY_TIER) {
    return FORTUNE_BY_TIER[tier as FortuneTier];
  }
  return FORTUNE_BY_TIER.TIEU_CAT;
}

export function rollDailyFortune(rng: () => number = Math.random): RolledFortune {
  const totalWeight = FORTUNE_TIERS.reduce((sum, item) => sum + item.weight, 0);
  const roll = Math.max(0, Math.min(0.9999999, rng())) * totalWeight;

  let acc = 0;
  let picked: FortuneMeta = FORTUNE_TIERS[FORTUNE_TIERS.length - 1];
  for (const tier of FORTUNE_TIERS) {
    acc += tier.weight;
    if (roll < acc) {
      picked = tier;
      break;
    }
  }

  const msgIndex = Math.floor(
    Math.max(0, Math.min(0.9999999, rng())) * picked.messages.length
  );

  return {
    tier: picked.tier,
    emoji: picked.emoji,
    label: picked.label,
    points: picked.points,
    color: picked.color,
    message: picked.messages[msgIndex],
  };
}

/**
 * Trả về ngày hôm trước định dạng `YYYY-MM-DD`.
 */
export function getPreviousDateString(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d - 1);
  const prev = new Date(utc);
  const yy = prev.getUTCFullYear();
  const mm = String(prev.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(prev.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/**
 * Tính toán chuỗi điểm danh mới khi người dùng điểm danh ngày `todayStr`.
 */
export function calculateNextStreak(params: {
  currentStreak: number;
  bestStreak: number;
  lastCheckinDate: string | null;
  todayStr: string;
}): {
  alreadyCheckedIn: boolean;
  nextStreak: number;
  nextBestStreak: number;
  streakMilestoneBonus: number;
} {
  const current = Math.max(0, Math.floor(params.currentStreak || 0));
  const best = Math.max(current, Math.floor(params.bestStreak || 0));

  if (params.lastCheckinDate === params.todayStr) {
    return {
      alreadyCheckedIn: true,
      nextStreak: current,
      nextBestStreak: best,
      streakMilestoneBonus: 0,
    };
  }

  const yesterdayStr = getPreviousDateString(params.todayStr);
  const nextStreak = params.lastCheckinDate === yesterdayStr ? current + 1 : 1;
  const nextBestStreak = Math.max(best, nextStreak);
  const streakMilestoneBonus = getStreakMilestoneBonus(nextStreak);

  return {
    alreadyCheckedIn: false,
    nextStreak,
    nextBestStreak,
    streakMilestoneBonus,
  };
}

/**
 * Điểm thưởng mốc chuỗi điểm danh:
 * - Ngày 3: +30 pts
 * - Ngày 7: +80 pts
 * - Ngày 14: +150 pts
 * - Ngày 30: +300 pts
 * - Sau ngày 30, cứ mỗi +7 ngày (37, 44, 51...): +80 pts
 */
export function getStreakMilestoneBonus(streak: number): number {
  const s = Math.floor(streak);
  if (s === 3) return 30;
  if (s === 7) return 80;
  if (s === 14) return 150;
  if (s === 30) return 300;
  if (s > 30 && (s - 30) % 7 === 0) return 80;
  return 0;
}

export interface NextStreakMilestoneInfo {
  targetStreak: number;
  daysRemaining: number;
  bonusPoints: number;
  dotsBar: string;
}

/**
 * Thông tin mốc thưởng chuỗi điểm danh kế tiếp + thanh chấm tiến độ.
 */
export function getNextStreakMilestoneInfo(streak: number): NextStreakMilestoneInfo {
  const s = Math.max(0, Math.floor(streak || 0));

  let start = 0;
  let targetStreak = 3;
  let bonusPoints = 30;

  if (s < 3) {
    start = 0;
    targetStreak = 3;
    bonusPoints = 30;
  } else if (s < 7) {
    start = 3;
    targetStreak = 7;
    bonusPoints = 80;
  } else if (s < 14) {
    start = 7;
    targetStreak = 14;
    bonusPoints = 150;
  } else if (s < 30) {
    start = 14;
    targetStreak = 30;
    bonusPoints = 300;
  } else {
    const cycleIndex = Math.floor((s - 30) / 7);
    start = 30 + cycleIndex * 7;
    targetStreak = start + 7;
    bonusPoints = 80;
  }

  const totalDots = Math.min(7, targetStreak - start);
  const progress = Math.max(0, s - start);
  const span = Math.max(1, targetStreak - start);
  const filledDots = Math.min(totalDots, Math.round((progress / span) * totalDots));
  const dotsBar = "🟠".repeat(filledDots) + "⚪".repeat(Math.max(0, totalDots - filledDots));

  return {
    targetStreak,
    daysRemaining: Math.max(0, targetStreak - s),
    bonusPoints,
    dotsBar,
  };
}

export interface DailyProgressSummary {
  chatTaskDone: boolean;
  chatMaxDone: boolean;
  voiceTaskDone: boolean;
  voiceMaxDone: boolean;
  quizTaskDone: boolean;
  completedCount: number;
  isAllClearEligible: boolean;
}

export function computeDailyProgressSummary(params: {
  dailyMsgPoints: number;
  dailyVoicePoints: number;
  quizDoneToday: boolean;
}): DailyProgressSummary {
  const msg = Math.max(0, Math.floor(params.dailyMsgPoints || 0));
  const voice = Math.max(0, Math.floor(params.dailyVoicePoints || 0));

  const chatTaskDone = msg >= DAILY_TASK_RULES.CHAT_TASK_TARGET_POINTS;
  const chatMaxDone = msg >= DAILY_TASK_RULES.CHAT_MAX_POINTS;
  const voiceTaskDone = voice >= DAILY_TASK_RULES.VOICE_TASK_TARGET_POINTS;
  const voiceMaxDone = voice >= DAILY_TASK_RULES.VOICE_MAX_POINTS;
  const quizTaskDone = Boolean(params.quizDoneToday);

  const completedCount =
    (chatTaskDone ? 1 : 0) + (voiceTaskDone ? 1 : 0) + (quizTaskDone ? 1 : 0);

  return {
    chatTaskDone,
    chatMaxDone,
    voiceTaskDone,
    voiceMaxDone,
    quizTaskDone,
    completedCount,
    isAllClearEligible: chatTaskDone && voiceTaskDone && quizTaskDone,
  };
}

export function renderDailyBar(current: number, max: number, length = 10): string {
  const safeMax = Math.max(1, max);
  const clamped = Math.min(safeMax, Math.max(0, current));
  const filled = Math.min(length, Math.max(0, Math.floor((clamped / safeMax) * length)));
  return "▰".repeat(filled) + "▱".repeat(length - filled);
}

/**
 * Tính Unix timestamp (giây) của mốc reset Daily kế tiếp (05:00 sáng theo giờ Việt Nam UTC+7),
 * độc lập với múi giờ hệ thống của server.
 * VD: `todayStr = "2026-12-24"` -> trả về Unix của `2026-12-25 05:00:00+07:00`.
 */
export function getNextDailyResetUnix(
  todayStr: string,
  resetHour: number = DAILY_RESET_HOUR_VN
): number {
  const [y, m, d] = todayStr.split("-").map(Number);
  const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
  const nextResetUtcMs =
    Date.UTC(y, m - 1, d + 1, resetHour, 0, 0, 0) - VN_OFFSET_MS;
  return Math.floor(nextResetUtcMs / 1000);
}
