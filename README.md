# DiscordBotNTH — Hệ thống Quản lý Bang Chiến & Scrim

Bộ khung (Base Project) chuẩn bị sẵn cho **Antigravity IDE** với kiến trúc 0 đồng:
- **Database:** Supabase (PostgreSQL — Free 500MB)
- **Discord Bot:** Node.js + TypeScript + `discord.js` v14 (Deploy trên Render/Koyeb Free + UptimeRobot)
- **Web Dashboard:** Next.js + Tailwind CSS (Deploy trên Vercel Free)

---

## Cấu trúc thư mục

```text
DiscordBotNTH-Base/
├── AGENTS.md                   # File bối cảnh & luật game dành riêng cho AI Agent (Antigravity)
├── README.md                   # Hướng dẫn cài đặt từng bước
├── assets/
│   └── discord-emojis/         # 8 icon môn phái đã tối ưu 128x128px (<18KB) để up lên Discord
├── shared/
│   ├── constants.ts            # Hằng số 8 môn phái, màu sắc, luật xếp team dùng chung
│   ├── divisionConfig.ts       # Cấu hình 5 Đoàn mặc định, Đoàn tự thêm & Chiến thuật Đoàn
│   ├── formationMention.ts     # Helper tag duy nhất Role Bang Chiến khi công bố ảnh
│   ├── rosterPriority.ts       # Tách 60 suất chính / cột Dự bị & tính player_synergy
│   └── validation.ts           # Kiểm tra luật cứng & quy tắc DPS theo Đoàn/Team
├── supabase/
│   ├── schema.sql              # Toàn bộ cấu trúc bảng PostgreSQL (13 bảng + RLS)
│   └── migration_gd2_prep.sql  # Migration gộp: 3 nút JOIN, Tuyển Scrim, formation_templates, RLS
├── bot/                        # Source code Discord Bot (TypeScript)
│   ├── src/
│   │   ├── commands/           # 9 Slash commands (/hoso, /setup-bang, /tao-scrim, /tuyen-scrim...)
│   │   ├── config/             # Đọc .env, kết nối Supabase, cấu hình 8 phái
│   │   ├── handlers/           # Xử lý nút bấm báo danh (3 nút) & Tuyển Scrim
│   │   ├── jobs/               # Cronjob tự động đăng Thứ 4 20:00 & chốt 17:00
│   │   ├── services/           # Nghiệp vụ Event, Tuyển Scrim & Synergy
│   │   ├── utils/              # Whitelist, Embed builders, Formation announce
│   │   ├── deploy-commands.ts  # Script đăng ký Slash Commands lên Discord
│   │   └── index.ts            # Entry point + Health-check server giữ bot online 24/7
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
└── web/                        # Web Dashboard cho Leader (Next.js App Router + Tailwind)
    ├── public/icons/           # 8 icon môn phái 256x256px cho giao diện Web & xuất ảnh
    ├── src/                    # Discord OAuth2, Setup Chiến thuật Đoàn, Kéo thả/Tap-to-Swap, Xuất PNG
    ├── .env.example
    ├── package.json
    └── ...
```

---

## Bước 1: Tạo Bot & Upload 8 Emoji trên Discord Developer Portal

1. Vào [Discord Developer Portal](https://discord.com/developers/applications) → bấm **New Application** → đặt tên bot (VD: `NTH Bang Chien Bot`).
2. Vào mục **Bot**:
   - Bấm **Reset Token** và copy lưu lại để điền vào `DISCORD_TOKEN`.
   - Bật **Message Content Intent** (bắt buộc cho `/meme`; chưa bật thì bot không đăng nhập được).
   - Bật **Server Members Intent** (nếu sau này cần quét thành viên có role để nhắc báo danh).
3. Vào mục **Emojis** (Application Emojis):
   - Tải lên 8 file trong thư mục `assets/discord-emojis/`.
   - Giữ nguyên tên hoặc đặt tên ngắn gọn (`to_van`, `thiet_y`, `cuu_linh`, `than_tuong`, `huyet_ha`, `toai_mong`, `long_ngam`, `huyen_co`).
   - Copy **Emoji ID** của từng icon để điền vào file `bot/.env`.
4. Vào mục **OAuth2 → URL Generator**:
   - Chọn scope: `bot` và `applications.commands`.
   - Chọn quyền tối thiểu: `View Channels`, `Send Messages`, `Embed Links`, `Attach Files`, `Use External Emojis`, `Read Message History`.
   - Copy link mời bot vào server test của bang bạn.

---

## Bước 2: Khởi tạo Database miễn phí trên Supabase

1. Đăng ký tài khoản tại [Supabase](https://supabase.com) → tạo **New Project** (chọn Region `Singapore` cho độ trễ thấp từ VN).
2. Vào mục **SQL Editor** → mở `supabase/schema.sql` (nếu cài mới hoàn toàn) hoặc chạy các file migration (trong đó có `supabase/migration_gd2_prep.sql` cho GĐ2), rồi bấm **Run**.
3. Thêm server test của bạn vào danh sách Whitelist bằng câu lệnh SQL:
   ```sql
   INSERT INTO guilds (guild_id, guild_name, is_whitelisted)
   VALUES ('DIEN_SERVER_ID_CUA_BAN', 'Ten Bang Cua Ban', true);
   ```
   *(Lấy Server ID bằng cách bật Developer Mode trong Discord → chuột phải vào icon server → Copy Server ID)*.
4. Vào **Project Settings → API** để lấy:
   - `Project URL` → điền vào `SUPABASE_URL`
   - `service_role` key (bí mật, chỉ dùng ở backend bot/API) → điền vào `SUPABASE_SERVICE_ROLE_KEY`.

---

## Bước 3: Mở dự án trong Antigravity & Chạy thử Local

1. Giải nén thư mục `DiscordBotNTH-Base` và mở bằng **Antigravity**.
2. Cấu hình file môi trường cho Bot:
   ```bash
   cd bot
   cp .env.example .env
   ```
   Mở `bot/.env` và điền `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, và mã 8 Emoji.
3. Cài thư viện, đăng ký lệnh và chạy thử Bot:
   ```bash
   npm install
   npm run deploy:commands
   npm run dev
   ```
4. Vào Discord gõ `/hoso` để kiểm tra bot hoạt động và lưu dữ liệu thẳng lên Supabase!
5. Cài đặt và chạy Web Dashboard:
   ```bash
   cd ../web
   cp .env.example .env.local
   npm install
   npm run dev
   ```
   Mở `http://localhost:3000` để đăng nhập Discord, thiết lập Chiến thuật Đoàn, xếp đội hình & xuất ảnh PNG gửi thẳng về Discord.

---

## v1.1: Lịch sử trận & Bản đồ chiến thuật

1. Chạy `supabase/migration_match_results.sql` và `supabase/migration_tactical_maps.sql` trong SQL Editor.
2. Web cần `NEXT_PUBLIC_SUPABASE_URL` và `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Realtime cho phòng xem).
3. Bản đồ: nút **Bản đồ chiến thuật** trong trang đội hình; tập thử ở `/demo/map`.

---

## Tính năng chính (GĐ1 – GĐ2)

- **Discord Bot (GĐ1):** `/hoso` + bảng ghim, báo danh Bang Chiến / Scrim (**3 nút**: Tham gia / Vắng mặt / Đổi phái trận này, nhận toàn bộ `#61+`), `/tuyen-scrim` trừ slot real-time (chỉ cho sự kiện Scrim), auto cron Thứ 4 20:00 & chốt 17:00.
- **Web Dashboard (GĐ2):** Discord OAuth2 + kiểm tra quyền Leader, quản lý **Chiến thuật Đoàn** tái sử dụng, kéo thả PC (`@dnd-kit/core`) + **Tap-to-Swap** Mobile, tách 60 suất chính / cột Dự bị, xuất ảnh PNG độ nét cao có cột **DỰ BỊ** riêng và gửi thẳng về kênh Discord.
