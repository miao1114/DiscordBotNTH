import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";

export const helpCommand = new SlashCommandBuilder()
  .setName("help")
  .setDescription("Xem hướng dẫn sử dụng toàn bộ các lệnh của Bot");

export async function handleHelpCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const embed = new EmbedBuilder()
    .setColor(0x3b82f6)
    .setTitle("📖 Hướng dẫn sử dụng BotBangHoi NTH")
    .setDescription("Tổng hợp toàn bộ các lệnh hiện có của bot, phân theo từng nhóm chức năng:")
    .addFields(
      {
        name: "👤 Hồ sơ & Cá nhân",
        value: [
          "• `/hoso` — Đăng ký hoặc đổi Tên In-game, Môn phái.",
          "• `/daily` — Điểm danh, gieo quẻ giang hồ, làm đố vui NTH, xem tiến độ Chat/Voice & thưởng 3/3 (chỉ hiện riêng cho bạn).",
          "• `/pnth` — Xem thẻ nhân vật, Rank hiện tại, Rank cao nhất, thanh tiến độ điểm, thành tích PvP & đồng đội ăn ý.",
        ].join("\n"),
        inline: false,
      },
      {
        name: "⚔️ PvP, KPI & Xếp hạng",
        value: [
          "• `/nop-kpi` — Nộp điểm Thí Kiếm/Luận Võ kèm ảnh chụp tại kênh KPI (Leader sẽ duyệt).",
          "• `/toppvp` — Xem bảng xếp hạng điểm PvP toàn bang hoặc Top 1 từng môn phái.",
          "• `/toprank` — Xem bảng xếp hạng Rank Bang Hội (Top 1 – 15 & Top 16 – 30).",
          "• `/bang-vang` — Xem tất cả thành viên đang giữ danh hiệu Top bang / Top phái / nhiều trận nhất.",
        ].join("\n"),
        inline: false,
      },
      {
        name: "🏯 Báo danh & Scrim",
        value: [
          "• `/tao-scrim` — Tạo bảng báo danh kèo Scrim mới.",
          "• `/tuyen-scrim` — Tạo bảng tuyển thêm slot Scrim theo từng môn phái (tự trừ slot trực tiếp).",
          "• `/mo-bang-chien` — Mở bảng báo danh Bang Chiến tuần.",
          "• `/nhac-bao-danh` — Kiểm tra và nhắc những thành viên chưa báo danh.",
          "• `/chot-bao-danh` — Chốt sổ báo danh sớm bằng tay.",
          "• `/chot-du-doan` — Chốt kết quả mini-game dự đoán vui và cộng điểm Rank Bang Hội.",
          "• `/vang-tran` — Đánh dấu người bùng trận (gỡ slot, thu hồi điểm trận, tùy chọn người thay & phạt thêm).",
        ].join("\n"),
        inline: false,
      },
      {
        name: "😂 Meme",
        value: [
          "• `/meme them` — Lưu một ảnh kèm câu nhắc; chat đúng câu đó là bot gửi ảnh.",
          "• `/meme xoa` — Xoá meme (người thêm hoặc Leader/Admin).",
          "• `/meme danh-sach` — Xem các câu nhắc đang có.",
        ].join("\n"),
        inline: false,
      },
      {
        name: "🛠️ Quản trị (Admin / Leader)",
        value: [
          "• `/setup-bang` — Cài đặt kênh báo danh Bang Chiến, kênh báo danh Scrim mặc định, kênh Tuyển Scrim, kênh Leader, kênh thông báo & role Bang Chúng / Bằng Hữu / Leader.",
          "• `/gui-bang-hoso` — Ghim bảng nút bấm đăng ký/sửa hồ sơ cố định trên kênh.",
          "• `/chuc-vu` — Gán chức vụ bang (`Bang Chúng`, `Đương Gia`, `Lead Đoàn`) cho thành viên.",
          "• `/them-nguoi` — Thêm tay thành viên Bang Chúng (phạt -50 pts) hoặc nhập chay khách ngoài (0 pts) vào sự kiện.",
          "• `/reset-mua` — Reset sang mùa giải mới (xóa KPI PvP cũ & reset điểm Rank Bang Hội, vẫn giữ Rank cao nhất).",
          "• `/demo-dong-nguoi` — Xem trước giao diện bảng báo danh / tuyển Scrim đông người (không lưu DB).",
        ].join("\n"),
        inline: false,
      }
    )
    .setFooter({
      text: "Chỉ sử dụng lệnh trong các kênh đã được phân quyền • BotBangHoi NTH",
    });

  await interaction.editReply({ embeds: [embed] });
}
