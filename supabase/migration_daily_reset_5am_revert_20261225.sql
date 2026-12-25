-- ============================================================================
-- DiscordBotNTH — Hoàn tác Daily ngày 2026-12-25 (chuyển mốc reset sang 05:00 sáng)
-- Mục đích:
--   1. Trừ lại điểm Rank mùa của những ai đã làm /daily (điểm danh, chuỗi, đố vui,
--      thưởng 3/3) từ 00:00 đến trước 05:00 sáng ngày 25/12/2026.
--   2. Xóa log source_key = '2026-12-25' của 4 nguồn DAILY_* để sau 05:00 sáng
--      mọi người có thể điểm danh & trả lời câu hỏi MỚI bình thường.
--   3. Reset trạng thái 2026-12-25 trong member_daily_tasks (giữ nguyên chuỗi
--      điểm danh ngày 24/12 nếu trước đó người chơi đã điểm danh liên tiếp).
--
-- LƯU Ý: Chạy file này 1 lần trên Supabase SQL Editor trước 05:00 sáng 25/12/2026
--        (hoặc khi triển khai bản cập nhật mốc 05:00). An toàn chạy lại (idempotent).
-- ============================================================================

BEGIN;

-- 1. Trừ điểm season_points cho mọi log DAILY_* của ngày 2026-12-25
WITH to_deduct AS (
  SELECT
    guild_id,
    discord_id,
    season_label,
    SUM(points)::INT AS total_points
  FROM public.member_rank_point_logs
  WHERE source_key = '2026-12-25'
    AND source_type IN (
      'DAILY_CHECKIN',
      'DAILY_STREAK',
      'DAILY_QUIZ',
      'DAILY_ALL_CLEAR'
    )
  GROUP BY guild_id, discord_id, season_label
)
UPDATE public.member_rank_scores AS m
SET
  season_points = GREATEST(0, m.season_points - d.total_points),
  updated_at = NOW()
FROM to_deduct AS d
WHERE m.guild_id = d.guild_id
  AND m.discord_id = d.discord_id
  AND m.season_label = d.season_label;

-- 2. Xóa log điểm DAILY_* ngày 2026-12-25 để sau 05:00 sáng cộng điểm lại được
DELETE FROM public.member_rank_point_logs
WHERE source_key = '2026-12-25'
  AND source_type IN (
    'DAILY_CHECKIN',
    'DAILY_STREAK',
    'DAILY_QUIZ',
    'DAILY_ALL_CLEAR'
  );

-- 3. Reset trạng thái ngày 2026-12-25 trong member_daily_tasks
UPDATE public.member_daily_tasks
SET
  -- Hoàn tác điểm danh & streak của ngày 2026-12-25 (nếu có)
  current_streak = CASE
    WHEN last_checkin_date = DATE '2026-12-25' THEN GREATEST(0, current_streak - 1)
    ELSE current_streak
  END,
  last_checkin_date = CASE
    WHEN last_checkin_date = DATE '2026-12-25' AND current_streak > 1 THEN DATE '2026-12-24'
    WHEN last_checkin_date = DATE '2026-12-25' THEN NULL
    ELSE last_checkin_date
  END,
  fortune_tier = CASE WHEN last_checkin_date = DATE '2026-12-25' THEN NULL ELSE fortune_tier END,
  fortune_label = CASE WHEN last_checkin_date = DATE '2026-12-25' THEN NULL ELSE fortune_label END,
  fortune_message = CASE WHEN last_checkin_date = DATE '2026-12-25' THEN NULL ELSE fortune_message END,
  fortune_points = CASE WHEN last_checkin_date = DATE '2026-12-25' THEN 0 ELSE fortune_points END,
  streak_bonus_points = CASE WHEN last_checkin_date = DATE '2026-12-25' THEN 0 ELSE streak_bonus_points END,

  -- Hoàn tác câu hỏi Đố vui ngày 2026-12-25 (nếu đã trả lời)
  quiz_date = CASE WHEN quiz_date = DATE '2026-12-25' THEN NULL ELSE quiz_date END,
  quiz_question_id = CASE WHEN quiz_date = DATE '2026-12-25' THEN NULL ELSE quiz_question_id END,
  quiz_answer_index = CASE WHEN quiz_date = DATE '2026-12-25' THEN NULL ELSE quiz_answer_index END,
  quiz_is_correct = CASE WHEN quiz_date = DATE '2026-12-25' THEN NULL ELSE quiz_is_correct END,
  quiz_points = CASE WHEN quiz_date = DATE '2026-12-25' THEN 0 ELSE quiz_points END,

  -- Hoàn tác thưởng hoàn thành 3/3 ngày 2026-12-25 (nếu đã nhận)
  all_clear_date = CASE WHEN all_clear_date = DATE '2026-12-25' THEN NULL ELSE all_clear_date END,
  all_clear_points = CASE WHEN all_clear_date = DATE '2026-12-25' THEN 0 ELSE all_clear_points END,

  updated_at = NOW()
WHERE last_checkin_date = DATE '2026-12-25'
   OR quiz_date = DATE '2026-12-25'
   OR all_clear_date = DATE '2026-12-25';

COMMIT;
