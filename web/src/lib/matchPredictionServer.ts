import {
  buildPredictionRestPayload,
  generateRandomPredictionSpec,
  type MatchPredictionRecord,
} from "@shared/matchPredictions";
import { getSupabaseAdmin } from "./supabaseAdmin";

/**
 * Tạo và đăng Embed mini-game dự đoán vui ngay dưới ảnh đội hình khi publish từ Web Dashboard.
 * Idempotent theo `event_id`: nếu đã có bản ghi `match_predictions` thì bỏ qua.
 */
export async function createAndPostMatchPredictionOnWeb(params: {
  guildId: string;
  eventId: string;
  eventTitle: string;
  eventType: "BANG_CHIEN" | "SCRIM";
  eventStatus?: string;
  startTimeIso: string;
  channelId: string;
  botToken: string;
}): Promise<{
  created: boolean;
  prediction?: MatchPredictionRecord;
  error?: string;
}> {
  const supabase = getSupabaseAdmin();

  const { data: existing, error: existingErr } = await supabase
    .from("match_predictions")
    .select("*")
    .eq("event_id", params.eventId)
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

  const spec = generateRandomPredictionSpec({
    eventType: params.eventType,
    startTimeIso: params.startTimeIso,
    eventStatus: params.eventStatus,
  });

  const { data: inserted, error: insertErr } = await supabase
    .from("match_predictions")
    .insert({
      event_id: params.eventId,
      guild_id: params.guildId,
      question_type: spec.questionType,
      target_rank: spec.targetRank,
      question_text: spec.questionText,
      reward_points: spec.rewardPoints,
      lock_at: spec.lockAtIso,
      status: spec.initialStatus,
      channel_id: params.channelId,
    })
    .select("*")
    .single();

  if (insertErr) {
    if (insertErr.code === "23505") {
      return { created: false };
    }
    return {
      created: false,
      error: `Lỗi lưu phiên dự đoán vào database: ${insertErr.message}`,
    };
  }

  const prediction = inserted as MatchPredictionRecord;
  const payload = buildPredictionRestPayload({
    predictionId: prediction.id,
    eventTitle: params.eventTitle,
    questionText: prediction.question_text,
    rewardPoints: prediction.reward_points,
    lockAtIso: prediction.lock_at,
    status: prediction.status,
  });

  try {
    const res = await fetch(
      `https://discord.com/api/v10/channels/${params.channelId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bot ${params.botToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...payload,
          allowed_mentions: { parse: [] },
        }),
        cache: "no-store",
      }
    );

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      await supabase.from("match_predictions").delete().eq("id", prediction.id);
      return {
        created: false,
        error: `Discord trả về HTTP ${res.status} khi đăng mini-game dự đoán${
          detail ? `: ${detail.slice(0, 160)}` : ""
        }`,
      };
    }

    const msgJson = (await res.json().catch(() => null)) as {
      id?: string;
      channel_id?: string;
    } | null;

    if (msgJson?.id) {
      await supabase
        .from("match_predictions")
        .update({
          channel_id: msgJson.channel_id ?? params.channelId,
          message_id: msgJson.id,
        })
        .eq("id", prediction.id);

      return {
        created: true,
        prediction: {
          ...prediction,
          channel_id: msgJson.channel_id ?? params.channelId,
          message_id: msgJson.id,
        },
      };
    }

    return { created: true, prediction };
  } catch (err) {
    await supabase.from("match_predictions").delete().eq("id", prediction.id);
    const msg = err instanceof Error ? err.message : "Lỗi kết nối Discord API";
    return {
      created: false,
      error: `Không thể gửi Embed dự đoán vui lên Discord: ${msg}`,
    };
  }
}
