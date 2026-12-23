import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { getEventGuildConfigOrDeny } from "../handlers/sharedChecks";
import { getEventById, getEventSignups } from "../services/eventService";
import { EMBED_COLORS } from "../utils/embedBuilders";
import { toDiscordTimestamp } from "../utils/datetime";

export const nhacBaoDanhCommand = new SlashCommandBuilder()
  .setName("nhac-bao-danh")
  .setDescription("[Leader] Kiểm tra thành viên có role Bang Chiến chưa báo danh")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageEvents)
  .addStringOption((opt) =>
    opt
      .setName("su_kien")
      .setDescription("Chọn sự kiện đang mở cần kiểm tra")
      .setAutocomplete(true)
      .setRequired(true)
  )
  .addBooleanOption((opt) =>
    opt
      .setName("gui_ra_kenh")
      .setDescription("Gửi tin nhắn nhắc công khai vào kênh báo danh? (mặc định: Chỉ xem riêng)")
      .setRequired(false)
  );

export async function handleNhacBaoDanhCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId || !interaction.guild) return;
  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const guildConfig = await getEventGuildConfigOrDeny(interaction);
  if (!guildConfig) return;

  if (!guildConfig.bc_role_id) {
    await interaction.editReply({
      content:
        "⚠️ Server chưa cấu hình `role_bang_chien`. Hãy chạy `/setup-bang` để chọn role Bang Chiến trước.",
    });
    return;
  }

  const eventId = interaction.options.getString("su_kien", true);
  const sendPublic = interaction.options.getBoolean("gui_ra_kenh") ?? false;

  const [event, signups] = await Promise.all([getEventById(eventId), getEventSignups(eventId)]);
  if (!event || event.guild_id !== interaction.guildId) {
    await interaction.editReply({ content: "❌ Không tìm thấy sự kiện này." });
    return;
  }

  // Fetch danh sách member an toàn (fallback về cache nếu GuildMembers intent bị giới hạn/timeout)
  try {
    await interaction.guild.members.fetch();
  } catch (err) {
    console.warn("[NhacBaoDanh] Fetch members fallback to cache:", err);
  }

  const roleMembers = interaction.guild.members.cache.filter(
    (m) => !m.user.bot && m.roles.cache.has(guildConfig.bc_role_id!)
  );

  if (roleMembers.size === 0) {
    await interaction.editReply({
      content:
        "⚠️ Không tìm thấy thành viên nào có role Bang Chiến (hoặc Bot chưa bật **Server Members Intent**).",
    });
    return;
  }

  const signedSet = new Set(signups.map((s) => s.discord_id));
  const missingMembers = Array.from(roleMembers.values()).filter(
    (m) => !signedSet.has(m.id)
  );

  if (missingMembers.length === 0) {
    await interaction.editReply({
      content: `🎉 Tuyệt vời! Toàn bộ **${roleMembers.size}** thành viên có role <@&${guildConfig.bc_role_id}> đều đã báo danh trận **${event.title}** rồi!`,
    });
    return;
  }

  // Giới hạn độ dài mention để không vượt 2000 / 4096 ký tự và tránh spam quá dài
  const maxShow = 45;
  const shownMentions = missingMembers.slice(0, maxShow).map((m) => `<@${m.id}>`);
  const extraCount = missingMembers.length - shownMentions.length;
  const mentionList =
    extraCount > 0
      ? `${shownMentions.join(" ")} _(+${extraCount} người khác)_`
      : shownMentions.join(" ");

  const embed = new EmbedBuilder()
    .setTitle(`🔔 NHẮC BÁO DANH: ${event.title}`.slice(0, 256))
    .setDescription(
      [
        `• Giờ đánh: ${toDiscordTimestamp(event.start_time, "F")} (${toDiscordTimestamp(
          event.start_time,
          "R"
        )})`,
        `• Chốt sổ: ${toDiscordTimestamp(event.lock_time, "F")} (${toDiscordTimestamp(
          event.lock_time,
          "R"
        )})`,
        `• Đã báo danh: **${roleMembers.size - missingMembers.length}/${roleMembers.size}** thành viên`,
        `• Chưa báo danh (**${missingMembers.length}** người):`,
        mentionList,
      ].join("\n")
    )
    .setColor(EMBED_COLORS.SCRIM_OPEN)
    .setTimestamp();

  if (!sendPublic) {
    await interaction.editReply({
      content: `📋 Danh sách **${missingMembers.length}** thành viên chưa báo danh (chỉ mình bạn thấy):`,
      embeds: [embed],
    });
    return;
  }

  const fallbackChannelId =
    event.event_type === "SCRIM"
      ? guildConfig.scrim_signup_channel_id
      : guildConfig.signup_channel_id;
  const targetChannelId = event.channel_id ?? fallbackChannelId ?? interaction.channelId;
  const channel = await interaction.client.channels.fetch(targetChannelId).catch(() => null);
  if (!channel || !channel.isTextBased() || !("send" in channel)) {
    await interaction.editReply({
      content: "❌ Không thể gửi tin nhắn vào kênh báo danh.",
      embeds: [embed],
    });
    return;
  }

  const eventLink =
    event.channel_id && event.message_id
      ? `\n👉 Bấm báo danh ngay tại: https://discord.com/channels/${interaction.guildId}/${event.channel_id}/${event.message_id}`
      : "";

  const sent = await channel.send({
    content: `🔔 **Nhắc nhở báo danh trận ${event.title}** (${missingMembers.length} bạn chưa điểm danh):${eventLink}`,
    embeds: [embed],
  });

  await interaction.editReply({
    content: `✅ Đã gửi thông báo nhắc **${missingMembers.length}** thành viên tại <#${sent.channelId}>!`,
  });
}
