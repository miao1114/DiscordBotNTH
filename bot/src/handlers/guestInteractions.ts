import {
  ActionRowBuilder,
  ButtonInteraction,
  MessageFlags,
  ModalBuilder,
  ModalSubmitInteraction,
  StringSelectMenuBuilder,
  StringSelectMenuInteraction,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import { supabase } from "../config/supabase";
import {
  DPS_SECT_ORDER,
  GuestSlotKey,
  SECTS,
  SectCode,
  formatSectLabel,
  getSectComponentEmoji,
  getSlotLabel,
  isDpsSect,
} from "../config/sects";
import { refreshEventBoard } from "../services/eventService";
import {
  claimGuestSlotRpc,
  getGuestRecruitmentBundle,
  refreshGuestBoard,
  releaseGuestSlotRpc,
} from "../services/guestService";
import { MemberProfile } from "../types/db";

function buildDpsSelectMenu(customId: string): ActionRowBuilder<StringSelectMenuBuilder> {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder("Chọn môn phái DPS bạn sẽ đánh...")
    .addOptions(
      DPS_SECT_ORDER.map((code) => ({
        label: SECTS[code].name,
        description: "Hệ: DPS",
        value: code,
        emoji: getSectComponentEmoji(code),
      }))
    );
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
}

async function getProfile(guildId: string, discordId: string): Promise<MemberProfile | null> {
  const { data } = await supabase
    .from("member_profiles")
    .select("*")
    .eq("guild_id", guildId)
    .eq("discord_id", discordId)
    .maybeSingle();
  return data as MemberProfile | null;
}

export async function handleGuestClaimButton(interaction: ButtonInteraction) {
  if (!interaction.guildId) return;

  const [, recruitmentId, slotKeyRaw] = interaction.customId.split(":");
  const slotKey = slotKeyRaw as GuestSlotKey;

  const [bundle, profile] = await Promise.all([
    getGuestRecruitmentBundle(recruitmentId),
    getProfile(interaction.guildId, interaction.user.id),
  ]);

  if (!bundle || bundle.recruitment.guild_id !== interaction.guildId) {
    await interaction.reply({
      content: "❌ Không tìm thấy bảng tuyển Scrim này.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const { recruitment, event, slots } = bundle;
  if (event.event_type !== "SCRIM") {
    await interaction.reply({
      content: "⛔ Bảng tuyển Scrim này gắn nhầm với sự kiện Bang Chiến nên đã bị khóa.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (
    recruitment.status !== "OPEN" ||
    event.status === "PUBLISHED" ||
    event.status === "ARCHIVED"
  ) {
    await interaction.reply({
      content: "🔒 Bảng tuyển Scrim này đã đóng hoặc sự kiện đã kết thúc.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const targetSlot = slots.find((s) => s.slot_key === slotKey);
  if (!targetSlot || targetSlot.filled_slots >= targetSlot.max_slots) {
    await interaction.reply({
      content: "⚠️ Slot này vừa có người nhận hết rồi! Vui lòng chọn slot khác còn trống.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Trường hợp chưa có hồ sơ
  if (!profile) {
    if (slotKey === "ANY_DPS") {
      await interaction.reply({
        content:
          "⚡ Bạn chưa có hồ sơ. Hãy chọn **môn phái DPS** bạn muốn đánh bên dưới để hoàn tất đăng ký:",
        components: [buildDpsSelectMenu(`guest_dps_select:${recruitmentId}:new`)],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const sectCode = slotKey as SectCode;
    const modal = new ModalBuilder()
      .setCustomId(`guest_modal_name:${recruitmentId}:${slotKey}:${sectCode}`)
      .setTitle(`Đăng ký Scrim — ${SECTS[sectCode].name}`);

    const nameInput = new TextInputBuilder()
      .setCustomId("ingame_name")
      .setLabel("Nhập Tên In-game của bạn")
      .setPlaceholder("VD: Lục Minh")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(40);

    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(nameInput));
    await interaction.showModal(modal);
    return;
  }

  // Trường hợp đã có hồ sơ nhưng bấm ANY_DPS mà phái gốc là Tố Vấn / Thiết Y
  if (slotKey === "ANY_DPS" && !isDpsSect(profile.sect_code)) {
    await interaction.reply({
      content: `⚠️ Hồ sơ gốc của bạn đang là ${formatSectLabel(
        profile.sect_code
      )} (không phải DPS).\nHãy chọn **1 trong 6 phái DPS** bên dưới để đăng ký slot **DPS tự do** cho trận này *(không làm đổi hồ sơ gốc)*:`,
      components: [buildDpsSelectMenu(`guest_dps_select:${recruitmentId}:existing`)],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // Đã có hồ sơ hợp lệ -> claim trực tiếp
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const sectToRegister: SectCode =
    slotKey === "ANY_DPS" ? profile.sect_code : (slotKey as SectCode);

  const res = await claimGuestSlotRpc({
    recruitmentId,
    slotKey,
    eventId: event.id,
    guildId: interaction.guildId,
    discordId: interaction.user.id,
    ingameName: profile.ingame_name,
    sectCode: sectToRegister,
  });

  if (!res.ok) {
    await interaction.editReply({
      content: `⚠️ ${res.message ?? "Không thể giữ slot Scrim."}`,
    });
    return;
  }

  refreshGuestBoard(interaction.client, recruitmentId);
  refreshEventBoard(interaction.client, event.id);

  const actionMsg =
    res.code === "SWITCHED"
      ? `🔄 Đã chuyển slot Scrim của bạn sang **${getSlotLabel(slotKey)}**!`
      : res.code === "UPDATED"
        ? `✅ Đã cập nhật thông tin slot **${getSlotLabel(slotKey)}** của bạn!`
        : `✅ Đã giữ thành công slot **${getSlotLabel(slotKey)}** cho trận **${event.title}**!`;

  await interaction.editReply({
    content: `${actionMsg}\n• Nhân vật: **${profile.ingame_name}** (${formatSectLabel(
      sectToRegister
    )}) \`[Scrim]\``,
  });
}

export async function handleGuestDpsSelect(interaction: StringSelectMenuInteraction) {
  if (!interaction.guildId) return;

  const [, recruitmentId, mode] = interaction.customId.split(":");
  const chosenSect = interaction.values[0] as SectCode;
  if (!isDpsSect(chosenSect)) return;

  if (mode === "new") {
    const modal = new ModalBuilder()
      .setCustomId(`guest_modal_name:${recruitmentId}:ANY_DPS:${chosenSect}`)
      .setTitle(`Tuyển Scrim DPS — ${SECTS[chosenSect].name}`);

    const nameInput = new TextInputBuilder()
      .setCustomId("ingame_name")
      .setLabel("Nhập Tên In-game của bạn")
      .setPlaceholder("VD: Lục Minh")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(40);

    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(nameInput));
    await interaction.showModal(modal);
    return;
  }

  await interaction.deferUpdate();

  const [bundle, profile] = await Promise.all([
    getGuestRecruitmentBundle(recruitmentId),
    getProfile(interaction.guildId, interaction.user.id),
  ]);

  if (!bundle || !profile) {
    await interaction.editReply({
      content: "❌ Không tìm thấy dữ liệu bảng tuyển Scrim hoặc hồ sơ.",
      components: [],
    });
    return;
  }

  const res = await claimGuestSlotRpc({
    recruitmentId,
    slotKey: "ANY_DPS",
    eventId: bundle.event.id,
    guildId: interaction.guildId,
    discordId: interaction.user.id,
    ingameName: profile.ingame_name,
    sectCode: chosenSect,
  });

  if (!res.ok) {
    await interaction.editReply({
      content: `⚠️ ${res.message ?? "Không thể giữ slot."}`,
      components: [],
    });
    return;
  }

  refreshGuestBoard(interaction.client, recruitmentId);
  refreshEventBoard(interaction.client, bundle.event.id);

  await interaction.editReply({
    content: `✅ Đã giữ slot **DPS tự do** cho trận **${bundle.event.title}**!\n• Nhân vật: **${profile.ingame_name}** (${formatSectLabel(
      chosenSect
    )}) \`[Scrim]\``,
    components: [],
  });
}

export async function handleGuestNameModalSubmit(interaction: ModalSubmitInteraction) {
  if (!interaction.guildId) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const [, recruitmentId, slotKeyRaw, sectCodeRaw] = interaction.customId.split(":");
  const slotKey = slotKeyRaw as GuestSlotKey;
  const sectCode = sectCodeRaw as SectCode;
  const ingameName = interaction.fields.getTextInputValue("ingame_name").trim();

  if (!ingameName) {
    await interaction.editReply({ content: "❌ Tên In-game không được để trống." });
    return;
  }

  // Lưu hồ sơ để lần sau không phải nhập lại
  await supabase.from("member_profiles").upsert(
    {
      guild_id: interaction.guildId,
      discord_id: interaction.user.id,
      ingame_name: ingameName,
      sect_code: sectCode,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "guild_id,discord_id" }
  );

  const bundle = await getGuestRecruitmentBundle(recruitmentId);
  if (!bundle) {
    await interaction.editReply({ content: "❌ Không tìm thấy bảng tuyển Scrim." });
    return;
  }

  const res = await claimGuestSlotRpc({
    recruitmentId,
    slotKey,
    eventId: bundle.event.id,
    guildId: interaction.guildId,
    discordId: interaction.user.id,
    ingameName,
    sectCode,
  });

  if (!res.ok) {
    await interaction.editReply({
      content: `⚠️ Đã lưu hồ sơ của bạn, nhưng không thể nhận slot: ${res.message ?? ""}`,
    });
    return;
  }

  refreshGuestBoard(interaction.client, recruitmentId);
  refreshEventBoard(interaction.client, bundle.event.id);

  await interaction.editReply({
    content: `✅ Đã lưu hồ sơ và giữ slot **${getSlotLabel(slotKey)}** thành công!\n• Nhân vật: **${ingameName}** (${formatSectLabel(
      sectCode
    )}) \`[Scrim]\``,
  });
}

export async function handleGuestReleaseButton(interaction: ButtonInteraction) {
  if (!interaction.guildId) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const recruitmentId = interaction.customId.split(":")[1];
  const bundle = await getGuestRecruitmentBundle(recruitmentId);

  if (!bundle || bundle.recruitment.guild_id !== interaction.guildId) {
    await interaction.editReply({ content: "❌ Không tìm thấy bảng tuyển Scrim này." });
    return;
  }

  const res = await releaseGuestSlotRpc({
    recruitmentId,
    eventId: bundle.event.id,
    discordId: interaction.user.id,
  });

  if (!res.ok) {
    await interaction.editReply({
      content: `⚠️ ${res.message ?? "Không thể hủy báo danh."}`,
    });
    return;
  }

  refreshGuestBoard(interaction.client, recruitmentId);
  refreshEventBoard(interaction.client, bundle.event.id);

  await interaction.editReply({
    content: `✅ Đã hủy đăng ký Scrim và trả lại slot **${
      res.released_slot_key ? getSlotLabel(res.released_slot_key) : ""
    }** cho trận **${bundle.event.title}**.`,
  });
}
