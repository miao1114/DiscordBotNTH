import {
  ChannelType,
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
  MessageFlags,
} from "discord.js";
import { supabase } from "../config/supabase";
import { GuildConfig } from "../types/db";

export const setupBangCommand = new SlashCommandBuilder()
  .setName("setup-bang")
  .setDescription("[Admin/Leader] Cấu hình kênh Bang Chiến, Scrim và role cho bang")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addChannelOption((opt) =>
    opt
      .setName("kenh_bao_danh_bc")
      .setDescription("Kênh báo danh Bang Chiến cố định")
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setRequired(false)
  )
  .addChannelOption((opt) =>
    opt
      .setName("kenh_bao_danh_scrim")
      .setDescription("Kênh báo danh Scrim mặc định (bỏ trống nếu chọn kênh mỗi lần tạo kèo)")
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setRequired(false)
  )
  .addChannelOption((opt) =>
    opt
      .setName("kenh_tuyen_scrim")
      .setDescription("Kênh đăng bảng Tuyển Scrim (tuyển thêm người ngoài khi thiếu slot)")
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setRequired(false)
  )
  .addChannelOption((opt) =>
    opt
      .setName("kenh_leader")
      .setDescription("Kênh riêng nhận link xếp team của Leader")
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setRequired(false)
  )
  .addChannelOption((opt) =>
    opt
      .setName("kenh_thong_bao")
      .setDescription("Kênh công bố ảnh đội hình Bang Chiến / Scrim chính thức")
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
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
      .setName("role_bang_huu")
      .setDescription("Role Bằng Hữu (khách giao lưu/cựu thành viên: tạo hồ sơ, meme, KPI, Scrim; không bị nhắc BC)")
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

  const signupCh = interaction.options.getChannel("kenh_bao_danh_bc");
  const scrimSignupCh = interaction.options.getChannel("kenh_bao_danh_scrim");
  const guestCh = interaction.options.getChannel("kenh_tuyen_scrim");
  const leaderCh = interaction.options.getChannel("kenh_leader");
  const announceCh = interaction.options.getChannel("kenh_thong_bao");
  const bcRole = interaction.options.getRole("role_bang_chien");
  const friendRole = interaction.options.getRole("role_bang_huu");
  const leaderRole = interaction.options.getRole("role_leader");

  if (signupCh) updates.signup_channel_id = signupCh.id;
  if (scrimSignupCh) updates.scrim_signup_channel_id = scrimSignupCh.id;
  if (guestCh) updates.guest_channel_id = guestCh.id;
  if (leaderCh) updates.leader_channel_id = leaderCh.id;
  if (announceCh) updates.announce_channel_id = announceCh.id;
  if (bcRole) updates.bc_role_id = bcRole.id;
  if (friendRole) updates.friend_role_id = friendRole.id;
  if (leaderRole) updates.leader_role_id = leaderRole.id;

  if (Object.keys(updates).length === 1) {
    await interaction.editReply({
      content: "⚠️ Bạn chưa chọn tùy chọn nào để cập nhật.",
    });
    return;
  }

  const { data, error } = await supabase
    .from("guilds")
    .update(updates)
    .eq("guild_id", interaction.guildId)
    .select("*")
    .single();

  if (error || !data) {
    console.error("[SetupBang] Lỗi cập nhật:", error?.message ?? "No row returned");
    await interaction.editReply({
      content:
        "❌ Không thể lưu cấu hình. Kiểm tra kết nối Supabase (và đảm bảo đã chạy migration `migration_split_scrim_channel.sql` / `migration_friend_role.sql` nếu cập nhật kênh Scrim hoặc `role_bang_huu`).",
    });
    return;
  }

  const cfg = data as GuildConfig;
  const lines = [
    "✅ Đã cập nhật cấu hình kênh & role cho bang thành công!",
    "",
    "**Cấu hình hiện tại:**",
    `• Kênh báo danh Bang Chiến (\`kenh_bao_danh_bc\`): ${cfg.signup_channel_id ? `<#${cfg.signup_channel_id}>` : "Chưa đặt"}`,
    `• Kênh báo danh Scrim mặc định (\`kenh_bao_danh_scrim\`): ${cfg.scrim_signup_channel_id ? `<#${cfg.scrim_signup_channel_id}>` : "Chưa đặt — chọn trực tiếp qua `kenh_dang` khi dùng `/tao-scrim`"}`,
    `• Kênh Tuyển Scrim (\`kenh_tuyen_scrim\`): ${cfg.guest_channel_id ? `<#${cfg.guest_channel_id}>` : "Chưa đặt"}`,
    `• Kênh Leader (\`kenh_leader\`): ${cfg.leader_channel_id ? `<#${cfg.leader_channel_id}>` : "Chưa đặt"}`,
    `• Kênh Thông báo (\`kenh_thong_bao\`): ${cfg.announce_channel_id ? `<#${cfg.announce_channel_id}>` : "Chưa đặt"}`,
    `• Role Bang Chiến (\`role_bang_chien\`): ${cfg.bc_role_id ? `<@&${cfg.bc_role_id}>` : "Chưa đặt"}`,
    `• Role Bằng Hữu (\`role_bang_huu\`): ${cfg.friend_role_id ? `<@&${cfg.friend_role_id}>` : "Chưa đặt"}`,
    `• Role Leader (\`role_leader\`): ${cfg.leader_role_id ? `<@&${cfg.leader_role_id}>` : "Chưa đặt"}`,
  ];

  await interaction.editReply({
    content: lines.join("\n"),
  });
}
