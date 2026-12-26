import { NextRequest, NextResponse } from "next/server";
import { isManualTextDiscordId } from "@shared/constants";
import { parseLayoutConfig } from "@shared/divisionConfig";
import { COUNTABLE_EVENT_STATUSES, EventStatus } from "@shared/rosterPriority";
import {
  fetchGuildMemberIdentities,
  verifyLeaderAccessForGuild,
} from "@/lib/discordAuth";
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

  const [
    signupsRes,
    profilesRes,
    formationRes,
    templatesRes,
    histEventsRes,
    staticGroupsRes,
    activeRecRes,
    discordIdentities,
  ] = await Promise.all([
    supabase
      .from("event_signups")
      .select(
        "id, event_id, guild_id, discord_id, ingame_name, sect_code, status, is_guest, is_manual_add, added_by_discord_id, note, signed_at, updated_at"
      )
      .eq("event_id", eventId)
      .order("signed_at", { ascending: true }),
    supabase
      .from("member_profiles")
      .select(
        "discord_id, ingame_name, sect_code, preferred_to_van_skill, luu_phong_count, truong_ca_count"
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
    supabase
      .from("static_groups")
      .select("id, guild_id, group_name, preferred_role, is_active, created_at")
      .eq("guild_id", guildId)
      .eq("is_active", true)
      .order("created_at", { ascending: false }),
    supabase
      .from("guest_recruitments")
      .select("id, channel_id, message_id, status")
      .eq("event_id", eventId)
      .eq("status", "OPEN")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    fetchGuildMemberIdentities(guildId),
  ]);

  let slots: unknown[] = [];
  if (formationRes.data?.id) {
    const { data: slotRows } = await supabase
      .from("formation_slots")
      .select(
        "id, formation_id, division_index, division_key, team_index, slot_index, discord_id, ingame_name, sect_code, is_guest, assigned_skill, is_team_lead, note"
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
      .select(
        "formation_id, division_index, division_key, team_index, slot_index, discord_id, sect_code, assigned_skill"
      )
      .in("formation_id", chunk)
      .gte("team_index", 1)
      .not("discord_id", "is", null);

    if (hSlotRows) {
      historySlots.push(...hSlotRows);
    }
  }

  // Tải thành viên static_groups & slots của activeRecruitment (nếu có)
  const rawStaticGroups = (staticGroupsRes.data ?? []) as Array<{
    id: string;
    guild_id: string;
    group_name: string;
    preferred_role: string | null;
    is_active: boolean;
    created_at: string;
  }>;
  const staticGroupIds = rawStaticGroups.map((g) => g.id);
  const membersByGroup = new Map<string, string[]>();
  if (staticGroupIds.length > 0) {
    const { data: memRows } = await supabase
      .from("static_group_members")
      .select("group_id, discord_id")
      .in("group_id", staticGroupIds);
    for (const m of (memRows ?? []) as Array<{ group_id: string; discord_id: string }>) {
      const arr = membersByGroup.get(m.group_id) ?? [];
      arr.push(m.discord_id);
      membersByGroup.set(m.group_id, arr);
    }
  }
  const staticGroups = rawStaticGroups.map((g) => ({
    ...g,
    member_discord_ids: membersByGroup.get(g.id) ?? [],
  }));

  let activeRecruitment: {
    id: string;
    channel_id: string;
    message_id: string | null;
    status: string;
    slots: Array<{ slot_key: string; max_slots: number; filled_slots: number }>;
    total_filled: number;
    total_max: number;
    message_url: string | null;
  } | null = null;

  if (activeRecRes.data?.id) {
    const { data: recSlots } = await supabase
      .from("guest_recruitment_slots")
      .select("slot_key, max_slots, filled_slots")
      .eq("recruitment_id", activeRecRes.data.id);
    const activeSlots = ((recSlots ?? []) as Array<{
      slot_key: string;
      max_slots: number;
      filled_slots: number;
    }>).filter((s) => s.max_slots > 0);
    const totalFilled = activeSlots.reduce((sum, s) => sum + s.filled_slots, 0);
    const totalMax = activeSlots.reduce((sum, s) => sum + s.max_slots, 0);
    const chId = activeRecRes.data.channel_id as string;
    const msgId = activeRecRes.data.message_id as string | null;
    activeRecruitment = {
      id: activeRecRes.data.id as string,
      channel_id: chId,
      message_id: msgId,
      status: activeRecRes.data.status as string,
      slots: activeSlots,
      total_filled: totalFilled,
      total_max: totalMax,
      message_url: msgId ? `https://discord.com/channels/${guildId}/${chId}/${msgId}` : null,
    };
  }

  const allTemplates = (templatesRes.data ?? []) as Array<{
    id: string;
    event_type: string;
    is_default: boolean;
    layout_config: unknown;
  }>;
  const preferredTpl =
    allTemplates.find((t) => t.is_default && t.event_type === event.event_type) ??
    allTemplates.find((t) => t.is_default && t.event_type === "ALL") ??
    null;
  const recommendedLayout = preferredTpl
    ? parseLayoutConfig(preferredTpl.layout_config)
    : null;

  const enrichedSignups = (signupsRes.data ?? []).map((row) => {
    const discordId = String(row.discord_id ?? "");
    if (isManualTextDiscordId(discordId)) {
      return {
        ...row,
        discord_username: null,
        discord_display_name: null,
      };
    }
    const identity = discordIdentities.get(discordId);
    return {
      ...row,
      discord_username: identity?.username ?? null,
      discord_display_name: identity?.displayName ?? null,
    };
  });

  return NextResponse.json({
    event,
    guild: {
      guild_id: access.guild.guild_id,
      guild_name: access.guild.guild_name,
      hasAnnounceChannel: Boolean(access.guild.announce_channel_id),
      hasGuestChannel: Boolean(access.guild.guest_channel_id),
      hasBcRole: Boolean(access.guild.bc_role_id),
      hasLeaderRole: Boolean(access.guild.leader_role_id),
    },
    signups: enrichedSignups,
    profiles: profilesRes.data ?? [],
    formation: formationRes.data ?? null,
    slots,
    templates: templatesRes.data ?? [],
    staticGroups,
    recommendedLayout,
    activeRecruitment,
    historyFormations,
    historySlots,
  });
}

export async function PATCH(
  req: NextRequest,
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

  let body: { action?: string };
  try {
    body = (await req.json()) as { action?: string };
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const action = body.action;
  if (action !== "archive" && action !== "unarchive") {
    return NextResponse.json(
      { error: "Hành động phải là 'archive' hoặc 'unarchive'." },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();
  const { data: event, error: evErr } = await supabase
    .from("events")
    .select("id, guild_id, status")
    .eq("id", eventId)
    .maybeSingle();

  if (evErr || !event) {
    return NextResponse.json({ error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const access = await verifyLeaderAccessForGuild(
    event.guild_id as string,
    session.discordId
  );
  if (!access.ok) {
    return NextResponse.json(
      { error: access.message, code: access.code },
      { status: access.status }
    );
  }

  const currentStatus = event.status as EventStatus;
  let nextStatus: EventStatus;

  if (action === "archive") {
    if (currentStatus !== "PUBLISHED" && currentStatus !== "LOCKED") {
      return NextResponse.json(
        { error: "Chỉ có thể lưu trữ trận Đã chốt sổ hoặc Đã công bố." },
        { status: 400 }
      );
    }
    nextStatus = "ARCHIVED";
  } else {
    if (currentStatus !== "ARCHIVED") {
      return NextResponse.json(
        { error: "Sự kiện này hiện không ở trạng thái Lưu trữ." },
        { status: 400 }
      );
    }
    const { data: formRow } = await supabase
      .from("formations")
      .select("is_finalized, announced_message_id")
      .eq("event_id", eventId)
      .maybeSingle();

    const isAnnounced = Boolean(
      formRow?.is_finalized && formRow?.announced_message_id
    );
    nextStatus = isAnnounced ? "PUBLISHED" : "LOCKED";
  }

  const { error: updateErr } = await supabase
    .from("events")
    .update({
      status: nextStatus,
      updated_at: new Date().toISOString(),
    })
    .eq("id", eventId)
    .eq("guild_id", access.guild.guild_id);

  if (updateErr) {
    return NextResponse.json(
      { error: "Không thể cập nhật trạng thái sự kiện." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, eventId, status: nextStatus });
}

export async function DELETE(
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
    .select("id, guild_id, status")
    .eq("id", eventId)
    .maybeSingle();

  if (evErr || !event) {
    return NextResponse.json({ error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const access = await verifyLeaderAccessForGuild(
    event.guild_id as string,
    session.discordId
  );
  if (!access.ok) {
    return NextResponse.json(
      { error: access.message, code: access.code },
      { status: access.status }
    );
  }

  const { data: formRow } = await supabase
    .from("formations")
    .select("is_finalized, announced_message_id")
    .eq("event_id", eventId)
    .maybeSingle();

  const isAnnounced = Boolean(
    formRow?.is_finalized && formRow?.announced_message_id
  );
  const currentStatus = event.status as EventStatus;

  if (currentStatus === "PUBLISHED" || currentStatus === "ARCHIVED" || isAnnounced) {
    return NextResponse.json(
      {
        error:
          "Không thể xóa trận đã công bố ảnh đội hình để tránh mất lịch sử đánh & điểm ăn ý. Hãy dùng chức năng Lưu trữ thay thế.",
      },
      { status: 400 }
    );
  }

  const { error: deleteErr } = await supabase
    .from("events")
    .delete()
    .eq("id", eventId)
    .eq("guild_id", access.guild.guild_id);

  if (deleteErr) {
    return NextResponse.json(
      { error: "Không thể xóa sự kiện lúc này." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, deletedId: eventId });
}
