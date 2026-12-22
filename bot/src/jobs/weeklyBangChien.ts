import cron from "node-cron";
import { Client, Message } from "discord.js";
import { env } from "../config/env";
import { TEAM_RULES } from "../config/sects";
import { supabase } from "../config/supabase";
import { createAndPostEvent, lockEvent } from "../services/eventService";
import { lockExpiredPredictions } from "../services/predictionService";
import { EventRecord, GuildConfig } from "../types/db";
import { getNextSaturdayBangChienTimes } from "../utils/datetime";

export interface OpenBangChienResult {
  created: boolean;
  reason?: "NO_CHANNEL" | "ALREADY_EXISTS";
  event?: EventRecord;
  message?: Message;
}

/**
 * Tạo bảng báo danh Bang Chiến Thứ 7 (20:00) cho 1 guild, tự chống trùng trong cùng ngày Thứ 7.
 * Dùng chung cho cả Cron Thứ 4 20:00 và lệnh /mo-bang-chien.
 */
export async function openWeeklyBangChienForGuild(
  client: Client,
  guildConfig: GuildConfig,
  options?: {
    customTitle?: string;
    channelId?: string;
    pingRole?: boolean;
    createdByDiscordId?: string | null;
  }
): Promise<OpenBangChienResult> {
  const targetChannelId = options?.channelId ?? guildConfig.signup_channel_id;
  if (!targetChannelId) {
    return { created: false, reason: "NO_CHANNEL" };
  }

  const times = getNextSaturdayBangChienTimes();

  // Chống tạo trùng Bang Chiến cho cùng Thứ 7 đó
  const { data: existing } = await supabase
    .from("events")
    .select("*")
    .eq("guild_id", guildConfig.guild_id)
    .eq("event_type", "BANG_CHIEN")
    .neq("status", "ARCHIVED")
    .gte("start_time", times.dayStartIso)
    .lte("start_time", times.dayEndIso)
    .limit(1)
    .maybeSingle();

  if (existing) {
    return {
      created: false,
      reason: "ALREADY_EXISTS",
      event: existing as EventRecord,
    };
  }

  const title = options?.customTitle?.trim() || `Bang Chiến Thứ 7 (${times.dateLabel})`;
  const shouldPing = options?.pingRole !== false;

  const { event, message } = await createAndPostEvent(client, {
    guildId: guildConfig.guild_id,
    eventType: "BANG_CHIEN",
    title,
    startTime: times.startTime,
    lockTime: times.lockTime,
    channelId: targetChannelId,
    createdByDiscordId: options?.createdByDiscordId ?? null,
    pingRoleId: shouldPing ? guildConfig.bc_role_id : null,
    maxParticipants: TEAM_RULES.DEFAULT_MAX_PARTICIPANTS,
  });

  return { created: true, event, message };
}

async function runWednesdayAutoPost(client: Client) {
  console.log("[Cron] Trigger đăng bảng báo danh Bang Chiến Thứ 4 20:00");
  const { data: guilds, error } = await supabase
    .from("guilds")
    .select("*")
    .eq("is_whitelisted", true)
    .eq("auto_bc_enabled", true)
    .not("signup_channel_id", "is", null);

  if (error || !guilds) {
    console.error("[Cron] Lỗi quét danh sách guild:", error?.message);
    return;
  }

  for (const row of guilds) {
    const guildConfig = row as GuildConfig;
    try {
      const res = await openWeeklyBangChienForGuild(client, guildConfig);
      if (res.created) {
        console.log(`[Cron] Đã mở Bang Chiến cho guild ${guildConfig.guild_id}`);
      } else {
        console.log(
          `[Cron] Bỏ qua guild ${guildConfig.guild_id} (${res.reason ?? "unknown"})`
        );
      }
    } catch (err) {
      console.error(`[Cron] Lỗi mở Bang Chiến cho guild ${guildConfig.guild_id}:`, err);
    }
  }
}

async function runSaturdayAutoLock(client: Client) {
  console.log("[Cron] Trigger chốt sổ Bang Chiến Thứ 7 17:00");
  const cutoffIso = new Date(Date.now() + 5 * 60 * 1000).toISOString();

  const { data: openBcEvents, error } = await supabase
    .from("events")
    .select("id")
    .eq("event_type", "BANG_CHIEN")
    .eq("status", "OPEN")
    .lte("lock_time", cutoffIso);

  if (error || !openBcEvents) {
    console.error("[Cron] Lỗi truy vấn Bang Chiến cần chốt:", error?.message);
    return;
  }

  for (const ev of openBcEvents) {
    await lockEvent(client, ev.id as string, {
      sendLeaderSummary: true,
      reason: "Chốt sổ tự động Bang Chiến Thứ 7 (17:00)",
    });
  }
}

let isLockSweepRunning = false;
let isPredictionLockSweepRunning = false;

async function runAutoLockExpiredEvents(client: Client) {
  if (isLockSweepRunning) return;
  isLockSweepRunning = true;
  try {
    const nowIso = new Date().toISOString();
    const { data: dueEvents, error } = await supabase
      .from("events")
      .select("id")
      .eq("status", "OPEN")
      .lte("lock_time", nowIso);

    if (error || !dueEvents || dueEvents.length === 0) return;

    for (const ev of dueEvents) {
      await lockEvent(client, ev.id as string, {
        sendLeaderSummary: true,
        reason: "Đã đến giờ chốt sổ tự động",
      });
    }
  } finally {
    isLockSweepRunning = false;
  }
}

async function runAutoLockExpiredPredictions(client: Client) {
  if (isPredictionLockSweepRunning) return;
  isPredictionLockSweepRunning = true;
  try {
    const lockedCount = await lockExpiredPredictions(client);
    if (lockedCount > 0) {
      console.log(`[Cron] Đã tự động khóa ${lockedCount} phiên dự đoán vui.`);
    }
  } catch (err) {
    console.error(
      "[Cron] Lỗi quét khóa phiên dự đoán vui:",
      err instanceof Error ? err.message : err
    );
  } finally {
    isPredictionLockSweepRunning = false;
  }
}

/**
 * Lịch tự động Bang Chiến hàng tuần:
 * - 20:00 Thứ 4 (Asia/Ho_Chi_Minh): Tự động đăng bảng báo danh cho trận 20:00 Thứ 7.
 * - 17:00 Thứ 7 (Asia/Ho_Chi_Minh): Chốt sổ báo danh & gửi tổng kết cho Leader.
 * - Mỗi phút: Chốt các sự kiện (Scrim/Bang Chiến) đã quá `lock_time` và khóa mini-game dự đoán vui đã quá `lock_at`.
 */
export function registerWeeklyJobs(client: Client) {
  cron.schedule(
    "0 20 * * 3",
    () => {
      void runWednesdayAutoPost(client);
    },
    { timezone: env.TIMEZONE }
  );

  cron.schedule(
    "0 17 * * 6",
    () => {
      void runSaturdayAutoLock(client);
    },
    { timezone: env.TIMEZONE }
  );

  cron.schedule(
    "* * * * *",
    () => {
      void runAutoLockExpiredEvents(client);
      void runAutoLockExpiredPredictions(client);
    },
    { timezone: env.TIMEZONE }
  );

  console.log(`[Cron] Đã đăng ký lịch tự động theo múi giờ ${env.TIMEZONE}`);
}
