-- Migration: lệnh /meme (chạy trên Supabase SQL Editor, không đụng dữ liệu cũ)

CREATE TABLE IF NOT EXISTS memes (
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  trigger TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_size INT NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, trigger)
);
-- Cho ai đã chạy bản migration trước khi có cột này
ALTER TABLE memes ADD COLUMN IF NOT EXISTS file_size INT NOT NULL DEFAULT 0;

-- Chỉ bot (service_role) đọc/ghi
ALTER TABLE memes ENABLE ROW LEVEL SECURITY;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('memes', 'memes', false, 2097152, ARRAY['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET file_size_limit = EXCLUDED.file_size_limit;
