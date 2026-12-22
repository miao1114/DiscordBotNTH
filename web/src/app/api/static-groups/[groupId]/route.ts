import { NextRequest, NextResponse } from "next/server";
import { SECTS, SectCode } from "@shared/constants";
import { isDpsSectCode } from "@shared/divisionConfig";
import { verifyLeaderAccessForGuild } from "@/lib/discordAuth";
import { getSessionFromCookies } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ groupId: string }> }
) {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const { groupId } = await context.params;
  const supabase = getSupabaseAdmin();
  const { data: existing, error: fetchErr } = await supabase
    .from("static_groups")
    .select("id, guild_id")
    .eq("id", groupId)
    .maybeSingle();

  if (fetchErr || !existing) {
    return NextResponse.json({ error: "Không tìm thấy nhóm cố định." }, { status: 404 });
  }

  const guildId = existing.guild_id as string;
  const access = await verifyLeaderAccessForGuild(guildId, session.discordId);
  if (!access.ok) {
    return NextResponse.json(
      { error: access.message, code: access.code },
      { status: access.status }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Body JSON không hợp lệ." }, { status: 400 });
  }

  const updatePayload: Record<string, unknown> = {};
  if (typeof body.groupName === "string" && body.groupName.trim().length > 0) {
    updatePayload.group_name = body.groupName.trim().slice(0, 60);
  }
  if (body.preferredRole === null) {
    updatePayload.preferred_role = null;
  } else if (typeof body.preferredRole === "string") {
    updatePayload.preferred_role = body.preferredRole.trim().slice(0, 40) || null;
  }
  if (typeof body.isActive === "boolean") {
    updatePayload.is_active = body.isActive;
  }

  let memberDiscordIds: string[] | null = null;
  if (Array.isArray(body.memberDiscordIds)) {
    memberDiscordIds = Array.from(
      new Set(
        body.memberDiscordIds
          .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
          .map((x) => x.trim())
      )
    );
    if (memberDiscordIds.length < 2 || memberDiscordIds.length > 6) {
      return NextResponse.json(
        { error: "Nhóm cố định phải có từ 2 đến 6 thành viên." },
        { status: 400 }
      );
    }
  }

  if (Object.keys(updatePayload).length > 0) {
    const { error: updErr } = await supabase
      .from("static_groups")
      .update(updatePayload)
      .eq("id", groupId);
    if (updErr) {
      return NextResponse.json({ error: "Không thể cập nhật nhóm cố định." }, { status: 500 });
    }
  }

  if (memberDiscordIds) {
    await supabase.from("static_group_members").delete().eq("group_id", groupId);
    const { error: insErr } = await supabase.from("static_group_members").insert(
      memberDiscordIds.map((discordId) => ({
        group_id: groupId,
        discord_id: discordId,
      }))
    );
    if (insErr) {
      return NextResponse.json(
        { error: "Không thể cập nhật thành viên nhóm cố định." },
        { status: 500 }
      );
    }
  }

  const [{ data: updated }, { data: memRows }] = await Promise.all([
    supabase
      .from("static_groups")
      .select("id, guild_id, group_name, preferred_role, is_active, created_at")
      .eq("id", groupId)
      .single(),
    supabase
      .from("static_group_members")
      .select("discord_id")
      .eq("group_id", groupId),
  ]);

  const finalMembers = (memRows ?? []).map((m) => m.discord_id as string);
  const { data: profiles } = await supabase
    .from("member_profiles")
    .select("discord_id, ingame_name, sect_code")
    .eq("guild_id", guildId)
    .in("discord_id", finalMembers);

  const bySect = new Map<SectCode, string[]>();
  for (const p of (profiles ?? []) as Array<{
    discord_id: string;
    ingame_name: string;
    sect_code: SectCode;
  }>) {
    if (!isDpsSectCode(p.sect_code)) continue;
    const arr = bySect.get(p.sect_code) ?? [];
    arr.push(p.ingame_name);
    bySect.set(p.sect_code, arr);
  }
  const duplicateDpsWarnings: string[] = [];
  for (const [sect, names] of bySect.entries()) {
    if (names.length >= 2) {
      duplicateDpsWarnings.push(
        `Trùng phái DPS ${SECTS[sect].name} (${names.join(", ")}) — Auto-Solver sẽ tự tách sang team khác.`
      );
    }
  }

  return NextResponse.json({
    staticGroup: {
      ...updated,
      member_discord_ids: finalMembers,
    },
    duplicateDpsWarnings,
  });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ groupId: string }> }
) {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const { groupId } = await context.params;
  const supabase = getSupabaseAdmin();
  const { data: existing } = await supabase
    .from("static_groups")
    .select("id, guild_id")
    .eq("id", groupId)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy nhóm cố định." }, { status: 404 });
  }

  const access = await verifyLeaderAccessForGuild(
    existing.guild_id as string,
    session.discordId
  );
  if (!access.ok) {
    return NextResponse.json(
      { error: access.message, code: access.code },
      { status: access.status }
    );
  }

  const { error: delErr } = await supabase
    .from("static_groups")
    .delete()
    .eq("id", groupId);

  if (delErr) {
    return NextResponse.json({ error: "Không thể xóa nhóm cố định." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
