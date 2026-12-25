import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DAILY_TASK_RULES,
  FORTUNE_TIERS,
  calculateNextStreak,
  computeDailyProgressSummary,
  getNextStreakMilestoneInfo,
  getNextDailyResetUnix,
  getStreakMilestoneBonus,
  renderDailyBar,
  rollDailyFortune,
} from "../shared/dailyTasks";
import {
  NTH_QUIZ_BANK,
  getDailyQuizQuestionForDate,
} from "../shared/nthQuizBank";
import { getDailyResetDateString } from "../bot/src/utils/datetime";

// 1. Kiểm tra bộ 100 câu hỏi
assert.equal(NTH_QUIZ_BANK.length, 100, "Ngân hàng câu hỏi phải có đúng 100 câu");

const seenIds = new Set<number>();
const seenQuestions = new Set<string>();
const correctDist = [0, 0, 0, 0];

for (let i = 0; i < NTH_QUIZ_BANK.length; i += 1) {
  const q = NTH_QUIZ_BANK[i];
  assert.equal(q.id, i + 1, `ID câu hỏi tại index ${i} phải là ${i + 1}`);
  assert.ok(!seenIds.has(q.id), `Trùng ID ${q.id}`);
  seenIds.add(q.id);

  const qNorm = q.question.trim().toLowerCase();
  assert.ok(!seenQuestions.has(qNorm), `Trùng nội dung câu hỏi #${q.id}`);
  seenQuestions.add(qNorm);

  assert.equal(q.options.length, 4, `Câu #${q.id} phải có đúng 4 đáp án`);
  const optSet = new Set(q.options.map((o) => o.trim().toLowerCase()));
  assert.equal(optSet.size, 4, `Câu #${q.id} có đáp án trùng lặp`);
  for (const opt of q.options) {
    assert.ok(opt.trim().length > 0, `Câu #${q.id} có đáp án rỗng`);
  }

  assert.ok(
    q.correctIndex >= 0 && q.correctIndex <= 3,
    `Câu #${q.id} có correctIndex không hợp lệ`
  );
  correctDist[q.correctIndex] += 1;
  assert.ok(q.explanation.trim().length > 0, `Câu #${q.id} thiếu giải thích`);
}

for (let i = 0; i < 4; i += 1) {
  assert.ok(
    correctDist[i] >= 20 && correctDist[i] <= 30,
    `Phân bổ đáp án đúng không đều: ${correctDist.join("/")}`
  );
}

// 2. Kiểm tra 100 ngày liên tiếp không lặp câu hỏi nào
const usedIn100Days = new Set<number>();
for (let d = 0; d < 100; d += 1) {
  const dt = new Date(Date.UTC(2026, 0, 1 + d));
  const dateStr = dt.toISOString().slice(0, 10);
  const q = getDailyQuizQuestionForDate(dateStr);
  usedIn100Days.add(q.id);
}
assert.equal(
  usedIn100Days.size,
  100,
  `100 ngày liên tiếp phải đủ 100 câu khác nhau, nhận được ${usedIn100Days.size}`
);

// 3. Kiểm tra Quẻ Bói
const totalWeight = FORTUNE_TIERS.reduce((sum, t) => sum + t.weight, 0);
assert.equal(totalWeight, 100, "Tổng trọng số Quẻ Bói phải bằng 100");
for (const sampleRng of [0, 0.05, 0.15, 0.5, 0.85, 0.99]) {
  const f = rollDailyFortune(() => sampleRng);
  assert.ok(f.points >= 15 && f.points <= 35, `Điểm quẻ bất thường: ${f.points}`);
  assert.ok(f.message.length > 0, "Câu phán quẻ không được rỗng");
}

// 4. Kiểm tra Chuỗi điểm danh (Streak)
assert.equal(getStreakMilestoneBonus(1), 0);
assert.equal(getStreakMilestoneBonus(3), 30);
assert.equal(getStreakMilestoneBonus(7), 80);
assert.equal(getStreakMilestoneBonus(14), 150);
assert.equal(getStreakMilestoneBonus(30), 300);
assert.equal(getStreakMilestoneBonus(37), 80);
assert.equal(getStreakMilestoneBonus(44), 80);

const s1 = calculateNextStreak({
  currentStreak: 0,
  bestStreak: 0,
  lastCheckinDate: null,
  todayStr: "2026-12-24",
});
assert.deepEqual(s1, {
  alreadyCheckedIn: false,
  nextStreak: 1,
  nextBestStreak: 1,
  streakMilestoneBonus: 0,
});

const sSame = calculateNextStreak({
  currentStreak: 2,
  bestStreak: 5,
  lastCheckinDate: "2026-12-24",
  todayStr: "2026-12-24",
});
assert.equal(sSame.alreadyCheckedIn, true);
assert.equal(sSame.nextStreak, 2);

const s3 = calculateNextStreak({
  currentStreak: 2,
  bestStreak: 2,
  lastCheckinDate: "2026-12-23",
  todayStr: "2026-12-24",
});
assert.equal(s3.nextStreak, 3);
assert.equal(s3.nextBestStreak, 3);
assert.equal(s3.streakMilestoneBonus, 30);

const sBroken = calculateNextStreak({
  currentStreak: 10,
  bestStreak: 12,
  lastCheckinDate: "2026-12-22",
  todayStr: "2026-12-24",
});
assert.equal(sBroken.nextStreak, 1);
assert.equal(sBroken.nextBestStreak, 12);

const mInfo = getNextStreakMilestoneInfo(4);
assert.equal(mInfo.targetStreak, 7);
assert.equal(mInfo.daysRemaining, 3);
assert.equal(mInfo.bonusPoints, 80);

// 5. Kiểm tra điều kiện hoàn thành 3/3 (Cách 2)
assert.equal(
  computeDailyProgressSummary({ dailyMsgPoints: 49, dailyVoicePoints: 60, quizDoneToday: true })
    .isAllClearEligible,
  false
);
assert.equal(
  computeDailyProgressSummary({ dailyMsgPoints: 50, dailyVoicePoints: 59, quizDoneToday: true })
    .isAllClearEligible,
  false
);
assert.equal(
  computeDailyProgressSummary({ dailyMsgPoints: 50, dailyVoicePoints: 60, quizDoneToday: false })
    .isAllClearEligible,
  false
);
assert.equal(
  computeDailyProgressSummary({ dailyMsgPoints: 50, dailyVoicePoints: 60, quizDoneToday: true })
    .isAllClearEligible,
  true
);

assert.equal(DAILY_TASK_RULES.CHAT_TASK_TARGET_POINTS, 50);
assert.equal(DAILY_TASK_RULES.VOICE_TASK_TARGET_POINTS, 60);
assert.equal(DAILY_TASK_RULES.ALL_CLEAR_BONUS_POINTS, 50);
assert.equal(renderDailyBar(50, 100, 10), "▰▰▰▰▰▱▱▱▱▱");
assert.equal(renderDailyBar(240, 240, 10), "▰▰▰▰▰▰▰▰▰▰");

// 6. Kiểm tra reset 05:00 sáng giờ VN (UTC+7)
const nextResetUnix = getNextDailyResetUnix("2026-12-24");
const expectedUtcMs = Date.UTC(2026, 11, 24, 22, 0, 0, 0); // 2026-12-25 05:00:00 UTC+7
assert.equal(nextResetUnix, Math.floor(expectedUtcMs / 1000));

// 6b. Kiểm tra skip câu hỏi đã hỏi lúc 00:00 ngày 2026-12-25 và không lặp 100 ngày liên tiếp
const q24 = getDailyQuizQuestionForDate("2026-12-24");
const q25New = getDailyQuizQuestionForDate("2026-12-25");
assert.notEqual(q25New.id, q24.id, "Câu hỏi 25/12 phải khác 24/12");
const dayIndex25 = Math.floor(Date.UTC(2026, 11, 25) / 86_400_000);
const oldQ25Idx = (((dayIndex25 * 37 + 13) % NTH_QUIZ_BANK.length) + NTH_QUIZ_BANK.length) % NTH_QUIZ_BANK.length;
const oldQ25 = NTH_QUIZ_BANK[oldQ25Idx];
assert.notEqual(
  q25New.id,
  oldQ25.id,
  `Câu hỏi 25/12 mới (#${q25New.id}) phải bỏ qua câu cũ đã hỏi lúc 00:00 (#${oldQ25.id})`
);
const usedFromDec25 = new Set<number>();
for (let d = 0; d < 100; d += 1) {
  const dt = new Date(Date.UTC(2026, 11, 25 + d));
  usedFromDec25.add(getDailyQuizQuestionForDate(dt.toISOString().slice(0, 10)).id);
}
assert.equal(usedFromDec25.size, 100, "100 ngày từ 25/12/2026 phải không lặp câu nào");

// 6c. Kiểm tra biên ngày reset 05:00 sáng VN (04:59:59 -> ngày cũ, 05:00:00 -> ngày mới)
const before5am = new Date(Date.UTC(2026, 11, 24, 21, 59, 59)); // 2026-12-25 04:59:59 UTC+7
const at5am = new Date(Date.UTC(2026, 11, 24, 22, 0, 0)); // 2026-12-25 05:00:00 UTC+7
assert.equal(getDailyResetDateString(before5am, "Asia/Ho_Chi_Minh"), "2026-12-24");
assert.equal(getDailyResetDateString(at5am, "Asia/Ho_Chi_Minh"), "2026-12-25");

// 7. Kiểm tra file docs/daily_quiz_bank.md chứa đủ 100 câu
const docPath = path.resolve(__dirname, "..", "docs", "daily_quiz_bank.md");
assert.ok(fs.existsSync(docPath), "Thiếu file docs/daily_quiz_bank.md");
const docContent = fs.readFileSync(docPath, "utf8");
for (const q of NTH_QUIZ_BANK) {
  assert.ok(
    docContent.includes(`### Câu ${q.id}: ${q.question}`),
    `docs/daily_quiz_bank.md thiếu câu #${q.id}`
  );
}

console.log(
  `✅ verify-daily PASSED! (100 câu hỏi, phân bổ đáp án ${correctDist.join("/")}, 100 ngày không lặp, streak, 3/3, docs đồng bộ)`
);
