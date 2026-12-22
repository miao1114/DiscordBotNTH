import cron from "node-cron";
import { Client, EmbedBuilder } from "discord.js";
import { RANK_POINT_RULES } from "../../../shared/guildRanks";
import { env } from "../config/env";
import { DISPLAY_SECT_ORDER, SECTS, getSectEmoji } from "../config/sects";
import { supabase } from "../config/supabase";
import {
  WeeklyKpiTopSettlement,
  awardWeeklyKpiTopRewards,
} from "../services/rankPointsService";
import { getIsoWeekKeyInTimeZone } from "../utils/datetime";
import { sanitizeDisplayName } from "../utils/embedBuilders";

const pendingSettlements = new Map<string, WeeklyKpiTopSettlement>();
let isCutoffRunning = false;
let isPublishRunning = false;

/**
 * Xây dựng 1 Embed Bảng Vàng Vinh Danh duy nhất gồm:
 * - Top 1 / 2 / 3 toàn bang
 * - Top 1 của đủ 8 môn phái
 */
export function buildWeeklyHallOfFameEmbed(
  settlement: WeeklyKpiTopSettlement
): EmbedBuilder {
  const rankMedals = ["🥇", "🥈", "🥉"] as const;
  const rankBonuses = [
    RANK_POINT_RULES.KPI_TOP1_GUILD_POINTS,
    RANK_POINT_RULES.KPI_TOP2_GUILD_POINTS,
    RANK_POINT_RULES.KPI_TOP3_GUILD_POINTS,
  ] as const;

  const top3Lines =
    settlement.top3Guild.length > 0
      ? settlement.top3Guild.map((entry, idx) => {
          const medal = rankMedals[idx] ?? `#${idx + 1}`;
          const bonus = rankBonuses[idx] ?? 0;
          const sectPart = entry.sectCode
            ? `${getSectEmoji(entry.sectCode)} ${SECTS[entry.sectCode].name}`
            : "Chưa rõ phái";
          return `${medal} **Top ${idx + 1}:** **${sanitizeDisplayName(
            entry.ingameName
          )}** (<@${entry.discordId}>) • ${sectPart} — **${entry.score.toLocaleString(
            "vi-VN"
          )} pts** *(+${bonus} pts)*`;
        })
      : ["*Chưa có dữ liệu*"];

  const sectLines = DISPLAY_SECT_ORDER.map((sectCode) => {
    const meta = SECTS[sectCode];
    const emoji = getSectEmoji(sectCode);
    const top = settlement.topBySect[sectCode];
    if (!top) {
      return `${emoji} **${meta.name}:** *Chưa có ứng viên*`;
    }
    return `${emoji} **${meta.name}:** **${sanitizeDisplayName(top.ingameName)}** (<@${
      top.discordId
    }>) — **${top.score.toLocaleString("vi-VN")} pts**`;
  });

  return new EmbedBuilder()
    .setColor(0xf59e0b)
    .setTitle(
      `🏆 BẢNG VÀNG VINH DANH TUẦN ${settlement.weekKey} — MÙA ${settlement.pvpSeasonLabel}`.slice(
        0,
        256
      )
    )
    .setDescription(
      "Chốt sổ lúc **23:59 Chủ Nhật** • Điểm thưởng Rank Bang Hội đã được tự động cộng cho các cao thủ giữ Top!"
    )
    .addFields(
      {
        name: "👑 TOP 3 CAO THỦ TOÀN BANG",
        value: top3Lines.join("\n").slice(0, 1024),
        inline: false,
      },
      {
        name: `⚔️ TOP 1 BÁT ĐẠI MÔN PHÁI (+${RANK_POINT_RULES.KPI_TOP1_SECT_POINTS} pts)`,
        value: sectLines.join("\n").slice(0, 1024),
        inline: false,
      }
    )
    .setFooter({
      text: "Chốt sổ 23:59 Chủ Nhật • Vinh danh 00:00 Thứ 2 • Dùng /nop-kpi để tranh Top tuần mới!",
    })
    .setTimestamp();
}

/**
 * 23:59 Chủ Nhật (giờ VN): chốt sổ và cộng điểm thưởng Top 1/2/3 Bang & Top 1 của 8 môn phái.
 */
async function runSundayKpiCutoff(): Promise<void> {
  if (isCutoffRunning) return;
  isCutoffRunning = true;

  try {
    const now = new Date();
    const weekKey = getIsoWeekKeyInTimeZone(now, env.TIMEZONE);
    console.log(`[WeeklyKPI] Bắt đầu chốt sổ Top tuần ${weekKey} lúc 23:59 Chủ Nhật...`);

    const { data: guilds, error } = await supabase
      .from("guilds")
      .select("guild_id")
      .eq("is_whitelisted", true);

    if (error || !guilds) {
      console.error("[WeeklyKPI] Lỗi đọc danh sách guilds:", error?.message);
      return;
    }

    for (const g of guilds as Array<{ guild_id: string }>) {
      try {
        const settlement = await awardWeeklyKpiTopRewards(g.guild_id, weekKey, now);
        pendingSettlements.set(g.guild_id, settlement);
        console.log(
          `[WeeklyKPI] Guild ${g.guild_id} (${weekKey}): đã phát +${settlement.totalPointsAwarded} pts cho ${settlement.awardedCount} thành viên.`
        );
      } catch (err) {
        console.error(
          `[WeeklyKPI] Lỗi chốt sổ guild ${g.guild_id}:`,
          err instanceof Error ? err.message : err
        );
      }
    }
  } finally {
    isCutoffRunning = false;
  }
}

/**
 * 00:00 Thứ 2 (giờ VN): đăng 1 Embed Bảng Vàng Vinh Danh tuần vừa chốt.
 * Nếu bot vừa khởi động lại giữa 23:59 và 00:00, tự gọi fallback `awardWeeklyKpiTopRewards` (idempotent).
 */
async function runMondayHallOfFamePublish(client: Client): Promise<void> {
  if (isPublishRunning) return;
  isPublishRunning = true;

  try {
    const prevWeekKey = getIsoWeekKeyInTimeZone(
      new Date(Date.now() - 6 * 60 * 60 * 1000),
      env.TIMEZONE
    );
    console.log(`[WeeklyKPI] Đăng Bảng Vàng Vinh Danh tuần ${prevWeekKey} lúc 00:00 Thứ 2...`);

    const { data: guilds, error } = await supabase
      .from("guilds")
      .select("guild_id")
      .eq("is_whitelisted", true);

    if (error || !guilds) {
      console.error("[WeeklyKPI] Lỗi đọc danh sách guilds:", error?.message);
      return;
    }

    for (const g of guilds as Array<{ guild_id: string }>) {
      try {
        let settlement = pendingSettlements.get(g.guild_id);
        pendingSettlements.delete(g.guild_id);

        if (!settlement || settlement.weekKey !== prevWeekKey) {
          settlement = await awardWeeklyKpiTopRewards(g.guild_id, prevWeekKey);
        }

        if (!settlement.hasData || !settlement.targetChannelId) continue;

        const channel = await client.channels
          .fetch(settlement.targetChannelId)
          .catch(() => null);
        if (!channel || !channel.isTextBased() || !("send" in channel)) continue;

        const embed = buildWeeklyHallOfFameEmbed(settlement);
        await channel.send({
          embeds: [embed],
          allowedMentions: { parse: [] },
        });
        console.log(
          `[WeeklyKPI] Đã đăng vinh danh tuần ${prevWeekKey} vào kênh ${settlement.targetChannelId} (guild ${g.guild_id}).`
        );
      } catch (err) {
        console.error(
          `[WeeklyKPI] Lỗi đăng vinh danh guild ${g.guild_id}:`,
          err instanceof Error ? err.message : err
        );
      }
    }
  } finally {
    isPublishRunning = false;
  }
}

export function registerWeeklyKpiRewardJobs(client: Client): void {
  cron.schedule(
    "59 23 * * 0",
    () => {
      void runSundayKpiCutoff();
    },
    { timezone: env.TIMEZONE }
  );

  cron.schedule(
    "0 0 * * 1",
    () => {
      void runMondayHallOfFamePublish(client);
    },
    { timezone: env.TIMEZONE }
  );

  console.log(
    `[WeeklyKPI] Đã đăng ký cron chốt sổ CN 23:59 & vinh danh T2 00:00 (${env.TIMEZONE})`
  );
}
