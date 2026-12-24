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
import { getGuildConfig, joinEventWithCapCheck, refreshEventBoard } from "../services/eventService";
import { GUILD_POSITIONS, GuildPosition, SignupStatus } from "../types/db";
import { EMBED_COLORS } from "../utils/embedBuilders";
import {
  buildMemberOrFriendOnlyMessage,
  isGuildMemberOrFriendOrLeader,
  isGuildMemberOrLeader,
  isKpiAdminOrLeader,
  isLeaderOrAdmin,
} from "../utils/permissions";

export type PendingEventAction = "J" | "D" | "S";

export interface PendingEventContext {
  eventId: string;
  action: PendingEventAction;
}

export const hosoCommand = new SlashCommandBuilder()
  .setName("hoso")
  .setDescription("Đăng ký hoặc cập nhật Tên In-game và Môn phái của bạn");

const POSITION_DESCRIPTIONS: Record<GuildPosition, string> = {
  "Bang Chúng": "Thành viên chính thức của bang",
  "Đương Gia": "Ban quản trị / Đương Gia",
  "Lead Đoàn": "Chỉ huy đoàn Bang Chiến / Scrim",
};

function buildPositionSelectRow(
  targetDiscordId: string,
  currentPosition?: string | null
): ActionRowBuilder<StringSelectMenuBuilder> {
  const activePos: GuildPosition = GUILD_POSITIONS.includes(currentPosition as GuildPosition)
    ? (currentPosition as GuildPosition)
    : "Bang Chúng";

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId(`profile_select_pos:${targetDiscordId}`)
    .setPlaceholder("Chọn chức vụ bang...")
    .addOptions(
      GUILD_POSITIONS.map((pos) => ({
        label: pos,
        description: POSITION_DESCRIPTIONS[pos],
        value: pos,
        default: activePos === pos,
      }))
    );

  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(selectMenu);
}

/**
 * Mở giao diện chọn môn phái & chức vụ bang dùng chung cho:
 * - Lệnh /hoso
 * - Nút ghim [Đăng ký / Cập nhật Hồ sơ]
 * - Nút [✏️ Cập nhật hồ sơ] trên /pnth
 * - Luồng đăng ký nhanh khi thành viên chưa có hồ sơ mà bấm nút báo danh
 */
export async function openProfileEditor(
  interaction: ChatInputCommandInteraction | ButtonInteraction,
  pendingContext?: PendingEventContext,
  targetDiscordId?: string
) {
  if (!interaction.guildId) return;

  const effectiveTargetId = targetDiscordId ?? interaction.user.id;
  const isEditingOther = effectiveTargetId !== interaction.user.id;

  const [{ data: profile }, guildConfig] = await Promise.all([
    supabase
      .from("member_profiles")
      .select("ingame_name, sect_code, guild_position")
      .eq("guild_id", interaction.guildId)
      .eq("discord_id", effectiveTargetId)
      .maybeSingle(),
    getGuildConfig(interaction.guildId),
  ]);

  const member = interaction.member as Parameters<typeof isKpiAdminOrLeader>[0];
  if (!isEditingOther && !isGuildMemberOrFriendOrLeader(member, guildConfig)) {
    const denyPayload = {
      content: buildMemberOrFriendOnlyMessage(guildConfig, "tạo hoặc cập nhật hồ sơ"),
      allowedMentions: { parse: [] as [] },
    };
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(denyPayload);
    } else {
      await interaction.reply({
        ...denyPayload,
        flags: MessageFlags.Ephemeral,
      });
    }
    return;
  }

  const canEditPosition = isKpiAdminOrLeader(member, guildConfig);

  const currentInfo = profile
    ? `**Tên In-game:** ${profile.ingame_name}\n**Môn phái:** ${formatSectLabel(
        profile.sect_code as SectCode
      )}\n**Chức vụ:** ${profile.guild_position ?? "Bang Chúng"}`
    : isEditingOther
      ? `_<@${effectiveTargetId}> chưa đăng ký hồ sơ Bang Chiến._`
      : "_Bạn chưa đăng ký hồ sơ Bang Chiến._";

  const extraPrompt = pendingContext
    ? "\n\n⚡ _Hãy chọn môn phái bên dưới để tạo hồ sơ và tự động hoàn tất báo danh trận này!_"
    : isEditingOther
      ? `\n\n_Bạn đang cập nhật hồ sơ cho <@${effectiveTargetId}>._`
      : "";

  const embed = new EmbedBuilder()
    .setTitle("🪪 Hồ sơ Thành viên Bang")
    .setDescription(
      `${currentInfo}${extraPrompt}\n\nChọn môn phái bên dưới để đăng ký mới hoặc cập nhật lại thông tin:`
    )
    .setColor(EMBED_COLORS.PROFILE);

  const customId = pendingContext
    ? `profile_select_sect:ev:${pendingContext.action}:${pendingContext.eventId}`
    : isEditingOther
      ? `profile_select_sect:u:${effectiveTargetId}`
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

  const components: ActionRowBuilder<StringSelectMenuBuilder>[] = [
    new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(selectMenu),
  ];

  if (!pendingContext && canEditPosition) {
    components.push(buildPositionSelectRow(effectiveTargetId, profile?.guild_position));
  }

  const payload = { embeds: [embed], components };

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
  if (!interaction.guildId) return;

  const sectCode = interaction.values[0] as SectCode;
  const sectMeta = SECTS[sectCode];
  if (!sectMeta) return;

  // Parse optional context:
  // - profile_select_sect:ev:<action>:<eventId>
  // - profile_select_sect:u:<targetDiscordId>
  const parts = interaction.customId.split(":");
  const hasPending = parts.length === 4 && parts[1] === "ev";
  const action = hasPending ? (parts[2] as PendingEventAction) : undefined;
  const eventId = hasPending ? parts[3] : undefined;
  const hasTargetUser = parts.length === 3 && parts[1] === "u";
  const targetDiscordId = hasTargetUser ? parts[2] : interaction.user.id;

  const guildConfig = await getGuildConfig(interaction.guildId);
  const member = interaction.member as Parameters<typeof isLeaderOrAdmin>[0];
  if (hasTargetUser && targetDiscordId !== interaction.user.id) {
    if (!isLeaderOrAdmin(member, guildConfig)) {
      await interaction.reply({
        content: "⛔ Bạn không có quyền chỉnh sửa hồ sơ của người khác.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
  } else if (!isGuildMemberOrFriendOrLeader(member, guildConfig)) {
    await interaction.reply({
      content: buildMemberOrFriendOnlyMessage(guildConfig, "tạo hoặc cập nhật hồ sơ"),
      allowedMentions: { parse: [] },
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const { data: existingProfile } = await supabase
    .from("member_profiles")
    .select("ingame_name")
    .eq("guild_id", interaction.guildId)
    .eq("discord_id", targetDiscordId)
    .maybeSingle();

  const modalCustomId =
    hasPending && action && eventId
      ? `profile_modal_name:${sectCode}:ev:${action}:${eventId}`
      : hasTargetUser && targetDiscordId !== interaction.user.id
        ? `profile_modal_name:${sectCode}:u:${targetDiscordId}`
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

  if (existingProfile?.ingame_name) {
    nameInput.setValue(existingProfile.ingame_name);
  }

  modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(nameInput));
  await interaction.showModal(modal);
}

export async function handleProfileModalSubmit(interaction: ModalSubmitInteraction) {
  if (!interaction.guildId) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  // Format:
  // - profile_modal_name:<sectCode>
  // - profile_modal_name:<sectCode>:ev:<action>:<eventId>
  // - profile_modal_name:<sectCode>:u:<targetDiscordId>
  const parts = interaction.customId.split(":");
  const sectCode = parts[1] as SectCode;
  const hasPending = parts.length === 5 && parts[2] === "ev";
  const action = hasPending ? (parts[3] as PendingEventAction) : undefined;
  const eventId = hasPending ? parts[4] : undefined;
  const hasTargetUser = parts.length === 4 && parts[2] === "u";
  const targetDiscordId = hasTargetUser ? parts[3] : interaction.user.id;

  const guildConfigForCheck = await getGuildConfig(interaction.guildId);
  const memberForCheck = interaction.member as Parameters<typeof isLeaderOrAdmin>[0];
  if (hasTargetUser && targetDiscordId !== interaction.user.id) {
    if (!isLeaderOrAdmin(memberForCheck, guildConfigForCheck)) {
      await interaction.editReply({
        content: "⛔ Bạn không có quyền chỉnh sửa hồ sơ của người khác.",
      });
      return;
    }
  } else if (!isGuildMemberOrFriendOrLeader(memberForCheck, guildConfigForCheck)) {
    await interaction.editReply({
      content: buildMemberOrFriendOnlyMessage(guildConfigForCheck, "tạo hoặc cập nhật hồ sơ"),
      allowedMentions: { parse: [] },
    });
    return;
  }

  const ingameName = interaction.fields.getTextInputValue("ingame_name").trim();
  if (!ingameName) {
    await interaction.editReply({ content: "❌ Tên In-game không được để trống." });
    return;
  }

  const nowIso = new Date().toISOString();
  const { data: savedProfile, error } = await supabase
    .from("member_profiles")
    .upsert(
      {
        guild_id: interaction.guildId,
        discord_id: targetDiscordId,
        ingame_name: ingameName,
        sect_code: sectCode,
        updated_at: nowIso,
      },
      { onConflict: "guild_id,discord_id" }
    )
    .select("guild_position")
    .maybeSingle();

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
      .select("id, status, event_type")
      .eq("id", eventId)
      .eq("guild_id", interaction.guildId)
      .maybeSingle();

    if (!ev || ev.status !== "OPEN") {
      signupNoteLine = "\n⚠️ Sự kiện bạn vừa bấm đã chốt sổ nên chưa thể tự động báo danh.";
    } else if (
      ev.event_type === "BANG_CHIEN" &&
      !isGuildMemberOrLeader(memberForCheck, guildConfigForCheck)
    ) {
      signupNoteLine =
        "\n⚠️ Hồ sơ đã được lưu, nhưng chỉ Role Bang Chúng mới được báo danh Bang Chiến.";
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

  const currentPos = savedProfile?.guild_position ?? "Bang Chúng";
  const targetNote =
    targetDiscordId !== interaction.user.id ? ` cho <@${targetDiscordId}>` : "";
  const guildConfig = hasPending ? null : await getGuildConfig(interaction.guildId);
  const member = interaction.member as Parameters<typeof isKpiAdminOrLeader>[0];
  const canEditPosition = !hasPending && isKpiAdminOrLeader(member, guildConfig);
  const components = canEditPosition
    ? [buildPositionSelectRow(targetDiscordId, currentPos)]
    : [];
  const footerHint = canEditPosition
    ? "*(Bạn có thể gõ `/hoso` bất cứ lúc nào để thay đổi hoặc chọn chức vụ bên dưới)*"
    : "*(Bạn có thể gõ `/hoso` bất cứ lúc nào để thay đổi)*";

  await interaction.editReply({
    content: `✅ Đã lưu hồ sơ thành công${targetNote}!
• **Tên In-game:** ${ingameName}
• **Môn phái:** ${formatSectLabel(sectCode)}
• **Chức vụ:** ${currentPos}${signupNoteLine}
${footerHint}`,
    components,
  });
}

export async function handleGuildPositionSelect(interaction: StringSelectMenuInteraction) {
  if (!interaction.guildId) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const targetDiscordId = interaction.customId.slice("profile_select_pos:".length);
  if (!targetDiscordId) {
    await interaction.editReply({ content: "❌ Không xác định được thành viên cần cập nhật." });
    return;
  }

  // Luôn bắt buộc quyền Admin (Administrator/ManageGuild) hoặc Role Leader
  const guildConfig = await getGuildConfig(interaction.guildId);
  const member = interaction.member as Parameters<typeof isKpiAdminOrLeader>[0];
  if (!isKpiAdminOrLeader(member, guildConfig)) {
    await interaction.editReply({
      content: "⛔ Chỉ Admin hoặc Leader mới có quyền thay đổi chức vụ bang.",
    });
    return;
  }

  const selectedPos = interaction.values[0] as GuildPosition;
  if (!GUILD_POSITIONS.includes(selectedPos)) {
    await interaction.editReply({ content: "❌ Chức vụ bang không hợp lệ." });
    return;
  }

  const { data: existing } = await supabase
    .from("member_profiles")
    .select("discord_id")
    .eq("guild_id", interaction.guildId)
    .eq("discord_id", targetDiscordId)
    .maybeSingle();

  if (!existing) {
    await interaction.editReply({
      content:
        "⚠️ Vui lòng chọn **Môn phái** và nhập **Tên In-game** trước khi chọn Chức vụ bang.",
    });
    return;
  }

  const { error } = await supabase
    .from("member_profiles")
    .update({
      guild_position: selectedPos,
      updated_at: new Date().toISOString(),
    })
    .eq("guild_id", interaction.guildId)
    .eq("discord_id", targetDiscordId);

  if (error) {
    console.error("[Profile] Lỗi cập nhật chức vụ:", error.message);
    await interaction.editReply({
      content: "❌ Không thể cập nhật chức vụ bang lúc này. Vui lòng thử lại sau.",
    });
    return;
  }

  const targetNote =
    targetDiscordId !== interaction.user.id ? ` cho <@${targetDiscordId}>` : "";
  await interaction.editReply({
    content: `✅ Đã cập nhật chức vụ bang${targetNote} thành **${selectedPos}**.`,
  });
}
