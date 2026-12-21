import { ChatInputCommandInteraction, MessageFlags } from "discord.js";
import { getGuildConfig } from "../services/eventService";
import { GuildConfig } from "../types/db";
import { isLeaderOrAdmin } from "../utils/permissions";

/**
 * Kiểm tra quyền Leader/Admin cho các lệnh quản lý.
 * Hỗ trợ cả trường hợp interaction đã defer hoặc chưa defer.
 */
export async function getEventGuildConfigOrDeny(
  interaction: ChatInputCommandInteraction
): Promise<GuildConfig | null> {
  if (!interaction.guildId) return null;

  const guildConfig = await getGuildConfig(interaction.guildId);
  const member = interaction.member as Parameters<typeof isLeaderOrAdmin>[0];

  if (!isLeaderOrAdmin(member, guildConfig)) {
    const msg = "⛔ Bạn cần có quyền **Leader** hoặc **Quản lý sự kiện** để dùng lệnh này.";
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply({ content: msg });
    } else {
      await interaction.reply({ content: msg, flags: MessageFlags.Ephemeral });
    }
    return null;
  }

  return guildConfig;
}
