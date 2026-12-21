-- ============================================================================
-- DiscordBotNTH — Giai đoạn 1 Migration: Atomic Guest Slot Claim / Release RPC
-- Chạy file này trên Supabase SQL Editor (non-destructive, giữ nguyên dữ liệu cũ)
-- ============================================================================

-- 1. Bảng lưu vết chi tiết từng người đã giữ slot nào trong bảng Đánh Ké
CREATE TABLE IF NOT EXISTS guest_recruitment_claims (
  recruitment_id UUID NOT NULL REFERENCES guest_recruitments(id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL,
  slot_key TEXT NOT NULL CHECK (
    slot_key IN ('TO_VAN', 'THIET_Y', 'CUU_LINH', 'THAN_TUONG', 'HUYET_HA', 'TOAI_MONG', 'LONG_NGAM', 'HUYEN_CO', 'ANY_DPS')
  ),
  ingame_name TEXT NOT NULL,
  sect_code TEXT NOT NULL CHECK (
    sect_code IN ('TO_VAN', 'THIET_Y', 'CUU_LINH', 'THAN_TUONG', 'HUYET_HA', 'TOAI_MONG', 'LONG_NGAM', 'HUYEN_CO')
  ),
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (recruitment_id, discord_id)
);

CREATE INDEX IF NOT EXISTS idx_guest_claims_recruitment_slot
  ON guest_recruitment_claims(recruitment_id, slot_key);

-- 2. RPC Atomic: Giữ hoặc đổi slot Đánh Ké (chống race condition khi nhiều người bấm cùng lúc)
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
      'message', 'Không tìm thấy bảng tuyển đánh ké này.'
    );
  END IF;

  IF v_rec_event_id <> p_event_id OR v_rec_guild_id <> p_guild_id THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'MISMATCH',
      'message', 'Thông tin bảng đánh ké không khớp sự kiện.'
    );
  END IF;

  IF v_rec_status <> 'OPEN' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'RECRUITMENT_CLOSED',
      'message', 'Bảng tuyển đánh ké này đã đóng.'
    );
  END IF;

  SELECT status
    INTO v_event_status
  FROM events
  WHERE id = p_event_id AND guild_id = p_guild_id;

  IF NOT FOUND OR v_event_status <> 'OPEN' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'EVENT_LOCKED',
      'message', 'Sự kiện này đã chốt sổ hoặc không còn mở.'
    );
  END IF;

  -- Nếu người này đã báo danh với tư cách thành viên chính (is_guest = FALSE, status = 'JOIN') thì không cho nhận slot ké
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
      'message', 'Bạn đã báo danh trong bảng chính của trận này rồi, không cần đăng ký slot đánh ké.'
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

-- 3. RPC Atomic: Hủy slot Đánh Ké & trả slot ngay lập tức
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
      'message', 'Không tìm thấy bảng tuyển đánh ké này.'
    );
  END IF;

  IF v_rec_status <> 'OPEN' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'RECRUITMENT_CLOSED',
      'message', 'Bảng tuyển đánh ké này đã đóng, không thể tự hủy.'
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
      'message', 'Bạn chưa đăng ký slot đánh ké nào trong bảng này.'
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
