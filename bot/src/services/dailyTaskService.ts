import {
  DAILY_TASK_RULES,
  calculateNextStreak,
  rollDailyFortune,
} from "../../../shared/dailyTasks";
import {
  NthQuizQuestion,
  getDailyQuizQuestionForDate,
} from "../../../shared/nthQuizBank";
import { env } from "../config/env";
import { supabase } from "../config/supabase";
import { MemberDailyTaskRecord } from "../types/db";
import { getDateStringInTimeZone } from "../utils/datetime";
import {
  MemberTodayActivityPoints,
  awardDailySourceBonusPoints,
  getMemberTodayActivityPoints,
  registerActivityUpdatedHook,
  registerRankCacheInvalidateListener,
} from "./rankPointsService";

const userDailyQueues = new Map<string, Promise<unknown>>();
const allClearDoneDateByKey = new Map<string, string>();

function makeKey(guildId: string, discordId: string): string {
  return `${guildId}:${discordId}`;
}

function enqueueUserDailyUpdate<T>(
  guildId: string,
  discordId: string,
  task: () => Promise<T>
): Promise<T> {
  const key = makeKey(guildId, discordId);
  const previous = userDailyQueues.get(key) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  const tracked = next.finally(() => {
    if (userDailyQueues.get(key) === tracked) {
      userDailyQueues.delete(key);
    }
  });
  userDailyQueues.set(key, tracked);
  return next;
}

export function clearDailyTaskCacheForGuild(guildId: string): void {
  const prefix = `${guildId}:`;
  for (const key of allClearDoneDateByKey.keys()) {
    if (key.startsWith(prefix)) {
      allClearDoneDateByKey.delete(key);
    }
  }
}

async function fetchDailyRow(
  guildId: string,
  discordId: string
): Promise<MemberDailyTaskRecord | null> {
  const { data, error } = await supabase
    .from("member_daily_tasks")
    .select("*")
    .eq("guild_id", guildId)
    .eq("discord_id", discordId)
    .maybeSingle();

  if (error) {
    throw new Error(`Không thể đọc member_daily_tasks: ${error.message}`);
  }

  return (data ?? null) as MemberDailyTaskRecord | null;
}

async function upsertDailyRow(record: MemberDailyTaskRecord): Promise<void> {
  const { error } = await supabase
    .from("member_daily_tasks")
    .upsert(record, { onConflict: "guild_id,discord_id" });

  if (error) {
    throw new Error(`Không thể lưu member_daily_tasks: ${error.message}`);
  }
}

function createEmptyDailyRow(guildId: string, discordId: string): MemberDailyTaskRecord {
  return {
    guild_id: guildId,
    discord_id: discordId,
    current_streak: 0,
    best_streak: 0,
    last_checkin_date: null,
    fortune_tier: null,
    fortune_label: null,
    fortune_message: null,
    fortune_points: 0,
    streak_bonus_points: 0,
    quiz_date: null,
    quiz_question_id: null,
    quiz_answer_index: null,
    quiz_is_correct: null,
    quiz_points: 0,
    all_clear_date: null,
    all_clear_points: 0,
    updated_at: new Date().toISOString(),
  };
}

/**
 * Kiểm tra & tự động cộng +50 pts khi người dùng hoàn thành đủ 3/3:
 * Chat >= 50 pts, Voice >= 60 pts, và đã trả lời Đố vui hôm nay.
 * An toàn gọi song song nhờ queue theo user + member_rank_point_logs idempotent.
 */
export async function checkAndAwardDailyAllClear(params: {
  guildId: string;
  discordId: string;
  dailyMsgPoints: number;
  dailyVoicePoints: number;
  now?: Date;
}): Promise<{ awarded: boolean; added: number; row?: MemberDailyTaskRecord }> {
  const now = params.now ?? new Date();
  const todayStr = getDateStringInTimeZone(now, env.TIMEZONE);
  const key = makeKey(params.guildId, params.discordId);

  if (
    params.dailyMsgPoints < DAILY_TASK_RULES.CHAT_TASK_TARGET_POINTS ||
    params.dailyVoicePoints < DAILY_TASK_RULES.VOICE_TASK_TARGET_POINTS
  ) {
    return { awarded: false, added: 0 };
  }

  if (allClearDoneDateByKey.get(key) === todayStr) {
    return { awarded: false, added: 0 };
  }

  return enqueueUserDailyUpdate(params.guildId, params.discordId, async () => {
    if (allClearDoneDateByKey.get(key) === todayStr) {
      return { awarded: false, added: 0 };
    }

    const row = await fetchDailyRow(params.guildId, params.discordId);
    if (!row) {
      return { awarded: false, added: 0 };
    }

    if (row.all_clear_date === todayStr) {
      allClearDoneDateByKey.set(key, todayStr);
      return { awarded: false, added: 0, row };
    }

    const quizDoneToday = row.quiz_date === todayStr && row.quiz_answer_index !== null;
    if (!quizDoneToday) {
      return { awarded: false, added: 0, row };
    }

    const awardRes = await awardDailySourceBonusPoints({
      guildId: params.guildId,
      discordId: params.discordId,
      sourceType: "DAILY_ALL_CLEAR",
      sourceKey: todayStr,
      points: DAILY_TASK_RULES.ALL_CLEAR_BONUS_POINTS,
      now,
    });

    const updated: MemberDailyTaskRecord = {
      ...row,
      all_clear_date: todayStr,
      all_clear_points: DAILY_TASK_RULES.ALL_CLEAR_BONUS_POINTS,
      updated_at: now.toISOString(),
    };
    await upsertDailyRow(updated);
    allClearDoneDateByKey.set(key, todayStr);

    return {
      awarded: awardRes.added > 0,
      added: awardRes.added,
      row: updated,
    };
  });
}

export interface DailyViewResult {
  todayStr: string;
  dailyState: MemberDailyTaskRecord;
  activity: MemberTodayActivityPoints;
  todayQuestion: NthQuizQuestion;
  justCheckedIn: boolean;
  justAwardedFortunePoints: number;
  justAwardedStreakBonus: number;
  justAwardedAllClear: boolean;
  justAnsweredQuiz?: {
    choiceIndex: number;
    isCorrect: boolean;
    awardedPoints: number;
  };
  notice?: string;
}

/**
 * Mở bảng /daily: lần đầu trong ngày tự động điểm danh, gieo quẻ, cập nhật streak,
 * và kiểm tra tự động cộng thưởng 3/3 nếu đã đủ điều kiện.
 */
export async function openOrCheckinDaily(
  guildId: string,
  discordId: string,
  now: Date = new Date()
): Promise<DailyViewResult> {
  const todayStr = getDateStringInTimeZone(now, env.TIMEZONE);
  const todayQuestion = getDailyQuizQuestionForDate(todayStr);

  const stateResult = await enqueueUserDailyUpdate(guildId, discordId, async () => {
    const existing = await fetchDailyRow(guildId, discordId);
    const current = existing ?? createEmptyDailyRow(guildId, discordId);

    const streakPlan = calculateNextStreak({
      currentStreak: current.current_streak,
      bestStreak: current.best_streak,
      lastCheckinDate: current.last_checkin_date,
      todayStr,
    });

    let working = current;
    let justCheckedIn = false;
    let justAwardedFortunePoints = 0;
    let justAwardedStreakBonus = 0;

    if (!streakPlan.alreadyCheckedIn) {
      const fortune = rollDailyFortune();
      justCheckedIn = true;

      const checkinRes = await awardDailySourceBonusPoints({
        guildId,
        discordId,
        sourceType: "DAILY_CHECKIN",
        sourceKey: todayStr,
        points: fortune.points,
        now,
      });
      justAwardedFortunePoints = checkinRes.added;

      if (streakPlan.streakMilestoneBonus > 0) {
        const streakRes = await awardDailySourceBonusPoints({
          guildId,
          discordId,
          sourceType: "DAILY_STREAK",
          sourceKey: todayStr,
          points: streakPlan.streakMilestoneBonus,
          now,
        });
        justAwardedStreakBonus = streakRes.added;
      }

      working = {
        ...current,
        current_streak: streakPlan.nextStreak,
        best_streak: streakPlan.nextBestStreak,
        last_checkin_date: todayStr,
        fortune_tier: fortune.tier,
        fortune_label: fortune.label,
        fortune_message: fortune.message,
        fortune_points: fortune.points,
        streak_bonus_points: streakPlan.streakMilestoneBonus,
        updated_at: now.toISOString(),
      };
      await upsertDailyRow(working);
    }

    return {
      working,
      justCheckedIn,
      justAwardedFortunePoints,
      justAwardedStreakBonus,
    };
  });

  let activity = await getMemberTodayActivityPoints(guildId, discordId, now);
  let dailyState = stateResult.working;
  let justAwardedAllClear = false;

  const allClearRes = await checkAndAwardDailyAllClear({
    guildId,
    discordId,
    dailyMsgPoints: activity.dailyMsgPoints,
    dailyVoicePoints: activity.dailyVoicePoints,
    now,
  });

  if (allClearRes.row) {
    dailyState = allClearRes.row;
  }
  if (allClearRes.awarded) {
    justAwardedAllClear = true;
    activity = await getMemberTodayActivityPoints(guildId, discordId, now);
  }

  return {
    todayStr,
    dailyState,
    activity,
    todayQuestion,
    justCheckedIn: stateResult.justCheckedIn,
    justAwardedFortunePoints: stateResult.justAwardedFortunePoints,
    justAwardedStreakBonus: stateResult.justAwardedStreakBonus,
    justAwardedAllClear,
  };
}

/**
 * Xử lý khi người chơi bấm nút chọn đáp án A/B/C/D cho câu đố vui trong ngày.
 */
export async function submitDailyQuizAnswer(params: {
  guildId: string;
  discordId: string;
  dateStr: string;
  questionId: number;
  choiceIndex: number;
  now?: Date;
}): Promise<DailyViewResult> {
  const now = params.now ?? new Date();
  const todayStr = getDateStringInTimeZone(now, env.TIMEZONE);
  const todayQuestion = getDailyQuizQuestionForDate(todayStr);

  if (params.dateStr !== todayStr || params.questionId !== todayQuestion.id) {
    const view = await openOrCheckinDaily(params.guildId, params.discordId, now);
    return {
      ...view,
      notice: "⏳ Câu đố này đã sang ngày mới! Đây là câu hỏi của hôm nay.",
    };
  }

  if (params.choiceIndex < 0 || params.choiceIndex > 3) {
    const view = await openOrCheckinDaily(params.guildId, params.discordId, now);
    return {
      ...view,
      notice: "⚠️ Lựa chọn không hợp lệ.",
    };
  }

  const answerResult = await enqueueUserDailyUpdate(
    params.guildId,
    params.discordId,
    async () => {
      const existing = await fetchDailyRow(params.guildId, params.discordId);
      const current = existing ?? createEmptyDailyRow(params.guildId, params.discordId);

      if (current.quiz_date === todayStr && current.quiz_answer_index !== null) {
        return {
          working: current,
          alreadyAnswered: true,
          isCorrect: Boolean(current.quiz_is_correct),
          awardedPoints: 0,
        };
      }

      const isCorrect = params.choiceIndex === todayQuestion.correctIndex;
      const quizPoints = isCorrect
        ? DAILY_TASK_RULES.QUIZ_CORRECT_POINTS
        : DAILY_TASK_RULES.QUIZ_WRONG_POINTS;

      const quizRes = await awardDailySourceBonusPoints({
        guildId: params.guildId,
        discordId: params.discordId,
        sourceType: "DAILY_QUIZ",
        sourceKey: todayStr,
        points: quizPoints,
        now,
      });

      const updated: MemberDailyTaskRecord = {
        ...current,
        quiz_date: todayStr,
        quiz_question_id: todayQuestion.id,
        quiz_answer_index: params.choiceIndex,
        quiz_is_correct: isCorrect,
        quiz_points: quizPoints,
        updated_at: now.toISOString(),
      };
      await upsertDailyRow(updated);

      return {
        working: updated,
        alreadyAnswered: false,
        isCorrect,
        awardedPoints: quizRes.added,
      };
    }
  );

  let activity = await getMemberTodayActivityPoints(params.guildId, params.discordId, now);
  let dailyState = answerResult.working;
  let justAwardedAllClear = false;

  const allClearRes = await checkAndAwardDailyAllClear({
    guildId: params.guildId,
    discordId: params.discordId,
    dailyMsgPoints: activity.dailyMsgPoints,
    dailyVoicePoints: activity.dailyVoicePoints,
    now,
  });

  if (allClearRes.row) {
    dailyState = allClearRes.row;
  }
  if (allClearRes.awarded) {
    justAwardedAllClear = true;
    activity = await getMemberTodayActivityPoints(params.guildId, params.discordId, now);
  }

  return {
    todayStr,
    dailyState,
    activity,
    todayQuestion,
    justCheckedIn: false,
    justAwardedFortunePoints: 0,
    justAwardedStreakBonus: 0,
    justAwardedAllClear,
    justAnsweredQuiz: answerResult.alreadyAnswered
      ? undefined
      : {
          choiceIndex: params.choiceIndex,
          isCorrect: answerResult.isCorrect,
          awardedPoints: answerResult.awardedPoints,
        },
    notice: answerResult.alreadyAnswered
      ? "ℹ️ Bạn đã trả lời câu đố hôm nay rồi."
      : undefined,
  };
}

/**
 * Đăng ký hook tự động kiểm tra thưởng 3/3 sau mỗi lần cộng điểm tin nhắn / voice
 * và lắng nghe xóa cache khi Admin `/reset-mua`.
 */
export function registerDailyTaskHooks(): void {
  registerActivityUpdatedHook(async ({ guildId, discordId, dailyMsgPoints, dailyVoicePoints, now }) => {
    await checkAndAwardDailyAllClear({
      guildId,
      discordId,
      dailyMsgPoints,
      dailyVoicePoints,
      now,
    });
  });

  registerRankCacheInvalidateListener((guildId) => {
    clearDailyTaskCacheForGuild(guildId);
  });
}
