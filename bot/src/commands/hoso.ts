import {
  ActionRowBuilder,
  ButtonInteraction,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  ModalSubmitInteraction,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuInteraction,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import { supabase } from "../config/supabase";
import {
  DISPLAY_SECT_ORDER,
  SECTS,
  SectCode,
  formatSectLabel,
  getSectComponentEmoji,
} from "../config/sects";
import { joinEventWithCapCheck, refreshEventBoard } from "../services/eventService";
import { SignupStatus } from "../types/db";
import { EMBED_COLORS } from "../utils/embedBuilders";

export type PendingEventAction = "J" | "D" | "S";

export interface PendingEventContext {
  eventId: string;
  action: PendingEventAction;
}

export const hosoCommand = new SlashCommandBuilder()
  .setName("hoso")
  .setDescription("Đăng ký hoặc cập nhật Tên In-game và Môn phái của bạn");

/**
 * Mở giao diện chọn môn phái dùng chung cho:
 * - Lệnh /hoso
 * - Nút ghim [Đăng ký / Cập nhật Hồ sơ]
 * - Luồng đăng ký nhanh khi thành viên chưa có hồ sơ mà bấm nút báo danh
 */
export async function openProfileEditor(
  interaction: ChatInputCommandInteraction | ButtonInteraction,
  pendingContext?: PendingEventContext
) {
  if (!interaction.guildId) return;

  const { data: profile } = await supabase
    .from("member_profiles")
    .select("ingame_name, sect_code")
    .eq("guild_id", interaction.guildId)
    .eq("discord_id", interaction.user.id)
    .maybeSingle();

  const currentInfo = profile
    ? `**Tên In-game:** ${profile.ingame_name}\n**Môn phái:** ${formatSectLabel(
        profile.sect_code as SectCode
      )}`
    : "_Bạn chưa đăng ký hồ sơ Bang Chiến._";

  const extraPrompt = pendingContext
    ? "\n\n⚡ _Hãy chọn môn phái bên dưới để tạo hồ sơ và tự động hoàn tất báo danh trận này!_"
    : "";

  const embed = new EmbedBuilder()
    .setTitle("🪪 Hồ sơ Thành viên Bang")
    .setDescription(
      `${currentInfo}${extraPrompt}\n\nChọn môn phái bên dưới để đăng ký mới hoặc cập nhật lại thông tin:`
    )
    .setColor(EMBED_COLORS.PROFILE);

  const customId = pendingContext
    ? `profile_select_sect:ev:${pendingContext.action}:${pendingContext.eventId}`
    : "profile_select_sect";

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder("Chọn môn phái của bạn...")
    .addOptions(
      DISPLAY_SECT_ORDER.map((code) => {
        const sect = SECTS[code];
        return {
          label: sect.name,
          description: `Hệ: ${sect.role}`,
          value: sect.code,
          emoji: getSectComponentEmoji(sect.code),
          default: profile?.sect_code === sect.code,
        };
      })
    );

  const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(selectMenu);
  const payload = { embeds: [embed], components: [row] };

  if (interaction.deferred || interaction.replied) {
    await interaction.editReply(payload);
  } else {
    await interaction.reply({
      ...payload,
      flags: MessageFlags.Ephemeral,
    });
  }
}

export async function handleHosoCommand(interaction: ChatInputCommandInteraction) {
  await openProfileEditor(interaction);
}

export async function handleProfilePinButton(interaction: ButtonInteraction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await openProfileEditor(interaction);
}

export async function handleSectSelect(interaction: StringSelectMenuInteraction) {
  const sectCode = interaction.values[0] as SectCode;
  const sectMeta = SECTS[sectCode];
  if (!sectMeta) return;

  // Parse optional pending context: profile_select_sect:ev:<action>:<eventId>
  const parts = interaction.customId.split(":");
  const hasPending = parts.length === 4 && parts[1] === "ev";
  const action = hasPending ? (parts[2] as PendingEventAction) : undefined;
  const eventId = hasPending ? parts[3] : undefined;

  const modalCustomId =
    hasPending && action && eventId
      ? `profile_modal_name:${sectCode}:ev:${action}:${eventId}`
      : `profile_modal_name:${sectCode}`;

  const modal = new ModalBuilder()
    .setCustomId(modalCustomId)
    .setTitle(`Đăng ký phái ${sectMeta.name}`);

  const nameInput = new TextInputBuilder()
    .setCustomId("ingame_name")
    .setLabel("Nhập Tên In-game chính xác của bạn")
    .setPlaceholder("VD: Lục Minh")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(40);

  modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(nameInput));
  await interaction.showModal(modal);
}

export async function handleProfileModalSubmit(interaction: ModalSubmitInteraction) {
  if (!interaction.guildId) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  // Format: profile_modal_name:<sectCode>[:ev:<action>:<eventId>]
  const parts = interaction.customId.split(":");
  const sectCode = parts[1] as SectCode;
  const hasPending = parts.length === 5 && parts[2] === "ev";
  const action = hasPending ? (parts[3] as PendingEventAction) : undefined;
  const eventId = hasPending ? parts[4] : undefined;

  const ingameName = interaction.fields.getTextInputValue("ingame_name").trim();
  if (!ingameName) {
    await interaction.editReply({ content: "❌ Tên In-game không được để trống." });
    return;
  }

  const nowIso = new Date().toISOString();
  const { error } = await supabase.from("member_profiles").upsert(
    {
      guild_id: interaction.guildId,
      discord_id: interaction.user.id,
      ingame_name: ingameName,
      sect_code: sectCode,
      updated_at: nowIso,
    },
    { onConflict: "guild_id,discord_id" }
  );

  if (error) {
    console.error("[Profile] Lỗi lưu hồ sơ:", error.message);
    await interaction.editReply({
      content: "❌ Có lỗi xảy ra khi lưu hồ sơ. Vui lòng thử lại sau.",
    });
    return;
  }

  let signupNoteLine = "";
  if (hasPending && action && eventId) {
    const { data: ev } = await supabase
      .from("events")
      .select("id, status")
      .eq("id", eventId)
      .eq("guild_id", interaction.guildId)
      .maybeSingle();

    if (!ev || ev.status !== "OPEN") {
      signupNoteLine = "\n⚠️ Sự kiện bạn vừa bấm đã chốt sổ nên chưa thể tự động báo danh.";
    } else {
      const statusMap: Record<PendingEventAction, SignupStatus> = {
        J: "JOIN",
        D: "DECLINE",
        S: "JOIN",
      };
      const targetStatus = statusMap[action];
      if (targetStatus === "JOIN") {
        const res = await joinEventWithCapCheck({
          eventId,
          guildId: interaction.guildId,
          discordId: interaction.user.id,
          ingameName,
          sectCode,
        });

        if (res.ok) {
          refreshEventBoard(interaction.client, eventId);
          const max = res.maxParticipants ?? 60;
          const totalJoin = res.totalJoin ?? 0;
          if (totalJoin > max) {
            signupNoteLine = `\n✅ Đã tự động báo danh trạng thái **✅ Tham gia** (${totalJoin}/${max}) cho bạn!\n*(Leader sẽ lọc đội hình chính & cột Dự bị khi xuất bảng trên Web)*`;
          } else {
            signupNoteLine = `\n✅ Đã tự động báo danh trạng thái **✅ Tham gia** cho bạn!`;
          }
        }
      } else {
        const { error: signupErr } = await supabase.from("event_signups").upsert(
          {
            event_id: eventId,
            guild_id: interaction.guildId,
            discord_id: interaction.user.id,
            ingame_name: ingameName,
            sect_code: sectCode,
            status: targetStatus,
            is_guest: false,
            note: null,
            updated_at: nowIso,
          },
          { onConflict: "event_id,discord_id" }
        );

        if (!signupErr) {
          refreshEventBoard(interaction.client, eventId);
          signupNoteLine = `\n✅ Đã tự động báo danh trạng thái **❌ Vắng mặt** cho bạn!`;
        }
      }
    }
  }

  await interaction.editReply({
    content: `✅ Đã lưu hồ sơ thành công!
• **Tên In-game:** ${ingameName}
• **Môn phái:** ${formatSectLabel(sectCode)}${signupNoteLine}
*(Bạn có thể gõ \`/hoso\` bất cứ lúc nào để thay đổi)*`,
  });
}
