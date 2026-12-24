import crypto from "crypto";
import {
  ChatInputCommandInteraction,
  GuildMember,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { MANUAL_DISCORD_ID_PREFIX } from "../../../shared/constants";
import { RANK_POINT_RULES } from "../../../shared/guildRanks";
import { isValidUuid } from "../../../shared/matchPredictions";
import {
  DISPLAY_SECT_ORDER,
  SECTS,
  SectCode,
  formatSectLabel,
} from "../config/sects";
import { supabase } from "../config/supabase";
import { getEventById, getGuildConfig, refreshEventBoard } from "../services/eventService";
import { isKpiAdminOrLeader } from "../utils/permissions";

const ALLOWED_STATUSES = new Set(["OPEN", "LOCKED", "PUBLISHED"]);

export const themNguoiCommand = new SlashCommandBuilder()
  .setName("them-nguoi")
  .setDescription("[Leader/Admin] Thêm tay thành viên Bang Chúng hoặc nhập chay khách vào sự kiện")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addStringOption((opt) =>
    opt
      .setName("su_kien")
      .setDescription("Chọn sự kiện cần thêm người (OPEN / LOCKED)")
      .setAutocomplete(true)
      .setRequired(true)
  )
  .addUserOption((opt) =>
    opt
      .setName("thanh_vien")
      .setDescription("Thành viên Bang Chúng (bỏ trống nếu nhập chay khách ngoài)")
      .setRequired(false)
  )
  .addStringOption((opt) =>
    opt
      .setName("ten_ingame")
      .setDescription("Tên In-game (bắt buộc nếu nhập chay, hoặc ghi đè tên tạm)")
      .setMaxLength(40)
      .setRequired(false)
  )
  .addStringOption((opt) =>
    opt
      .setName("mon_phai")
      .setDescription("Môn phái (bắt buộc nếu nhập chay hoặc thành viên chưa có /hoso)")
      .setRequired(false)
      .addChoices(
        ...DISPLAY_SECT_ORDER.map((code) => ({
          name: SECTS[code].name,
          value: code,
        }))
      )
  );

export async function handleThemNguoiCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId || !interaction.guild) return;
  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const guildId = interaction.guildId;
  const guildConfig = await getGuildConfig(guildId);
  const member = interaction.member as Parameters<typeof isKpiAdminOrLeader>[0];

  if (!isKpiAdminOrLeader(member, guildConfig)) {
    await interaction.editReply({
      content: "⛔ Chỉ Admin (có quyền Quản lý máy chủ) hoặc Leader mới được sử dụng lệnh `/them-nguoi`.",
    });
    return;
  }

  const eventId = interaction.options.getString("su_kien", true).trim();
  const targetUser = interaction.options.getUser("thanh_vien");
  const tenIngameOpt = interaction.options.getString("ten_ingame")?.trim() ?? "";
  const monPhaiOpt = interaction.options.getString("mon_phai") as SectCode | null;

  if (!isValidUuid(eventId)) {
    await interaction.editReply({
      content: "❌ Mã sự kiện không hợp lệ. Vui lòng chọn từ danh sách gợi ý.",
    });
    return;
  }

  const event = await getEventById(eventId);
  if (!event || event.guild_id !== guildId) {
    await interaction.editReply({
      content: "❌ Không tìm thấy sự kiện này trong server.",
    });
    return;
  }

  if (!ALLOWED_STATUSES.has(event.status)) {
    await interaction.editReply({
      content:
        "⛔ Không thể thêm người vào sự kiện đã Lưu trữ hoặc đã hủy (chỉ hỗ trợ OPEN, LOCKED, PUBLISHED).",
    });
    return;
  }

  const nowIso = new Date().toISOString();

  // Chế độ 1: Chọn thành viên Discord (Role Bang Chúng)
  if (targetUser) {
    if (targetUser.bot) {
      await interaction.editReply({
        content: "⚠️ Không thể thêm tài khoản Bot vào danh sách đánh.",
      });
      return;
    }

    let targetMember: GuildMember | null = null;
    if (guildConfig?.bc_role_id) {
      targetMember = await interaction.guild.members
        .fetch(targetUser.id)
        .catch(() => null);

      if (!targetMember || !targetMember.roles.cache.has(guildConfig.bc_role_id)) {
        await interaction.editReply({
          content: `⚠️ <@${targetUser.id}> không có Role Bang Chúng (<@&${guildConfig.bc_role_id}>).\nNếu đây là khách ngoài, hãy **bỏ trống** \`thanh_vien\` và nhập \`ten_ingame\` + \`mon_phai\` để dùng chế độ nhập chay.`,
          allowedMentions: { parse: [] },
        });
        return;
      }
    }

    const [{ data: profile }, { data: existingSignup }] = await Promise.all([
      supabase
        .from("member_profiles")
        .select("ingame_name, sect_code")
        .eq("guild_id", guildId)
        .eq("discord_id", targetUser.id)
        .maybeSingle(),
      supabase
        .from("event_signups")
        .select("status, is_manual_add")
        .eq("event_id", event.id)
        .eq("guild_id", guildId)
        .eq("discord_id", targetUser.id)
        .maybeSingle(),
    ]);

    if (
      existingSignup &&
      existingSignup.status === "JOIN" &&
      existingSignup.is_manual_add === false
    ) {
      await interaction.editReply({
        content: `ℹ️ <@${targetUser.id}> đã tự báo danh **Tham gia** trận **${event.title}** rồi.`,
        allowedMentions: { parse: [] },
      });
      return;
    }

    const sectCode = (monPhaiOpt ?? profile?.sect_code ?? null) as SectCode | null;
    if (!sectCode || !SECTS[sectCode]) {
      await interaction.editReply({
        content: `⚠️ <@${targetUser.id}> chưa đăng ký hồ sơ \`/hoso\`. Vui lòng chọn thêm tham số \`mon_phai\` để thêm tay.`,
        allowedMentions: { parse: [] },
      });
      return;
    }

    const ingameName = (
      tenIngameOpt ||
      (profile?.ingame_name as string | undefined) ||
      targetMember?.displayName ||
      targetUser.displayName
    )
      .trim()
      .slice(0, 60);

    const { error: upsertErr } = await supabase.from("event_signups").upsert(
      {
        event_id: event.id,
        guild_id: guildId,
        discord_id: targetUser.id,
        ingame_name: ingameName,
        sect_code: sectCode,
        status: "JOIN",
        is_guest: false,
        is_manual_add: true,
        added_by_discord_id: interaction.user.id,
        note: "Leader thêm tay",
        updated_at: nowIso,
      },
      { onConflict: "event_id,discord_id" }
    );

    if (upsertErr) {
      console.error("[them-nguoi] Lỗi upsert thành viên:", upsertErr.message);
      await interaction.editReply({
        content: "❌ Có lỗi xảy ra khi thêm thành viên vào sự kiện.",
      });
      return;
    }

    refreshEventBoard(interaction.client, event.id);

    const penaltyLabel =
      event.event_type === "BANG_CHIEN"
        ? `**+${RANK_POINT_RULES.BANG_CHIEN_MANUAL_ADD_POINTS} pts** (Bang Chiến, phạt -${RANK_POINT_RULES.BANG_CHIEN_MANUAL_ADD_PENALTY})`
        : `**+${RANK_POINT_RULES.SCRIM_MANUAL_ADD_POINTS} pts** (Scrim, phạt -${RANK_POINT_RULES.SCRIM_MANUAL_ADD_PENALTY})`;

    await interaction.editReply({
      content: [
        `✅ Đã thêm tay thành viên <@${targetUser.id}> vào **${event.title}**!`,
        `• **Nhân vật:** ${ingameName} (${formatSectLabel(sectCode)})`,
        `• **Điểm Rank áp dụng khi công bố:** ${penaltyLabel}`,
        "• Web Dashboard sẽ tự cập nhật qua Realtime.",
      ].join("\n"),
      allowedMentions: { parse: [] },
    });
    return;
  }

  // Chế độ 2: Nhập chay (Khách ngoài)
  if (!tenIngameOpt || !monPhaiOpt || !SECTS[monPhaiOpt]) {
    await interaction.editReply({
      content:
        "⚠️ Khi bỏ trống `thanh_vien` (chế độ nhập chay), bạn bắt buộc phải nhập đủ cả **`ten_ingame`** và **`mon_phai`**.",
    });
    return;
  }

  const generatedId = `${MANUAL_DISCORD_ID_PREFIX}${crypto.randomUUID()}`;
  const isGuest = event.event_type === "SCRIM";
  const cleanName = tenIngameOpt.slice(0, 60);

  const { error: insertErr } = await supabase.from("event_signups").insert({
    event_id: event.id,
    guild_id: guildId,
    discord_id: generatedId,
    ingame_name: cleanName,
    sect_code: monPhaiOpt,
    status: "JOIN",
    is_guest: isGuest,
    is_manual_add: true,
    added_by_discord_id: interaction.user.id,
    note: "Leader thêm tay",
    signed_at: nowIso,
    updated_at: nowIso,
  });

  if (insertErr) {
    console.error("[them-nguoi] Lỗi insert nhập chay:", insertErr.message);
    await interaction.editReply({
      content: "❌ Có lỗi xảy ra khi thêm người nhập chay vào sự kiện.",
    });
    return;
  }

  refreshEventBoard(interaction.client, event.id);

  await interaction.editReply({
    content: [
      `✅ Đã thêm người nhập chay vào **${event.title}**!`,
      `• **Nhân vật:** ${cleanName}${isGuest ? " `[Scrim]`" : ""} (${formatSectLabel(monPhaiOpt)})`,
      "• **Điểm Rank:** **0 pts** (người nhập chay KHÔNG cộng điểm Rank Bang Hội và không lưu lịch sử).",
      "• Web Dashboard sẽ tự cập nhật qua Realtime.",
    ].join("\n"),
    allowedMentions: { parse: [] },
  });
}
