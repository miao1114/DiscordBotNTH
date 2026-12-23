# AGENTS.md — Hướng dẫn cho AI Coding Agent (Antigravity)

Đây là dự án **DiscordBotNTH** — Hệ thống quản lý **Bang Chiến & Scrim** cho game Nghịch Thủy Hàn (Justice Online), gồm:
1. **`bot/`**: Discord Bot (`discord.js` v14 + TypeScript + `node-cron` + HTTP health-check server) chạy trên Render/Koyeb (Free Tier).
2. **`web/`**: Web Dashboard cho Leader (`Next.js` App Router + Tailwind CSS + Discord OAuth2) chạy trên Vercel (Free Tier).
3. **`supabase/`**: PostgreSQL Schema chạy trên Supabase (Free Tier).
4. **`shared/`**: Hằng số & TypeScript types dùng chung (8 môn phái, luật xếp team, skill Tố Vấn).

---

## Nguyên tắc kiến trúc BẮT BUỘC tuân thủ

1. **Multi-Guild + Whitelist**:
   - Mọi bảng dữ liệu nghiệp vụ đều phân tách theo `guild_id`.
   - Mọi lệnh/tương tác trên Bot phải đi qua kiểm tra `isGuildWhitelisted(guildId)`. Chỉ server nằm trong whitelist mới được hoạt động.
2. **Hồ sơ lưu trong Database — KHÔNG đụng vào Role Discord**:
   - Tên In-game, Môn phái, và thói quen Skill được lưu độc lập trong bảng `member_profiles` theo `(guild_id, discord_id)`.
   - Tuyệt đối KHÔNG viết code tự add/remove Role Discord (server đã có bot phân quyền riêng).
   - Quyền truy cập kênh Báo danh / Kênh Scrim / Kênh Leader dựa hoàn toàn vào phân quyền kênh sẵn có của Discord.
3. **8 Môn phái (Sects) chuẩn**:
   - `TO_VAN` (Tố Vấn — Healer)
   - `THIET_Y` (Thiết Y — Tanker)
   - `CUU_LINH` (Cửu Linh — DPS)
   - `THAN_TUONG` (Thần Tương — DPS)
   - `HUYET_HA` (Huyết Hà — DPS)
   - `TOAI_MONG` (Toái Mộng — Sát thủ / DPS)
   - `LONG_NGAM` (Long Ngâm — DPS)
   - `HUYEN_CO` (Huyền Cơ — DPS)
4. **Luật cứng khi xếp đội hình (Team Builder & Auto-Solver)**:
   - Mỗi Team luôn gồm đúng **6 người** (quy mô mặc định Bang Chiến & Scrim: **60 người** = 2 Đoàn, 10 Team × 6 người).
   - Mỗi Team bắt buộc có đúng **2 Tố Vấn** (`TO_VAN`).
   - Trong 2 Tố Vấn của 1 team: 1 người cầm **Lưu Phong**, 1 người cầm **Trường Ca / Điệp Vũ** (tự động ưu tiên theo lịch sử thói quen trong `member_profiles.preferred_to_van_skill`, Leader vẫn đổi tay được).
   - Mỗi **Đoàn** (nhóm các team cùng vai trò, VD: Đoàn Def Mid gồm 2 team) phải có tối thiểu **1 Thiết Y** (`THIET_Y`).
   - Mỗi Team chỉ được **tối đa 1 Toái Mộng** (`TOAI_MONG`) và **tối đa 1 Long Ngâm** (`LONG_NGAM`). (Hai phái này vẫn được đứng chung 1 team, chỉ không trùng 2 người cùng phái).
   - Ưu tiên giữ nguyên các **Nhóm cố định (Static Groups)** nếu đủ người báo danh.
   - Các lần xếp sau tối ưu theo **Điểm ăn ý (`player_synergy`)** học từ bảng đội hình đã chốt của các trận trước.
   - **Quy tắc bắt buộc tính lịch sử đánh, điểm ưu tiên (tách 60 suất chính / Dự bị 61+) & `player_synergy`**:
     - Chỉ tính một trận vào `matchesPlayed`, `uniquePartners`, `poolPartnerPairs` và `player_synergy` khi hội đủ **cả 2 điều kiện**:
       1. Đội hình đã được chốt (`formations.is_finalized = true`).
       2. **Bot đã gửi thành công ảnh/danh sách xếp đội hình vào kênh thông báo Discord** (`formations.announced_message_id IS NOT NULL` và `formations.announced_at IS NOT NULL`, kèm `events.status IN ('PUBLISHED', 'ARCHIVED')`).
     - Các bản lưu nháp, các trận chỉ mới `LOCKED` trên Discord, hoặc các lần bấm gửi nhưng bị lỗi / chưa cấu hình `guilds.announce_channel_id` (`discordSent = false`) TUYỆT ĐỐI KHÔNG được tính.
     - Luôn dùng helper chuẩn tại `shared/rosterPriority.ts` (`isCountableFormation`, tách ưu tiên 60/61+, recompute idempotent `player_synergy`).
   - KHÔNG gọi LLM API để xếp team — dùng thuật toán Constraint Solver thuần TypeScript (miễn phí, nhanh < 1s, không bao giờ sai luật).
5. **Lịch tự động & Tuyển Scrim**:
   - **Tách riêng 3 kênh cấu hình qua `/setup-bang`**:
     - Kênh báo danh Bang Chiến cố định (`kenh_bao_danh_bc` / `guilds.signup_channel_id`): dùng cho auto-post Thứ 4 20:00 và `/mo-bang-chien`.
     - Kênh báo danh Scrim mặc định (`kenh_bao_danh_scrim` / `guilds.scrim_signup_channel_id`, tùy chọn): dùng cho `/tao-scrim` khi bỏ trống `kenh_dang`; tuyệt đối KHÔNG fallback sang `guilds.signup_channel_id` hay kênh hiện tại.
     - Kênh Tuyển Scrim (`kenh_tuyen_scrim` / `guilds.guest_channel_id`): đăng bảng tuyển khách `[Scrim]` trừ slot real-time.
   - Bang Chiến mặc định: Tự động đăng bảng báo danh lúc **20:00 Thứ 4** (giờ VN `Asia/Ho_Chi_Minh`) cho trận **20:00 Thứ 7**, tự chốt danh sách lúc **17:00 Thứ 7** (có thể cấu hình theo từng guild trong bảng `guilds`).
   - Scrim luôn tạo **thủ công** bằng `/tao-scrim` (KHÔNG có cron tự tạo Scrim; vẫn giữ cron tự chốt sổ lúc **17:00 cùng ngày**).
   - Bảng **Tuyển Scrim**: Đăng ở kênh riêng (`kenh_tuyen_scrim` / `guest_channel_id`). Hiển thị số slot còn thiếu theo từng môn phái và **trừ trực tiếp real-time** khi có người bấm đăng ký; khi phái nào về `0` thì tự khóa nút phái đó. Người đăng ký từ bảng tuyển Scrim vào danh sách xếp team sẽ có nhãn `[Scrim]`.
6. **UX trên PC & Mobile cho Web Dashboard**:
   - PC: Drag & Drop mượt giữa các Team và cột Dự bị.
   - Mobile: Bắt buộc có chế độ **Tap-to-Swap** (chạm người A -> chạm người B hoặc ô trống để đổi chỗ) để tránh xung đột với thao tác cuộn trang.

---

## Lộ trình phát triển (3 Giai đoạn)

- **Giai đoạn 1 (Core Discord Bot — đã hoàn thiện)**:
  - Hoàn thiện `/hoso` + nút ghim đăng ký/đổi Tên In-game & Môn phái.
  - Hoàn thiện hệ thống Báo danh Bang Chiến (auto Thứ 4 20:00 + chốt Thứ 7 17:00) và `/tao-scrim` (**3 nút**: `Tham gia / Vắng mặt / Đổi phái trận này`; ẩn hẳn mục/chú thích Dự bị trên bảng báo danh Discord; nhận toàn bộ `#61+` ở trạng thái `JOIN`, mặc định 60 slot & chốt 17:00 cùng ngày).
  - Hoàn thiện tính năng Bảng Tuyển Scrim trừ slot real-time: khách `[Scrim]` chỉ tham gia kèo `SCRIM` (phân quyền bằng Role Discord + chặn `event_type = 'SCRIM'` ở lệnh/autocomplete/RPC).
- **Giai đoạn 2 (Web Dashboard + Chiến thuật Đoàn + Xuất ảnh về Discord)**:
  - Discord OAuth2 + kiểm tra Role Leader (hoặc `Administrator`/`ManageGuild`/chủ server).
  - **Chiến thuật Đoàn (`formation_templates` & `division_key`)**: 5 Đoàn mặc định (`DEF_TOP`, `DEF_MID`, `DEF_BOT`, `TRU`, `FLEX`) + Đoàn tự thêm của Leader (`CUSTOM_*`), cấu hình số Team, DPS Bắt buộc / Ưu tiên, lưu & tái sử dụng theo bang.
  - Màn hình kéo thả (PC) + Tap-to-Swap (Mobile), gắn Skill Tố Vấn & Tag `(Lead)` (không dùng nhãn/nút mic), tách 60 suất chính / cột Dự bị (`shared/rosterPriority.ts`).
  - Xuất ảnh PNG bảng đội hình độ nét cao (có cột `DỰ BỊ` riêng) và gửi trực tiếp về Discord theo **Phương án A** (Web gọi Discord REST API hoặc Bot gọi `bot/src/utils/formationAnnounce.ts`), dùng chung `shared/formationMention.ts` để **chỉ tag duy nhất** Role bang chúng `guilds.bc_role_id` (`allowed_mentions: { parse: [], roles: [bcRoleId] }`, tuyệt đối không `@everyone`/`@here`/tag cá nhân). Chỉ cập nhật `is_finalized = true`, `announced_*`, `events.status = 'PUBLISHED'` và recompute `player_synergy` **SAU KHI** Discord API xác nhận HTTP 2xx kèm `message.id`.
- **Giai đoạn 3 (Auto-Solver + Static Groups + Học Synergy)**:
  - Thuật toán tự xếp đội hình thỏa mãn toàn bộ luật cứng + Chiến thuật Đoàn + tự gán Skill Tố Vấn theo **thứ tự ưu tiên bắt buộc**: `(1) Người quen đi Đoàn đó (division_key) > (2) Nhóm cố định Leader chọn (static_groups) > (3) Người quen hay đi cùng nhau theo lịch sử (player_synergy)`.

---

## Quy ước code
- Ngôn ngữ: TypeScript strict mode.
- Múi giờ mặc định: `Asia/Ho_Chi_Minh` (UTC+7).
- Mọi secret/token đọc qua biến môi trường (`.env`), không hardcode.
- Tham khảo chi tiết cấu trúc DB tại `supabase/schema.sql` và hằng số tại `shared/constants.ts`.
