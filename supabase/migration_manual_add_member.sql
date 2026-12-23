-- ============================================================================
-- DiscordBotNTH — Migration: Thêm người thủ công (Manual Add) & Phạt điểm Rank
-- Chạy file này trên Supabase SQL Editor (non-destructive, giữ nguyên dữ liệu cũ)
-- ============================================================================

ALTER TABLE event_signups
  ADD COLUMN IF NOT EXISTS is_manual_add BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS added_by_discord_id TEXT;
