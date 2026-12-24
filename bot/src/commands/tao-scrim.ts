import {
  ChannelType,
  ChatInputCommandInteraction,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { TEAM_RULES } from "../config/sects";
import { getEventGuildConfigOrDeny } from "../handlers/sharedChecks";
import { createAndPostEvent } from "../services/eventService";
import {
  parseVnDateTime,
  resolveDefaultScrimLockTime,
  toDiscordTimestamp,
} from "../utils/datetime";

export const taoScrimCommand = new SlashCommandBuilder()
  .setName("tao-scrim")
  .setDescription("[Leader] Tạo bảng báo danh Scrim với thời gian tùy chỉnh")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageEvents)
  .addStringOption((opt) =>
    opt
      .setName("ten_keo")
      .setDescription("Tên kèo Scrim (VD: DPHV vs Hyper Legion)")
      .setRequired(true)
      .setMaxLength(120)
  )
  .addStringOption((opt) =>
    opt
      .setName("thoi_gian_danh")
      .setDescription("Giờ đánh: DD/MM/YYYY HH:mm (VD: 25/12/2026 20:30)")
      .setRequired(true)
  )
  .addStringOption((opt) =>
    opt
      .setName("gio_chot")
      .setDescription("Giờ chốt sổ: DD/MM/YYYY HH:mm (mặc định 17:00 cùng ngày)")
      .setRequired(false)
  )
  .addChannelOption((opt) =>
    opt
      .setName("kenh_dang")
      .setDescription("Kênh đăng bảng báo danh Scrim (VD: #scrim-thu-3 hoặc #scrim-thu-5)")
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setRequired(false)
  );

export async function handleTaoScrimCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;

  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const guildConfig = await getEventGuildConfigOrDeny(interaction);
  if (!guildConfig) return;

  const title = interaction.options.getString("ten_keo", true).trim();
  const startRaw = interaction.options.getString("thoi_gian_danh", true);
  const lockRaw = interaction.options.getString("gio_chot");
  const channelOpt = interaction.options.getChannel("kenh_dang");

  const startParsed = parseVnDateTime(startRaw);
  if (!startParsed.ok) {
    await interaction.editReply({ content: startParsed.error });
    return;
  }

  let lockDate: Date;
  let lockWarning: string | undefined;
  if (lockRaw) {
    const lockParsed = parseVnDateTime(lockRaw);
    if (!lockParsed.ok) {
      await interaction.editReply({
        content: `**Lỗi ở mục \`gio_chot\`:**\n${lockParsed.error}`,
      });
      return;
    }
    if (lockParsed.date.getTime() > startParsed.date.getTime()) {
      await interaction.editReply({
        content: "❌ Giờ chốt sổ không được sau giờ đánh!",
      });
      return;
    }
    lockDate = lockParsed.date;
  } else {
    const resolved = resolveDefaultScrimLockTime(startParsed.date);
    lockDate = resolved.lockTime;
    lockWarning = resolved.warning;
  }

  const targetChannelId = channelOpt?.id ?? guildConfig.scrim_signup_channel_id ?? null;
  if (!targetChannelId) {
    await interaction.editReply({
      content:
        "⚠️ Vui lòng chọn tham số `kenh_dang` (VD: `#scrim-t3`, `#scrim-t5`) hoặc cài kênh Scrim mặc định bằng `/setup-bang kenh_bao_danh_scrim:...`.",
    });
    return;
  }

  const targetChannel = await interaction.client.channels.fetch(targetChannelId).catch(() => null);
  if (
    !targetChannel ||
    (targetChannel.type !== ChannelType.GuildText &&
      targetChannel.type !== ChannelType.GuildAnnouncement) ||
    targetChannel.guildId !== interaction.guildId
  ) {
    await interaction.editReply({
      content: `❌ Không tìm thấy kênh văn bản hoặc kênh thông báo hợp lệ (<#${targetChannelId}>) trong server này hoặc Bot không thể truy cập kênh đó.`,
    });
    return;
  }

  const botMember =
    interaction.guild?.members.me ??
    (interaction.client.user
      ? await interaction.guild?.members.fetch(interaction.client.user.id).catch(() => null)
      : null);
  const botPerms = botMember ? targetChannel.permissionsFor(botMember) : null;

  const missingPerms: string[] = [];
  if (!botPerms?.has(PermissionFlagsBits.ViewChannel)) missingPerms.push("ViewChannel (Xem kênh)");
  if (!botPerms?.has(PermissionFlagsBits.SendMessages)) missingPerms.push("SendMessages (Gửi tin nhắn)");
  if (!botPerms?.has(PermissionFlagsBits.EmbedLinks)) missingPerms.push("EmbedLinks (Nhúng liên kết)");

  if (missingPerms.length > 0) {
    await interaction.editReply({
      content: `❌ Bot thiếu quyền tại <#${targetChannelId}>: **${missingPerms.join(", ")}**. Hãy cấp quyền cho Bot ở kênh này rồi thử lại.`,
    });
    return;
  }

  try {
    const { event, message } = await createAndPostEvent(interaction.client, {
      guildId: interaction.guildId,
      eventType: "SCRIM",
      title,
      startTime: startParsed.date,
      lockTime: lockDate,
      channelId: targetChannelId,
      createdByDiscordId: interaction.user.id,
      maxParticipants: TEAM_RULES.DEFAULT_MAX_PARTICIPANTS,
    });

    const lines = [
      `✅ Đã tạo bảng báo danh Scrim **${event.title}** thành công!`,
      `• Kênh đăng: <#${message.channelId}> ([Đi tới tin nhắn](${message.url}))`,
      `• Giờ đánh: ${toDiscordTimestamp(event.start_time, "f")} (${toDiscordTimestamp(
        event.start_time,
        "R"
      )})`,
      `• Chốt sổ: ${toDiscordTimestamp(event.lock_time, "f")}`,
    ];
    if (lockWarning) {
      lines.push("", lockWarning);
    }

    await interaction.editReply({
      content: lines.join("\n"),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Lỗi không xác định";
    await interaction.editReply({
      content: `❌ Không thể tạo bảng Scrim: ${msg}`,
    });
  }
}
