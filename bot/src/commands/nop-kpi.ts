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
import {
  awardKpiApprovalRankPoints,
  deductKpiTrollRankPoints,
} from "../services/rankPointsService";
import { PvpKpiRecord } from "../types/db";
import { sanitizeDisplayName } from "../utils/embedBuilders";
import {
  buildMemberOrFriendOnlyMessage,
  isGuildMemberOrFriendOrLeader,
  isKpiAdminOrLeader,
} from "../utils/permissions";
import { toFiniteNumber } from "../utils/pvpTitles";

const MAX_KPI_SCORE = 7000;
const MAX_KPI_MATCHES = 5000;
const KPI_TROLL_PENALTY_POINTS = 50;
const KPI_SUBMIT_COOLDOWN_MS = 5 * 60 * 1000; // 5 phút
const KPI_LOCK_DURATION_MS = 24 * 60 * 60 * 1000; // 24 giờ
const ALLOWED_KPI_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);

// Cache in-memory (guildId:discordId -> timestamp ms)
const kpiSubmitCooldownMap = new Map<string, number>();
const kpiLockUntilMap = new Map<string, number>();

function getUserCooldownKey(guildId: string, discordId: string): string {
  return `${guildId}:${discordId}`;
}

function isAllowedStaticImageContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  const normalized = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  return ALLOWED_KPI_IMAGE_MIMES.has(normalized);
}

async function getActiveKpiLockUntilMs(
  guildId: string,
  discordId: string
): Promise<number | null> {
  const key = getUserCooldownKey(guildId, discordId);
  const now = Date.now();

  const cachedUntil = kpiLockUntilMap.get(key);
  if (cachedUntil !== undefined) {
    if (cachedUntil > now) return cachedUntil;
    kpiLockUntilMap.delete(key);
  }

  // Best-effort đọc từ DB để giữ khóa qua lần restart bot (an toàn nếu chưa chạy migration)
  const { data, error } = await supabase
    .from("pvp_kpi_records")
    .select("kpi_cooldown_until")
    .eq("guild_id", guildId)
    .eq("discord_id", discordId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  const rawUntil = (data as { kpi_cooldown_until?: string | null }).kpi_cooldown_until;
  if (!rawUntil) return null;

  const parsedMs = Date.parse(rawUntil);
  if (Number.isNaN(parsedMs) || parsedMs <= now) {
    return null;
  }

  kpiLockUntilMap.set(key, parsedMs);
  return parsedMs;
}

export const nopKpiCommand = new SlashCommandBuilder()
  .setName("nop-kpi")
  .setDescription("Nộp ảnh thành tích KPI PvP mùa hiện tại để Leader duyệt")
  .addIntegerOption((opt) =>
    opt
      .setName("diem")
      .setDescription("Điểm Rank PvP hiện tại (gộp Thí Kiếm & Luận Võ, 0–7.000)")
      .setMinValue(0)
      .setMaxValue(MAX_KPI_SCORE)
      .setRequired(true)
  )
  .addAttachmentOption((opt) =>
    opt
      .setName("hinh_anh")
      .setDescription("Ảnh chụp màn hình điểm Rank làm bằng chứng (PNG/JPG/WEBP)")
      .setRequired(true)
  )
  .addAttachmentOption((opt) =>
    opt
      .setName("hinh_anh_2")
      .setDescription("Ảnh chụp bằng chứng thứ 2, PNG/JPG/WEBP (tùy chọn)")
      .setRequired(false)
  )
  .addIntegerOption((opt) =>
    opt
      .setName("so_tran")
      .setDescription("Tổng số trận đã đánh mùa này (0–5000, tùy chọn)")
      .setMinValue(0)
      .setMaxValue(MAX_KPI_MATCHES)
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

export async function handleNopKpiCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;

  const guildId = interaction.guildId;
  const guildConfig = await getGuildConfig(guildId);
  const member = interaction.member as Parameters<typeof isGuildMemberOrFriendOrLeader>[0];
  if (!isGuildMemberOrFriendOrLeader(member, guildConfig)) {
    await interaction.editReply({
      content: buildMemberOrFriendOnlyMessage(guildConfig, "nộp KPI PvP"),
      allowedMentions: { parse: [] },
    });
    return;
  }

  const userKey = getUserCooldownKey(guildId, interaction.user.id);
  const score = interaction.options.getInteger("diem", true);
  const attachment = interaction.options.getAttachment("hinh_anh", true);
  const attachment2 = interaction.options.getAttachment("hinh_anh_2");
  const matchesPlayed = interaction.options.getInteger("so_tran");
  const winRateRaw = interaction.options.getNumber("ti_le_thang");
  const winRate =
    winRateRaw !== null ? Math.round(winRateRaw * 100) / 100 : null;

  if (score < 0 || score > MAX_KPI_SCORE) {
    await interaction.editReply({
      content: "❌ Điểm hợp lệ từ **0 đến 7.000 pts**.",
    });
    return;
  }

  if (matchesPlayed !== null && (matchesPlayed < 0 || matchesPlayed > MAX_KPI_MATCHES)) {
    await interaction.editReply({
      content: `❌ Số trận (\`so_tran\`) phải nằm trong khoảng **0 – ${MAX_KPI_MATCHES.toLocaleString("vi-VN")}**.`,
    });
    return;
  }

  if (winRate !== null && (!Number.isFinite(winRate) || winRate < 0 || winRate > 100)) {
    await interaction.editReply({
      content: "❌ Tỉ lệ thắng (`ti_le_thang`) phải nằm trong khoảng **0 – 100**.",
    });
    return;
  }

  if (!isAllowedStaticImageContentType(attachment.contentType)) {
    await interaction.editReply({
      content:
        "❌ Tệp đính kèm (`hinh_anh`) chỉ chấp nhận ảnh tĩnh **PNG, JPG/JPEG hoặc WEBP** (không nhận GIF, video hay tệp khác).",
    });
    return;
  }

  if (attachment2 && !isAllowedStaticImageContentType(attachment2.contentType)) {
    await interaction.editReply({
      content:
        "❌ Tệp đính kèm thứ 2 (`hinh_anh_2`) chỉ chấp nhận ảnh tĩnh **PNG, JPG/JPEG hoặc WEBP** (không nhận GIF, video hay tệp khác).",
    });
    return;
  }

  const lockUntilMs = await getActiveKpiLockUntilMs(guildId, interaction.user.id);
  if (lockUntilMs !== null) {
    const unlockUnix = Math.floor(lockUntilMs / 1000);
    await interaction.editReply({
      content: `🔇 Bạn đang bị tạm khóa nộp \`/nop-kpi\` do đơn trước vi phạm. Vui lòng thử lại sau <t:${unlockUnix}:f> (<t:${unlockUnix}:R>).`,
    });
    return;
  }

  const now = Date.now();
  const cooldownUntilMs = kpiSubmitCooldownMap.get(userKey);
  if (cooldownUntilMs !== undefined && cooldownUntilMs > now) {
    const nextSubmitUnix = Math.floor(cooldownUntilMs / 1000);
    await interaction.editReply({
      content: `⏳ Bạn nộp KPI quá nhanh. Vui lòng chờ và thử lại <t:${nextSubmitUnix}:R> (cooldown 5 phút mỗi lần nộp).`,
    });
    return;
  }
  if (cooldownUntilMs !== undefined && cooldownUntilMs <= now) {
    kpiSubmitCooldownMap.delete(userKey);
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
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`kpi_reject_lock:${interaction.user.id}`)
      .setLabel("Từ chối & Khóa 24h (-50 pts)")
      .setEmoji("🔇")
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

  // Đặt cooldown 5 phút sau khi đơn được gửi và lưu DB thành công
  kpiSubmitCooldownMap.set(userKey, Date.now() + KPI_SUBMIT_COOLDOWN_MS);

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
  const isRejectAndLock = interaction.customId.startsWith("kpi_reject_lock:");
  const targetDiscordId = isApprove
    ? interaction.customId.slice("kpi_approve:".length)
    : isRejectAndLock
      ? interaction.customId.slice("kpi_reject_lock:".length)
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

  // Từ chối (thường hoặc kèm Khóa 24h): giữ nguyên điểm đã duyệt cũ nếu có, dọn sạch ảnh troll
  const hasApprovedScore = toFiniteNumber(record.score) !== null;
  let lockUntilMs: number | null = null;
  let persistedLockToDb = false;

  if (isRejectAndLock) {
    lockUntilMs = Date.now() + KPI_LOCK_DURATION_MS;
    const lockUntilIso = new Date(lockUntilMs).toISOString();
    kpiLockUntilMap.set(getUserCooldownKey(interaction.guildId, targetDiscordId), lockUntilMs);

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

      const { error: lockErr } = await supabase
        .from("pvp_kpi_records")
        .update({ kpi_cooldown_until: lockUntilIso })
        .eq("guild_id", interaction.guildId)
        .eq("discord_id", targetDiscordId);

      if (lockErr) {
        console.warn("[kpi-review] Không lưu được kpi_cooldown_until vào DB (đã khóa in-memory):", lockErr.message);
      } else {
        persistedLockToDb = true;
      }
    } else {
      const { error: updateLockErr } = await supabase
        .from("pvp_kpi_records")
        .update({
          pending_score: null,
          pending_matches_played: null,
          pending_win_rate: null,
          pending_evidence_url: null,
          pending_channel_id: null,
          pending_message_id: null,
          kpi_cooldown_until: lockUntilIso,
        })
        .eq("guild_id", interaction.guildId)
        .eq("discord_id", targetDiscordId);

      if (!updateLockErr) {
        persistedLockToDb = true;
      } else {
        console.warn("[kpi-review] Chưa có cột kpi_cooldown_until, fallback xóa đơn pending:", updateLockErr.message);
        const { error: delErr } = await supabase
          .from("pvp_kpi_records")
          .delete()
          .eq("guild_id", interaction.guildId)
          .eq("discord_id", targetDiscordId);

        if (delErr) {
          console.error("[kpi-review] Lỗi từ chối KPI (fallback delete row):", delErr.message);
          await interaction.editReply({ content: "❌ Không thể từ chối đơn KPI lúc này." });
          return;
        }
      }
    }
  } else if (hasApprovedScore) {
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

  let deductedPoints = 0;
  let penaltyErrorMsg: string | null = null;
  if (isRejectAndLock) {
    try {
      const penaltyRes = await deductKpiTrollRankPoints(
        interaction.guildId,
        targetDiscordId,
        KPI_TROLL_PENALTY_POINTS
      );
      deductedPoints = penaltyRes.deductedPoints;
    } catch (penaltyErr) {
      penaltyErrorMsg = penaltyErr instanceof Error ? penaltyErr.message : "Unknown error";
      console.error("[kpi-review] Lỗi trừ 50 điểm Rank Bang Hội:", penaltyErrorMsg);
    }
  }

  const rejectedRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`kpi_rejected:${targetDiscordId}`)
      .setLabel(isRejectAndLock ? "Đã từ chối & Khóa 24h (-50 pts)" : "Đã từ chối")
      .setEmoji(isRejectAndLock ? "🔇" : "❌")
      .setStyle(isRejectAndLock ? ButtonStyle.Danger : ButtonStyle.Secondary)
      .setDisabled(true)
  );

  const unlockUnix = lockUntilMs !== null ? Math.floor(lockUntilMs / 1000) : null;
  const cleanedLines = [
    `• Thành viên: <@${targetDiscordId}>`,
    isRejectAndLock && unlockUnix !== null
      ? `• 🔇 Đã từ chối, khóa \`/nop-kpi\` 24h và trừ ${KPI_TROLL_PENALTY_POINTS} điểm Rank Bang Hội bởi <@${interaction.user.id}> (mở khóa <t:${unlockUnix}:R>${
          deductedPoints < KPI_TROLL_PENALTY_POINTS
            ? ` • thực trừ **-${deductedPoints} pts** do điểm hiện tại thấp hơn 50`
            : ""
        }).`
      : `• ❌ Đã từ chối bởi <@${interaction.user.id}> (không bị phạt).`,
  ];
  if (hasApprovedScore) {
    cleanedLines.push("• Điểm đã duyệt trước đó vẫn được giữ nguyên.");
  }

  const cleanedEmbed = new EmbedBuilder()
    .setTitle(`❌ ĐƠN NỘP KPI PvP (MÙA ${record.season_label}) — ĐÃ TỪ CHỐI`.slice(0, 256))
    .setDescription(cleanedLines.join("\n"))
    .setColor(0xef4444)
    .setImage(null)
    .setFooter({
      text: isRejectAndLock
        ? `Đã từ chối, khóa 24h & trừ 50 pts bởi ${interaction.user.username}`
        : `Đã từ chối bởi ${interaction.user.username} (không bị phạt)`,
    })
    .setTimestamp();

  await interaction.message
    .edit({
      embeds: [cleanedEmbed],
      components: [rejectedRow],
    })
    .catch((err) => console.error("[kpi-review] Lỗi cập nhật nút từ chối:", err));

  if (isRejectAndLock && unlockUnix !== null) {
    const notes: string[] = [];
    if (penaltyErrorMsg) {
      notes.push("⚠️ Trừ điểm Rank Bang Hội gặp lỗi (xem log server).");
    }
    if (!persistedLockToDb) {
      notes.push(
        "⚠️ Chưa lưu được khóa 24h vào DB (cần chạy `supabase/migration_kpi_cooldown.sql` để giữ khóa qua lần restart bot)."
      );
    }
    const extraNote = notes.length > 0 ? `\n${notes.join("\n")}` : "";
    await interaction.editReply({
      content: `🔇 Đã từ chối đơn KPI, gỡ ảnh, khóa <@${targetDiscordId}> nộp \`/nop-kpi\` đến <t:${unlockUnix}:f> (<t:${unlockUnix}:R>) và trừ **${deductedPoints} pts** Rank Bang Hội.${extraNote}`,
    });
    return;
  }

  await interaction.editReply({
    content: hasApprovedScore
      ? `❌ Đã từ chối đơn cập nhật KPI của <@${targetDiscordId}> (không bị phạt, giữ nguyên điểm đã duyệt cũ).`
      : `❌ Đã từ chối đơn KPI của <@${targetDiscordId}> (không bị phạt).`,
  });
}
