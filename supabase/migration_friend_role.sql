-- ============================================================================
-- DiscordBotNTH — Migration: Role Bằng Hữu (friend_role_id)
-- Chạy file này trên Supabase SQL Editor (non-destructive, giữ nguyên dữ liệu cũ)
-- ============================================================================

ALTER TABLE guilds
  ADD COLUMN IF NOT EXISTS friend_role_id TEXT;
