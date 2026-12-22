import crypto from "crypto";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { supabase } from "../config/supabase";
import { getGuildConfig } from "../services/eventService";
import { invalidateGuildRankCache } from "../services/rankPointsService";
import { isKpiAdminOrLeader } from "../utils/permissions";

interface PendingResetSession {
  guildId: string;
  userId: string;
  newSeason: string;
  createdAt: number;
}

const RESET_SESSION_TTL_MS = 5 * 60 * 1000;
const pendingResets = new Map<string, PendingResetSession>();

function pruneExpiredSessions(now: number = Date.now()): void {
  for (const [token, session] of pendingResets.entries()) {
    if (now - session.createdAt > RESET_SESSION_TTL_MS) {
      pendingResets.delete(token);
    }
  }
}

export const resetMuaCommand = new SlashCommandBuilder()
  .setName("reset-mua")
  .setDescription("[Leader/Admin] Reset mùa giải mới (xóa KPI PvP cũ & reset điểm Rank Bang Hội)")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addStringOption((opt) =>
    opt
      .setName("mua_moi")
      .setDescription("Tên nhãn mùa giải mới (VD: S2, S3)")
      .setRequired(true)
      .setMaxLength(32)
  );

export async function handleResetMuaCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;

  const guildId = interaction.guildId;
  const guildConfig = await getGuildConfig(guildId);
  const member = interaction.member as Parameters<typeof isKpiAdminOrLeader>[0];

  if (!isKpiAdminOrLeader(member, guildConfig)) {
    await interaction.editReply({
      content:
        "⛔ Chỉ Admin (có quyền Quản lý máy chủ) hoặc Leader mới được sử dụng lệnh `/reset-mua`.",
    });
    return;
  }

  const newSeason = interaction.options.getString("mua_moi", true).trim();
  if (!newSeason) {
    await interaction.editReply({ content: "❌ Tên mùa mới không được để trống." });
    return;
  }

  const now = Date.now();
  pruneExpiredSessions(now);

  const token = crypto.randomBytes(8).toString("hex");
  pendingResets.set(token, {
    guildId,
    userId: interaction.user.id,
    newSeason,
    createdAt: now,
  });

  const currentPvpSeason = guildConfig?.pvp_season_label?.trim() || "S1";
  const currentRankSeason = guildConfig?.rank_season_label?.trim() || "S1";

  const confirmEmbed = new EmbedBuilder()
    .setColor(0xf59e0b)
    .setTitle("⚠️ Xác nhận Reset sang Mùa Giải Mới")
    .setDescription(
      [
        `Bạn sắp chuyển bang từ mùa KPI **${currentPvpSeason}** / mùa Rank **${currentRankSeason}** sang mùa mới **${newSeason}**.`,
        "",
        "**Thao tác này sẽ thực hiện:**",
        "• **Xóa toàn bộ** dữ liệu KPI PvP cũ (`pvp_kpi_records`) — BXH `/toppvp` và `/bang-vang` sẽ về trống.",
        "• **Reset Rank Bang Hội** (`member_rank_scores`): đặt điểm mùa = `0`, hạng hiện tại = bậc `1` (**Thanh Đồng**), điểm chat/voice ngày = `0`, nhãn mùa = `" +
          newSeason +
          "`.",
        "• **Giữ nguyên** kỷ lục **Rank cao nhất từng đạt** (`peak_rank_tier`) trên `/pnth`.",
        `• Cập nhật \`pvp_season_label\` và \`rank_season_label\` của bang thành **${newSeason}**.`,
        "",
        "⏳ *Xác nhận có hiệu lực trong **5 phút**. Hành động xóa KPI PvP không thể hoàn tác.*",
      ].join("\n")
    );

  const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`reset_mua_confirm:${token}`)
      .setLabel("Xác nhận Reset")
      .setEmoji("✅")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`reset_mua_cancel:${token}`)
      .setLabel("Hủy")
      .setEmoji("❌")
      .setStyle(ButtonStyle.Secondary)
  );

  await interaction.editReply({
    embeds: [confirmEmbed],
    components: [buttons],
  });
}

export async function handleResetMuaButton(interaction: ButtonInteraction) {
  const customId = interaction.customId;
  const isConfirm = customId.startsWith("reset_mua_confirm:");
  const token = customId.slice(customId.indexOf(":") + 1);

  const now = Date.now();
  pruneExpiredSessions(now);

  const session = pendingResets.get(token);
  if (
    !session ||
    now - session.createdAt > RESET_SESSION_TTL_MS ||
    session.guildId !== interaction.guildId
  ) {
    if (session) pendingResets.delete(token);
    await interaction.update({
      content: "⏳ Phiên xác nhận reset mùa đã hết hạn. Vui lòng chạy lại `/reset-mua`.",
      embeds: [],
      components: [],
    });
    return;
  }

  if (session.userId !== interaction.user.id) {
    await interaction.reply({
      content: "⛔ Chỉ người tạo yêu cầu reset mới được thao tác nút này.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (!isConfirm) {
    pendingResets.delete(token);
    const cancelEmbed = new EmbedBuilder()
      .setColor(0x64748b)
      .setTitle("❌ Đã hủy Reset Mùa")
      .setDescription("Không có dữ liệu KPI PvP hay Rank Bang Hội nào bị thay đổi.");
    await interaction.update({
      embeds: [cancelEmbed],
      components: [],
    });
    return;
  }

  const guildId = session.guildId;
  const guildConfig = await getGuildConfig(guildId);
  const member = interaction.member as Parameters<typeof isKpiAdminOrLeader>[0];
  if (!isKpiAdminOrLeader(member, guildConfig)) {
    pendingResets.delete(token);
    await interaction.update({
      content:
        "⛔ Bạn không còn quyền Admin/Leader để thực hiện reset mùa giải. Yêu cầu đã bị hủy.",
      embeds: [],
      components: [],
    });
    return;
  }

  // Xóa phiên ngay để chống double-click
  pendingResets.delete(token);
  await interaction.deferUpdate();

  const nowIso = new Date().toISOString();

  // 1. Xóa toàn bộ dữ liệu KPI PvP cũ của guild
  const { data: deletedKpiRows, error: deleteErr } = await supabase
    .from("pvp_kpi_records")
    .delete()
    .eq("guild_id", guildId)
    .select("discord_id");

  if (deleteErr) {
    console.error("[reset-mua] Lỗi xóa pvp_kpi_records:", deleteErr.message);
    await interaction.editReply({
      content: "❌ Có lỗi xảy ra khi xóa dữ liệu KPI PvP cũ. Vui lòng thử lại sau.",
      embeds: [],
      components: [],
    });
    return;
  }

  // 2. Reset điểm Rank Bang Hội 10 bậc (GIỮ NGUYÊN peak_rank_tier)
  const { data: resetRankRows, error: rankErr } = await supabase
    .from("member_rank_scores")
    .update({
      season_points: 0,
      current_rank_tier: 1,
      daily_msg_points: 0,
      daily_voice_points: 0,
      season_label: session.newSeason,
      updated_at: nowIso,
    })
    .eq("guild_id", guildId)
    .select("discord_id");

  if (rankErr) {
    console.error("[reset-mua] Lỗi reset member_rank_scores:", rankErr.message);
    await interaction.editReply({
      content:
        "❌ Đã xóa KPI PvP cũ nhưng lỗi khi reset điểm Rank Bang Hội. Vui lòng kiểm tra và thử lại.",
      embeds: [],
      components: [],
    });
    return;
  }

  // 3. Cập nhật nhãn mùa giải trên bảng guilds
  const { error: guildErr } = await supabase
    .from("guilds")
    .update({
      pvp_season_label: session.newSeason,
      rank_season_label: session.newSeason,
      updated_at: nowIso,
    })
    .eq("guild_id", guildId);

  if (guildErr) {
    console.error("[reset-mua] Lỗi cập nhật nhãn mùa trong guilds:", guildErr.message);
    await interaction.editReply({
      content:
        "❌ Đã reset KPI & điểm Rank nhưng không cập nhật được nhãn mùa mới trên bảng `guilds`. Vui lòng thử lại.",
      embeds: [],
      components: [],
    });
    return;
  }

  invalidateGuildRankCache(guildId, session.newSeason);

  const deletedKpiCount = (deletedKpiRows ?? []).length;
  const resetRankCount = (resetRankRows ?? []).length;

  const doneEmbed = new EmbedBuilder()
    .setColor(0x10b981)
    .setTitle(`✅ Đã chuyển sang Mùa Giải Mới: ${session.newSeason}`)
    .setDescription(
      [
        `• **KPI PvP:** Đã xóa sạch **${deletedKpiCount}** hồ sơ cũ (BXH \`/toppvp\` và \`/bang-vang\` đã trống sẵn sàng cho mùa mới).`,
        `• **Rank Bang Hội:** Đã reset điểm của **${resetRankCount}** thành viên về **0 điểm** (**Thanh Đồng** — bậc 1, cap chat/voice ngày về \`0\`).`,
        "• **Kỷ lục được giữ nguyên:** **Rank cao nhất từng đạt** (`peak_rank_tier`) trên `/pnth` vẫn được bảo toàn.",
        `• **Nhãn mùa giải:** Đã cập nhật cả KPI PvP & Rank Bang Hội thành **${session.newSeason}**.`,
        "",
        "Thành viên có thể bắt đầu nộp điểm mùa mới bằng `/nop-kpi`.",
      ].join("\n")
    );

  await interaction.editReply({
    embeds: [doneEmbed],
    components: [],
  });
}
