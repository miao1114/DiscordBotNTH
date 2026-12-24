-- ============================================================================
-- DiscordBotNTH — PostgreSQL Schema (Supabase)
-- Bao gồm đầy đủ các bảng cho cả 3 giai đoạn (Multi-Guild + Whitelist)
-- ============================================================================

-- Extension tạo UUID
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Danh sách Server (Bang) & Cấu hình Whitelist
CREATE TABLE IF NOT EXISTS guilds (
  guild_id TEXT PRIMARY KEY,
  guild_name TEXT NOT NULL,
  is_whitelisted BOOLEAN NOT NULL DEFAULT FALSE,
  -- Kênh & Role cấu hình động (không hardcode)
  signup_channel_id TEXT,          -- Kênh đăng bảng báo danh Bang Chiến cố định
  scrim_signup_channel_id TEXT,    -- Kênh báo danh Scrim mặc định (tùy chọn; bỏ trống nếu chọn kênh mỗi lần /tao-scrim)
  guest_channel_id TEXT,           -- Kênh đăng bảng Tuyển Scrim
  leader_channel_id TEXT,          -- Kênh riêng gửi link xếp team cho Leader
  announce_channel_id TEXT,        -- Kênh công bố ảnh đội hình cuối cùng
  bc_role_id TEXT,                 -- Role thành viên Bang Chiến (chỉ dùng để đếm/nhắc)
  leader_role_id TEXT,             -- Role Leader được phép vào Web xếp team
  -- Lịch Bang Chiến tự động (múi giờ Asia/Ho_Chi_Minh)
  auto_bc_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  auto_bc_post_cron TEXT NOT NULL DEFAULT '0 20 * * 3', -- 20:00 Thứ 4 hàng tuần
  auto_bc_lock_cron TEXT NOT NULL DEFAULT '0 17 * * 6', -- 17:00 Thứ 7 hàng tuần
  -- Nhãn mùa giải KPI PvP hiện tại
  pvp_season_label TEXT NOT NULL DEFAULT 'S1',
  -- Nhãn mùa giải Rank Bang Hội 10 bậc (chu kỳ 3 tháng)
  rank_season_label TEXT NOT NULL DEFAULT 'S1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Hồ sơ thành viên (Gắn theo Discord ID, độc lập với Role Discord)
CREATE TABLE IF NOT EXISTS member_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL,
  ingame_name TEXT NOT NULL,
  sect_code TEXT NOT NULL CHECK (
    sect_code IN ('TO_VAN', 'THIET_Y', 'CUU_LINH', 'THAN_TUONG', 'HUYET_HA', 'TOAI_MONG', 'LONG_NGAM', 'HUYEN_CO')
  ),
  -- Thói quen cầm skill của Tố Vấn (học từ lịch sử hoặc Leader gán)
  preferred_to_van_skill TEXT CHECK (
    preferred_to_van_skill IN ('LUU_PHONG', 'TRUONG_CA_DIEP_VU')
  ),
  luu_phong_count INT NOT NULL DEFAULT 0,
  truong_ca_count INT NOT NULL DEFAULT 0,
  has_mic BOOLEAN NOT NULL DEFAULT FALSE,
  guild_position TEXT NOT NULL DEFAULT 'Bang Chúng' CHECK (
    guild_position IN ('Bang Chúng', 'Đương Gia', 'Lead Đoàn')
  ),
  default_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (guild_id, discord_id)
);

CREATE INDEX IF NOT EXISTS idx_member_profiles_guild ON member_profiles(guild_id);

-- 3. Sự kiện Bang Chiến & Scrim
CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('BANG_CHIEN', 'SCRIM')),
  title TEXT NOT NULL,
  start_time TIMESTAMPTZ NOT NULL,
  lock_time TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'LOCKED', 'PUBLISHED', 'ARCHIVED')),
  max_participants INT NOT NULL DEFAULT 60,
  channel_id TEXT,
  message_id TEXT,
  created_by_discord_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_events_guild_status ON events(guild_id, status);

-- 4. Danh sách báo danh cho từng sự kiện (bao gồm cả thành viên chính & khách Scrim)
CREATE TABLE IF NOT EXISTS event_signups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL,
  ingame_name TEXT NOT NULL,
  sect_code TEXT NOT NULL CHECK (
    sect_code IN ('TO_VAN', 'THIET_Y', 'CUU_LINH', 'THAN_TUONG', 'HUYET_HA', 'TOAI_MONG', 'LONG_NGAM', 'HUYEN_CO')
  ),
  status TEXT NOT NULL CHECK (status IN ('JOIN', 'RESERVE', 'DECLINE')),
  is_guest BOOLEAN NOT NULL DEFAULT FALSE, -- TRUE nếu đăng ký từ bảng Tuyển Scrim
  is_manual_add BOOLEAN NOT NULL DEFAULT FALSE, -- TRUE nếu Leader thêm tay (Web hoặc /them-nguoi)
  added_by_discord_id TEXT,                     -- Discord ID của Leader thêm tay
  note TEXT,
  signed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (event_id, discord_id)
);

CREATE INDEX IF NOT EXISTS idx_event_signups_event ON event_signups(event_id, status);

-- 5. Bảng Tuyển Scrim (trừ slot real-time theo môn phái)
CREATE TABLE IF NOT EXISTS guest_recruitments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL,
  message_id TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
  created_by_discord_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Chi tiết số slot cần tuyển theo từng môn phái (hoặc ANY_DPS)
CREATE TABLE IF NOT EXISTS guest_recruitment_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recruitment_id UUID NOT NULL REFERENCES guest_recruitments(id) ON DELETE CASCADE,
  slot_key TEXT NOT NULL CHECK (
    slot_key IN ('TO_VAN', 'THIET_Y', 'CUU_LINH', 'THAN_TUONG', 'HUYET_HA', 'TOAI_MONG', 'LONG_NGAM', 'HUYEN_CO', 'ANY_DPS')
  ),
  max_slots INT NOT NULL CHECK (max_slots >= 0),
  filled_slots INT NOT NULL DEFAULT 0 CHECK (filled_slots >= 0),
  UNIQUE (recruitment_id, slot_key)
);

-- Chi tiết từng người đã giữ slot trong bảng Tuyển Scrim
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

-- 6. Nhóm cố định (Static Groups — Giai đoạn 3)
CREATE TABLE IF NOT EXISTS static_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  group_name TEXT NOT NULL,
  preferred_role TEXT, -- VD: 'DEF_MID', 'DEF_TOP', 'TRU', 'FLEX'
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS static_group_members (
  group_id UUID NOT NULL REFERENCES static_groups(id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL,
  PRIMARY KEY (group_id, discord_id)
);

-- 7. Bảng xếp đội hình & Đoàn (Giai đoạn 2 & 3)
CREATE TABLE IF NOT EXISTS formations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL UNIQUE REFERENCES events(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  -- Lưu cấu trúc Đoàn/Team (tên đoàn, vai trò từng team, ghi chú chung)
  layout_config JSONB NOT NULL DEFAULT '[]'::jsonb,
  global_notes TEXT,
  is_finalized BOOLEAN NOT NULL DEFAULT FALSE,
  finalized_at TIMESTAMPTZ,
  announced_channel_id TEXT,
  announced_message_id TEXT,
  announced_at TIMESTAMPTZ,
  updated_by_discord_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_formations_guild_counted
  ON formations(guild_id, is_finalized)
  WHERE is_finalized = true AND announced_message_id IS NOT NULL AND announced_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS formation_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  formation_id UUID NOT NULL REFERENCES formations(id) ON DELETE CASCADE,
  division_index INT NOT NULL,     -- 1-based: 1 = Đoàn 1, 2 = Đoàn 2...
  division_key TEXT,               -- Mã định danh Đoàn (VD: DEF_TOP, DEF_MID, CUSTOM_...)
  team_index INT NOT NULL,         -- 1-based: 1..N (các team chính; cột Dự bị không lưu vào đây)
  slot_index INT NOT NULL,         -- 1..6
  discord_id TEXT,
  ingame_name TEXT,
  sect_code TEXT,
  is_guest BOOLEAN NOT NULL DEFAULT FALSE,
  assigned_skill TEXT,             -- VD: 'Lưu Phong', 'Trường Ca / Điệp Vũ'...
  is_team_lead BOOLEAN NOT NULL DEFAULT FALSE,
  has_mic BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (formation_id, division_index, team_index, slot_index)
);

CREATE INDEX IF NOT EXISTS idx_formation_slots_division_hist
  ON formation_slots(formation_id, division_key)
  WHERE team_index >= 1 AND discord_id IS NOT NULL;

-- 8. Điểm ăn ý giữa các cặp người chơi (Học tự động sau mỗi trận chốt)
CREATE TABLE IF NOT EXISTS player_synergy (
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  player_a_discord_id TEXT NOT NULL,
  player_b_discord_id TEXT NOT NULL,
  matches_together INT NOT NULL DEFAULT 0,
  synergy_score NUMERIC(8, 2) NOT NULL DEFAULT 0,
  last_played_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, player_a_discord_id, player_b_discord_id),
  -- Luôn lưu player_a < player_b để không bị lặp cặp (A,B) và (B,A)
  CHECK (player_a_discord_id < player_b_discord_id)
);

-- 9. Mẫu Chiến thuật Đoàn tái sử dụng theo từng bang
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

-- 10. Hồ sơ KPI PvP theo mùa (1 dòng/thành viên/guild)
CREATE TABLE IF NOT EXISTS pvp_kpi_records (
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL,
  season_label TEXT NOT NULL DEFAULT 'S1',
  score INT CHECK (score >= 0),
  matches_played INT CHECK (matches_played >= 0),
  win_rate NUMERIC(5, 2) CHECK (win_rate >= 0 AND win_rate <= 100),
  evidence_url TEXT,
  channel_id TEXT,
  message_id TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED')),
  pending_score INT CHECK (pending_score >= 0),
  pending_matches_played INT CHECK (pending_matches_played >= 0),
  pending_win_rate NUMERIC(5, 2) CHECK (pending_win_rate >= 0 AND pending_win_rate <= 100),
  pending_evidence_url TEXT,
  pending_channel_id TEXT,
  pending_message_id TEXT,
  approved_by_discord_id TEXT,
  kpi_cooldown_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, discord_id)
);

CREATE INDEX IF NOT EXISTS idx_pvp_kpi_leaderboard
  ON pvp_kpi_records (guild_id, score DESC)
  WHERE status = 'APPROVED' AND score IS NOT NULL;

-- 11. Hệ thống Rank Bang Hội 10 bậc (mùa 3 tháng)
CREATE TABLE IF NOT EXISTS member_rank_scores (
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL,
  season_label TEXT NOT NULL DEFAULT 'S1',
  season_points INT NOT NULL DEFAULT 0 CHECK (season_points >= 0),
  current_rank_tier INT NOT NULL DEFAULT 1 CHECK (current_rank_tier BETWEEN 1 AND 10),
  peak_rank_tier INT NOT NULL DEFAULT 1 CHECK (peak_rank_tier BETWEEN 1 AND 10),
  daily_msg_points INT NOT NULL DEFAULT 0 CHECK (daily_msg_points >= 0),
  daily_voice_points INT NOT NULL DEFAULT 0 CHECK (daily_voice_points >= 0),
  last_activity_date DATE,
  last_msg_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, discord_id)
);

CREATE INDEX IF NOT EXISTS idx_member_rank_leaderboard
  ON member_rank_scores (guild_id, season_points DESC, updated_at ASC);

CREATE TABLE IF NOT EXISTS member_rank_point_logs (
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL,
  season_label TEXT NOT NULL DEFAULT 'S1',
  source_type TEXT NOT NULL CHECK (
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
  ),
  source_key TEXT NOT NULL,
  points INT NOT NULL CHECK (points > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, discord_id, season_label, source_type, source_key)
);

CREATE INDEX IF NOT EXISTS idx_member_rank_point_logs_lookup
  ON member_rank_point_logs (guild_id, discord_id, season_label, source_key);

-- 12. Mini-game Dự đoán vui sau khi gửi ảnh đội hình
CREATE TABLE IF NOT EXISTS match_predictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL UNIQUE REFERENCES events(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  question_type TEXT NOT NULL CHECK (
    question_type IN ('DAME_NGUOI', 'DAME_TRU', 'KILL', 'CHET', 'HOI_SINH', 'CHONG_CHIU')
  ),
  target_rank INT NOT NULL CHECK (target_rank IN (1, 2, 3)),
  question_text TEXT NOT NULL,
  reward_points INT NOT NULL,
  lock_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'LOCKED', 'RESOLVED')),
  correct_answer_raw TEXT,
  correct_answer_norm TEXT,
  channel_id TEXT,
  message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_match_predictions_guild_status
  ON match_predictions (guild_id, status);

CREATE INDEX IF NOT EXISTS idx_match_predictions_open_lock
  ON match_predictions (lock_at)
  WHERE status = 'OPEN';

CREATE TABLE IF NOT EXISTS match_prediction_entries (
  prediction_id UUID NOT NULL REFERENCES match_predictions(id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL,
  answer_raw TEXT NOT NULL,
  answer_norm TEXT NOT NULL,
  is_correct BOOLEAN,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (prediction_id, discord_id)
);

-- 13. Row Level Security (khóa anon key; backend service_role tự bypass)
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
ALTER TABLE pvp_kpi_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_rank_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_rank_point_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_prediction_entries ENABLE ROW LEVEL SECURITY;

-- Meme (/meme) — xem migration_memes.sql

CREATE TABLE IF NOT EXISTS memes (
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  trigger TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_size INT NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (guild_id, trigger)
);
-- Cho ai đã chạy bản migration trước khi có cột này
ALTER TABLE memes ADD COLUMN IF NOT EXISTS file_size INT NOT NULL DEFAULT 0;

-- Chỉ bot (service_role) đọc/ghi
ALTER TABLE memes ENABLE ROW LEVEL SECURITY;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('memes', 'memes', false, 2097152, ARRAY['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET file_size_limit = EXCLUDED.file_size_limit;

-- v1.1 — xem migration_match_results.sql

CREATE TABLE IF NOT EXISTS match_results (
  event_id UUID PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  result TEXT NOT NULL CHECK (result IN ('WIN', 'LOSS')),
  opponent_name TEXT,
  notes TEXT,
  screenshot_path TEXT,
  screenshot_size INT NOT NULL DEFAULT 0,
  updated_by_discord_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Chỉ backend (service_role) đọc/ghi
ALTER TABLE match_results ENABLE ROW LEVEL SECURITY;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('match-results', 'match-results', false, 2097152, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET file_size_limit = EXCLUDED.file_size_limit;

-- v1.1 — xem migration_tactical_maps.sql

CREATE TABLE IF NOT EXISTS tactical_maps (
  event_id UUID PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL REFERENCES guilds(guild_id) ON DELETE CASCADE,
  view_mode TEXT NOT NULL DEFAULT 'DIVISION' CHECK (view_mode IN ('DIVISION', 'TEAM')),
  tokens_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  room_token TEXT UNIQUE,
  room_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  room_expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE tactical_maps ENABLE ROW LEVEL SECURITY;

-- Realtime private channel "map:<token>": người xem (anon) CHỈ NHẬN.
-- Không có policy INSERT nên chỉ server (service_role) phát được lệnh.
DROP POLICY IF EXISTS "tactical map viewers receive" ON realtime.messages;
CREATE POLICY "tactical map viewers receive" ON realtime.messages
  FOR SELECT TO anon, authenticated
  USING (realtime.messages.extension = 'broadcast' AND (SELECT realtime.topic()) LIKE 'map:%');
