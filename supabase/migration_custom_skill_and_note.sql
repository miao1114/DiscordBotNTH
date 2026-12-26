-- ============================================================================
-- DiscordBotNTH — Migration: Tuyệt kĩ tự nhập (Custom Skill) & Ghi chú riêng (Note)
-- Chạy file này trên Supabase SQL Editor (idempotent, an toàn chạy lại)
-- ============================================================================

-- 1. Gỡ bỏ mọi CHECK constraint cũ (nếu có) giới hạn cứng danh sách assigned_skill
--    để cho phép lưu tự do tên tuyệt kĩ mới (vẫn giữ nguyên các mã skill cũ như
--    LUU_PHONG, TRUONG_CA_DIEP_VU... để tương thích lịch sử).
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT con.conname
    FROM pg_constraint con
    INNER JOIN pg_class rel ON rel.oid = con.conrelid
    INNER JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'formation_slots'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%assigned_skill%'
  LOOP
    EXECUTE format('ALTER TABLE public.formation_slots DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

-- 2. Thêm cột note (TEXT, nullable) để lưu ghi chú chiến thuật riêng cho từng ô
ALTER TABLE public.formation_slots
  ADD COLUMN IF NOT EXISTS note TEXT;
