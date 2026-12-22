import { Client, Message } from "discord.js";
import { env } from "../config/env";
import { SectCode, TEAM_RULES } from "../config/sects";
import { supabase } from "../config/supabase";
import { EventRecord, EventSignup, EventType, GuildConfig } from "../types/db";
import {
  buildEventSignupComponents,
  buildEventSignupEmbed,
  buildLeaderLockSummaryEmbed,
} from "../utils/embedBuilders";
import { flushMessageUpdate, scheduleMessageUpdate } from "../utils/messageQueue";
import { refreshGuestBoard } from "./guestService";

export async function getGuildConfig(guildId: string): Promise<GuildConfig | null> {
  const { data, error } = await supabase
    .from("guilds")
    .select("*")
    .eq("guild_id", guildId)
    .maybeSingle();

  if (error) {
    console.error("[EventService] Lỗi lấy GuildConfig:", error.message);
    return null;
  }
  return data as GuildConfig | null;
}

export async function getEventById(eventId: string): Promise<EventRecord | null> {
  const { data, error } = await supabase
    .from("events")
    .select("*")
    .eq("id", eventId)
    .maybeSingle();

  if (error) {
    console.error("[EventService] Lỗi lấy Event:", error.message);
    return null;
  }
  return data as EventRecord | null;
}

export async function getEventSignups(eventId: string): Promise<EventSignup[]> {
  const { data, error } = await supabase
    .from("event_signups")
    .select("*")
    .eq("event_id", eventId)
    .order("signed_at", { ascending: true });

  if (error) {
    console.error("[EventService] Lỗi lấy EventSignups:", error.message);
    return [];
  }
  return (data ?? []) as EventSignup[];
}

async function performEventBoardEdit(client: Client, eventId: string): Promise<void> {
  const [event, signups] = await Promise.all([getEventById(eventId), getEventSignups(eventId)]);
  if (!event || !event.channel_id || !event.message_id) return;

  const channel = await client.channels.fetch(event.channel_id).catch(() => null);
  if (!channel || !channel.isTextBased()) return;

  const message = await channel.messages.fetch(event.message_id).catch(() => null);
  if (!message) return;

  const isLocked = event.status !== "OPEN";
  const embed = buildEventSignupEmbed(event, signups);
  const components = buildEventSignupComponents(event.id, isLocked);

  await message.edit({
    embeds: [embed],
    components,
  });
}

export function refreshEventBoard(
  client: Client,
  eventId: string,
  immediate = false
): Promise<void> | void {
  const key = `event:${eventId}`;
  if (immediate) {
    return flushMessageUpdate(key, () => performEventBoardEdit(client, eventId));
  }
  scheduleMessageUpdate(key, () => performEventBoardEdit(client, eventId));
}

export async function createAndPostEvent(
  client: Client,
  params: {
    guildId: string;
    eventType: EventType;
    title: string;
    startTime: Date;
    lockTime: Date;
    channelId: string;
    createdByDiscordId: string | null;
    pingRoleId?: string | null;
    maxParticipants?: number;
  }
): Promise<{ event: EventRecord; message: Message }> {
  const maxParticipants = params.maxParticipants ?? TEAM_RULES.DEFAULT_MAX_PARTICIPANTS;

  const { data: inserted, error: insertErr } = await supabase
    .from("events")
    .insert({
      guild_id: params.guildId,
      event_type: params.eventType,
      title: params.title,
      start_time: params.startTime.toISOString(),
      lock_time: params.lockTime.toISOString(),
      status: "OPEN",
      max_participants: maxParticipants,
      channel_id: params.channelId,
      created_by_discord_id: params.createdByDiscordId,
    })
    .select("*")
    .single();

  if (insertErr || !inserted) {
    throw new Error(`Không thể tạo sự kiện trong DB: ${insertErr?.message ?? "Unknown error"}`);
  }

  const event = inserted as EventRecord;

  const channel = await client.channels.fetch(params.channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || !("send" in channel)) {
    // Rollback record nếu kênh không hợp lệ
    await supabase.from("events").delete().eq("id", event.id);
    throw new Error("Kênh đích không hợp lệ hoặc Bot không có quyền gửi tin nhắn.");
  }

  const embed = buildEventSignupEmbed(event, []);
  const components = buildEventSignupComponents(event.id, false);

  const sent = await channel.send({
    content: params.pingRoleId ? `<@&${params.pingRoleId}>` : undefined,
    allowedMentions: params.pingRoleId ? { roles: [params.pingRoleId] } : undefined,
    embeds: [embed],
    components,
  });

  const { data: updated, error: updateErr } = await supabase
    .from("events")
    .update({
      channel_id: sent.channelId,
      message_id: sent.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", event.id)
    .select("*")
    .single();

  if (updateErr) {
    console.error("[EventService] Lỗi cập nhật message_id cho event:", updateErr.message);
  }

  return {
    event: (updated as EventRecord | null) ?? { ...event, message_id: sent.id },
    message: sent,
  };
}

export async function lockEvent(
  client: Client,
  eventId: string,
  options?: { sendLeaderSummary?: boolean; reason?: string }
): Promise<{ locked: boolean; event: EventRecord | null }> {
  // Atomic update để tránh chốt trùng 2 lần (cron + manual)
  const { data: lockedEvent, error: lockErr } = await supabase
    .from("events")
    .update({
      status: "LOCKED",
      updated_at: new Date().toISOString(),
    })
    .eq("id", eventId)
    .eq("status", "OPEN")
    .select("*")
    .maybeSingle();

  if (lockErr) {
    console.error("[EventService] Lỗi khóa event:", lockErr.message);
    return { locked: false, event: null };
  }

  if (!lockedEvent) {
    return { locked: false, event: null };
  }

  const event = lockedEvent as EventRecord;

  // Đóng toàn bộ bảng tuyển Scrim liên quan đang OPEN
  const { data: closedRecs } = await supabase
    .from("guest_recruitments")
    .update({
      status: "CLOSED",
      updated_at: new Date().toISOString(),
    })
    .eq("event_id", eventId)
    .eq("status", "OPEN")
    .select("id");

  if (closedRecs && closedRecs.length > 0) {
    await Promise.all(
      closedRecs.map((rec) => refreshGuestBoard(client, rec.id as string, true))
    );
  }

  // Cập nhật ngay bảng báo danh chính
  await refreshEventBoard(client, eventId, true);

  // Gửi tổng kết về kênh Leader nếu được cấu hình
  if (options?.sendLeaderSummary !== false) {
    const guildConfig = await getGuildConfig(event.guild_id);
    if (guildConfig?.leader_channel_id) {
      const leaderChannel = await client.channels
        .fetch(guildConfig.leader_channel_id)
        .catch(() => null);

      if (leaderChannel && leaderChannel.isTextBased() && "send" in leaderChannel) {
        const signups = await getEventSignups(eventId);
        const summaryEmbed = buildLeaderLockSummaryEmbed(
          event,
          signups,
          options?.reason ?? "Đã đến giờ chốt sổ",
          env.WEB_DASHBOARD_URL,
          Boolean(guildConfig.guest_channel_id)
        );
        await leaderChannel.send({ embeds: [summaryEmbed] }).catch((err) => {
          console.error("[EventService] Lỗi gửi tổng kết về kênh Leader:", err);
        });
      }
    }
  }

  return { locked: true, event };
}

export interface JoinEventResult {
  ok: boolean;
  status?: "JOIN";
  maxParticipants?: number;
  totalJoin?: number;
  autoReserved?: boolean;
  message?: string;
}

/**
 * Ghi nhận Tham gia bảng chính (luôn đặt status = 'JOIN', is_guest = false, note = null).
 * Nhận toàn bộ người tham gia kể cả #61+; Leader sẽ tách 60 suất chính & cột Dự bị trên Web Dashboard.
 */
export async function joinEventWithCapCheck(params: {
  eventId: string;
  guildId: string;
  discordId: string;
  ingameName: string;
  sectCode: SectCode;
}): Promise<JoinEventResult> {
  const { data, error } = await supabase.rpc("upsert_event_join_signup", {
    p_event_id: params.eventId,
    p_guild_id: params.guildId,
    p_discord_id: params.discordId,
    p_ingame_name: params.ingameName,
    p_sect_code: params.sectCode,
  });

  if (!error && data) {
    const res = data as {
      ok: boolean;
      status?: "JOIN" | "RESERVE";
      max_participants?: number;
      total_join?: number;
      auto_reserved?: boolean;
      message?: string;
    };

    if (!res.ok) {
      return {
        ok: false,
        message: res.message,
      };
    }

    // Nếu DB chưa chạy migration_gd2_prep.sql (RPC cũ vẫn đẩy RESERVE) -> ép lại thành JOIN ngay
    if (res.status === "RESERVE") {
      await supabase
        .from("event_signups")
        .update({
          status: "JOIN",
          is_guest: false,
          note: null,
          updated_at: new Date().toISOString(),
        })
        .eq("event_id", params.eventId)
        .eq("discord_id", params.discordId);
    }

    let totalJoin = res.total_join;
    if (typeof totalJoin !== "number") {
      const { count } = await supabase
        .from("event_signups")
        .select("id", { count: "exact", head: true })
        .eq("event_id", params.eventId)
        .eq("status", "JOIN");
      totalJoin = count ?? undefined;
    }

    return {
      ok: true,
      status: "JOIN",
      maxParticipants: res.max_participants ?? TEAM_RULES.DEFAULT_MAX_PARTICIPANTS,
      totalJoin,
      autoReserved: false,
      message: res.message,
    };
  }

  // Fallback nếu SQL migration RPC chưa được chạy trên Supabase
  if (error && error.code !== "42883" && error.code !== "PGRST202") {
    console.error("[EventService] upsert_event_join_signup RPC error:", error.message);
    return { ok: false, message: "❌ Không thể lưu báo danh. Vui lòng thử lại." };
  }

  const event = await getEventById(params.eventId);
  if (!event || event.guild_id !== params.guildId) {
    return { ok: false, message: "❌ Không tìm thấy sự kiện này." };
  }
  if (event.status !== "OPEN") {
    return { ok: false, message: "🔒 Sự kiện này đã chốt sổ, không thể thay đổi báo danh." };
  }

  const maxParticipants = event.max_participants ?? TEAM_RULES.DEFAULT_MAX_PARTICIPANTS;

  const { error: upsertErr } = await supabase.from("event_signups").upsert(
    {
      event_id: params.eventId,
      guild_id: params.guildId,
      discord_id: params.discordId,
      ingame_name: params.ingameName,
      sect_code: params.sectCode,
      status: "JOIN",
      is_guest: false,
      note: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "event_id,discord_id" }
  );

  if (upsertErr) {
    console.error("[EventService] Fallback join upsert error:", upsertErr.message);
    return { ok: false, message: "❌ Không thể lưu báo danh. Vui lòng thử lại." };
  }

  const { count } = await supabase
    .from("event_signups")
    .select("id", { count: "exact", head: true })
    .eq("event_id", params.eventId)
    .eq("status", "JOIN");

  return {
    ok: true,
    status: "JOIN",
    maxParticipants,
    totalJoin: count ?? undefined,
    autoReserved: false,
  };
}
