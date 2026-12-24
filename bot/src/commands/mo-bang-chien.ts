import {
  ChannelType,
  ChatInputCommandInteraction,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { getEventGuildConfigOrDeny } from "../handlers/sharedChecks";
import { openWeeklyBangChienForGuild } from "../jobs/weeklyBangChien";
import { toDiscordTimestamp } from "../utils/datetime";

export const moBangChienCommand = new SlashCommandBuilder()
  .setName("mo-bang-chien")
  .setDescription("[Leader] Mở thủ công bảng báo danh Bang Chiến Thứ 7 tuần này")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageEvents)
  .addStringOption((opt) =>
    opt
      .setName("tieu_de")
      .setDescription("Tiêu đề tùy chỉnh (bỏ trống sẽ dùng mặc định theo ngày Thứ 7)")
      .setRequired(false)
      .setMaxLength(120)
  )
  .addChannelOption((opt) =>
    opt
      .setName("kenh_dang")
      .setDescription("Kênh đăng bảng báo danh Bang Chiến (mặc định dùng kenh_bao_danh_bc)")
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setRequired(false)
  )
  .addBooleanOption((opt) =>
    opt
      .setName("ping_role")
      .setDescription("Có ping role Bang Chiến khi đăng không? (mặc định: Có)")
      .setRequired(false)
  );

export async function handleMoBangChienCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;
  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const guildConfig = await getEventGuildConfigOrDeny(interaction);
  if (!guildConfig) return;

  const customTitle = interaction.options.getString("tieu_de") ?? undefined;
  const channelOpt = interaction.options.getChannel("kenh_dang");
  const pingRole = interaction.options.getBoolean("ping_role") ?? true;

  try {
    const res = await openWeeklyBangChienForGuild(interaction.client, guildConfig, {
      customTitle,
      channelId: channelOpt?.id,
      pingRole,
      createdByDiscordId: interaction.user.id,
    });

    if (!res.created) {
      if (res.reason === "NO_CHANNEL") {
        await interaction.editReply({
          content:
            "⚠️ Server chưa cấu hình kênh báo danh Bang Chiến (`kenh_bao_danh_bc`). Hãy dùng `/setup-bang kenh_bao_danh_bc:...` hoặc chọn `kenh_dang`.",
        });
        return;
      }

      if (res.reason === "ALREADY_EXISTS" && res.event) {
        const link =
          res.event.channel_id && res.event.message_id
            ? ` (tại <#${res.event.channel_id}>)`
            : "";
        await interaction.editReply({
          content: `⚠️ Tuần này đã có bảng Bang Chiến **${res.event.title}** rồi${link}!`,
        });
        return;
      }
    }

    if (res.event && res.message) {
      await interaction.editReply({
        content: [
          `✅ Đã mở bảng **${res.event.title}** thành công!`,
          `• Kênh đăng: <#${res.message.channelId}> ([Đi tới tin nhắn](${res.message.url}))`,
          `• Giờ đánh: ${toDiscordTimestamp(res.event.start_time, "F")}`,
          `• Tự động chốt sổ: ${toDiscordTimestamp(res.event.lock_time, "F")}`,
        ].join("\n"),
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Lỗi không xác định";
    await interaction.editReply({
      content: `❌ Không thể mở bảng Bang Chiến: ${msg}`,
    });
  }
}
