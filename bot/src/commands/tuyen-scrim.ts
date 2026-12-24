import {
  ChannelType,
  ChatInputCommandInteraction,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { supabase } from "../config/supabase";
import { GUEST_SLOT_ORDER, GuestSlotKey, TEAM_RULES } from "../config/sects";
import { getEventGuildConfigOrDeny } from "../handlers/sharedChecks";
import { getEventById, getEventSignups } from "../services/eventService";
import { GuestRecruitment, GuestRecruitmentSlot } from "../types/db";
import {
  buildGuestRecruitmentComponents,
  buildGuestRecruitmentEmbed,
} from "../utils/embedBuilders";

const SLOT_OPTION_MAP: Array<{ optionName: string; slotKey: GuestSlotKey; label: string }> = [
  { optionName: "to_van", slotKey: "TO_VAN", label: "Số slot Tố Vấn" },
  { optionName: "thiet_y", slotKey: "THIET_Y", label: "Số slot Thiết Y" },
  { optionName: "cuu_linh", slotKey: "CUU_LINH", label: "Số slot Cửu Linh" },
  { optionName: "than_tuong", slotKey: "THAN_TUONG", label: "Số slot Thần Tương" },
  { optionName: "huyet_ha", slotKey: "HUYET_HA", label: "Số slot Huyết Hà" },
  { optionName: "toai_mong", slotKey: "TOAI_MONG", label: "Số slot Toái Mộng" },
  { optionName: "long_ngam", slotKey: "LONG_NGAM", label: "Số slot Long Ngâm" },
  { optionName: "huyen_co", slotKey: "HUYEN_CO", label: "Số slot Huyền Cơ" },
  { optionName: "any_dps", slotKey: "ANY_DPS", label: "Số slot DPS tự do (bất kỳ 6 phái DPS)" },
];

function buildTuyenScrimCommand() {
  const builder = new SlashCommandBuilder()
    .setName("tuyen-scrim")
    .setDescription("[Leader] Tạo bảng tuyển slot Scrim (trừ slot real-time)")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageEvents)
    .addStringOption((opt) =>
      opt
        .setName("su_kien")
        .setDescription("Chọn sự kiện đang mở (gõ để tìm)")
        .setAutocomplete(true)
        .setRequired(true)
    );

  for (const item of SLOT_OPTION_MAP) {
    builder.addIntegerOption((opt) =>
      opt
        .setName(item.optionName)
        .setDescription(item.label)
        .setMinValue(0)
        .setMaxValue(30)
        .setRequired(false)
    );
  }

  builder.addChannelOption((opt) =>
    opt
      .setName("kenh_dang")
      .setDescription("Kênh đăng bảng Tuyển Scrim (mặc định dùng kenh_tuyen_scrim)")
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setRequired(false)
  );

  return builder;
}

export const tuyenScrimCommand = buildTuyenScrimCommand();

export async function handleTuyenScrimCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;
  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const guildConfig = await getEventGuildConfigOrDeny(interaction);
  if (!guildConfig) return;

  const eventId = interaction.options.getString("su_kien", true);
  const channelOpt = interaction.options.getChannel("kenh_dang");

  const event = await getEventById(eventId);
  if (!event || event.guild_id !== interaction.guildId) {
    await interaction.editReply({ content: "❌ Không tìm thấy sự kiện đã chọn." });
    return;
  }

  if (event.event_type !== "SCRIM") {
    await interaction.editReply({
      content: "⛔ Lệnh `/tuyen-scrim` chỉ áp dụng cho sự kiện **Scrim**, không dùng cho Bang Chiến.",
    });
    return;
  }

  if (event.status === "PUBLISHED" || event.status === "ARCHIVED") {
    await interaction.editReply({
      content: "🔒 Sự kiện này đã công bố đội hình hoặc kết thúc, không thể tạo bảng tuyển Scrim.",
    });
    return;
  }

  const slotCounts: Partial<Record<GuestSlotKey, number>> = {};
  let totalSlots = 0;
  for (const item of SLOT_OPTION_MAP) {
    const val = interaction.options.getInteger(item.optionName) ?? 0;
    if (val > 0) {
      slotCounts[item.slotKey] = val;
      totalSlots += val;
    }
  }

  if (totalSlots <= 0) {
    await interaction.editReply({
      content: "⚠️ Bạn cần nhập ít nhất **1 môn phái** có số lượng slot > 0.",
    });
    return;
  }

  const targetChannelId = channelOpt?.id ?? guildConfig.guest_channel_id;
  if (!targetChannelId) {
    await interaction.editReply({
      content:
        "⚠️ Server chưa cấu hình kênh Tuyển Scrim mặc định (`kenh_tuyen_scrim`). Hãy dùng `/setup-bang kenh_tuyen_scrim:...` hoặc chọn ở mục `kenh_dang`.",
    });
    return;
  }

  const channel = await interaction.client.channels.fetch(targetChannelId).catch(() => null);
  if (!channel || !channel.isTextBased() || !("send" in channel)) {
    await interaction.editReply({
      content: "❌ Kênh đích không hợp lệ hoặc Bot không có quyền gửi tin nhắn.",
    });
    return;
  }

  const { data: recData, error: recErr } = await supabase
    .from("guest_recruitments")
    .insert({
      event_id: event.id,
      guild_id: interaction.guildId,
      channel_id: targetChannelId,
      status: "OPEN",
      created_by_discord_id: interaction.user.id,
    })
    .select("*")
    .single();

  if (recErr || !recData) {
    console.error("[TuyenScrim] Lỗi insert guest_recruitments:", recErr?.message);
    await interaction.editReply({ content: "❌ Không thể tạo bảng tuyển Scrim trong DB." });
    return;
  }

  const recruitment = recData as GuestRecruitment;

  const slotsToInsert = GUEST_SLOT_ORDER.filter((k) => (slotCounts[k] ?? 0) > 0).map(
    (slotKey) => ({
      recruitment_id: recruitment.id,
      slot_key: slotKey,
      max_slots: slotCounts[slotKey]!,
      filled_slots: 0,
    })
  );

  const { data: insertedSlots, error: slotsErr } = await supabase
    .from("guest_recruitment_slots")
    .insert(slotsToInsert)
    .select("*");

  if (slotsErr || !insertedSlots) {
    await supabase.from("guest_recruitments").delete().eq("id", recruitment.id);
    console.error("[TuyenScrim] Lỗi insert slots:", slotsErr?.message);
    await interaction.editReply({ content: "❌ Không thể tạo danh sách slot Scrim." });
    return;
  }

  const slots = insertedSlots as GuestRecruitmentSlot[];
  const embed = buildGuestRecruitmentEmbed(recruitment, event, slots, []);
  const components = buildGuestRecruitmentComponents(recruitment.id, slots, false);

  const sent = await channel.send({
    embeds: [embed],
    components,
  });

  await supabase
    .from("guest_recruitments")
    .update({
      channel_id: sent.channelId,
      message_id: sent.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", recruitment.id);

  const maxParticipants = event.max_participants ?? TEAM_RULES.DEFAULT_MAX_PARTICIPANTS;
  const currentSignups = await getEventSignups(event.id);
  const currentJoinCount = currentSignups.filter((s) => s.status === "JOIN").length;
  const overCapWarning =
    currentJoinCount + totalSlots > maxParticipants
      ? `\n⚠️ Lưu ý: Hiện đã có **${currentJoinCount}** người tham gia + **${totalSlots}** slot tuyển Scrim = **${
          currentJoinCount + totalSlots
        }** (vượt ngưỡng **${maxParticipants}** người).`
      : "";

  await interaction.editReply({
    content: `✅ Đã đăng bảng **Tuyển Scrim** (${totalSlots} slot) cho trận **${event.title}** tại <#${sent.channelId}> ([Đi tới tin nhắn](${sent.url}))!${overCapWarning}`,
  });
}
