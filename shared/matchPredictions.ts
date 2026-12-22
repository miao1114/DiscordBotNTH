export type PredictionQuestionType =
  | "DAME_NGUOI"
  | "DAME_TRU"
  | "KILL"
  | "CHET"
  | "HOI_SINH"
  | "CHONG_CHIU";

export type PredictionTargetRank = 1 | 2 | 3;

export type PredictionStatus = "OPEN" | "LOCKED" | "RESOLVED";

export interface MatchPredictionRecord {
  id: string;
  event_id: string;
  guild_id: string;
  question_type: PredictionQuestionType;
  target_rank: PredictionTargetRank;
  question_text: string;
  reward_points: number;
  lock_at: string;
  status: PredictionStatus;
  correct_answer_raw: string | null;
  correct_answer_norm: string | null;
  channel_id: string | null;
  message_id: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface MatchPredictionEntryRecord {
  prediction_id: string;
  discord_id: string;
  answer_raw: string;
  answer_norm: string;
  is_correct: boolean | null;
  updated_at: string;
}

export interface PredictionQuestionMeta {
  type: PredictionQuestionType;
  label: string;
}

export const PREDICTION_QUESTION_TYPES: readonly PredictionQuestionMeta[] = [
  { type: "DAME_NGUOI", label: "Dame người" },
  { type: "DAME_TRU", label: "Dame trụ" },
  { type: "KILL", label: "Kill" },
  { type: "CHET", label: "Chết nhiều nhất" },
  { type: "HOI_SINH", label: "Hồi sinh" },
  { type: "CHONG_CHIU", label: "Chống chịu" },
] as const;

export const PREDICTION_TARGET_RANKS: readonly PredictionTargetRank[] = [1, 2, 3] as const;

export const PREDICTION_REWARD_POINTS = {
  BANG_CHIEN: 100,
  SCRIM: 50,
} as const;

export const PREDICTION_BUTTON_PREFIX = "pred_open_";
export const PREDICTION_MODAL_PREFIX = "pred_modal_";
export const MIN_FALLBACK_OPEN_MS = 5 * 60 * 1000;

export const PREDICTION_EMBED_COLORS = {
  OPEN: 0x8b5cf6, // Tím nổi bật
  LOCKED: 0x475569, // Xám than
  RESOLVED: 0x10b981, // Xanh lá
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizePlayerName(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, "").trim();
}

export function isValidUuid(value: string): boolean {
  return UUID_RE.test(value.trim());
}

export function parseMultiplePredictionAnswers(
  raw: string
): Array<{ raw: string; norm: string }> {
  const seen = new Set<string>();
  const results: Array<{ raw: string; norm: string }> = [];

  for (const part of raw.split(",")) {
    const cleaned = part.trim();
    if (!cleaned) continue;
    const norm = normalizePlayerName(cleaned);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    results.push({ raw: cleaned, norm });
  }

  return results;
}

export interface GeneratedPredictionSpec {
  questionType: PredictionQuestionType;
  targetRank: PredictionTargetRank;
  questionText: string;
  rewardPoints: number;
  lockAtIso: string;
  initialStatus: "OPEN" | "LOCKED";
}

export function generateRandomPredictionSpec(params: {
  eventType: "BANG_CHIEN" | "SCRIM";
  startTimeIso: string;
  eventStatus?: string;
  now?: Date;
}): GeneratedPredictionSpec {
  const nowMs = (params.now ?? new Date()).getTime();
  const qIndex = Math.floor(Math.random() * PREDICTION_QUESTION_TYPES.length);
  const rIndex = Math.floor(Math.random() * PREDICTION_TARGET_RANKS.length);

  const meta = PREDICTION_QUESTION_TYPES[qIndex];
  const targetRank = PREDICTION_TARGET_RANKS[rIndex];
  const questionText = `Ai sẽ đạt Top ${targetRank} ${meta.label} trận này?`;
  const rewardPoints =
    params.eventType === "BANG_CHIEN"
      ? PREDICTION_REWARD_POINTS.BANG_CHIEN
      : PREDICTION_REWARD_POINTS.SCRIM;

  const startMs = Date.parse(params.startTimeIso);
  if (!Number.isNaN(startMs) && startMs > nowMs) {
    return {
      questionType: meta.type,
      targetRank,
      questionText,
      rewardPoints,
      lockAtIso: new Date(startMs).toISOString(),
      initialStatus: "OPEN",
    };
  }

  if (params.eventStatus === "ARCHIVED") {
    return {
      questionType: meta.type,
      targetRank,
      questionText,
      rewardPoints,
      lockAtIso: !Number.isNaN(startMs)
        ? new Date(startMs).toISOString()
        : new Date(nowMs).toISOString(),
      initialStatus: "LOCKED",
    };
  }

  return {
    questionType: meta.type,
    targetRank,
    questionText,
    rewardPoints,
    lockAtIso: new Date(nowMs + MIN_FALLBACK_OPEN_MS).toISOString(),
    initialStatus: "OPEN",
  };
}

function toUnixSeconds(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? Math.floor(Date.now() / 1000) : Math.floor(ms / 1000);
}

export interface PredictionEmbedMeta {
  title: string;
  description: string;
  color: number;
  footerText: string;
}

export function buildPredictionEmbedMeta(params: {
  eventTitle: string;
  questionText: string;
  rewardPoints: number;
  lockAtIso: string;
  status: PredictionStatus;
  correctAnswerRaw?: string | null;
}): PredictionEmbedMeta {
  const unix = toUnixSeconds(params.lockAtIso);
  const title = `🎯 DỰ ĐOÁN VUI — ${params.eventTitle}`.slice(0, 256);

  let statusLine: string;
  let color: number;

  if (params.status === "RESOLVED") {
    const answerText = params.correctAnswerRaw?.trim() || "Không rõ";
    statusLine = `🏁 **Đã chốt kết quả** • Đáp án: **${answerText}**`;
    color = PREDICTION_EMBED_COLORS.RESOLVED;
  } else if (params.status === "LOCKED") {
    statusLine = "🔒 **Đã đóng dự đoán** (trận đã bắt đầu)";
    color = PREDICTION_EMBED_COLORS.LOCKED;
  } else {
    statusLine = `⏳ Đóng dự đoán: <t:${unix}:f> (<t:${unix}:R>)`;
    color = PREDICTION_EMBED_COLORS.OPEN;
  }

  const lines = [
    `> **${params.questionText}**`,
    "",
    `• Phần thưởng: **+${params.rewardPoints} pts** (cộng điểm Rank Bang Hội)`,
    `• ${statusLine}`,
    "• Lưu ý: Hệ thống tự bỏ viết hoa và dấu cách khi so khớp.",
  ];

  return {
    title,
    description: lines.join("\n").slice(0, 4096),
    color,
    footerText:
      params.status === "OPEN"
        ? "Có thể sửa câu trả lời thoải mái trước giờ đóng • Dự đoán vui"
        : "Phiên dự đoán đã khép lại • Dự đoán vui",
  };
}

export function buildPredictionRestPayload(params: {
  predictionId: string;
  eventTitle: string;
  questionText: string;
  rewardPoints: number;
  lockAtIso: string;
  status: PredictionStatus;
  correctAnswerRaw?: string | null;
}): {
  embeds: Array<Record<string, unknown>>;
  components: Array<Record<string, unknown>>;
} {
  const meta = buildPredictionEmbedMeta(params);

  return {
    embeds: [
      {
        title: meta.title,
        description: meta.description,
        color: meta.color,
        footer: { text: meta.footerText },
      },
    ],
    components: [
      {
        type: 1,
        components: [
          {
            type: 2,
            style: params.status === "OPEN" ? 1 : 2,
            custom_id: `${PREDICTION_BUTTON_PREFIX}${params.predictionId}`,
            label: "Dự đoán",
            emoji: { name: "✍️" },
            disabled: params.status !== "OPEN",
          },
        ],
      },
    ],
  };
}
