-- ============================================================================
-- DiscordBotNTH — Migration: Theo dõi trạng thái công bố đội hình lên Discord
-- Chạy file này trên Supabase SQL Editor (non-destructive, giữ nguyên dữ liệu cũ)
--
-- Quy tắc: Chỉ tính trận vào lịch sử đánh, điểm ưu tiên 60 suất chính và
-- player_synergy khi formations.is_finalized = true VÀ Bot đã gửi thành công
-- vào kênh Discord (announced_message_id IS NOT NULL AND announced_at IS NOT NULL).
-- ============================================================================

ALTER TABLE formations
  ADD COLUMN IF NOT EXISTS announced_channel_id TEXT,
  ADD COLUMN IF NOT EXISTS announced_message_id TEXT,
  ADD COLUMN IF NOT EXISTS announced_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_formations_guild_counted
  ON formations(guild_id, is_finalized)
  WHERE is_finalized = true AND announced_message_id IS NOT NULL AND announced_at IS NOT NULL;
