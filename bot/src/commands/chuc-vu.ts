import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { supabase } from "../config/supabase";
import { getGuildConfig } from "../services/eventService";
import { GUILD_POSITIONS, GuildPosition } from "../types/db";
import { sanitizeDisplayName } from "../utils/embedBuilders";
import { isKpiAdminOrLeader } from "../utils/permissions";

export const chucVuCommand = new SlashCommandBuilder()
  .setName("chuc-vu")
  .setDescription("[Leader/Admin] Gán chức vụ bang (Bang Chúng, Đương Gia, Lead Đoàn) cho thành viên")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addUserOption((opt) =>
    opt
      .setName("nguoi_dung")
      .setDescription("Thành viên cần cập nhật chức vụ")
      .setRequired(true)
  )
  .addStringOption((opt) =>
    opt
      .setName("chuc_vu")
      .setDescription("Chọn chức vụ bang mới")
      .setRequired(true)
      .addChoices(
        { name: "Bang Chúng", value: "Bang Chúng" },
        { name: "Đương Gia", value: "Đương Gia" },
        { name: "Lead Đoàn", value: "Lead Đoàn" }
      )
  );

export async function handleChucVuCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;

  const guildId = interaction.guildId;
  const guildConfig = await getGuildConfig(guildId);
  const member = interaction.member as Parameters<typeof isKpiAdminOrLeader>[0];

  if (!isKpiAdminOrLeader(member, guildConfig)) {
    await interaction.editReply({
      content: "⛔ Chỉ Admin (có quyền Quản lý máy chủ) hoặc Leader mới được gán chức vụ bang.",
    });
    return;
  }

  const targetUser = interaction.options.getUser("nguoi_dung", true);
  const newPosition = interaction.options.getString("chuc_vu", true) as GuildPosition;

  if (!GUILD_POSITIONS.includes(newPosition)) {
    await interaction.editReply({ content: "❌ Chức vụ bang không hợp lệ." });
    return;
  }

  const { data: existingProfile } = await supabase
    .from("member_profiles")
    .select("ingame_name, guild_position")
    .eq("guild_id", guildId)
    .eq("discord_id", targetUser.id)
    .maybeSingle();

  if (!existingProfile) {
    await interaction.editReply({
      content: `⚠️ <@${targetUser.id}> chưa đăng ký hồ sơ bang. Hãy nhắc thành viên dùng \`/hoso\` trước khi gán chức vụ.`,
    });
    return;
  }

  const { error } = await supabase
    .from("member_profiles")
    .update({
      guild_position: newPosition,
      updated_at: new Date().toISOString(),
    })
    .eq("guild_id", guildId)
    .eq("discord_id", targetUser.id);

  if (error) {
    console.error("[chuc-vu] Lỗi cập nhật chức vụ:", error.message);
    await interaction.editReply({
      content: "❌ Có lỗi xảy ra khi cập nhật chức vụ bang. Vui lòng thử lại sau.",
    });
    return;
  }

  await interaction.editReply({
    content: `✅ Đã cập nhật chức vụ cho **${sanitizeDisplayName(existingProfile.ingame_name)}** (<@${targetUser.id}>) thành **${newPosition}**.`,
  });
}
