import { NextRequest, NextResponse } from "next/server";
import { COUNTABLE_EVENT_STATUSES, EventStatus } from "@shared/rosterPriority";
import { verifyLeaderAccessForGuild } from "@/lib/discordAuth";
import { getSessionFromCookies } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

const QUERY_CHUNK = 200;

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ eventId: string }> }
) {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const { eventId } = await context.params;
  if (!eventId) {
    return NextResponse.json({ error: "Thiếu eventId." }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data: event, error: evErr } = await supabase
    .from("events")
    .select(
      "id, guild_id, event_type, title, start_time, lock_time, status, max_participants, created_at, updated_at"
    )
    .eq("id", eventId)
    .maybeSingle();

  if (evErr || !event) {
    return NextResponse.json({ error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const guildId = event.guild_id as string;
  const access = await verifyLeaderAccessForGuild(guildId, session.discordId);
  if (!access.ok) {
    return NextResponse.json(
      { error: access.message, code: access.code },
      { status: access.status }
    );
  }

  const [signupsRes, profilesRes, formationRes, templatesRes, histEventsRes] =
    await Promise.all([
      supabase
        .from("event_signups")
        .select(
          "id, event_id, guild_id, discord_id, ingame_name, sect_code, status, is_guest, note, signed_at, updated_at"
        )
        .eq("event_id", eventId)
        .order("signed_at", { ascending: true }),
      supabase
        .from("member_profiles")
        .select(
          "discord_id, ingame_name, sect_code, preferred_to_van_skill, luu_phong_count, truong_ca_count, has_mic"
        )
        .eq("guild_id", guildId),
      supabase
        .from("formations")
        .select(
          "id, event_id, guild_id, layout_config, global_notes, is_finalized, finalized_at, announced_channel_id, announced_message_id, announced_at, updated_at"
        )
        .eq("event_id", eventId)
        .maybeSingle(),
      supabase
        .from("formation_templates")
        .select("id, guild_id, name, event_type, layout_config, is_default, updated_at")
        .eq("guild_id", guildId)
        .order("is_default", { ascending: false })
        .order("updated_at", { ascending: false }),
      supabase
        .from("events")
        .select("id, status")
        .eq("guild_id", guildId)
        .in("status", [...COUNTABLE_EVENT_STATUSES])
        .neq("id", eventId),
    ]);

  let slots: unknown[] = [];
  if (formationRes.data?.id) {
    const { data: slotRows } = await supabase
      .from("formation_slots")
      .select(
        "id, formation_id, division_index, division_key, team_index, slot_index, discord_id, ingame_name, sect_code, is_guest, assigned_skill, is_team_lead, has_mic"
      )
      .eq("formation_id", formationRes.data.id)
      .gte("team_index", 1)
      .order("division_index", { ascending: true })
      .order("team_index", { ascending: true })
      .order("slot_index", { ascending: true });
    slots = slotRows ?? [];
  }

  // Tải dữ liệu lịch sử hợp lệ (đã chốt VÀ đã gửi Discord thành công) từ các trận khác
  const histEvents = (histEventsRes.data ?? []) as Array<{ id: string; status: EventStatus }>;
  const histEventStatusById = new Map<string, EventStatus>(
    histEvents.map((e) => [e.id, e.status])
  );
  const histEventIds = histEvents.map((e) => e.id);

  const historyFormations: Array<{
    id: string;
    event_id: string;
    guild_id: string;
    is_finalized: boolean;
    finalized_at: string | null;
    announced_message_id: string | null;
    announced_at: string | null;
    event_status: EventStatus | null;
    layout_config: unknown;
  }> = [];

  for (const chunk of chunkArray(histEventIds, QUERY_CHUNK)) {
    const { data: formRows } = await supabase
      .from("formations")
      .select(
        "id, event_id, guild_id, is_finalized, finalized_at, announced_message_id, announced_at, layout_config"
      )
      .eq("guild_id", guildId)
      .eq("is_finalized", true)
      .not("announced_message_id", "is", null)
      .not("announced_at", "is", null)
      .in("event_id", chunk);

    for (const row of (formRows ?? []) as Array<{
      id: string;
      event_id: string;
      guild_id: string;
      is_finalized: boolean;
      finalized_at: string | null;
      announced_message_id: string | null;
      announced_at: string | null;
      layout_config: unknown;
    }>) {
      historyFormations.push({
        ...row,
        event_status: histEventStatusById.get(row.event_id) ?? null,
      });
    }
  }

  const historySlots: unknown[] = [];
  const histFormationIds = historyFormations.map((f) => f.id);
  for (const chunk of chunkArray(histFormationIds, QUERY_CHUNK)) {
    const { data: hSlotRows } = await supabase
      .from("formation_slots")
      .select("formation_id, division_index, division_key, team_index, slot_index, discord_id")
      .in("formation_id", chunk)
      .gte("team_index", 1)
      .not("discord_id", "is", null);

    if (hSlotRows) {
      historySlots.push(...hSlotRows);
    }
  }

  return NextResponse.json({
    event,
    guild: {
      guild_id: access.guild.guild_id,
      guild_name: access.guild.guild_name,
      hasAnnounceChannel: Boolean(access.guild.announce_channel_id),
      hasBcRole: Boolean(access.guild.bc_role_id),
      hasLeaderRole: Boolean(access.guild.leader_role_id),
    },
    signups: signupsRes.data ?? [],
    profiles: profilesRes.data ?? [],
    formation: formationRes.data ?? null,
    slots,
    templates: templatesRes.data ?? [],
    historyFormations,
    historySlots,
  });
}
