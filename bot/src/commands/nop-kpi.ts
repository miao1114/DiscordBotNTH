import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import { SECTS, SectCode, getSectEmoji } from "../config/sects";
import { supabase } from "../config/supabase";
import { getGuildConfig } from "../services/eventService";
import { awardKpiApprovalRankPoints } from "../services/rankPointsService";
import { PvpKpiRecord } from "../types/db";
import { sanitizeDisplayName } from "../utils/embedBuilders";
import { isKpiAdminOrLeader } from "../utils/permissions";
import { toFiniteNumber } from "../utils/pvpTitles";

const IMAGE_EXTENSION_REGEX = /\.(png|jpe?g|webp|gif)$/i;

export const nopKpiCommand = new SlashCommandBuilder()
  .setName("nop-kpi")
  .setDescription("Nộp ảnh thành tích KPI PvP mùa hiện tại để Leader duyệt")
  .addIntegerOption((opt) =>
    opt
      .setName("diem")
      .setDescription("Điểm Rank PvP hiện tại (gộp Thí Kiếm & Luận Võ)")
      .setMinValue(0)
      .setRequired(true)
  )
  .addAttachmentOption((opt) =>
    opt
      .setName("hinh_anh")
      .setDescription("Ảnh chụp màn hình điểm Rank làm bằng chứng (ảnh 1)")
      .setRequired(true)
  )
  .addAttachmentOption((opt) =>
    opt
      .setName("hinh_anh_2")
      .setDescription("Ảnh chụp bằng chứng thứ 2, VD: Thí Kiếm + Luận Võ (tùy chọn)")
      .setRequired(false)
  )
  .addIntegerOption((opt) =>
    opt
      .setName("so_tran")
      .setDescription("Tổng số trận đã đánh mùa này (tùy chọn)")
      .setMinValue(0)
      .setRequired(false)
  )
  .addNumberOption((opt) =>
    opt
      .setName("ti_le_thang")
      .setDescription("Tỉ lệ thắng từ 0 đến 100 (tùy chọn)")
      .setMinValue(0)
      .setMaxValue(100)
      .setRequired(false)
  );

function isImageAttachment(contentType: string | null, name: string | null): boolean {
  if (contentType && contentType.toLowerCase().startsWith("image/")) {
    return true;
  }
  if (name && IMAGE_EXTENSION_REGEX.test(name)) {
    return true;
  }
  return false;
}

export async function handleNopKpiCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;

  const guildId = interaction.guildId;
  const score = interaction.options.getInteger("diem", true);
  const attachment = interaction.options.getAttachment("hinh_anh", true);
  const attachment2 = interaction.options.getAttachment("hinh_anh_2");
  const matchesPlayed = interaction.options.getInteger("so_tran");
  const winRateRaw = interaction.options.getNumber("ti_le_thang");
  const winRate =
    winRateRaw !== null ? Math.round(winRateRaw * 100) / 100 : null;

  if (!isImageAttachment(attachment.contentType, attachment.name)) {
    await interaction.editReply({
      content: "❌ Tệp đính kèm (`hinh_anh`) phải là hình ảnh (PNG, JPG, WEBP, GIF).",
    });
    return;
  }

  if (attachment2 && !isImageAttachment(attachment2.contentType, attachment2.name)) {
    await interaction.editReply({
      content: "❌ Tệp đính kèm thứ 2 (`hinh_anh_2`) phải là hình ảnh (PNG, JPG, WEBP, GIF).",
    });
    return;
  }

  const evidenceUrls = attachment2
    ? `${attachment.url}\n${attachment2.url}`
    : attachment.url;

  const channel = await interaction.client.channels.fetch(interaction.channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || !("send" in channel)) {
    await interaction.editReply({
      content: "❌ Bot không thể gửi tin nhắn công khai tại kênh này.",
    });
    return;
  }

  const [guildRes, profileRes, existingKpiRes] = await Promise.all([
    supabase
      .from("guilds")
      .select("pvp_season_label")
      .eq("guild_id", guildId)
      .maybeSingle(),
    supabase
      .from("member_profiles")
      .select("ingame_name, sect_code")
      .eq("guild_id", guildId)
      .eq("discord_id", interaction.user.id)
      .maybeSingle(),
    supabase
      .from("pvp_kpi_records")
      .select("score, status")
      .eq("guild_id", guildId)
      .eq("discord_id", interaction.user.id)
      .maybeSingle(),
  ]);

  const seasonLabel = guildRes.data?.pvp_season_label?.trim() || "S1";
  const profile = profileRes.data as { ingame_name: string; sect_code: SectCode } | null;
  const existingKpi = existingKpiRes.data as { score: number | null; status: string } | null;
  const hasApprovedScore = existingKpi !== null && toFiniteNumber(existingKpi.score) !== null;

  const displayName = profile
    ? sanitizeDisplayName(profile.ingame_name)
    : sanitizeDisplayName(interaction.user.displayName);
  const sectLine = profile
    ? `${getSectEmoji(profile.sect_code)} ${SECTS[profile.sect_code].name}`
    : "_Chưa đăng ký `/hoso`_";

  const detailLines = [
    `• Thành viên: <@${interaction.user.id}> (${sectLine})`,
    `• Điểm khai báo: **${score.toLocaleString("vi-VN")} pts**`,
  ];
  if (matchesPlayed !== null) {
    detailLines.push(`• Số trận: **${matchesPlayed}**`);
  }
  if (winRate !== null) {
    detailLines.push(`• Tỉ lệ thắng: **${winRate}%**`);
  }
  if (hasApprovedScore) {
    detailLines.push(
      `• Điểm đã duyệt trước đó: **${Number(existingKpi.score).toLocaleString("vi-VN")} pts** *(giữ nguyên cho tới khi được duyệt)*`
    );
  }

  const reviewEmbed = new EmbedBuilder()
    .setTitle(`📊 ĐƠN NỘP KPI PvP (MÙA ${seasonLabel}) — ${displayName}`.slice(0, 256))
    .setDescription(detailLines.join("\n"))
    .setColor(0xf59e0b)
    .setImage(attachment.url)
    .setFooter({ text: "Chờ Admin / Leader duyệt" })
    .setTimestamp();

  const embeds: EmbedBuilder[] = [reviewEmbed];
  if (attachment2) {
    embeds.push(
      new EmbedBuilder()
        .setTitle("📷 Ảnh bằng chứng #2")
        .setColor(0xf59e0b)
        .setImage(attachment2.url)
    );
  }

  const reviewButtons = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`kpi_approve:${interaction.user.id}`)
      .setLabel("Duyệt")
      .setEmoji("✅")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`kpi_reject:${interaction.user.id}`)
      .setLabel("Từ chối")
      .setEmoji("❌")
      .setStyle(ButtonStyle.Danger)
  );

  const sentMsg = await channel.send({
    embeds,
    components: [reviewButtons],
  });

  // Lưu URL ảnh CDN Discord vào các cột pending_* (KHÔNG ghi đè điểm đã duyệt cũ)
  let dbError: { message: string } | null = null;
  if (hasApprovedScore) {
    const { error } = await supabase
      .from("pvp_kpi_records")
      .update({
        season_label: seasonLabel,
        pending_score: score,
        pending_matches_played: matchesPlayed,
        pending_win_rate: winRate,
        pending_evidence_url: evidenceUrls,
        pending_channel_id: sentMsg.channelId,
        pending_message_id: sentMsg.id,
      })
      .eq("guild_id", guildId)
      .eq("discord_id", interaction.user.id);
    dbError = error;
  } else {
    const { error } = await supabase.from("pvp_kpi_records").upsert(
      {
        guild_id: guildId,
        discord_id: interaction.user.id,
        season_label: seasonLabel,
        status: "PENDING",
        pending_score: score,
        pending_matches_played: matchesPlayed,
        pending_win_rate: winRate,
        pending_evidence_url: evidenceUrls,
        pending_channel_id: sentMsg.channelId,
        pending_message_id: sentMsg.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "guild_id,discord_id" }
    );
    dbError = error;
  }

  if (dbError) {
    console.error("[nop-kpi] Lỗi lưu pvp_kpi_records:", dbError.message);
    await sentMsg.delete().catch(() => null);
    await interaction.editReply({
      content: "❌ Có lỗi xảy ra khi lưu đơn KPI. Vui lòng thử lại sau.",
    });
    return;
  }

  const profileHint = profile
    ? ""
    : "\n⚠️ Bạn chưa đăng ký `/hoso`, hãy đăng ký để hiển thị đúng tên In-game & môn phái trên BXH nhé!";

  await interaction.editReply({
    content: `✅ Đã gửi đơn nộp KPI (**${score.toLocaleString("vi-VN")} pts** — Mùa ${seasonLabel}) tại <#${sentMsg.channelId}>! Chờ Admin / Leader duyệt.${profileHint}`,
  });
}

export async function handleKpiReviewButton(interaction: ButtonInteraction) {
  if (!interaction.guildId) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const isApprove = interaction.customId.startsWith("kpi_approve:");
  const targetDiscordId = isApprove
    ? interaction.customId.slice("kpi_approve:".length)
    : interaction.customId.slice("kpi_reject:".length);

  if (!targetDiscordId) {
    await interaction.editReply({ content: "❌ Không xác định được đơn KPI cần xử lý." });
    return;
  }

  const guildConfig = await getGuildConfig(interaction.guildId);
  const member = interaction.member as Parameters<typeof isKpiAdminOrLeader>[0];
  if (!isKpiAdminOrLeader(member, guildConfig)) {
    await interaction.editReply({
      content: "⛔ Chỉ Admin (có quyền Quản lý máy chủ) hoặc Leader mới được duyệt KPI.",
    });
    return;
  }

  const { data: recData, error: fetchErr } = await supabase
    .from("pvp_kpi_records")
    .select("*")
    .eq("guild_id", interaction.guildId)
    .eq("discord_id", targetDiscordId)
    .maybeSingle();

  if (fetchErr) {
    console.error("[kpi-review] Lỗi đọc pvp_kpi_records:", fetchErr.message);
    await interaction.editReply({ content: "❌ Lỗi truy vấn dữ liệu KPI." });
    return;
  }

  const record = recData as PvpKpiRecord | null;
  if (!record || record.pending_score === null) {
    await interaction.editReply({
      content: "⚠️ Đơn KPI này đã được xử lý trước đó hoặc không còn tồn tại.",
    });
    return;
  }

  // Chống duyệt nhầm đơn cũ nếu user đã nộp đơn mới hơn
  if (record.pending_message_id && record.pending_message_id !== interaction.message.id) {
    const supersededRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`kpi_superseded:${targetDiscordId}`)
        .setLabel("Đã có đơn mới hơn")
        .setEmoji("⚠️")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(true)
    );
    await interaction.message.edit({ components: [supersededRow] }).catch(() => null);
    await interaction.editReply({
      content: "⚠️ Thành viên này đã nộp đơn KPI mới hơn. Hãy duyệt ở tin nhắn mới nhất.",
    });
    return;
  }

  if (isApprove) {
    const approvedScore = record.pending_score;
    const { error: updateErr } = await supabase
      .from("pvp_kpi_records")
      .update({
        score: record.pending_score,
        matches_played: record.pending_matches_played,
        win_rate: record.pending_win_rate,
        evidence_url: record.pending_evidence_url,
        channel_id: record.pending_channel_id ?? interaction.channelId,
        message_id: record.pending_message_id ?? interaction.message.id,
        status: "APPROVED",
        approved_by_discord_id: interaction.user.id,
        pending_score: null,
        pending_matches_played: null,
        pending_win_rate: null,
        pending_evidence_url: null,
        pending_channel_id: null,
        pending_message_id: null,
        updated_at: new Date().toISOString(),
      })
      .eq("guild_id", interaction.guildId)
      .eq("discord_id", targetDiscordId);

    if (updateErr) {
      console.error("[kpi-review] Lỗi duyệt KPI:", updateErr.message);
      await interaction.editReply({ content: "❌ Không thể lưu kết quả duyệt KPI." });
      return;
    }

    const approvedRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`kpi_approved:${targetDiscordId}`)
        .setLabel("Đã duyệt")
        .setEmoji("✅")
        .setStyle(ButtonStyle.Success)
        .setDisabled(true)
    );

    const existingEmbeds = interaction.message.embeds;
    const updatedEmbeds =
      existingEmbeds.length > 0
        ? existingEmbeds.map((emb, idx) =>
            idx === 0
              ? EmbedBuilder.from(emb)
                  .setColor(0x10b981)
                  .setFooter({ text: `Đã duyệt bởi ${interaction.user.username}` })
                  .setTimestamp()
              : EmbedBuilder.from(emb).setColor(0x10b981)
          )
        : undefined;

    await interaction.message
      .edit({
        ...(updatedEmbeds ? { embeds: updatedEmbeds } : {}),
        components: [approvedRow],
      })
      .catch((err) => console.error("[kpi-review] Lỗi cập nhật nút duyệt:", err));

    let rankBonusLine = "";
    try {
      const bonus = await awardKpiApprovalRankPoints(interaction.guildId, targetDiscordId);
      if (bonus.totalAwarded > 0) {
        rankBonusLine = `\n• Điểm Rank Bang: **+${bonus.totalAwarded} pts** (${bonus.breakdown.join(", ")})`;
      }
    } catch (bonusErr) {
      console.error("[kpi-review] Lỗi cộng điểm Rank Bang khi duyệt KPI:", bonusErr);
    }

    await interaction.editReply({
      content: `✅ Đã duyệt KPI cho <@${targetDiscordId}> (**${approvedScore.toLocaleString("vi-VN")} pts**)!${rankBonusLine}`,
    });
    return;
  }

  // Từ chối: nếu đã có điểm duyệt cũ thì chỉ xóa pending_* (giữ nguyên updated_at & điểm cũ)
  const hasApprovedScore = toFiniteNumber(record.score) !== null;
  if (hasApprovedScore) {
    const { error: clearErr } = await supabase
      .from("pvp_kpi_records")
      .update({
        pending_score: null,
        pending_matches_played: null,
        pending_win_rate: null,
        pending_evidence_url: null,
        pending_channel_id: null,
        pending_message_id: null,
      })
      .eq("guild_id", interaction.guildId)
      .eq("discord_id", targetDiscordId);

    if (clearErr) {
      console.error("[kpi-review] Lỗi từ chối KPI (clear pending):", clearErr.message);
      await interaction.editReply({ content: "❌ Không thể từ chối đơn KPI lúc này." });
      return;
    }
  } else {
    const { error: delErr } = await supabase
      .from("pvp_kpi_records")
      .delete()
      .eq("guild_id", interaction.guildId)
      .eq("discord_id", targetDiscordId);

    if (delErr) {
      console.error("[kpi-review] Lỗi từ chối KPI (delete row):", delErr.message);
      await interaction.editReply({ content: "❌ Không thể từ chối đơn KPI lúc này." });
      return;
    }
  }

  const rejectedRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`kpi_rejected:${targetDiscordId}`)
      .setLabel("Đã từ chối")
      .setEmoji("❌")
      .setStyle(ButtonStyle.Danger)
      .setDisabled(true)
  );

  const existingEmbeds = interaction.message.embeds;
  const updatedEmbeds =
    existingEmbeds.length > 0
      ? existingEmbeds.map((emb, idx) =>
          idx === 0
            ? EmbedBuilder.from(emb)
                .setColor(0xef4444)
                .setFooter({ text: `Đã từ chối bởi ${interaction.user.username}` })
                .setTimestamp()
            : EmbedBuilder.from(emb).setColor(0xef4444)
        )
      : undefined;

  await interaction.message
    .edit({
      ...(updatedEmbeds ? { embeds: updatedEmbeds } : {}),
      components: [rejectedRow],
    })
    .catch((err) => console.error("[kpi-review] Lỗi cập nhật nút từ chối:", err));

  await interaction.editReply({
    content: hasApprovedScore
      ? `❌ Đã từ chối đơn cập nhật KPI của <@${targetDiscordId}> (giữ nguyên điểm đã duyệt cũ).`
      : `❌ Đã từ chối đơn KPI của <@${targetDiscordId}>.`,
  });
}
