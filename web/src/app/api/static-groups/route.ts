import { NextRequest, NextResponse } from "next/server";
import { SECTS, SectCode } from "@shared/constants";
import { isDpsSectCode } from "@shared/divisionConfig";
import { verifyLeaderAccessForGuild } from "@/lib/discordAuth";
import { getSessionFromCookies } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

function computeDuplicateDpsWarnings(
  memberIds: readonly string[],
  profileMap: Map<string, { ingame_name: string; sect_code: SectCode }>
): string[] {
  const bySect = new Map<SectCode, string[]>();
  for (const id of memberIds) {
    const prof = profileMap.get(id);
    if (!prof || !isDpsSectCode(prof.sect_code)) continue;
    const arr = bySect.get(prof.sect_code) ?? [];
    arr.push(prof.ingame_name);
    bySect.set(prof.sect_code, arr);
  }

  const warnings: string[] = [];
  for (const [sect, names] of bySect.entries()) {
    if (names.length >= 2) {
      warnings.push(
        `Trùng phái DPS ${SECTS[sect].name} (${names.join(", ")}) — Auto-Solver sẽ tự tách sang team khác.`
      );
    }
  }
  return warnings;
}

export async function GET(req: NextRequest) {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const guildId = req.nextUrl.searchParams.get("guildId")?.trim();
  if (!guildId) {
    return NextResponse.json({ error: "Thiếu guildId." }, { status: 400 });
  }

  const access = await verifyLeaderAccessForGuild(guildId, session.discordId);
  if (!access.ok) {
    return NextResponse.json(
      { error: access.message, code: access.code },
      { status: access.status }
    );
  }

  const supabase = getSupabaseAdmin();
  const { data: groups, error } = await supabase
    .from("static_groups")
    .select("id, guild_id, group_name, preferred_role, is_active, created_at")
    .eq("guild_id", guildId)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: "Không thể tải danh sách nhóm cố định." },
      { status: 500 }
    );
  }

  const groupIds = (groups ?? []).map((g) => g.id as string);
  const membersByGroup = new Map<string, string[]>();
  if (groupIds.length > 0) {
    const { data: memberRows } = await supabase
      .from("static_group_members")
      .select("group_id, discord_id")
      .in("group_id", groupIds);

    for (const row of (memberRows ?? []) as Array<{ group_id: string; discord_id: string }>) {
      const arr = membersByGroup.get(row.group_id) ?? [];
      arr.push(row.discord_id);
      membersByGroup.set(row.group_id, arr);
    }
  }

  return NextResponse.json({
    staticGroups: (groups ?? []).map((g) => ({
      ...g,
      member_discord_ids: membersByGroup.get(g.id as string) ?? [],
    })),
  });
}

export async function POST(req: NextRequest) {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Body JSON không hợp lệ." }, { status: 400 });
  }

  const guildId = typeof body.guildId === "string" ? body.guildId.trim() : "";
  const groupName =
    typeof body.groupName === "string" ? body.groupName.trim().slice(0, 60) : "";
  const preferredRole =
    typeof body.preferredRole === "string" && body.preferredRole.trim().length > 0
      ? body.preferredRole.trim().slice(0, 40)
      : null;

  const rawMembers = Array.isArray(body.memberDiscordIds)
    ? body.memberDiscordIds
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .map((x) => x.trim())
    : [];
  const memberDiscordIds = Array.from(new Set(rawMembers));

  if (!guildId || !groupName) {
    return NextResponse.json(
      { error: "Thiếu guildId hoặc tên nhóm cố định." },
      { status: 400 }
    );
  }

  if (memberDiscordIds.length < 2 || memberDiscordIds.length > 6) {
    return NextResponse.json(
      { error: "Nhóm cố định phải có từ 2 đến 6 thành viên." },
      { status: 400 }
    );
  }

  const access = await verifyLeaderAccessForGuild(guildId, session.discordId);
  if (!access.ok) {
    return NextResponse.json(
      { error: access.message, code: access.code },
      { status: access.status }
    );
  }

  const supabase = getSupabaseAdmin();
  const { data: created, error: insErr } = await supabase
    .from("static_groups")
    .insert({
      guild_id: guildId,
      group_name: groupName,
      preferred_role: preferredRole,
      is_active: true,
    })
    .select("id, guild_id, group_name, preferred_role, is_active, created_at")
    .single();

  if (insErr || !created) {
    return NextResponse.json({ error: "Không thể tạo nhóm cố định." }, { status: 500 });
  }

  const groupId = created.id as string;
  const { error: memErr } = await supabase.from("static_group_members").insert(
    memberDiscordIds.map((discordId) => ({
      group_id: groupId,
      discord_id: discordId,
    }))
  );

  if (memErr) {
    await supabase.from("static_groups").delete().eq("id", groupId);
    return NextResponse.json(
      { error: "Không thể lưu danh sách thành viên nhóm cố định." },
      { status: 500 }
    );
  }

  const { data: profiles } = await supabase
    .from("member_profiles")
    .select("discord_id, ingame_name, sect_code")
    .eq("guild_id", guildId)
    .in("discord_id", memberDiscordIds);

  const profileMap = new Map<string, { ingame_name: string; sect_code: SectCode }>();
  for (const p of (profiles ?? []) as Array<{
    discord_id: string;
    ingame_name: string;
    sect_code: SectCode;
  }>) {
    profileMap.set(p.discord_id, p);
  }

  const duplicateDpsWarnings = computeDuplicateDpsWarnings(memberDiscordIds, profileMap);

  return NextResponse.json(
    {
      staticGroup: {
        ...created,
        member_discord_ids: memberDiscordIds,
      },
      duplicateDpsWarnings,
    },
    { status: 201 }
  );
}
