-- ============================================================================
-- DiscordBotNTH — Script Dọn Dữ Liệu Test Trước Khi Chạy Demo Thật
-- Chạy trên Supabase SQL Editor khi muốn làm sạch dữ liệu test trận đấu.
-- ============================================================================

-- ============================================================================
-- PHẦN 1: KIỂM TRA SỐ LƯỢNG DỮ LIỆU HIỆN CÓ (CHỈ ĐỌC, AN TOÀN)
-- ============================================================================
SELECT 'guilds' AS table_name, COUNT(*) AS row_count FROM guilds
UNION ALL SELECT 'member_profiles', COUNT(*) FROM member_profiles
UNION ALL SELECT 'formation_templates', COUNT(*) FROM formation_templates
UNION ALL SELECT 'events', COUNT(*) FROM events
UNION ALL SELECT 'event_signups', COUNT(*) FROM event_signups
UNION ALL SELECT 'guest_recruitments', COUNT(*) FROM guest_recruitments
UNION ALL SELECT 'guest_recruitment_slots', COUNT(*) FROM guest_recruitment_slots
UNION ALL SELECT 'guest_recruitment_claims', COUNT(*) FROM guest_recruitment_claims
UNION ALL SELECT 'formations', COUNT(*) FROM formations
UNION ALL SELECT 'formation_slots', COUNT(*) FROM formation_slots
UNION ALL SELECT 'player_synergy', COUNT(*) FROM player_synergy;

-- ============================================================================
-- PHẦN 2: XÓA SẠCH DỮ LIỆU TRẬN TEST (GIỮ NGUYÊN CẤU HÌNH BANG & HỒ SƠ)
-- Bảng được GIỮ LẠI: guilds (whitelist + /setup-bang), member_profiles,
--                    formation_templates, static_groups.
-- Bảng bị XÓA SẠCH: events, event_signups, guest_recruitments*, formations*,
--                   player_synergy.
-- ============================================================================
BEGIN;

DELETE FROM formation_slots;    
DELETE FROM formations;
DELETE FROM player_synergy;
DELETE FROM guest_recruitment_claims;
DELETE FROM guest_recruitment_slots;
DELETE FROM guest_recruitments;
DELETE FROM event_signups;
DELETE FROM events;

COMMIT;

-- ============================================================================
-- PHẦN 3 (TÙY CHỌN): NẾU MUỐN RESET TRẮNG CẢ HỒ SƠ & MẪU CHIẾN THUẬT
-- Bỏ dấu "-- " ở các dòng dưới rồi chạy thêm nếu bạn muốn xóa sạch cả hồ sơ test.
-- ============================================================================
-- DELETE FROM static_group_members;
-- DELETE FROM static_groups;
-- DELETE FROM formation_templates;
-- DELETE FROM member_profiles;
