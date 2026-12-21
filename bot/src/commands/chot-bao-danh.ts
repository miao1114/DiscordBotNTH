import {
  ChatInputCommandInteraction,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { getEventGuildConfigOrDeny } from "../handlers/sharedChecks";
import { getEventById, lockEvent } from "../services/eventService";

export const chotBaoDanhCommand = new SlashCommandBuilder()
  .setName("chot-bao-danh")
  .setDescription("[Leader] Chốt sổ sớm một sự kiện đang mở (khóa cả bảng tuyển Scrim)")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageEvents)
  .addStringOption((opt) =>
    opt
      .setName("su_kien")
      .setDescription("Chọn sự kiện cần chốt sổ")
      .setAutocomplete(true)
      .setRequired(true)
  )
  .addBooleanOption((opt) =>
    opt
      .setName("gui_tong_ket")
      .setDescription("Gửi bảng tổng kết vào kênh Leader? (mặc định: Có)")
      .setRequired(false)
  );

export async function handleChotBaoDanhCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;
  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const allowed = await getEventGuildConfigOrDeny(interaction);
  if (!allowed) return;

  const eventId = interaction.options.getString("su_kien", true);
  const sendSummary = interaction.options.getBoolean("gui_tong_ket") ?? true;

  const event = await getEventById(eventId);
  if (!event || event.guild_id !== interaction.guildId) {
    await interaction.editReply({ content: "❌ Không tìm thấy sự kiện này." });
    return;
  }

  if (event.status !== "OPEN") {
    await interaction.editReply({ content: "🔒 Sự kiện này đã được chốt sổ trước đó rồi." });
    return;
  }

  const res = await lockEvent(interaction.client, eventId, {
    sendLeaderSummary: sendSummary,
    reason: `Chốt sổ sớm bởi <@${interaction.user.id}>`,
  });

  if (!res.locked) {
    await interaction.editReply({ content: "⚠️ Không thể chốt sổ (sự kiện vừa được chốt)." });
    return;
  }

  await interaction.editReply({
    content: `🔒 Đã chốt sổ thành công trận **${event.title}**! Mọi nút báo danh & bảng tuyển Scrim liên quan đã được khóa.`,
  });
}
