# Báo cáo hiện trạng & Biên bản chốt mốc Giai đoạn 1 (DiscordBotNTH)

- **Thời điểm kiểm tra:** 21/12/2026 (giờ VN `Asia/Ho_Chi_Minh`)
- **Phạm vi kiểm tra:** `bot/`, `shared/`, `supabase/`, `assets/`, `web/`, `AGENTS.md`, `.gitignore`

---

## 1. Trạng thái Git & Tài liệu

- **Git (`.git`):** ❌ **Chưa khởi tạo** (`Test-Path .git` = `False`). Hiện chưa có lịch sử commit, nhánh làm việc hay remote repository dự phòng.
- **`.gitignore`:** ⚠️ **Đã có nhưng chưa dùng wildcard `.env*` tổng quát.**
  - Hiện đang chặn: `node_modules/`, `dist/`, `.next/`, `out/`, `.env`, `.env.local`, `.env.*.local`, `*.log`, `.DS_Store`, `Thumbs.db`.
  - Đủ chặn các file môi trường đang tồn tại (`bot/.env`, `web/.env`, `web/.env.local`) và giữ lại được `.env.example`, nhưng chưa chặn các file dạng `.env.production` hoặc `.env.staging` nếu phát sinh sau này.
- **`AGENTS.md`:** ✅ **Đã đồng bộ phần lớn các quy tắc mới**, bao gồm:
  - Quy mô mặc định 60 người (2 Đoàn, 10 Team × 6), giờ chốt mặc định **17:00 Thứ 7** (Bang Chiến) & **17:00 cùng ngày** (Scrim).
  - Thuật ngữ **Tuyển Scrim** & nhãn `[Scrim]` (không còn cụm `đánh ké` / `[Ké]`).
  - Quy tắc bắt buộc tính lịch sử đánh, tách ưu tiên 60/61+ & `player_synergy` (`formations.is_finalized = true` + `announced_message_id IS NOT NULL` + `announced_at IS NOT NULL` + `events.status IN ('PUBLISHED', 'ARCHIVED')`) và helper chuẩn `shared/rosterPriority.ts`.
  - Quy chuẩn công bố ảnh đội hình qua `bot/src/utils/formationAnnounce.ts` chỉ tag duy nhất `guilds.bc_role_id`.
  - **Lưu ý chưa đồng bộ (nếu bỏ nút Dự bị):** `AGENTS.md` (dòng 57) vẫn ghi `(nút Tham gia / Dự bị / Không tham gia / Đổi phái trận này, mặc định 60 slot & chốt 17:00 cùng ngày)` — đang khớp với code Bot hiện tại (4 nút). Ngoài ra, `README.md` vẫn là bản Base Starter cũ (còn nhắc `Đánh Ké Scrim`, `4 nút bấm`, và danh sách file khởi tạo cũ).

---

## 2. Danh sách file thực tế

- **`shared/` (2 file):**
  - `shared/constants.ts`
  - `shared/rosterPriority.ts`
- **`supabase/` (4 file):**
  - `supabase/schema.sql`
  - `supabase/migration_phase1_rpc.sql`
  - `supabase/migration_lock17_max60.sql`
  - `supabase/migration_formation_announced.sql`
- **`bot/src/` (29 file):**
  - Gốc (2): `index.ts`, `deploy-commands.ts`
  - `commands/` (9): `chot-bao-danh.ts`, `demo-dong-nguoi.ts`, `gui-bang-hoso.ts`, `hoso.ts`, `mo-bang-chien.ts`, `nhac-bao-danh.ts`, `setup-bang.ts`, `tao-scrim.ts`, `tuyen-scrim.ts`
  - `config/` (3): `env.ts`, `sects.ts`, `supabase.ts`
  - `handlers/` (3): `eventInteractions.ts`, `guestInteractions.ts`, `sharedChecks.ts`
  - `jobs/` (1): `weeklyBangChien.ts`
  - `services/` (3): `eventService.ts`, `guestService.ts`, `synergyService.ts`
  - `types/` (1): `db.ts`
  - `utils/` (7): `autocomplete.ts`, `datetime.ts`, `embedBuilders.ts`, `formationAnnounce.ts`, `messageQueue.ts`, `permissions.ts`, `whitelist.ts`
- **`assets/discord-emojis/` (8 file PNG):**
  - `Icon_CuuLinh.png`, `Icon_HuyenCo.png`, `Icon_HuyetHa.png`, `Icon_LongNgam.png`, `Icon_ThanTuong.png`, `Icon_ThietY.png`, `Icon_ToaiMong.png`, `Icon_ToVan.png`
- **`web/public/icons/` (8 file PNG):**
  - `Icon_CuuLinh.png`, `Icon_HuyenCo.png`, `Icon_HuyetHa.png`, `Icon_LongNgam.png`, `Icon_ThanTuong.png`, `Icon_ThietY.png`, `Icon_ToaiMong.png`, `Icon_ToVan.png`

---

## 3. Hiện trạng hoàn thiện Bot (`bot/`)

### 3.1. Slash Commands (9 lệnh)
Đồng bộ 100% giữa `bot/src/deploy-commands.ts`, `bot/src/commands/` và router trong `bot/src/index.ts`:

| Lệnh | Quyền mặc định (`DefaultMemberPermissions`) | Chức năng |
| :--- | :--- | :--- |
| `/hoso` | Mọi thành viên | Đăng ký hoặc cập nhật Tên In-game và Môn phái |
| `/setup-bang` | `ManageGuild` | Cấu hình `kenh_bao_danh`, `kenh_scrim`, `kenh_leader`, `kenh_thong_bao`, `role_bang_chien`, `role_leader` |
| `/gui-bang-hoso` | `ManageGuild` | Gửi bảng ghim hướng dẫn & nút `Đăng ký / Cập nhật Hồ sơ` |
| `/tao-scrim` | `ManageEvents` | Tạo bảng báo danh Scrim (mặc định 60 slot, chốt 17:00 cùng ngày) |
| `/tuyen-scrim` | `ManageEvents` | Tạo bảng tuyển slot Scrim trừ slot real-time theo 8 phái hoặc DPS tự do |
| `/mo-bang-chien` | `ManageEvents` | Mở thủ công bảng báo danh Bang Chiến Thứ 7 tuần này (có chống trùng) |
| `/chot-bao-danh` | `ManageEvents` | Chốt sổ sớm sự kiện đang mở, khóa kèm bảng tuyển Scrim & gửi tổng kết kênh Leader |
| `/nhac-bao-danh` | `ManageEvents` | Quét thành viên có role Bang Chiến chưa báo danh (xem riêng hoặc nhắc công khai) |
| `/demo-dong-nguoi` | `ManageEvents` | Xem trước giao diện bảng báo danh / tuyển Scrim đông người (10–70 người, không lưu DB) |

### 3.2. Kiểm tra đặc biệt cơ chế Dự bị hiện tại
- **Số nút trên bảng báo danh công khai:** ⚠️ **Vẫn còn 4 nút** (CHƯA bỏ nút `Dự bị`).
  - Tại `bot/src/utils/embedBuilders.ts` (`buildEventSignupComponents`, dòng 253–284) gồm: `✅ Tham gia` (`ev_join`), `⏳ Dự bị` (`ev_reserve`), `❌ Vắng mặt` (`ev_decline`), `🔄 Đổi phái trận này` (`ev_sect`).
  - Handler `handleEventReserveButton` vẫn được route tại `bot/src/index.ts` (dòng 109–110) và xử lý tại `bot/src/handlers/eventInteractions.ts` (dòng 109–162); đồng thời `bot/src/commands/hoso.ts` (dòng 200, 241) vẫn có action `"R"` cho `RESERVE`.
- **Hành vi nút `[✅ Tham gia]` với người `#61+`:** ⚠️ **Vẫn tự động đẩy xuống `RESERVE`**, CHƯA giữ hết là `JOIN`.
  - Trong RPC `upsert_event_join_signup` (`supabase/migration_lock17_max60.sql`, dòng 61–71): nếu `v_existing_status <> 'JOIN'` và `v_join_count >= v_max` (60), tự gán `status = 'RESERVE'`, `note = 'Tự động dự bị (đủ 60/60)'`, `auto_reserved = TRUE`.
  - Trong `bot/src/services/eventService.ts` (`joinEventWithCapCheck`, dòng 249–344): cả nhánh gọi RPC lẫn nhánh fallback TypeScript (dòng 313–318) đều tự đẩy sang `RESERVE` khi đủ `maxParticipants`.
  - Trong `bot/src/handlers/eventInteractions.ts` (dòng 96–101, 319–321): trả thông báo ephemeral cho người chơi rằng trận đã đủ 60/60 nên được xếp vào `Dự bị`.
- **Tác động tới GĐ2:** Nếu muốn Web Dashboard tách 60 suất chính / Dự bị 61+ bằng điểm ưu tiên (`shared/rosterPriority.ts`) thay vì cắt cứng FIFO ngay lúc bấm trên Discord, cần đồng bộ chuyển sang 3 nút và giữ toàn bộ người bấm Tham gia ở trạng thái `JOIN`.

### 3.3. Cron `bot/src/jobs/weeklyBangChien.ts`
- Đăng ký 3 cron job theo múi giờ `env.TIMEZONE` (`Asia/Ho_Chi_Minh`):
  - `0 20 * * 3` (20:00 Thứ 4): `runWednesdayAutoPost` tự động đăng Bang Chiến Thứ 7 cho guild `is_whitelisted = true`, `auto_bc_enabled = true`, có `signup_channel_id` (chống trùng theo ngày Thứ 7).
  - `0 17 * * 6` (17:00 Thứ 7): `runSaturdayAutoLock` chốt các Bang Chiến `OPEN` có `lock_time <= now + 5m`, đóng kèm bảng tuyển Scrim & gửi tổng kết kênh Leader.
  - `* * * * *` (mỗi phút): `runAutoLockExpiredEvents` (có khóa `isLockSweepRunning`) tự chốt mọi sự kiện `OPEN` quá `lock_time`.
- *Ghi chú nhỏ:* Biểu thức cron Thứ 4 / Thứ 7 đang khai báo cố định trong code, chưa đọc động cột `guilds.auto_bc_post_cron` / `guilds.auto_bc_lock_cron` theo từng server.

### 3.4. Helper `bot/src/utils/formationAnnounce.ts`
- ✅ Đã triển khai đầy đủ 2 hàm `announceFormationImage` và `announceFormationByEventId`.
- Tuân thủ đúng quy chuẩn: gửi vào `guilds.announce_channel_id`, chỉ tag duy nhất `guilds.bc_role_id` với `allowedMentions: { parse: [], roles: [bcRoleId] }` (không `@everyone`/`@here`/tag cá nhân; nếu thiếu `bc_role_id` vẫn gửi không tag kèm `warning`).
- Thứ tự an toàn dữ liệu: gửi Discord thành công có `message.id` trước → mới cập nhật `formations` (`is_finalized`, `finalized_at`, `announced_channel_id`, `announced_message_id`, `announced_at`), `events.status = 'PUBLISHED'`, và chạy `recomputeGuildPlayerSynergy` (`bot/src/services/synergyService.ts` dùng `shared/rosterPriority.ts`).
- *Lưu ý tích hợp GĐ2:* HTTP server trong `bot/src/index.ts` hiện chỉ có route `/health` và `/`, **chưa có** endpoint nội bộ (có auth secret) để Web Dashboard (Vercel) gọi sang Bot trigger `announceFormationByEventId`.

### 3.5. Kết quả quét dấu vết cũ

| Mẫu quét | Kết quả | Chi tiết |
| :--- | :--- | :--- |
| `đánh ké` | ⚠️ Còn trong `supabase/` | ✅ Sạch trong `bot/src/`, `shared/`, `web/src/`. Còn 10 dòng ở `supabase/migration_phase1_rpc.sql` (7 chuỗi message trả về người dùng trong RPC + 3 comment) và 4 dòng comment ở `supabase/schema.sql`. |
| `[Ké]` | ⚠️ Còn comment trong `supabase/` | ✅ Sạch trong `bot/src/`, `shared/`, `web/src/`. Còn 1 dòng comment trong `supabase/migration_lock17_max60.sql` (dòng 11). |
| `Xem danh sách` | ✅ Sạch | `0` kết quả trên toàn bộ mã nguồn được quét. |
| `chot_so` | ✅ Sạch | `0` kết quả trên toàn bộ mã nguồn được quét. |
| `roles.(create\|add\|remove\|delete)` | ✅ Sạch | `0` kết quả — tuân thủ tuyệt đối nguyên tắc không động Role Discord. |

### 3.6. Kiểm tra TypeScript (`npx tsc --noEmit` trong `bot/`)
- **Kết quả:** ✅ **PASS (`EXIT_CODE=0`)** — Không có lỗi biên dịch hay kiểu dữ liệu nào.
- *Ghi chú cấu hình `bot/.env`:* Toàn bộ biến vận hành Bot (`DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DEV_GUILD_ID`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PORT`, `TIMEZONE`) và 8 biến `EMOJI_*` đều `✅ Có giá trị`.

---

## 4. Database (`supabase/`)

### 4.1. Danh sách các file SQL hiện có
1. `supabase/schema.sql` — 11 bảng gốc cho cả 3 giai đoạn (`guilds`, `member_profiles`, `events`, `event_signups`, `guest_recruitments`, `guest_recruitment_slots`, `static_groups`, `static_group_members`, `formations`, `formation_slots`, `player_synergy`), đã tích hợp sẵn `max_participants`, `auto_bc_lock_cron = '0 17 * * 6'`, và 3 cột `announced_*` + partial index `idx_formations_guild_counted`.
2. `supabase/migration_phase1_rpc.sql` — Tạo bảng `guest_recruitment_claims` (bảng thứ 12) + 2 RPC atomic `claim_guest_slot` và `release_guest_slot`.
3. `supabase/migration_lock17_max60.sql` — Thêm `events.max_participants` (60), cập nhật `auto_bc_lock_cron` sang `0 17 * * 6`, tạo RPC `upsert_event_join_signup` (tự đẩy `#61+` sang `RESERVE`).
4. `supabase/migration_formation_announced.sql` — Thêm 3 cột `announced_channel_id`, `announced_message_id`, `announced_at` vào `formations` + partial index `idx_formations_guild_counted`.

### 4.2. Trạng thái RLS & Migration liên quan
- **Bật Row Level Security (RLS):** ❌ **Chưa có file SQL bật RLS** hay `CREATE POLICY` nào (quét `ROW LEVEL SECURITY|CREATE POLICY` trong `supabase/*.sql` = `0` kết quả). Cần bổ sung trước khi đưa Web Dashboard (có `NEXT_PUBLIC_SUPABASE_ANON_KEY`) vào hoạt động.
- **Migration `announced_*`:** ✅ **Đã có** (`supabase/migration_formation_announced.sql` và đã gộp vào `supabase/schema.sql`).
- **Migration bỏ `RESERVE` / giữ `#61+` là `JOIN`:** ❌ **Chưa có**; RPC `upsert_event_join_signup` hiện vẫn đẩy `#61+` sang `RESERVE` và constraint `event_signups.status` vẫn giữ `('JOIN', 'RESERVE', 'DECLINE')`.

### 4.3. Chuỗi `"đánh ké"` trong RPC
⚠️ **Còn 7 chuỗi thông báo trả về người dùng** trong `supabase/migration_phase1_rpc.sql`:
- `claim_guest_slot`: dòng 57, 65, 73, 104.
- `release_guest_slot`: dòng 229, 237, 263.
- *(Kèm 3 dòng comment trong `migration_phase1_rpc.sql`, 4 dòng comment trong `schema.sql`, và 1 comment `[Ké]` trong `migration_lock17_max60.sql`.)*

---

## 5. Nền `web/` hiện tại

### 5.1. Phiên bản trong `web/package.json` (`web-dashboard-nth@0.1.0`)
- **`dependencies`:** `next` `^15.1.0`, `react` `^19.0.0`, `react-dom` `^19.0.0`, `@supabase/supabase-js` `^2.49.1`.
- **`devDependencies`:** `typescript` `^5.7.2`, `tailwindcss` `^3.4.17`, `postcss` `^8.4.49`, `autoprefixer` `^10.4.20`, `@types/node` `^22.10.2`, `@types/react` `^19.0.0`, `@types/react-dom` `^19.0.0`.
- Hiện mới là khung starter (`web/src/app/layout.tsx`, `globals.css`, `page.tsx`), chưa cài thư viện OAuth/Session, Drag & Drop hay xuất ảnh.

### 5.2. Tình trạng `web/node_modules` & `next.config.mjs`
- **`web/node_modules`:** ❌ **Chưa cài đặt** (`Test-Path web/node_modules` = `False`).
- **`web/next.config.mjs`:** Đã có cấu hình cơ bản `images: { unoptimized: true }`.

### 5.3. Bảng trạng thái biến trong `web/.env.local`

| Biến môi trường | Trạng thái | Ghi chú |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ Có giá trị | — |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ⚠️ Placeholder | Cần điền khóa thật từ Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | ⚠️ Placeholder | Cần điền khóa thật từ Supabase |
| `DISCORD_CLIENT_ID` | ✅ Có giá trị | — |
| `DISCORD_CLIENT_SECRET` | ⚠️ Placeholder | Cần điền secret OAuth2 từ Discord Developer Portal |
| `NEXTAUTH_SECRET` | ⚠️ Placeholder | Cần tạo chuỗi bí mật ngẫu nhiên |
| `NEXTAUTH_URL` | ✅ Có giá trị | Đang trỏ URL local mặc định |

- *Ghi chú:* Thư mục `web/` đang tồn tại song song file `web/.env` (các biến khóa đều `⚠️ Placeholder`, trừ `NEXTAUTH_URL`). Nên thống nhất chỉ dùng `web/.env.local` ở môi trường local để tránh nhầm lẫn.

---

## 6. Kết luận chốt mốc GĐ1 & Checklist sang GĐ2

### 6.1. Kết luận chốt mốc Giai đoạn 1
- Nền lõi Discord Bot Giai đoạn 1 **đạt tiêu chuẩn vận hành ổn định**: `tsc --noEmit` PASS, đủ 9 Slash Commands, Multi-Guild + Whitelist, Hồ sơ ghim, Báo danh Bang Chiến auto cron & Scrim chốt 17:00, Tuyển Scrim atomic RPC, 8 icon môn phái chuẩn, đã chuẩn bị sẵn `formationAnnounce.ts`, `synergyService.ts`, `shared/rosterPriority.ts`.
- Có **3 điểm tồn đọng nhỏ cuối GĐ1 / tiền GĐ2** cần chốt rõ trước hoặc ngay khi bắt đầu GĐ2:
  1. Chốt cơ chế **3 nút vs 4 nút** trên bảng báo danh và cách xử lý người `#61+` (`JOIN` vs `RESERVE`).
  2. Bật **RLS** trên Supabase & chuẩn hóa 7 message `"đánh ké"` trong RPC sang `"tuyển Scrim"` / `"slot Scrim"`.
  3. Khởi tạo **Git**, hoàn thiện `web/.env.local` và cài đặt `web/node_modules`.

### 6.2. Checklist cần hoàn thiện để bắt đầu GĐ2

#### Phần A — Việc làm tay (Admin / Hạ tầng / Tài khoản)
1. Khởi tạo Git (`git init`), rà soát `.gitignore` (cân nhắc thêm `.env.*` kèm `!.env.example`), tạo commit chốt mốc GĐ1 và push lên repository private.
2. Hoàn thiện 4 biến còn placeholder trong `web/.env.local` (`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DISCORD_CLIENT_SECRET`, `NEXTAUTH_SECRET`); xóa hoặc ngừng sử dụng file `web/.env` bị trùng lặp.
3. Cấu hình Discord OAuth2 Redirect URI trên Discord Developer Portal (`http://localhost:3000/api/auth/callback/discord` cho local và domain production sau này).
4. Xác nhận trên Supabase SQL Editor đã chạy đủ các migration hiện có (`migration_phase1_rpc.sql`, `migration_lock17_max60.sql`, `migration_formation_announced.sql`) và sẵn sàng chạy file migration RLS / chuẩn hóa RPC ngay khi tạo xong.
5. Chạy `npm install` trong thư mục `web/` để tạo `web/node_modules` và chạy thử `npm run dev`.
6. Chuẩn bị 1 chuỗi secret chung (VD: `BOT_INTERNAL_API_SECRET`) và URL công khai của Bot để kết nối Web (Vercel) → Bot (Render/Koyeb) khi công bố ảnh.
7. Kiểm tra trên server Discord đã chạy `/setup-bang` đầy đủ `kenh_thong_bao`, `kenh_leader`, `role_bang_chien`, `role_leader`.

#### Phần B — Việc code (Hoàn thiện cuối GĐ1 & Triển khai GĐ2)
1. *(Chốt cơ chế Dự bị trước khi mở màn hình xếp team)* Nếu áp dụng tách ưu tiên 60/61+ bằng `shared/rosterPriority.ts`: bỏ nút `⏳ Dự bị` trên bảng báo danh công khai (còn 3 nút), sửa `upsert_event_join_signup` + `eventService.ts` để người `#61+` vẫn lưu `status = 'JOIN'`, đồng bộ lại `AGENTS.md` và `README.md`.
2. Tạo file SQL migration bật **RLS** cho toàn bộ bảng Supabase (khóa truy cập trực tiếp từ `anon` vào dữ liệu nhạy cảm) và đổi 7 thông báo `"đánh ké"` trong `claim_guest_slot` / `release_guest_slot` sang `"tuyển Scrim"` / `"slot Scrim"`.
3. Thêm HTTP endpoint nội bộ có xác thực secret vào `bot/src/index.ts` (VD: `POST /api/announce-formation`) gọi trực tiếp `announceFormationByEventId` (`bot/src/utils/formationAnnounce.ts`).
4. Xây dựng **Web Dashboard GĐ2** trong `web/`:
   - Discord OAuth2 + xác thực quyền Leader theo `guilds.is_whitelisted` & `guilds.leader_role_id`.
   - Màn hình quản lý danh sách trận, tạo bố cục Đoàn/Team (mặc định 2 Đoàn / 10 Team × 6 + cột Dự bị).
   - Giao diện xếp đội hình hỗ trợ **Drag & Drop (PC)** và **Tap-to-Swap (Mobile)**, gắn Skill Tố Vấn (`Lưu Phong` / `Trường Ca / Điệp Vũ`), gắn tag `(Lead)` & `(mic)`, kiểm tra luật cứng real-time (`shared/constants.ts`) và tách 60/61+ (`shared/rosterPriority.ts`).
   - Xuất ảnh đội hình độ nét cao & nút **"Chốt & Xuất ảnh"** gọi qua endpoint Bot để đăng kênh thông báo và tự động cập nhật `formations.announced_*`, `events.status = 'PUBLISHED'`, `player_synergy`.
