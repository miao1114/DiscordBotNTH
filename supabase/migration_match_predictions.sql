-- ============================================================================
-- DiscordBotNTH — Migration: Mini-game Dự đoán vui sau khi gửi ảnh đội hình
-- Chạy file này trên Supabase SQL Editor (non-destructive, giữ nguyên dữ liệu cũ)
-- ============================================================================

-- 1. Bảng lưu phiên dự đoán cho từng sự kiện (tối đa 1 câu hỏi / sự kiện)
CREATE TABLE IF NOT EXISTS match_predictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL UNIQUE REFERENCES events(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  question_type TEXT NOT NULL CHECK (
    question_type IN ('DAME_NGUOI', 'DAME_TRU', 'KILL', 'CHET', 'HOI_SINH', 'CHONG_CHIU')
  ),
  target_rank INT NOT NULL CHECK (target_rank IN (1, 2, 3)),
  question_text TEXT NOT NULL,
  reward_points INT NOT NULL,
  lock_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'LOCKED', 'RESOLVED')),
  correct_answer_raw TEXT,
  correct_answer_norm TEXT,
  channel_id TEXT,
  message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_match_predictions_guild_status
  ON match_predictions (guild_id, status);

CREATE INDEX IF NOT EXISTS idx_match_predictions_open_lock
  ON match_predictions (lock_at)
  WHERE status = 'OPEN';

-- 2. Bảng lưu câu trả lời dự đoán của từng thành viên (cho phép sửa trước giờ khóa)
CREATE TABLE IF NOT EXISTS match_prediction_entries (
  prediction_id UUID NOT NULL REFERENCES match_predictions(id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL,
  answer_raw TEXT NOT NULL,
  answer_norm TEXT NOT NULL,
  is_correct BOOLEAN,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (prediction_id, discord_id)
);

-- 3. Bật Row Level Security (khóa anon key; backend service_role tự bypass)
ALTER TABLE match_predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_prediction_entries ENABLE ROW LEVEL SECURITY;
