-- ============================================================================
-- DiscordBotNTH — Migration: Đồng bộ điểm 2 chiều & Điểm Dự bị nhiệt tình
-- Chạy file này trên Supabase SQL Editor (non-destructive, giữ nguyên dữ liệu cũ)
-- ============================================================================

-- 1. Mở rộng CHECK constraint source_type trên member_rank_point_logs
--    để hỗ trợ thêm 'BANG_CHIEN_RESERVE' (+50) và 'SCRIM_RESERVE' (+25)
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
      AND rel.relname = 'member_rank_point_logs'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%source_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.member_rank_point_logs DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.member_rank_point_logs
  ADD CONSTRAINT member_rank_point_logs_source_type_check
  CHECK (
    source_type IN (
      'BANG_CHIEN',
      'SCRIM',
      'BANG_CHIEN_RESERVE',
      'SCRIM_RESERVE',
      'KPI_WEEKLY',
      'KPI_TOP1_GUILD',
      'KPI_TOP2_GUILD',
      'KPI_TOP3_GUILD',
      'KPI_TOP1_SECT'
    )
  );
