-- Migration v1.1: bản đồ chiến thuật + phòng xem trực tiếp (chạy trên Supabase SQL Editor)

CREATE TABLE IF NOT EXISTS tactical_maps (
  event_id UUID PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  view_mode TEXT NOT NULL DEFAULT 'DIVISION' CHECK (view_mode IN ('DIVISION', 'TEAM')),
  tokens_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  room_token TEXT UNIQUE,
  room_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  room_expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE tactical_maps ENABLE ROW LEVEL SECURITY;

-- Realtime private channel "map:<token>": người xem (anon) CHỈ NHẬN.
-- Không có policy INSERT nên chỉ server (service_role) phát được lệnh.
DROP POLICY IF EXISTS "tactical map viewers receive" ON realtime.messages;
CREATE POLICY "tactical map viewers receive" ON realtime.messages
  FOR SELECT TO anon, authenticated
  USING (realtime.messages.extension = 'broadcast' AND (SELECT realtime.topic()) LIKE 'map:%');
