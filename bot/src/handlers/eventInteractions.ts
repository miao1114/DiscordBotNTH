import {
  ActionRowBuilder,
  ButtonInteraction,
  MessageFlags,
  StringSelectMenuBuilder,
  StringSelectMenuInteraction,
} from "discord.js";
import { supabase } from "../config/supabase";
import {
  DISPLAY_SECT_ORDER,
  SECTS,
  SectCode,
  formatSectLabel,
  getSectComponentEmoji,
} from "../config/sects";
import { openProfileEditor } from "../commands/hoso";
import {
  getEventById,
  getGuildConfig,
  joinEventWithCapCheck,
  refreshEventBoard,
} from "../services/eventService";
import { EventSignup, EventType, MemberProfile } from "../types/db";
import {
  buildGuildMemberOnlyMessage,
  isGuildMemberOrLeader,
} from "../utils/permissions";

/**
 * Phân quyền báo danh theo loại sự kiện:
 * - BANG_CHIEN: CHỈ Role Bang Chúng (bc_role_id) hoặc Admin/Leader.
 * - SCRIM: Cho phép cả Bằng Hữu báo danh bình thường.
 */
async function ensureCanInteractWithEvent(
  interaction: ButtonInteraction | StringSelectMenuInteraction,
  eventType: EventType
): Promise<boolean> {
  if (eventType !== "BANG_CHIEN" || !interaction.guildId) {
    return true;
  }
  const guildConfig = await getGuildConfig(interaction.guildId);
  const member = interaction.member as Parameters<typeof isGuildMemberOrLeader>[0];
  if (isGuildMemberOrLeader(member, guildConfig)) {
    return true;
  }
  await interaction.editReply({
    content: buildGuildMemberOnlyMessage(guildConfig, "báo danh Bang Chiến"),
    allowedMentions: { parse: [] },
    components: [],
  });
  return false;
}

async function getMemberProfile(
  guildId: string,
  discordId: string
): Promise<MemberProfile | null> {
  const { data } = await supabase
    .from("member_profiles")
    .select("*")
    .eq("guild_id", guildId)
    .eq("discord_id", discordId)
    .maybeSingle();
  return data as MemberProfile | null;
}

async function getExistingEventSignup(
  eventId: string,
  discordId: string
): Promise<EventSignup | null> {
  const { data } = await supabase
    .from("event_signups")
    .select("*")
    .eq("event_id", eventId)
    .eq("discord_id", discordId)
    .maybeSingle();
  return data as EventSignup | null;
}

export async function handleEventJoinButton(interaction: ButtonInteraction) {
  if (!interaction.guildId) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const eventId = interaction.customId.split(":")[1];
  const [event, profile, existing] = await Promise.all([
    getEventById(eventId),
    getMemberProfile(interaction.guildId, interaction.user.id),
    getExistingEventSignup(eventId, interaction.user.id),
  ]);

  if (!event || event.guild_id !== interaction.guildId) {
    await interaction.editReply({ content: "❌ Không tìm thấy sự kiện này." });
    return;
  }

  if (event.status !== "OPEN") {
    await interaction.editReply({
      content: "🔒 Sự kiện này đã chốt sổ, không thể thay đổi báo danh.",
    });
    return;
  }

  if (!(await ensureCanInteractWithEvent(interaction, event.event_type))) {
    return;
  }

  if (!profile) {
    await openProfileEditor(interaction, { eventId, action: "J" });
    return;
  }

  const sectToUse = (existing?.sect_code ?? profile.sect_code) as SectCode;
  const res = await joinEventWithCapCheck({
    eventId,
    guildId: interaction.guildId,
    discordId: interaction.user.id,
    ingameName: profile.ingame_name,
    sectCode: sectToUse,
  });

  if (!res.ok) {
    await interaction.editReply({
      content: res.message ?? "❌ Không thể lưu báo danh. Vui lòng thử lại.",
    });
    return;
  }

  refreshEventBoard(interaction.client, eventId);

  const max = res.maxParticipants ?? 60;
  const totalJoin = res.totalJoin ?? 0;
  const overCapNote =
    totalJoin > max
      ? `\nℹ️ Hiện đã có **${totalJoin}/${max}** người tham gia — Leader sẽ lọc đội hình chính & cột Dự bị khi xuất bảng trên Web.`
      : "";

  await interaction.editReply({
    content: `✅ Đã ghi nhận bạn **Tham gia** trận **${event.title}**!\n• Nhân vật: **${profile.ingame_name}** (${formatSectLabel(sectToUse)})${overCapNote}`,
  });
}

export async function handleEventDeclineButton(interaction: ButtonInteraction) {
  if (!interaction.guildId) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const eventId = interaction.customId.split(":")[1];
  const [event, profile, existing] = await Promise.all([
    getEventById(eventId),
    getMemberProfile(interaction.guildId, interaction.user.id),
    getExistingEventSignup(eventId, interaction.user.id),
  ]);

  if (!event || event.guild_id !== interaction.guildId) {
    await interaction.editReply({ content: "❌ Không tìm thấy sự kiện này." });
    return;
  }

  if (event.status !== "OPEN") {
    await interaction.editReply({ content: "🔒 Sự kiện này đã chốt sổ." });
    return;
  }

  if (!(await ensureCanInteractWithEvent(interaction, event.event_type))) {
    return;
  }

  if (!profile) {
    await openProfileEditor(interaction, { eventId, action: "D" });
    return;
  }

  const sectToUse = (existing?.sect_code ?? profile.sect_code) as SectCode;
  const { error } = await supabase.from("event_signups").upsert(
    {
      event_id: eventId,
      guild_id: interaction.guildId,
      discord_id: interaction.user.id,
      ingame_name: profile.ingame_name,
      sect_code: sectToUse,
      status: "DECLINE",
      is_guest: false,
      note: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "event_id,discord_id" }
  );

  if (error) {
    console.error("[EventDecline] Lỗi upsert:", error.message);
    await interaction.editReply({ content: "❌ Không thể lưu báo danh. Vui lòng thử lại." });
    return;
  }

  refreshEventBoard(interaction.client, eventId);

  await interaction.editReply({
    content: `❌ Đã ghi nhận bạn **Vắng mặt** trận **${event.title}**.`,
  });
}

export async function handleEventChangeSectButton(interaction: ButtonInteraction) {
  if (!interaction.guildId) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const eventId = interaction.customId.split(":")[1];
  const [event, profile, existing] = await Promise.all([
    getEventById(eventId),
    getMemberProfile(interaction.guildId, interaction.user.id),
    getExistingEventSignup(eventId, interaction.user.id),
  ]);

  if (!event || event.guild_id !== interaction.guildId) {
    await interaction.editReply({ content: "❌ Không tìm thấy sự kiện này." });
    return;
  }

  if (event.status !== "OPEN") {
    await interaction.editReply({ content: "🔒 Sự kiện này đã chốt sổ." });
    return;
  }

  if (!(await ensureCanInteractWithEvent(interaction, event.event_type))) {
    return;
  }

  if (!profile) {
    await openProfileEditor(interaction, { eventId, action: "S" });
    return;
  }

  const currentSect = (existing?.sect_code ?? profile.sect_code) as SectCode;

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`ev_sect_pick:${eventId}`)
    .setPlaceholder("Chọn môn phái bạn sẽ cầm riêng trận này...")
    .addOptions(
      DISPLAY_SECT_ORDER.map((code) => ({
        label: SECTS[code].name,
        description: `Hệ: ${SECTS[code].role} (Chỉ áp dụng cho trận này)`,
        value: code,
        emoji: getSectComponentEmoji(code),
        default: code === currentSect,
      }))
    );

  const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);

  await interaction.editReply({
    content: `🔄 Chọn môn phái bạn muốn cầm cho trận **${event.title}**.\n*(Không làm thay đổi môn phái gốc trong \`/hoso\`)*`,
    components: [row],
  });
}

export async function handleEventSectPickSelect(interaction: StringSelectMenuInteraction) {
  if (!interaction.guildId) return;
  await interaction.deferUpdate();

  const eventId = interaction.customId.split(":")[1];
  const chosenSect = interaction.values[0] as SectCode;
  if (!SECTS[chosenSect]) return;

  const [event, profile, existing] = await Promise.all([
    getEventById(eventId),
    getMemberProfile(interaction.guildId, interaction.user.id),
    getExistingEventSignup(eventId, interaction.user.id),
  ]);

  if (!event || event.status !== "OPEN") {
    await interaction.editReply({
      content: "🔒 Sự kiện này đã chốt sổ.",
      components: [],
    });
    return;
  }

  if (!(await ensureCanInteractWithEvent(interaction, event.event_type))) {
    return;
  }

  if (!profile) {
    await interaction.editReply({
      content: "⚠️ Bạn chưa có hồ sơ. Vui lòng dùng `/hoso`.",
      components: [],
    });
    return;
  }

  if (!existing) {
    const res = await joinEventWithCapCheck({
      eventId,
      guildId: interaction.guildId,
      discordId: interaction.user.id,
      ingameName: profile.ingame_name,
      sectCode: chosenSect,
    });

    if (!res.ok) {
      await interaction.editReply({
        content: res.message ?? "❌ Không thể đổi phái trận này. Vui lòng thử lại.",
        components: [],
      });
      return;
    }

    refreshEventBoard(interaction.client, eventId);

    const max = res.maxParticipants ?? 60;
    const totalJoin = res.totalJoin ?? 0;
    const extraCapNote =
      totalJoin > max
        ? `\nℹ️ Hiện đã có **${totalJoin}/${max}** người tham gia — Leader sẽ lọc đội hình chính & cột Dự bị khi xuất bảng trên Web.`
        : "";

    await interaction.editReply({
      content: `✅ Đã đổi môn phái của bạn trong trận **${event.title}** sang ${formatSectLabel(
        chosenSect
      )}!${extraCapNote}\n*(Hồ sơ gốc của bạn vẫn giữ nguyên: ${formatSectLabel(profile.sect_code)})*`,
      components: [],
    });
    return;
  }

  const { error } = await supabase.from("event_signups").upsert(
    {
      event_id: eventId,
      guild_id: interaction.guildId,
      discord_id: interaction.user.id,
      ingame_name: profile.ingame_name,
      sect_code: chosenSect,
      status: existing.status,
      is_guest: existing.is_guest,
      note: existing.note,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "event_id,discord_id" }
  );

  if (error) {
    console.error("[EventSectPick] Lỗi cập nhật phái trận:", error.message);
    await interaction.editReply({
      content: "❌ Không thể đổi phái trận này. Vui lòng thử lại.",
      components: [],
    });
    return;
  }

  refreshEventBoard(interaction.client, eventId);

  await interaction.editReply({
    content: `✅ Đã đổi môn phái của bạn trong trận **${event.title}** sang ${formatSectLabel(
      chosenSect
    )}!\n*(Hồ sơ gốc của bạn vẫn giữ nguyên: ${formatSectLabel(profile.sect_code)})*`,
    components: [],
  });
}
