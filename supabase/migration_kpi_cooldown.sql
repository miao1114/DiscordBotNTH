-- Thêm cột khóa nộp lại /nop-kpi (24h) khi Admin/Leader bấm "Từ chối & Khóa 24h"
ALTER TABLE pvp_kpi_records
  ADD COLUMN IF NOT EXISTS kpi_cooldown_until TIMESTAMPTZ;
