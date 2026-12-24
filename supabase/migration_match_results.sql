-- Migration v1.1: kết quả Bang Chiến / Scrim (chạy trên Supabase SQL Editor, không đụng dữ liệu cũ)

CREATE TABLE IF NOT EXISTS match_results (
  event_id UUID PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  result TEXT NOT NULL CHECK (result IN ('WIN', 'LOSS')),
  opponent_name TEXT,
  notes TEXT,
  screenshot_path TEXT,
  screenshot_size INT NOT NULL DEFAULT 0,
  updated_by_discord_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Chỉ backend (service_role) đọc/ghi
ALTER TABLE match_results ENABLE ROW LEVEL SECURITY;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('match-results', 'match-results', false, 2097152, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET file_size_limit = EXCLUDED.file_size_limit;
