import {
  ActionRowBuilder,
  APIEmbedField,
  ButtonBuilder,
  ButtonStyle,
  Client,
  EmbedBuilder,
} from "discord.js";
import {
  MatchPredictionRecord,
  PREDICTION_BUTTON_PREFIX,
  PREDICTION_EMBED_COLORS,
  PredictionStatus,
  buildPredictionEmbedMeta,
  generateRandomPredictionSpec,
} from "../../../shared/matchPredictions";
import { supabase } from "../config/supabase";
import { EventRecord } from "../types/db";

export function buildPredictionDiscordMessage(params: {
  predictionId: string;
  eventTitle: string;
  questionText: string;
  rewardPoints: number;
  lockAtIso: string;
  status: PredictionStatus;
  correctAnswerRaw?: string | null;
}): {
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const meta = buildPredictionEmbedMeta(params);

  const embed = new EmbedBuilder()
    .setTitle(meta.title)
    .setDescription(meta.description)
    .setColor(meta.color)
    .setFooter({ text: meta.footerText });

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREDICTION_BUTTON_PREFIX}${params.predictionId}`)
      .setLabel("Dự đoán")
      .setEmoji("✍️")
      .setStyle(params.status === "OPEN" ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(params.status !== "OPEN")
  );

  return {
    embeds: [embed],
    components: [row],
  };
}

/**
 * Tạo và gửi ngay 1 Embed mini-game dự đoán vui dưới ảnh đội hình chính thức.
 * Idempotent theo `event_id`: nếu sự kiện đã có bản ghi `match_predictions` thì bỏ qua.
 */
export async function createAndPostMatchPrediction(
  client: Client,
  params: {
    event: EventRecord;
    channelId: string;
  }
): Promise<{
  created: boolean;
  prediction?: MatchPredictionRecord;
  error?: string;
}> {
  const { event, channelId } = params;

  const { data: existing, error: existingErr } = await supabase
    .from("match_predictions")
    .select("*")
    .eq("event_id", event.id)
    .maybeSingle();

  if (existingErr) {
    return {
      created: false,
      error: `Không thể kiểm tra phiên dự đoán hiện có: ${existingErr.message}`,
    };
  }

  if (existing) {
    return {
      created: false,
      prediction: existing as MatchPredictionRecord,
    };
  }

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || !("send" in channel)) {
    return {
      created: false,
      error: "Không thể truy cập kênh công bố để đăng mini-game dự đoán vui.",
    };
  }

  const spec = generateRandomPredictionSpec({
    eventType: event.event_type,
    startTimeIso: event.start_time,
    eventStatus: event.status,
  });

  const { data: inserted, error: insertErr } = await supabase
    .from("match_predictions")
    .insert({
      event_id: event.id,
      guild_id: event.guild_id,
      question_type: spec.questionType,
      target_rank: spec.targetRank,
      question_text: spec.questionText,
      reward_points: spec.rewardPoints,
      lock_at: spec.lockAtIso,
      status: spec.initialStatus,
      channel_id: channelId,
    })
    .select("*")
    .single();

  if (insertErr) {
    // 23505 = unique_violation (event_id đã được tạo song song ở request khác)
    if (insertErr.code === "23505") {
      return { created: false };
    }
    return {
      created: false,
      error: `Lỗi lưu phiên dự đoán vào database: ${insertErr.message}`,
    };
  }

  const prediction = inserted as MatchPredictionRecord;
  const messagePayload = buildPredictionDiscordMessage({
    predictionId: prediction.id,
    eventTitle: event.title,
    questionText: prediction.question_text,
    rewardPoints: prediction.reward_points,
    lockAtIso: prediction.lock_at,
    status: prediction.status,
  });

  try {
    const sent = await channel.send({
      embeds: messagePayload.embeds,
      components: messagePayload.components,
      allowedMentions: { parse: [] },
    });

    const { error: updateErr } = await supabase
      .from("match_predictions")
      .update({
        channel_id: sent.channelId,
        message_id: sent.id,
      })
      .eq("id", prediction.id);

    if (updateErr) {
      console.error("[Prediction] Lỗi cập nhật message_id:", updateErr.message);
    }

    return {
      created: true,
      prediction: {
        ...prediction,
        channel_id: sent.channelId,
        message_id: sent.id,
      },
    };
  } catch (err) {
    // Xóa bản ghi vừa tạo chưa có message_id để tránh kẹt sự kiện nếu gửi thất bại
    await supabase.from("match_predictions").delete().eq("id", prediction.id);
    const msg = err instanceof Error ? err.message : "Unknown Discord API error";
    return {
      created: false,
      error: `Không thể gửi Embed dự đoán vui lên Discord: ${msg}`,
    };
  }
}

/**
 * Cập nhật lại tin nhắn Embed gốc (disable nút và cập nhật trạng thái LOCKED/RESOLVED).
 */
export async function updatePredictionMessageState(
  client: Client,
  prediction: MatchPredictionRecord,
  eventTitle: string
): Promise<boolean> {
  if (!prediction.channel_id || !prediction.message_id) return false;

  const channel = await client.channels.fetch(prediction.channel_id).catch(() => null);
  if (!channel || !channel.isTextBased() || !("messages" in channel)) {
    return false;
  }

  const message = await channel.messages.fetch(prediction.message_id).catch(() => null);
  if (!message) return false;

  const payload = buildPredictionDiscordMessage({
    predictionId: prediction.id,
    eventTitle,
    questionText: prediction.question_text,
    rewardPoints: prediction.reward_points,
    lockAtIso: prediction.lock_at,
    status: prediction.status,
    correctAnswerRaw: prediction.correct_answer_raw,
  });

  try {
    await message.edit({
      embeds: payload.embeds,
      components: payload.components,
    });
    return true;
  } catch (err) {
    console.error(
      `[Prediction] Lỗi cập nhật tin nhắn gốc ${prediction.message_id}:`,
      err instanceof Error ? err.message : err
    );
    return false;
  }
}

/**
 * Khóa toàn bộ các phiên dự đoán đang OPEN nhưng đã đến/quá `lock_at`.
 * Được gọi định kỳ mỗi phút từ cron.
 */
export async function lockExpiredPredictions(client: Client): Promise<number> {
  const nowIso = new Date().toISOString();
  const { data: dueRows, error } = await supabase
    .from("match_predictions")
    .select("*")
    .eq("status", "OPEN")
    .lte("lock_at", nowIso);

  if (error || !dueRows || dueRows.length === 0) {
    if (error) {
      console.error("[Prediction] Lỗi truy vấn phiên dự đoán quá hạn:", error.message);
    }
    return 0;
  }

  let lockedCount = 0;

  for (const row of dueRows as MatchPredictionRecord[]) {
    const { data: updated, error: updateErr } = await supabase
      .from("match_predictions")
      .update({ status: "LOCKED" })
      .eq("id", row.id)
      .eq("status", "OPEN")
      .select("*")
      .maybeSingle();

    if (updateErr || !updated) continue;

    lockedCount += 1;
    const lockedPred = updated as MatchPredictionRecord;

    const { data: ev } = await supabase
      .from("events")
      .select("title")
      .eq("id", lockedPred.event_id)
      .maybeSingle();

    const eventTitle = (ev as { title?: string } | null)?.title ?? "Sự kiện";
    await updatePredictionMessageState(client, lockedPred, eventTitle);
  }

  return lockedCount;
}

/**
 * Xây dựng Embed công bố kết quả mini-game dự đoán vui sau lệnh `/chot-du-doan`.
 * Tự chia field <= 980 ký tự nếu danh sách người đoán trúng dài.
 */
export function buildPredictionResultEmbed(params: {
  eventTitle: string;
  questionText: string;
  correctAnswerRaw: string;
  rewardPoints: number;
  totalEntries: number;
  winnerDiscordIds: string[];
}): EmbedBuilder {
  const fields: APIEmbedField[] = [];

  if (params.winnerDiscordIds.length === 0) {
    fields.push({
      name: "🏆 Người đoán trúng (0)",
      value: "*Chưa có ai đoán trúng lần này — hẹn kèo sau nhé!*",
      inline: false,
    });
  } else {
    const lines = params.winnerDiscordIds.map(
      (id) => `• <@${id}> — **+${params.rewardPoints} pts**`
    );
    const buckets: string[] = [];
    let current = "";
    for (const line of lines) {
      const candidate = current ? `${current}\n${line}` : line;
      if (candidate.length > 980) {
        if (current) buckets.push(current);
        current = line;
      } else {
        current = candidate;
      }
    }
    if (current) buckets.push(current);

    buckets.slice(0, 10).forEach((value, idx) => {
      const name =
        buckets.length === 1
          ? `🏆 Người đoán trúng (${params.winnerDiscordIds.length})`
          : `🏆 Người đoán trúng (${idx + 1}/${buckets.length})`;
      fields.push({ name, value, inline: false });
    });
  }

  return new EmbedBuilder()
    .setColor(PREDICTION_EMBED_COLORS.RESOLVED)
    .setTitle(`🏁 KẾT QUẢ DỰ ĐOÁN VUI — ${params.eventTitle}`.slice(0, 256))
    .setDescription(
      [
        `> **${params.questionText}**`,
        "",
        `• Đáp án chính thức: **${params.correctAnswerRaw}**`,
        `• Tổng số lượt tham gia: **${params.totalEntries}** người`,
        `• Phần thưởng mỗi người trúng: **+${params.rewardPoints} pts** (đã cộng vào Rank Bang Hội)`,
      ].join("\n")
    )
    .addFields(fields)
    .setFooter({ text: "Cảm ơn anh em đã tham gia dự đoán vui!" })
    .setTimestamp();
}
