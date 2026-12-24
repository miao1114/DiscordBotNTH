import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
  User,
} from "discord.js";
import {
  DAILY_TASK_RULES,
  computeDailyProgressSummary,
  getFortuneMetaByTier,
  getNextStreakMilestoneInfo,
  getNextVnMidnightUnix,
  renderDailyBar,
} from "../../../shared/dailyTasks";
import { RANK_POINT_RULES } from "../../../shared/guildRanks";
import {
  QUIZ_OPTION_EMOJIS,
  QUIZ_OPTION_LABELS,
} from "../../../shared/nthQuizBank";
import { SectCode, getSectEmoji } from "../config/sects";
import { supabase } from "../config/supabase";
import {
  DailyViewResult,
  openOrCheckinDaily,
  submitDailyQuizAnswer,
} from "../services/dailyTaskService";
import { sanitizeDisplayName } from "../utils/embedBuilders";

export const DAILY_QUIZ_BUTTON_PREFIX = "daily_quiz:";

export const dailyCommand = new SlashCommandBuilder()
  .setName("daily")
  .setDescription(
    "Điểm danh, gieo quẻ giang hồ, làm đố vui NTH và xem tiến độ Daily hôm nay"
  );

function buildChatStatusText(dailyMsgPoints: number): string {
  const maxPts = DAILY_TASK_RULES.CHAT_MAX_POINTS;
  const targetPts = DAILY_TASK_RULES.CHAT_TASK_TARGET_POINTS;
  const ptsPerMsg = RANK_POINT_RULES.MSG_POINTS_PER_VALID;

  if (dailyMsgPoints >= maxPts) {
    return "✅ *Đã max!*";
  }

  const msgsToMax = Math.ceil((maxPts - dailyMsgPoints) / ptsPerMsg);
  if (dailyMsgPoints >= targetPts) {
    return `✅ Đạt 3/3 • còn **${msgsToMax}** tin max`;
  }

  const msgsToTarget = Math.ceil((targetPts - dailyMsgPoints) / ptsPerMsg);
  return `⏳ còn **${msgsToTarget}** tin đạt 3/3 • **${msgsToMax}** tin max`;
}

function buildVoiceStatusText(dailyVoicePoints: number): string {
  const maxPts = DAILY_TASK_RULES.VOICE_MAX_POINTS;
  const targetPts = DAILY_TASK_RULES.VOICE_TASK_TARGET_POINTS;
  const ptsPerMin = RANK_POINT_RULES.VOICE_POINTS_PER_TICK;

  if (dailyVoicePoints >= maxPts) {
    return "✅ *Đã max!*";
  }

  const minsToMax = Math.ceil((maxPts - dailyVoicePoints) / ptsPerMin);
  if (dailyVoicePoints >= targetPts) {
    return `✅ Đạt 3/3 • còn **${minsToMax}** phút max`;
  }

  const minsToTarget = Math.ceil((targetPts - dailyVoicePoints) / ptsPerMin);
  return `⏳ còn **${minsToTarget}** phút đạt 3/3 • **${minsToMax}** phút max`;
}

function buildDailyReplyPayload(params: {
  user: User;
  displayName: string;
  sectEmoji: string | null;
  result: DailyViewResult;
}): {
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
} {
  const { user, displayName, sectEmoji, result } = params;
  const { dailyState, activity, todayQuestion, todayStr } = result;

  const checkedInToday = dailyState.last_checkin_date === todayStr;
  const quizDoneToday =
    dailyState.quiz_date === todayStr && dailyState.quiz_answer_index !== null;
  const allClearDoneToday = dailyState.all_clear_date === todayStr;

  const fortuneMeta = getFortuneMetaByTier(dailyState.fortune_tier);
  const fortunePointsToday = checkedInToday ? dailyState.fortune_points : 0;
  const streakBonusToday = checkedInToday ? dailyState.streak_bonus_points : 0;
  const quizPointsToday = quizDoneToday ? dailyState.quiz_points : 0;
  const allClearPointsToday = allClearDoneToday ? dailyState.all_clear_points : 0;

  const totalDailyPoints =
    activity.dailyMsgPoints +
    activity.dailyVoicePoints +
    fortunePointsToday +
    streakBonusToday +
    quizPointsToday +
    allClearPointsToday;

  const summary = computeDailyProgressSummary({
    dailyMsgPoints: activity.dailyMsgPoints,
    dailyVoicePoints: activity.dailyVoicePoints,
    quizDoneToday,
  });

  const milestone = getNextStreakMilestoneInfo(dailyState.current_streak);
  const nextMidnightUnix = getNextVnMidnightUnix(todayStr);

  const lines: string[] = [];

  // Banner thông báo nóng cho các sự kiện vừa xảy ra
  const banners: string[] = [];
  if (result.notice) {
    banners.push(result.notice);
  }
  if (result.justCheckedIn) {
    const streakText =
      result.justAwardedStreakBonus > 0
        ? ` • Thưởng chuỗi **+${result.justAwardedStreakBonus} pts** 🔥`
        : "";
    banners.push(
      `🎉 **Điểm danh thành công!** Nhận **+${result.justAwardedFortunePoints} pts** từ quẻ hôm nay${streakText}`
    );
  }
  if (result.justAnsweredQuiz) {
    const { isCorrect, awardedPoints } = result.justAnsweredQuiz;
    banners.push(
      isCorrect
        ? `✅ **Chính xác!** Bạn nhận **+${awardedPoints} pts** từ Đố vui NTH.`
        : `💡 **Chưa đúng rồi!** Bạn vẫn nhận **+${awardedPoints} pts** động viên.`
    );
  }
  if (result.justAwardedAllClear) {
    banners.push(
      `🎊 **HOÀN THÀNH 3/3!** Bot đã tự động cộng thêm **+${DAILY_TASK_RULES.ALL_CLEAR_BONUS_POINTS} pts**!`
    );
  }
  if (banners.length > 0) {
    lines.push(banners.join("\n"), "");
  }

  // Khối 1: Quẻ bói & Chuỗi điểm danh
  lines.push("**🔮 Quẻ Bói Giang Hồ Hôm Nay**");
  if (checkedInToday) {
    const label = dailyState.fortune_label ?? fortuneMeta.label;
    const msg = dailyState.fortune_message ?? fortuneMeta.messages[0];
    lines.push(
      `${fortuneMeta.emoji} **${label}** \`(+${fortunePointsToday} pts)\``,
      `> *“${msg}”*`
    );
  } else {
    lines.push("• *Chưa điểm danh hôm nay.*");
  }

  const streakExtra =
    streakBonusToday > 0 ? ` • Mốc hôm nay: **+${streakBonusToday} pts**` : "";
  lines.push(
    `🔥 **Chuỗi điểm danh:** **${dailyState.current_streak} ngày** *(Kỷ lục: ${dailyState.best_streak})*${streakExtra}`,
    `${milestone.dotsBar} *(còn **${milestone.daysRemaining} ngày** chạm mốc ${milestone.targetStreak} ngày: **+${milestone.bonusPoints} pts**)*`,
    ""
  );

  // Khối 2: Tiến độ Daily hôm nay (3/3 thân thiện người bận)
  const chatBar = renderDailyBar(
    activity.dailyMsgPoints,
    DAILY_TASK_RULES.CHAT_MAX_POINTS
  );
  const voiceBar = renderDailyBar(
    activity.dailyVoicePoints,
    DAILY_TASK_RULES.VOICE_MAX_POINTS
  );

  const quizStatusLine = quizDoneToday
    ? dailyState.quiz_is_correct
      ? `✅ Đã trả lời đúng *(+${quizPointsToday} pts)*`
      : `✅ Đã hoàn thành *(+${quizPointsToday} pts động viên)*`
    : `⏳ Chưa trả lời *(Đúng +${DAILY_TASK_RULES.QUIZ_CORRECT_POINTS} • Sai +${DAILY_TASK_RULES.QUIZ_WRONG_POINTS})*`;

  const allClearLine = allClearDoneToday
    ? `✅ Đã tự động nhận **+${allClearPointsToday} pts**!`
    : `⏳ **${summary.completedCount}/3** *(Tự động cộng **+${DAILY_TASK_RULES.ALL_CLEAR_BONUS_POINTS} pts** khi đủ 3/3)*`;

  lines.push(
    `**📋 Tiến Độ Hôm Nay (${summary.completedCount}/3)**`,
    `• 💬 **Chat:** \`${chatBar}\` **${activity.dailyMsgPoints} / ${DAILY_TASK_RULES.CHAT_MAX_POINTS} pts** — ${buildChatStatusText(activity.dailyMsgPoints)}`,
    `• 🎙️ **Voice:** \`${voiceBar}\` **${activity.dailyVoicePoints} / ${DAILY_TASK_RULES.VOICE_MAX_POINTS} pts** — ${buildVoiceStatusText(activity.dailyVoicePoints)}`,
    `• 🧠 **Đố vui NTH:** ${quizStatusLine}`,
    `• 🎁 **Thưởng 3/3:** ${allClearLine}`,
    ""
  );

  // Khối 3: Đố vui Nghịch Thủy Hàn
  const components: ActionRowBuilder<ButtonBuilder>[] = [];

  if (!quizDoneToday) {
    lines.push(
      `**❓ Đố Vui Nghịch Thủy Hàn** • *${todayQuestion.category}*`,
      `> **${todayQuestion.question}**`
    );
    todayQuestion.options.forEach((opt, idx) => {
      lines.push(`> **${QUIZ_OPTION_LABELS[idx]}.** ${opt}`);
    });
    lines.push(
      "*💡 Câu hỏi hôm nay giống nhau cho cả bang — bí quá cứ hỏi anh em trong chat nhé!*",
      ""
    );

    const row = new ActionRowBuilder<ButtonBuilder>();
    todayQuestion.options.forEach((_, idx) => {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`${DAILY_QUIZ_BUTTON_PREFIX}${todayStr}:${todayQuestion.id}:${idx}`)
          .setLabel(QUIZ_OPTION_LABELS[idx])
          .setEmoji(QUIZ_OPTION_EMOJIS[idx])
          .setStyle(ButtonStyle.Primary)
      );
    });
    components.push(row);
  } else {
    const correctLabel = QUIZ_OPTION_LABELS[todayQuestion.correctIndex];
    const correctOption = todayQuestion.options[todayQuestion.correctIndex];
    if (result.justAnsweredQuiz) {
      lines.push(
        `**📖 Đáp Án Đố Vui Hôm Nay**`,
        `• Đáp án đúng: **${correctLabel}. ${correctOption}**`,
        `• Giải thích: *${todayQuestion.explanation}*`,
        ""
      );
    } else {
      lines.push(
        `• 📌 *Câu đố hôm nay:* Đáp án đúng **${correctLabel}. ${correctOption}**`,
        ""
      );
    }
  }

  lines.push(`⏳ Reset Daily: <t:${nextMidnightUnix}:R>`);

  const titleName = sanitizeDisplayName(displayName);
  const titlePrefix = sectEmoji ? `${sectEmoji} ` : "";

  const embed = new EmbedBuilder()
    .setTitle(`🎋 NHIỆM VỤ HẰNG NGÀY • ${titlePrefix}${titleName}`.slice(0, 256))
    .setThumbnail(user.displayAvatarURL({ size: 256 }))
    .setColor(fortuneMeta.color)
    .setDescription(lines.join("\n").slice(0, 4096))
    .setFooter({
      text: `Tổng điểm Daily hôm nay: ${totalDailyPoints.toLocaleString("vi-VN")} pts • Mùa ${activity.seasonLabel}`,
    })
    .setTimestamp();

  return { embeds: [embed], components };
}

async function resolveUserHeaderInfo(
  guildId: string,
  user: User
): Promise<{ displayName: string; sectEmoji: string | null }> {
  const { data } = await supabase
    .from("member_profiles")
    .select("ingame_name, sect_code")
    .eq("guild_id", guildId)
    .eq("discord_id", user.id)
    .maybeSingle();

  const row = data as { ingame_name?: string | null; sect_code?: string | null } | null;
  if (row?.ingame_name) {
    return {
      displayName: row.ingame_name,
      sectEmoji: row.sect_code ? getSectEmoji(row.sect_code as SectCode) : null,
    };
  }
  return {
    displayName: user.displayName || user.username,
    sectEmoji: null,
  };
}

export async function handleDailyCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;

  const [result, header] = await Promise.all([
    openOrCheckinDaily(interaction.guildId, interaction.user.id),
    resolveUserHeaderInfo(interaction.guildId, interaction.user),
  ]);

  const payload = buildDailyReplyPayload({
    user: interaction.user,
    displayName: header.displayName,
    sectEmoji: header.sectEmoji,
    result,
  });

  await interaction.editReply(payload);
}

export async function handleDailyQuizButton(interaction: ButtonInteraction) {
  if (!interaction.guildId) return;

  const parts = interaction.customId.slice(DAILY_QUIZ_BUTTON_PREFIX.length).split(":");
  if (parts.length !== 3) {
    await interaction.reply({
      content: "⚠️ Nút câu đố không hợp lệ. Vui lòng gõ lại `/daily`.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const [dateStr, qIdRaw, choiceRaw] = parts;
  const questionId = Number(qIdRaw);
  const choiceIndex = Number(choiceRaw);

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(dateStr) ||
    !Number.isInteger(questionId) ||
    !Number.isInteger(choiceIndex) ||
    choiceIndex < 0 ||
    choiceIndex > 3
  ) {
    await interaction.reply({
      content: "⚠️ Dữ liệu câu đố không hợp lệ. Vui lòng gõ lại `/daily`.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferUpdate();

  const [result, header] = await Promise.all([
    submitDailyQuizAnswer({
      guildId: interaction.guildId,
      discordId: interaction.user.id,
      dateStr,
      questionId,
      choiceIndex,
    }),
    resolveUserHeaderInfo(interaction.guildId, interaction.user),
  ]);

  const payload = buildDailyReplyPayload({
    user: interaction.user,
    displayName: header.displayName,
    sectEmoji: header.sectEmoji,
    result,
  });

  await interaction.editReply(payload);
}
