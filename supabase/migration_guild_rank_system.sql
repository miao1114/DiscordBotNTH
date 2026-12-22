-- ============================================================================
-- DiscordBotNTH — Migration: Hệ thống Rank Bang Hội 10 bậc (mùa 3 tháng)
-- Chạy file này trên Supabase SQL Editor (non-destructive, giữ nguyên dữ liệu cũ)
-- ============================================================================

-- 1. Bổ sung nhãn mùa giải Rank Bang Hội vào bảng guilds
ALTER TABLE guilds
  ADD COLUMN IF NOT EXISTS rank_season_label TEXT NOT NULL DEFAULT 'S1';

-- 2. Tạo bảng member_rank_scores lưu điểm mùa, bậc rank hiện tại & đỉnh cao
CREATE TABLE IF NOT EXISTS member_rank_scores (
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL,
  season_label TEXT NOT NULL DEFAULT 'S1',
  season_points INT NOT NULL DEFAULT 0 CHECK (season_points >= 0),
  current_rank_tier INT NOT NULL DEFAULT 1 CHECK (current_rank_tier BETWEEN 1 AND 10),
  peak_rank_tier INT NOT NULL DEFAULT 1 CHECK (peak_rank_tier BETWEEN 1 AND 10),
  daily_msg_points INT NOT NULL DEFAULT 0 CHECK (daily_msg_points >= 0),
  daily_voice_points INT NOT NULL DEFAULT 0 CHECK (daily_voice_points >= 0),
  last_activity_date DATE,
  last_msg_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, discord_id)
);

CREATE INDEX IF NOT EXISTS idx_member_rank_leaderboard
  ON member_rank_scores (guild_id, season_points DESC, updated_at ASC);

-- 3. Bảng log chống cộng đúp điểm (Bang Chiến / Scrim theo formation_id, KPI/Top theo tuần ISO)
CREATE TABLE IF NOT EXISTS member_rank_point_logs (
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL,
  season_label TEXT NOT NULL DEFAULT 'S1',
  source_type TEXT NOT NULL CHECK (
    source_type IN (
      'BANG_CHIEN',
      'SCRIM',
      'KPI_WEEKLY',
      'KPI_TOP1_GUILD',
      'KPI_TOP2_GUILD',
      'KPI_TOP3_GUILD',
      'KPI_TOP1_SECT'
    )
  ),
  source_key TEXT NOT NULL,
  points INT NOT NULL CHECK (points > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, discord_id, season_label, source_type, source_key)
);

CREATE INDEX IF NOT EXISTS idx_member_rank_point_logs_lookup
  ON member_rank_point_logs (guild_id, discord_id, season_label, source_key);

-- 4. Bật Row Level Security (khóa anon key; backend service_role tự bypass)
ALTER TABLE member_rank_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_rank_point_logs ENABLE ROW LEVEL SECURITY;
