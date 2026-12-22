-- ============================================================================
-- DiscordBotNTH — Giai đoạn 3 Migration (`migration_gd3_scrim_10team.sql`)
-- Cho phép bảng Tuyển Scrim nhận/hủy khách kể cả khi bảng chính đã LOCKED lúc 17:00
-- (chỉ chặn khi sự kiện đã PUBLISHED / ARCHIVED / CANCELLED).
-- Chạy file này trên Supabase SQL Editor (non-destructive).
-- ============================================================================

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

  IF v_event_status IN ('PUBLISHED', 'ARCHIVED', 'CANCELLED') THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'EVENT_FINISHED',
      'message', 'Sự kiện này đã công bố đội hình hoặc kết thúc.'
    );
  END IF;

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

  SELECT slot_key
    INTO v_old_slot_key
  FROM guest_recruitment_claims
  WHERE recruitment_id = p_recruitment_id
    AND discord_id = p_discord_id;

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

  IF v_old_slot_key IS NOT NULL THEN
    UPDATE guest_recruitment_slots
    SET filled_slots = GREATEST(0, filled_slots - 1)
    WHERE recruitment_id = p_recruitment_id
      AND slot_key = v_old_slot_key;
  END IF;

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

  IF NOT FOUND OR v_event_status IN ('PUBLISHED', 'ARCHIVED', 'CANCELLED') THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'code', 'EVENT_FINISHED',
      'message', 'Sự kiện này đã công bố đội hình hoặc kết thúc, không thể tự hủy.'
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
