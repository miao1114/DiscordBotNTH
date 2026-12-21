  -- ============================================================================
  -- DiscordBotNTH — Migration: Chốt sổ 17:00 & Giới hạn mặc định 60 người
  -- Chạy file này trên Supabase SQL Editor (non-destructive, giữ nguyên dữ liệu cũ)
  -- ============================================================================

  ALTER TABLE events ADD COLUMN IF NOT EXISTS max_participants INT NOT NULL DEFAULT 60;
  UPDATE events SET max_participants = 60 WHERE max_participants IS NULL;
  UPDATE guilds SET auto_bc_lock_cron = '0 17 * * 6' WHERE auto_bc_lock_cron = '30 16 * * 6';

  -- RPC Atomic: Báo danh Tham gia (is_guest = FALSE) có kiểm tra giới hạn max_participants (60)
  -- Nếu đã đủ 60/60 người JOIN (gồm cả [Ké]) và người bấm chưa ở JOIN -> tự động xếp vào RESERVE.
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
    v_existing_status TEXT;
    v_join_count INT;
    v_target_status TEXT;
    v_note TEXT;
    v_auto_reserved BOOLEAN := FALSE;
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

    SELECT status
      INTO v_existing_status
    FROM event_signups
    WHERE event_id = p_event_id AND discord_id = p_discord_id;

    SELECT COUNT(*)::INT
      INTO v_join_count
    FROM event_signups
    WHERE event_id = p_event_id AND status = 'JOIN';

    IF v_existing_status = 'JOIN' OR v_join_count < v_max THEN
      v_target_status := 'JOIN';
      v_note := NULL;
    ELSE
      v_target_status := 'RESERVE';
      v_note := 'Tự động dự bị (đủ ' || v_max || '/' || v_max || ')';
      v_auto_reserved := TRUE;
    END IF;

    INSERT INTO event_signups (
      event_id, guild_id, discord_id, ingame_name, sect_code, status, is_guest, note, signed_at, updated_at
    )
    VALUES (
      p_event_id, p_guild_id, p_discord_id, p_ingame_name, p_sect_code, v_target_status, FALSE, v_note, NOW(), NOW()
    )
    ON CONFLICT (event_id, discord_id) DO UPDATE
    SET ingame_name = EXCLUDED.ingame_name,
        sect_code = EXCLUDED.sect_code,
        status = EXCLUDED.status,
        is_guest = FALSE,
        note = EXCLUDED.note,
        updated_at = NOW();

    RETURN jsonb_build_object(
      'ok', TRUE,
      'status', v_target_status,
      'max_participants', v_max,
      'auto_reserved', v_auto_reserved
    );
  END;
  $$;
