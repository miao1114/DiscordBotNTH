import { NextRequest, NextResponse } from "next/server";
import { REQUIRED_TEAM_COUNT, parseLayoutConfig } from "@shared/divisionConfig";
import { verifyLeaderAccessForGuild } from "@/lib/discordAuth";
import { getSessionFromCookies } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

const ALLOWED_EVENT_TYPES = new Set(["BANG_CHIEN", "SCRIM", "ALL"]);

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ templateId: string }> }
) {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const { templateId } = await context.params;
  const supabase = getSupabaseAdmin();
  const { data: existing, error: fetchErr } = await supabase
    .from("formation_templates")
    .select("id, guild_id, event_type")
    .eq("id", templateId)
    .maybeSingle();

  if (fetchErr || !existing) {
    return NextResponse.json({ error: "Không tìm thấy mẫu chiến thuật." }, { status: 404 });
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

  const layoutConfig = parseLayoutConfig(body.layoutConfig);
  if (!layoutConfig) {
    return NextResponse.json({ error: "Cấu trúc đoàn không hợp lệ." }, { status: 400 });
  }

  const updatePayload: Record<string, unknown> = {
    layout_config: layoutConfig,
    updated_at: new Date().toISOString(),
  };

  const effectiveEventType =
    typeof body.eventType === "string" && ALLOWED_EVENT_TYPES.has(body.eventType)
      ? body.eventType
      : (existing.event_type as string);

  if (typeof body.name === "string" && body.name.trim().length > 0) {
    updatePayload.name = body.name.trim().slice(0, 80);
  }
  if (typeof body.eventType === "string" && ALLOWED_EVENT_TYPES.has(body.eventType)) {
    updatePayload.event_type = body.eventType;
  }
  if (typeof body.isDefault === "boolean") {
    const totalTeams = layoutConfig.reduce((sum, d) => sum + d.teams.length, 0);
    if (body.isDefault && totalTeams !== REQUIRED_TEAM_COUNT) {
      return NextResponse.json(
        {
          error: `Mẫu mặc định bắt buộc phải đủ ${REQUIRED_TEAM_COUNT} team (60 người) — hiện có ${totalTeams}/10 team.`,
        },
        { status: 400 }
      );
    }
    updatePayload.is_default = body.isDefault;
    if (body.isDefault) {
      await supabase
        .from("formation_templates")
        .update({ is_default: false })
        .eq("guild_id", guildId)
        .eq("event_type", effectiveEventType)
        .neq("id", templateId);
    }
  }

  const { data: updated, error: updErr } = await supabase
    .from("formation_templates")
    .update(updatePayload)
    .eq("id", templateId)
    .select("id, guild_id, name, event_type, layout_config, is_default, updated_at")
    .single();

  if (updErr || !updated) {
    return NextResponse.json(
      { error: "Không thể cập nhật mẫu chiến thuật." },
      { status: 500 }
    );
  }

  return NextResponse.json({ template: updated });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ templateId: string }> }
) {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const { templateId } = await context.params;
  const supabase = getSupabaseAdmin();
  const { data: existing } = await supabase
    .from("formation_templates")
    .select("id, guild_id")
    .eq("id", templateId)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy mẫu chiến thuật." }, { status: 404 });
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
    .from("formation_templates")
    .delete()
    .eq("id", templateId);

  if (delErr) {
    return NextResponse.json(
      { error: "Không thể xóa mẫu chiến thuật." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
