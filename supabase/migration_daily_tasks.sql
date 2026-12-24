-- ============================================================================
-- DiscordBotNTH — Migration: Hệ thống Daily Task (/daily)
-- Chạy file này trên Supabase SQL Editor (non-destructive, giữ nguyên dữ liệu cũ)
-- ============================================================================

-- 1. Mở rộng CHECK constraint source_type trên member_rank_point_logs
--    để hỗ trợ thêm 4 nguồn điểm Daily:
--    'DAILY_CHECKIN', 'DAILY_STREAK', 'DAILY_QUIZ', 'DAILY_ALL_CLEAR'
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT con.conname
    FROM pg_constraint con
    INNER JOIN pg_class rel ON rel.oid = con.conrelid
    INNER JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'member_rank_point_logs'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%source_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.member_rank_point_logs DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.member_rank_point_logs
  ADD CONSTRAINT member_rank_point_logs_source_type_check
  CHECK (
    source_type IN (
      'BANG_CHIEN',
      'SCRIM',
      'BANG_CHIEN_RESERVE',
      'SCRIM_RESERVE',
      'KPI_WEEKLY',
      'KPI_TOP1_GUILD',
      'KPI_TOP2_GUILD',
      'KPI_TOP3_GUILD',
      'KPI_TOP1_SECT',
      'DAILY_CHECKIN',
      'DAILY_STREAK',
      'DAILY_QUIZ',
      'DAILY_ALL_CLEAR'
    )
  );

-- 2. Tạo bảng member_daily_tasks lưu trạng thái điểm danh, quẻ bói, streak, đố vui & thưởng 3/3
CREATE TABLE IF NOT EXISTS member_daily_tasks (
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL,
  current_streak INT NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  best_streak INT NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
  last_checkin_date DATE,
  fortune_tier TEXT,
  fortune_label TEXT,
  fortune_message TEXT,
  fortune_points INT NOT NULL DEFAULT 0 CHECK (fortune_points >= 0),
  streak_bonus_points INT NOT NULL DEFAULT 0 CHECK (streak_bonus_points >= 0),
  quiz_date DATE,
  quiz_question_id INT,
  quiz_answer_index SMALLINT CHECK (quiz_answer_index IS NULL OR quiz_answer_index BETWEEN 0 AND 3),
  quiz_is_correct BOOLEAN,
  quiz_points INT NOT NULL DEFAULT 0 CHECK (quiz_points >= 0),
  all_clear_date DATE,
  all_clear_points INT NOT NULL DEFAULT 0 CHECK (all_clear_points >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, discord_id)
);

CREATE INDEX IF NOT EXISTS idx_member_daily_tasks_guild_date
  ON member_daily_tasks (guild_id, last_checkin_date);

-- 3. Bật Row Level Security (khóa anon key; backend service_role tự bypass)
ALTER TABLE member_daily_tasks ENABLE ROW LEVEL SECURITY;
