import {
  ChannelType,
  ChatInputCommandInteraction,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { getEventGuildConfigOrDeny } from "../handlers/sharedChecks";
import { buildProfilePinComponents, buildProfilePinEmbed } from "../utils/embedBuilders";

export const guiBangHosoCommand = new SlashCommandBuilder()
  .setName("gui-bang-hoso")
  .setDescription("[Leader/Admin] Gửi bảng ghim hướng dẫn & nút Đăng ký Hồ sơ cố định")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addChannelOption((opt) =>
    opt
      .setName("kenh_dang")
      .setDescription("Kênh muốn gửi bảng ghim (bỏ trống sẽ gửi ngay tại kênh hiện tại)")
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setRequired(false)
  );

export async function handleGuiBangHosoCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;

  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const allowed = await getEventGuildConfigOrDeny(interaction);
  if (!allowed) return;

  const targetChannelOpt = interaction.options.getChannel("kenh_dang");
  const channelId = targetChannelOpt?.id ?? interaction.channelId;

  const channel = await interaction.client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || !("send" in channel)) {
    await interaction.editReply({
      content: "❌ Kênh đích không hợp lệ hoặc Bot không có quyền gửi tin nhắn.",
    });
    return;
  }

  const sent = await channel.send({
    embeds: [buildProfilePinEmbed()],
    components: buildProfilePinComponents(),
  });

  await interaction.editReply({
    content: `✅ Đã gửi bảng ghim Hồ sơ tại <#${sent.channelId}>! (Bạn có thể Pin tin nhắn này lên kênh để thành viên dễ bấm).`,
  });
}
