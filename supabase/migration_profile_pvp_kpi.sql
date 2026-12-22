-- ============================================================================
-- DiscordBotNTH — Migration: Profile nâng cao (/pNTH), KPI PvP theo mùa & Danh hiệu
-- Chạy file này trên Supabase SQL Editor (non-destructive, giữ nguyên dữ liệu cũ)
-- ============================================================================

-- 1. Bổ sung cột chức vụ bang vào member_profiles
ALTER TABLE member_profiles
  ADD COLUMN IF NOT EXISTS guild_position TEXT NOT NULL DEFAULT 'Bang Chúng';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'member_profiles_guild_position_check'
      AND conrelid = 'member_profiles'::regclass
  ) THEN
    ALTER TABLE member_profiles
      ADD CONSTRAINT member_profiles_guild_position_check
      CHECK (guild_position IN ('Bang Chúng', 'Đương Gia', 'Lead Đoàn'));
  END IF;
END $$;

-- 2. Bổ sung cột nhãn mùa giải PvP vào guilds
ALTER TABLE guilds
  ADD COLUMN IF NOT EXISTS pvp_season_label TEXT NOT NULL DEFAULT 'S1';

-- 3. Tạo bảng pvp_kpi_records (mỗi thành viên đúng 1 dòng theo guild)
CREATE TABLE IF NOT EXISTS pvp_kpi_records (
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL,
  season_label TEXT NOT NULL DEFAULT 'S1',
  score INT CHECK (score >= 0),
  matches_played INT CHECK (matches_played >= 0),
  win_rate NUMERIC(5, 2) CHECK (win_rate >= 0 AND win_rate <= 100),
  evidence_url TEXT,
  channel_id TEXT,
  message_id TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED')),
  pending_score INT CHECK (pending_score >= 0),
  pending_matches_played INT CHECK (pending_matches_played >= 0),
  pending_win_rate NUMERIC(5, 2) CHECK (pending_win_rate >= 0 AND pending_win_rate <= 100),
  pending_evidence_url TEXT,
  pending_channel_id TEXT,
  pending_message_id TEXT,
  approved_by_discord_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, discord_id)
);

CREATE INDEX IF NOT EXISTS idx_pvp_kpi_leaderboard
  ON pvp_kpi_records (guild_id, score DESC)
  WHERE status = 'APPROVED' AND score IS NOT NULL;

-- 4. Bật Row Level Security (khóa anon key; backend service_role tự bypass)
ALTER TABLE pvp_kpi_records ENABLE ROW LEVEL SECURITY;
