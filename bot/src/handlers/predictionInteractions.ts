import {
  ActionRowBuilder,
  ButtonInteraction,
  MessageFlags,
  ModalBuilder,
  ModalSubmitInteraction,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import {
  MatchPredictionEntryRecord,
  MatchPredictionRecord,
  PREDICTION_BUTTON_PREFIX,
  PREDICTION_MODAL_PREFIX,
  isValidUuid,
  normalizePlayerName,
} from "../../../shared/matchPredictions";
import { supabase } from "../config/supabase";
import { updatePredictionMessageState } from "../services/predictionService";
import { toDiscordTimestamp } from "../utils/datetime";

const PREDICTION_MODAL_INPUT_ID = "pred_answer_input";

async function bestEffortLockIfExpired(
  interaction: ButtonInteraction | ModalSubmitInteraction,
  prediction: MatchPredictionRecord
): Promise<void> {
  if (prediction.status !== "OPEN") return;

  const { data: locked } = await supabase
    .from("match_predictions")
    .update({ status: "LOCKED" })
    .eq("id", prediction.id)
    .eq("status", "OPEN")
    .select("*")
    .maybeSingle();

  if (!locked) return;

  const { data: ev } = await supabase
    .from("events")
    .select("title")
    .eq("id", prediction.event_id)
    .maybeSingle();

  const eventTitle = (ev as { title?: string } | null)?.title ?? "Sự kiện";
  await updatePredictionMessageState(
    interaction.client,
    locked as MatchPredictionRecord,
    eventTitle
  );
}

/**
 * Xử lý bấm nút [✍️ Dự đoán] (`customId: pred_open_<predictionId>`).
 * Lưu ý: KHÔNG gọi deferReply() trước showModal().
 */
export async function handlePredictionOpenButton(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.guildId) return;

  const predictionId = interaction.customId.slice(PREDICTION_BUTTON_PREFIX.length).trim();
  if (!isValidUuid(predictionId)) {
    await interaction.reply({
      content: "❌ Mã phiên dự đoán không hợp lệ.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const [predRes, entryRes] = await Promise.all([
    supabase
      .from("match_predictions")
      .select("*")
      .eq("id", predictionId)
      .eq("guild_id", interaction.guildId)
      .maybeSingle(),
    supabase
      .from("match_prediction_entries")
      .select("*")
      .eq("prediction_id", predictionId)
      .eq("discord_id", interaction.user.id)
      .maybeSingle(),
  ]);

  if (predRes.error || !predRes.data) {
    await interaction.reply({
      content: "❌ Không tìm thấy phiên dự đoán này.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const prediction = predRes.data as MatchPredictionRecord;
  const lockAtMs = Date.parse(prediction.lock_at);
  const isExpired = prediction.status !== "OPEN" || Number.isNaN(lockAtMs) || Date.now() >= lockAtMs;

  if (isExpired) {
    if (prediction.status === "OPEN") {
      void bestEffortLockIfExpired(interaction, prediction);
    }
    await interaction.reply({
      content:
        prediction.status === "RESOLVED"
          ? "🏁 Phiên dự đoán này đã chốt kết quả rồi."
          : "🔒 Đã hết giờ dự đoán (trận đấu đã bắt đầu).",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const existingEntry = (entryRes.data ?? null) as MatchPredictionEntryRecord | null;

  const modal = new ModalBuilder()
    .setCustomId(`${PREDICTION_MODAL_PREFIX}${prediction.id}`)
    .setTitle("🎯 Dự đoán vui trận này");

  const input = new TextInputBuilder()
    .setCustomId(PREDICTION_MODAL_INPUT_ID)
    .setLabel("Tên nhân vật (tự bỏ hoa/thường & dấu cách)")
    .setPlaceholder("VD: Lục Minh")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(60);

  if (existingEntry?.answer_raw) {
    input.setValue(existingEntry.answer_raw.slice(0, 60));
  }

  modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
  await interaction.showModal(modal);
}

/**
 * Xử lý submit Modal dự đoán (`customId: pred_modal_<predictionId>`).
 */
export async function handlePredictionModalSubmit(
  interaction: ModalSubmitInteraction
): Promise<void> {
  if (!interaction.guildId) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const predictionId = interaction.customId.slice(PREDICTION_MODAL_PREFIX.length).trim();
  if (!isValidUuid(predictionId)) {
    await interaction.editReply({ content: "❌ Mã phiên dự đoán không hợp lệ." });
    return;
  }

  const answerRaw = interaction.fields.getTextInputValue(PREDICTION_MODAL_INPUT_ID).trim();
  const answerNorm = normalizePlayerName(answerRaw);

  if (!answerRaw || !answerNorm) {
    await interaction.editReply({
      content: "❌ Tên nhân vật dự đoán không được để trống.",
    });
    return;
  }

  const { data: predData, error: predErr } = await supabase
    .from("match_predictions")
    .select("*")
    .eq("id", predictionId)
    .eq("guild_id", interaction.guildId)
    .maybeSingle();

  if (predErr || !predData) {
    await interaction.editReply({ content: "❌ Không tìm thấy phiên dự đoán này." });
    return;
  }

  const prediction = predData as MatchPredictionRecord;
  const lockAtMs = Date.parse(prediction.lock_at);
  const isExpired = prediction.status !== "OPEN" || Number.isNaN(lockAtMs) || Date.now() >= lockAtMs;

  if (isExpired) {
    if (prediction.status === "OPEN") {
      void bestEffortLockIfExpired(interaction, prediction);
    }
    await interaction.editReply({
      content:
        prediction.status === "RESOLVED"
          ? "🏁 Phiên dự đoán này đã chốt kết quả rồi."
          : "🔒 Đã hết giờ dự đoán (trận đấu đã bắt đầu).",
    });
    return;
  }

  const nowIso = new Date().toISOString();
  const { error: upsertErr } = await supabase.from("match_prediction_entries").upsert(
    {
      prediction_id: prediction.id,
      discord_id: interaction.user.id,
      answer_raw: answerRaw,
      answer_norm: answerNorm,
      is_correct: null,
      updated_at: nowIso,
    },
    { onConflict: "prediction_id,discord_id" }
  );

  if (upsertErr) {
    console.error("[Prediction] Lỗi lưu câu trả lời:", upsertErr.message);
    await interaction.editReply({
      content: "❌ Không thể lưu dự đoán lúc này. Vui lòng thử lại sau.",
    });
    return;
  }

  await interaction.editReply({
    content: [
      "✅ Đã ghi nhận dự đoán của bạn!",
      `• Câu hỏi: **${prediction.question_text}**`,
      `• Tên bạn nhập: **${answerRaw}**`,
      `• Tên chuẩn hóa: \`${answerNorm}\``,
      `• Bạn có thể bấm **[✍️ Dự đoán]** để sửa lại thoải mái trước ${toDiscordTimestamp(prediction.lock_at, "f")}.`,
    ].join("\n"),
  });
}
