-- ============================================================================
-- Migration: Tách riêng kênh báo danh Bang Chiến và kênh báo danh Scrim
-- Bổ sung cột tùy chọn guilds.scrim_signup_channel_id
-- ============================================================================

ALTER TABLE guilds
  ADD COLUMN IF NOT EXISTS scrim_signup_channel_id TEXT;
