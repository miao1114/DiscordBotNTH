import { Client } from "discord.js";
import { supabase } from "../config/supabase";
import { GuestSlotKey, SectCode } from "../config/sects";
import {
  EventRecord,
  GuestRecruitment,
  GuestRecruitmentClaim,
  GuestRecruitmentSlot,
} from "../types/db";
import {
  buildGuestRecruitmentComponents,
  buildGuestRecruitmentEmbed,
} from "../utils/embedBuilders";
import { flushMessageUpdate, scheduleMessageUpdate } from "../utils/messageQueue";

export interface GuestRecruitmentBundle {
  recruitment: GuestRecruitment;
  event: EventRecord;
  slots: GuestRecruitmentSlot[];
  claims: GuestRecruitmentClaim[];
}

export async function getGuestRecruitmentBundle(
  recruitmentId: string
): Promise<GuestRecruitmentBundle | null> {
  const { data: rec, error: recErr } = await supabase
    .from("guest_recruitments")
    .select("*")
    .eq("id", recruitmentId)
    .maybeSingle();

  if (recErr || !rec) return null;

  const [eventRes, slotsRes, claimsRes] = await Promise.all([
    supabase.from("events").select("*").eq("id", rec.event_id).maybeSingle(),
    supabase
      .from("guest_recruitment_slots")
      .select("*")
      .eq("recruitment_id", recruitmentId),
    supabase
      .from("guest_recruitment_claims")
      .select("*")
      .eq("recruitment_id", recruitmentId)
      .order("claimed_at", { ascending: true }),
  ]);

  if (eventRes.error || !eventRes.data) return null;

  return {
    recruitment: rec as GuestRecruitment,
    event: eventRes.data as EventRecord,
    slots: (slotsRes.data ?? []) as GuestRecruitmentSlot[],
    claims: (claimsRes.data ?? []) as GuestRecruitmentClaim[],
  };
}

async function performGuestBoardEdit(client: Client, recruitmentId: string): Promise<void> {
  const bundle = await getGuestRecruitmentBundle(recruitmentId);
  if (!bundle) return;

  const { recruitment, event, slots, claims } = bundle;
  if (!recruitment.channel_id || !recruitment.message_id) return;

  const channel = await client.channels.fetch(recruitment.channel_id).catch(() => null);
  if (!channel || !channel.isTextBased()) return;

  const message = await channel.messages.fetch(recruitment.message_id).catch(() => null);
  if (!message) return;

  const isClosed =
    recruitment.status !== "OPEN" ||
    event.status === "PUBLISHED" ||
    event.status === "ARCHIVED";
  const embed = buildGuestRecruitmentEmbed(recruitment, event, slots, claims);
  const components = buildGuestRecruitmentComponents(recruitment.id, slots, isClosed);

  await message.edit({
    embeds: [embed],
    components,
  });
}

export function refreshGuestBoard(
  client: Client,
  recruitmentId: string,
  immediate = false
): Promise<void> | void {
  const key = `guest:${recruitmentId}`;
  if (immediate) {
    return flushMessageUpdate(key, () => performGuestBoardEdit(client, recruitmentId));
  }
  scheduleMessageUpdate(key, () => performGuestBoardEdit(client, recruitmentId));
}

export interface RpcGuestResult {
  ok: boolean;
  code: string;
  message?: string;
  slot_key?: GuestSlotKey;
  previous_slot_key?: GuestSlotKey | null;
  released_slot_key?: GuestSlotKey;
}

export async function claimGuestSlotRpc(params: {
  recruitmentId: string;
  slotKey: GuestSlotKey;
  eventId: string;
  guildId: string;
  discordId: string;
  ingameName: string;
  sectCode: SectCode;
}): Promise<RpcGuestResult> {
  const { data, error } = await supabase.rpc("claim_guest_slot", {
    p_recruitment_id: params.recruitmentId,
    p_slot_key: params.slotKey,
    p_event_id: params.eventId,
    p_guild_id: params.guildId,
    p_discord_id: params.discordId,
    p_ingame_name: params.ingameName,
    p_sect_code: params.sectCode,
  });

  if (error) {
    console.error("[GuestService] claim_guest_slot RPC error:", error.message);
    return {
      ok: false,
      code: "RPC_ERROR",
      message: "❌ Lỗi hệ thống khi giữ slot. Vui lòng thử lại sau.",
    };
  }

  return data as RpcGuestResult;
}

export async function releaseGuestSlotRpc(params: {
  recruitmentId: string;
  eventId: string;
  discordId: string;
}): Promise<RpcGuestResult> {
  const { data, error } = await supabase.rpc("release_guest_slot", {
    p_recruitment_id: params.recruitmentId,
    p_event_id: params.eventId,
    p_discord_id: params.discordId,
  });

  if (error) {
    console.error("[GuestService] release_guest_slot RPC error:", error.message);
    return {
      ok: false,
      code: "RPC_ERROR",
      message: "❌ Lỗi hệ thống khi hủy slot. Vui lòng thử lại sau.",
    };
  }

  return data as RpcGuestResult;
}
