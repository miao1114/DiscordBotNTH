-- ============================================================================
-- DiscordBotNTH — Migration Gộp Tiền Giai đoạn 2 (`migration_gd2_prep.sql`)
-- Chạy file này trên Supabase SQL Editor (non-destructive, giữ nguyên dữ liệu cũ)
-- ============================================================================

-- 1. Gỡ auto-RESERVE trong RPC `upsert_event_join_signup`
-- Luôn ghi nhận status = 'JOIN', is_guest = FALSE, note = NULL (kể cả #61+).
-- Leader sẽ tách 60 suất chính & cột Dự bị trên Web Dashboard.
CREATE OR REPLACE FUNCTION upsert_event_join_signup(
  p_event_id UUID,
  p_guild_id TEXT,
  p_discord_id TEXT,
  p_ingame_name TEXT,
  p_sect_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_status TEXT;
  v_max INT;
  v_join_count INT;
BEGIN
  SELECT status, COALESCE(max_participants, 60)
    INTO v_status, v_max
  FROM events
  WHERE id = p_event_id AND guild_id = p_guild_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'EVENT_NOT_FOUND',
      'message', 'Không tìm thấy sự kiện này.'
    );
  END IF;

  IF v_status <> 'OPEN' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'EVENT_LOCKED',
      'message', 'Sự kiện này đã chốt sổ, không thể thay đổi báo danh.'
    );
  END IF;

  INSERT INTO event_signups (
    event_id, guild_id, discord_id, ingame_name, sect_code, status, is_guest, note, signed_at, updated_at
  )
  VALUES (
    p_event_id, p_guild_id, p_discord_id, p_ingame_name, p_sect_code, 'JOIN', FALSE, NULL, NOW(), NOW()
  )
  ON CONFLICT (event_id, discord_id) DO UPDATE
  SET ingame_name = EXCLUDED.ingame_name,
      sect_code = EXCLUDED.sect_code,
      status = 'JOIN',
      is_guest = FALSE,
      note = NULL,
      updated_at = NOW();

  SELECT COUNT(*)::INT
    INTO v_join_count
  FROM event_signups
  WHERE event_id = p_event_id AND status = 'JOIN';

  RETURN jsonb_build_object(
    'ok', TRUE,
    'status', 'JOIN',
    'max_participants', v_max,
    'total_join', v_join_count,
    'auto_reserved', FALSE
  );
END;
$$;

-- 2. Cập nhật `claim_guest_slot`: chuẩn hóa thông báo "tuyển Scrim" / "slot Scrim"
-- và khóa chỉ cho phép sự kiện `event_type = 'SCRIM'`.
CREATE OR REPLACE FUNCTION claim_guest_slot(
  p_recruitment_id UUID,
  p_slot_key TEXT,
  p_event_id UUID,
  p_guild_id TEXT,
  p_discord_id TEXT,
  p_ingame_name TEXT,
  p_sect_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rec_status TEXT;
  v_rec_event_id UUID;
  v_rec_guild_id TEXT;
  v_event_status TEXT;
  v_event_type TEXT;
  v_is_main_member BOOLEAN;
  v_old_slot_key TEXT;
BEGIN
  -- Khóa dòng guest_recruitments để tuần tự hóa thao tác trên cùng bảng
  SELECT status, event_id, guild_id
    INTO v_rec_status, v_rec_event_id, v_rec_guild_id
  FROM guest_recruitments
  WHERE id = p_recruitment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'RECRUITMENT_NOT_FOUND',
      'message', 'Không tìm thấy bảng tuyển Scrim này.'
    );
  END IF;

  IF v_rec_event_id <> p_event_id OR v_rec_guild_id <> p_guild_id THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'MISMATCH',
      'message', 'Thông tin bảng tuyển Scrim không khớp sự kiện.'
    );
  END IF;

  IF v_rec_status <> 'OPEN' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'RECRUITMENT_CLOSED',
      'message', 'Bảng tuyển Scrim này đã đóng.'
    );
  END IF;

  SELECT status, event_type
    INTO v_event_status, v_event_type
  FROM events
  WHERE id = p_event_id AND guild_id = p_guild_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'EVENT_NOT_FOUND',
      'message', 'Không tìm thấy sự kiện này.'
    );
  END IF;

  IF v_event_type <> 'SCRIM' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'NOT_SCRIM_EVENT',
      'message', 'Bảng tuyển Scrim chỉ áp dụng cho sự kiện Scrim, không dùng cho Bang Chiến.'
    );
  END IF;

  IF v_event_status <> 'OPEN' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'EVENT_LOCKED',
      'message', 'Sự kiện này đã chốt sổ hoặc không còn mở.'
    );
  END IF;

  -- Nếu người này đã báo danh với tư cách thành viên chính (is_guest = FALSE, status = 'JOIN') thì không cho nhận slot Scrim
  SELECT EXISTS (
    SELECT 1
    FROM event_signups
    WHERE event_id = p_event_id
      AND discord_id = p_discord_id
      AND is_guest = FALSE
      AND status = 'JOIN'
  ) INTO v_is_main_member;

  IF v_is_main_member THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'ALREADY_MAIN_MEMBER',
      'message', 'Bạn đã báo danh trong bảng chính của trận này rồi, không cần đăng ký slot Scrim.'
    );
  END IF;

  -- Kiểm tra người này đã giữ slot nào trong bảng hiện tại chưa
  SELECT slot_key
    INTO v_old_slot_key
  FROM guest_recruitment_claims
  WHERE recruitment_id = p_recruitment_id
    AND discord_id = p_discord_id;

  -- Nếu bấm lại đúng slot đang giữ -> chỉ cập nhật tên / phái
  IF v_old_slot_key = p_slot_key THEN
    UPDATE guest_recruitment_claims
    SET ingame_name = p_ingame_name,
        sect_code = p_sect_code
    WHERE recruitment_id = p_recruitment_id
      AND discord_id = p_discord_id;

    INSERT INTO event_signups (
      event_id, guild_id, discord_id, ingame_name, sect_code, status, is_guest, note, signed_at, updated_at
    )
    VALUES (
      p_event_id, p_guild_id, p_discord_id, p_ingame_name, p_sect_code, 'JOIN', TRUE, NULL, NOW(), NOW()
    )
    ON CONFLICT (event_id, discord_id) DO UPDATE
    SET ingame_name = EXCLUDED.ingame_name,
        sect_code = EXCLUDED.sect_code,
        status = 'JOIN',
        is_guest = TRUE,
        note = NULL,
        updated_at = NOW();

    RETURN jsonb_build_object(
      'ok', TRUE,
      'code', 'UPDATED',
      'slot_key', p_slot_key
    );
  END IF;

  -- Atomic tăng filled_slots nếu vẫn còn chỗ trống
  UPDATE guest_recruitment_slots
  SET filled_slots = filled_slots + 1
  WHERE recruitment_id = p_recruitment_id
    AND slot_key = p_slot_key
    AND filled_slots < max_slots;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'SLOT_FULL',
      'message', 'Slot này đã đủ người hoặc không khả dụng.'
    );
  END IF;

  -- Nếu trước đó đang giữ slot khác -> trả lại slot cũ
  IF v_old_slot_key IS NOT NULL THEN
    UPDATE guest_recruitment_slots
    SET filled_slots = GREATEST(0, filled_slots - 1)
    WHERE recruitment_id = p_recruitment_id
      AND slot_key = v_old_slot_key;
  END IF;

  -- Lưu vết claim mới
  INSERT INTO guest_recruitment_claims (
    recruitment_id, discord_id, slot_key, ingame_name, sect_code, claimed_at
  )
  VALUES (
    p_recruitment_id, p_discord_id, p_slot_key, p_ingame_name, p_sect_code, NOW()
  )
  ON CONFLICT (recruitment_id, discord_id) DO UPDATE
  SET slot_key = EXCLUDED.slot_key,
      ingame_name = EXCLUDED.ingame_name,
      sect_code = EXCLUDED.sect_code,
      claimed_at = NOW();

  -- Đồng bộ vào event_signups với is_guest = TRUE
  INSERT INTO event_signups (
    event_id, guild_id, discord_id, ingame_name, sect_code, status, is_guest, note, signed_at, updated_at
  )
  VALUES (
    p_event_id, p_guild_id, p_discord_id, p_ingame_name, p_sect_code, 'JOIN', TRUE, NULL, NOW(), NOW()
  )
  ON CONFLICT (event_id, discord_id) DO UPDATE
  SET ingame_name = EXCLUDED.ingame_name,
      sect_code = EXCLUDED.sect_code,
      status = 'JOIN',
      is_guest = TRUE,
      note = NULL,
      updated_at = NOW();

  RETURN jsonb_build_object(
    'ok', TRUE,
    'code', CASE WHEN v_old_slot_key IS NOT NULL THEN 'SWITCHED' ELSE 'CLAIMED' END,
    'slot_key', p_slot_key,
    'previous_slot_key', v_old_slot_key
  );
END;
$$;

-- 3. Cập nhật `release_guest_slot`: chuẩn hóa thông báo "tuyển Scrim" / "slot Scrim"
CREATE OR REPLACE FUNCTION release_guest_slot(
  p_recruitment_id UUID,
  p_event_id UUID,
  p_discord_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_rec_status TEXT;
  v_event_status TEXT;
  v_old_slot_key TEXT;
BEGIN
  SELECT status
    INTO v_rec_status
  FROM guest_recruitments
  WHERE id = p_recruitment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'RECRUITMENT_NOT_FOUND',
      'message', 'Không tìm thấy bảng tuyển Scrim này.'
    );
  END IF;

  IF v_rec_status <> 'OPEN' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'RECRUITMENT_CLOSED',
      'message', 'Bảng tuyển Scrim này đã đóng, không thể tự hủy.'
    );
  END IF;

  SELECT status
    INTO v_event_status
  FROM events
  WHERE id = p_event_id;

  IF NOT FOUND OR v_event_status <> 'OPEN' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'EVENT_LOCKED',
      'message', 'Sự kiện này đã chốt sổ, không thể tự hủy.'
    );
  END IF;

  DELETE FROM guest_recruitment_claims
  WHERE recruitment_id = p_recruitment_id
    AND discord_id = p_discord_id
  RETURNING slot_key INTO v_old_slot_key;

  IF v_old_slot_key IS NULL THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'NOT_CLAIMED',
      'message', 'Bạn chưa đăng ký slot Scrim nào trong bảng này.'
    );
  END IF;

  UPDATE guest_recruitment_slots
  SET filled_slots = GREATEST(0, filled_slots - 1)
  WHERE recruitment_id = p_recruitment_id
    AND slot_key = v_old_slot_key;

  DELETE FROM event_signups
  WHERE event_id = p_event_id
    AND discord_id = p_discord_id
    AND is_guest = TRUE;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'code', 'RELEASED',
    'released_slot_key', v_old_slot_key
  );
END;
$$;

-- 4. Bổ sung cột `division_key` vào `formation_slots` để lưu lịch sử đi từng Đoàn
ALTER TABLE formation_slots ADD COLUMN IF NOT EXISTS division_key TEXT;
CREATE INDEX IF NOT EXISTS idx_formation_slots_division_hist
  ON formation_slots(formation_id, division_key)
  WHERE team_index >= 1 AND discord_id IS NOT NULL;

-- 5. Tạo bảng `formation_templates` lưu Chiến thuật Đoàn tái sử dụng theo từng bang
CREATE TABLE IF NOT EXISTS formation_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'ALL' CHECK (event_type IN ('BANG_CHIEN', 'SCRIM', 'ALL')),
  layout_config JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_by_discord_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_formation_templates_guild ON formation_templates(guild_id);

-- 6. Bật Row Level Security (RLS) cho toàn bộ 13 bảng
-- (Không tạo public policy để khóa truy cập bằng anon key; service_role tự bypass RLS)
ALTER TABLE guilds ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_signups ENABLE ROW LEVEL SECURITY;
ALTER TABLE guest_recruitments ENABLE ROW LEVEL SECURITY;
ALTER TABLE guest_recruitment_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE guest_recruitment_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE static_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE static_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE formations ENABLE ROW LEVEL SECURITY;
ALTER TABLE formation_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE player_synergy ENABLE ROW LEVEL SECURITY;
ALTER TABLE formation_templates ENABLE ROW LEVEL SECURITY;
