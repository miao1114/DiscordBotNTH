import {
  ChannelType,
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  MessageFlags,
} from "discord.js";
import { supabase } from "../config/supabase";

export const setupBangCommand = new SlashCommandBuilder()
  .setName("setup-bang")
  .setDescription("[Admin/Leader] Cấu hình kênh báo danh, kênh Scrim và role cho bang")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addChannelOption((opt) =>
    opt
      .setName("kenh_bao_danh")
      .setDescription("Kênh đăng bảng báo danh Bang Chiến & Scrim")
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(false)
  )
  .addChannelOption((opt) =>
    opt
      .setName("kenh_scrim")
      .setDescription("Kênh đăng bảng tuyển slot Scrim")
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(false)
  )
  .addChannelOption((opt) =>
    opt
      .setName("kenh_leader")
      .setDescription("Kênh riêng nhận link xếp team của Leader")
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(false)
  )
  .addChannelOption((opt) =>
    opt
      .setName("kenh_thong_bao")
      .setDescription("Kênh công bố ảnh đội hình Bang Chiến / Scrim chính thức")
      .addChannelTypes(ChannelType.GuildText)
      .setRequired(false)
  )
  .addRoleOption((opt) =>
    opt
      .setName("role_bang_chien")
      .setDescription("Role bang chúng (thống kê, nhắc báo danh & tự động tag khi Bot đăng ảnh đội hình)")
      .setRequired(false)
  )
  .addRoleOption((opt) =>
    opt
      .setName("role_leader")
      .setDescription("Role Leader có quyền xếp đội hình trên Web")
      .setRequired(false)
  );

export async function handleSetupBangCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;

  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const updates: Record<string, string> = {
    updated_at: new Date().toISOString(),
  };

  const signupCh = interaction.options.getChannel("kenh_bao_danh");
  const guestCh = interaction.options.getChannel("kenh_scrim");
  const leaderCh = interaction.options.getChannel("kenh_leader");
  const announceCh = interaction.options.getChannel("kenh_thong_bao");
  const bcRole = interaction.options.getRole("role_bang_chien");
  const leaderRole = interaction.options.getRole("role_leader");

  const summary: string[] = [];
  if (signupCh) {
    updates.signup_channel_id = signupCh.id;
    summary.push(`• Kênh báo danh: <#${signupCh.id}>`);
  }
  if (guestCh) {
    updates.guest_channel_id = guestCh.id;
    summary.push(`• Kênh Scrim: <#${guestCh.id}>`);
  }
  if (leaderCh) {
    updates.leader_channel_id = leaderCh.id;
    summary.push(`• Kênh Leader: <#${leaderCh.id}>`);
  }
  if (announceCh) {
    updates.announce_channel_id = announceCh.id;
    summary.push(`• Kênh thông báo ảnh đội hình: <#${announceCh.id}>`);
  }
  if (bcRole) {
    updates.bc_role_id = bcRole.id;
    summary.push(`• Role Bang Chiến: <@&${bcRole.id}>`);
  }
  if (leaderRole) {
    updates.leader_role_id = leaderRole.id;
    summary.push(`• Role Leader: <@&${leaderRole.id}>`);
  }

  if (summary.length === 0) {
    await interaction.editReply({
      content: "⚠️ Bạn chưa chọn tùy chọn nào để cập nhật.",
    });
    return;
  }

  const { error } = await supabase
    .from("guilds")
    .update(updates)
    .eq("guild_id", interaction.guildId);

  if (error) {
    console.error("[SetupBang] Lỗi cập nhật:", error.message);
    await interaction.editReply({
      content: "❌ Không thể lưu cấu hình. Kiểm tra kết nối Supabase.",
    });
    return;
  }

  await interaction.editReply({
    content: `✅ Đã cập nhật cấu hình kênh & role cho bang thành công!\n${summary.join("\n")}`,
  });
}
