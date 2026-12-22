import cron from "node-cron";
import { calculateRankTier } from "../../../shared/guildRanks";
import { env } from "../config/env";
import { supabase } from "../config/supabase";
import {
  getGuildRankSeasonLabel,
  loadGuildRankLeaderboard,
} from "../services/rankPointsService";
import { MemberRankScoreRecord } from "../types/db";

const UPSERT_CHUNK_SIZE = 500;
let isDailyRankJobRunning = false;

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Xếp hạng lại toàn bộ thành viên của 1 guild theo `season_points DESC, updated_at ASC`,
 * gán lại `current_rank_tier` (5 Độc Cô, 10 Thiên Hạ, 15 Cái Thế cho các user >= 4000)
 * và cập nhật `peak_rank_tier = MAX(peak_rank_tier, current_rank_tier)`.
 * Giữ nguyên `updated_at` gốc để không phá tie-breaker.
 */
export async function recalculateGuildRanks(
  guildId: string,
  seasonLabelOverride?: string
): Promise<{ total: number; updated: number }> {
  const currentSeason = seasonLabelOverride ?? (await getGuildRankSeasonLabel(guildId));
  const rows = await loadGuildRankLeaderboard(guildId);
  if (rows.length === 0) {
    return { total: 0, updated: 0 };
  }

  const normalized = rows.map((row) => {
    const sameSeason = row.season_label === currentSeason;
    const effectivePoints = sameSeason ? Math.max(0, row.season_points) : 0;
    const updatedAtMs = Date.parse(row.updated_at);
    return {
      row,
      sameSeason,
      effectivePoints,
      updatedAtMs: Number.isNaN(updatedAtMs) ? Number.MAX_SAFE_INTEGER : updatedAtMs,
    };
  });

  normalized.sort((a, b) => {
    if (b.effectivePoints !== a.effectivePoints) return b.effectivePoints - a.effectivePoints;
    if (a.updatedAtMs !== b.updatedAtMs) return a.updatedAtMs - b.updatedAtMs;
    return a.row.discord_id.localeCompare(b.row.discord_id);
  });

  const toUpsert: MemberRankScoreRecord[] = [];

  for (let i = 0; i < normalized.length; i += 1) {
    const item = normalized[i];
    const rankPosition = i + 1;
    const newCurrentTier = calculateRankTier(item.effectivePoints, rankPosition);
    const newPeakTier = Math.max(
      Math.min(10, Math.max(1, item.row.peak_rank_tier)),
      newCurrentTier
    );

    const changed =
      !item.sameSeason ||
      item.row.current_rank_tier !== newCurrentTier ||
      item.row.peak_rank_tier !== newPeakTier;

    if (!changed) continue;

    toUpsert.push({
      guild_id: item.row.guild_id,
      discord_id: item.row.discord_id,
      season_label: currentSeason,
      season_points: item.effectivePoints,
      current_rank_tier: newCurrentTier,
      peak_rank_tier: newPeakTier,
      daily_msg_points: item.sameSeason ? item.row.daily_msg_points : 0,
      daily_voice_points: item.sameSeason ? item.row.daily_voice_points : 0,
      last_activity_date: item.sameSeason ? item.row.last_activity_date : null,
      last_msg_at: item.row.last_msg_at,
      updated_at: item.row.updated_at,
    });
  }

  for (const chunk of chunkArray(toUpsert, UPSERT_CHUNK_SIZE)) {
    const { error } = await supabase
      .from("member_rank_scores")
      .upsert(chunk, { onConflict: "guild_id,discord_id" });

    if (error) {
      throw new Error(`Lỗi cập nhật thứ hạng rank guild ${guildId}: ${error.message}`);
    }
  }

  return { total: rows.length, updated: toUpsert.length };
}

async function archiveOldPublishedEvents(): Promise<void> {
  try {
    const now = new Date();
    const cutoffIso = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from("events")
      .update({
        status: "ARCHIVED",
        updated_at: now.toISOString(),
      })
      .eq("status", "PUBLISHED")
      .lt("start_time", cutoffIso)
      .select("id");

    if (error) {
      console.error("[DailyRank] Lỗi tự động lưu trữ trận cũ:", error.message);
      return;
    }
    const count = (data ?? []).length;
    if (count > 0) {
      console.log(`[DailyRank] Đã tự động lưu trữ ${count} trận PUBLISHED quá 7 ngày.`);
    }
  } catch (err) {
    console.error(
      "[DailyRank] Cảnh báo auto-archive trận cũ:",
      err instanceof Error ? err.message : err
    );
  }
}

export async function runDailyRankUpdate(): Promise<void> {
  if (isDailyRankJobRunning) return;
  isDailyRankJobRunning = true;

  try {
    console.log("[DailyRank] Bắt đầu cập nhật Top 30 & 10 bậc Rank Bang Hội lúc 00:00...");
    await archiveOldPublishedEvents();
    const { data: guilds, error } = await supabase
      .from("guilds")
      .select("guild_id, rank_season_label")
      .eq("is_whitelisted", true);

    if (error || !guilds) {
      console.error("[DailyRank] Lỗi đọc danh sách guilds:", error?.message);
      return;
    }

    for (const g of guilds as Array<{ guild_id: string; rank_season_label?: string | null }>) {
      try {
        const season = g.rank_season_label?.trim() || "S1";
        const res = await recalculateGuildRanks(g.guild_id, season);
        console.log(
          `[DailyRank] Guild ${g.guild_id} (Mùa ${season}): ${res.updated}/${res.total} thành viên đổi bậc.`
        );
      } catch (err) {
        console.error(
          `[DailyRank] Lỗi xử lý guild ${g.guild_id}:`,
          err instanceof Error ? err.message : err
        );
      }
    }
  } finally {
    isDailyRankJobRunning = false;
  }
}

export function registerDailyRankJob(): void {
  cron.schedule(
    "0 0 * * *",
    () => {
      void runDailyRankUpdate();
    },
    { timezone: env.TIMEZONE }
  );
  console.log(`[DailyRank] Đã đăng ký cron cập nhật Top 30 lúc 00:00 (${env.TIMEZONE})`);
}
