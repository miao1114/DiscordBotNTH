import {
  ChatInputCommandInteraction,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import {
  MatchPredictionEntryRecord,
  MatchPredictionRecord,
  isValidUuid,
  parseMultiplePredictionAnswers,
} from "../../../shared/matchPredictions";
import { supabase } from "../config/supabase";
import { getEventGuildConfigOrDeny } from "../handlers/sharedChecks";
import {
  buildPredictionResultEmbed,
  updatePredictionMessageState,
} from "../services/predictionService";
import { awardPredictionRankPoints } from "../services/rankPointsService";

export const chotDuDoanCommand = new SlashCommandBuilder()
  .setName("chot-du-doan")
  .setDescription("[Leader] Chốt kết quả mini-game dự đoán vui và cộng điểm Rank Bang Hội")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageEvents)
  .addStringOption((opt) =>
    opt
      .setName("su_kien")
      .setDescription("Chọn phiên dự đoán chưa chốt kết quả")
      .setAutocomplete(true)
      .setRequired(true)
  )
  .addStringOption((opt) =>
    opt
      .setName("ket_qua")
      .setDescription("Tên người chơi đúng (nhiều tên đồng hạng cách nhau bằng dấu ,)")
      .setRequired(true)
  );

export async function handleChotDuDoanCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;
  if (!interaction.deferred && !interaction.replied) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const guildConfig = await getEventGuildConfigOrDeny(interaction);
  if (!guildConfig) return;

  const targetId = interaction.options.getString("su_kien", true).trim();
  const rawResultInput = interaction.options.getString("ket_qua", true).trim();

  if (!isValidUuid(targetId)) {
    await interaction.editReply({
      content: "❌ Mã phiên dự đoán không hợp lệ. Vui lòng chọn từ danh sách gợi ý.",
    });
    return;
  }

  const parsedAnswers = parseMultiplePredictionAnswers(rawResultInput);
  if (parsedAnswers.length === 0) {
    await interaction.editReply({
      content: "❌ Vui lòng nhập ít nhất 1 tên nhân vật hợp lệ cho `ket_qua`.",
    });
    return;
  }

  const correctAnswerRaw = parsedAnswers.map((a) => a.raw).join(", ");
  const correctAnswerNorm = parsedAnswers.map((a) => a.norm).join(",");
  const correctNormSet = new Set(parsedAnswers.map((a) => a.norm));

  // Tìm theo prediction.id trước; fallback theo event_id nếu Leader dán UUID sự kiện
  let { data: predRow } = await supabase
    .from("match_predictions")
    .select("*")
    .eq("id", targetId)
    .eq("guild_id", interaction.guildId)
    .maybeSingle();

  if (!predRow) {
    const fallback = await supabase
      .from("match_predictions")
      .select("*")
      .eq("event_id", targetId)
      .eq("guild_id", interaction.guildId)
      .maybeSingle();
    predRow = fallback.data;
  }

  if (!predRow) {
    await interaction.editReply({
      content: "❌ Không tìm thấy phiên dự đoán này trong server.",
    });
    return;
  }

  const currentPred = predRow as MatchPredictionRecord;
  if (currentPred.status === "RESOLVED") {
    await interaction.editReply({
      content: `🏁 Phiên dự đoán này đã được chốt trước đó rồi (đáp án: **${
        currentPred.correct_answer_raw ?? "Không rõ"
      }**).`,
    });
    return;
  }

  // Cập nhật nguyên tử sang RESOLVED để chống cộng đúp điểm nếu 2 Leader bấm cùng lúc
  const nowIso = new Date().toISOString();
  const { data: resolvedRow, error: resolveErr } = await supabase
    .from("match_predictions")
    .update({
      status: "RESOLVED",
      correct_answer_raw: correctAnswerRaw,
      correct_answer_norm: correctAnswerNorm,
      resolved_at: nowIso,
    })
    .eq("id", currentPred.id)
    .eq("guild_id", interaction.guildId)
    .in("status", ["OPEN", "LOCKED"])
    .select("*")
    .maybeSingle();

  if (resolveErr) {
    console.error("[ChotDuDoan] Lỗi cập nhật match_predictions:", resolveErr.message);
    await interaction.editReply({
      content: `❌ Không thể chốt phiên dự đoán: ${resolveErr.message}`,
    });
    return;
  }

  if (!resolvedRow) {
    await interaction.editReply({
      content: "⚠️ Phiên dự đoán vừa được chốt bởi một thao tác khác.",
    });
    return;
  }

  const resolvedPred = resolvedRow as MatchPredictionRecord;

  const [eventRes, entriesRes] = await Promise.all([
    supabase
      .from("events")
      .select("title")
      .eq("id", resolvedPred.event_id)
      .maybeSingle(),
    supabase
      .from("match_prediction_entries")
      .select("*")
      .eq("prediction_id", resolvedPred.id),
  ]);

  const eventTitle = (eventRes.data as { title?: string } | null)?.title ?? "Sự kiện";
  const entries = (entriesRes.data ?? []) as MatchPredictionEntryRecord[];

  const winnerIds: string[] = [];
  const loserIds: string[] = [];

  for (const entry of entries) {
    if (correctNormSet.has(entry.answer_norm)) {
      winnerIds.push(entry.discord_id);
    } else {
      loserIds.push(entry.discord_id);
    }
  }

  if (winnerIds.length > 0) {
    const { error: winErr } = await supabase
      .from("match_prediction_entries")
      .update({ is_correct: true })
      .eq("prediction_id", resolvedPred.id)
      .in("discord_id", winnerIds);
    if (winErr) {
      console.error("[ChotDuDoan] Lỗi cập nhật winners:", winErr.message);
    }
  }

  if (loserIds.length > 0) {
    const { error: loseErr } = await supabase
      .from("match_prediction_entries")
      .update({ is_correct: false })
      .eq("prediction_id", resolvedPred.id)
      .in("discord_id", loserIds);
    if (loseErr) {
      console.error("[ChotDuDoan] Lỗi cập nhật losers:", loseErr.message);
    }
  }

  // Cộng thẳng reward_points vào member_rank_scores.season_points cho mọi người đoán đúng
  const rewardRes = await awardPredictionRankPoints({
    guildId: interaction.guildId,
    discordIds: winnerIds,
    pointsPerWinner: resolvedPred.reward_points,
  });

  // Cập nhật Embed gốc: disable nút [✍️ Dự đoán] & hiện trạng thái RESOLVED
  await updatePredictionMessageState(interaction.client, resolvedPred, eventTitle);

  // Đăng tin nhắn công bố kết quả vào kênh gốc
  const targetChannelId =
    resolvedPred.channel_id ?? guildConfig.announce_channel_id ?? interaction.channelId;

  let announceUrl: string | null = null;
  const resultEmbed = buildPredictionResultEmbed({
    eventTitle,
    questionText: resolvedPred.question_text,
    correctAnswerRaw,
    rewardPoints: resolvedPred.reward_points,
    totalEntries: entries.length,
    winnerDiscordIds: winnerIds,
  });

  if (targetChannelId) {
    const channel = await interaction.client.channels.fetch(targetChannelId).catch(() => null);
    if (channel && channel.isTextBased() && "send" in channel) {
      try {
        const sent = await channel.send({
          embeds: [resultEmbed],
          allowedMentions: { parse: [] },
        });
        announceUrl = sent.url;
      } catch (err) {
        console.error(
          "[ChotDuDoan] Lỗi gửi tin nhắn công bố kết quả:",
          err instanceof Error ? err.message : err
        );
      }
    }
  }

  const lines = [
    `🏁 Đã chốt kết quả dự đoán vui cho **${eventTitle}**!`,
    `• Câu hỏi: **${resolvedPred.question_text}**`,
    `• Đáp án: **${correctAnswerRaw}**`,
    `• Người tham gia: **${entries.length}** | Đoán trúng: **${winnerIds.length}**`,
    `• Đã cộng **+${resolvedPred.reward_points} pts** cho **${rewardRes.awardedIds.length}** người vào Rank Bang Hội.`,
  ];

  if (rewardRes.failedIds.length > 0) {
    lines.push(
      `• ⚠️ Có **${rewardRes.failedIds.length}** người lỗi cộng điểm (xem log server).`
    );
  }
  if (announceUrl) {
    lines.push(`• Tin nhắn công bố: ${announceUrl}`);
  } else {
    lines.push("• ⚠️ Không gửi được tin nhắn công bố vào kênh gốc.");
  }

  await interaction.editReply({ content: lines.join("\n") });
}
