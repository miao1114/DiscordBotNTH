import { NextRequest, NextResponse } from "next/server";
import { REQUIRED_TEAM_COUNT, parseLayoutConfig } from "@shared/divisionConfig";
import { verifyLeaderAccessForGuild } from "@/lib/discordAuth";
import { getSessionFromCookies } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

const ALLOWED_EVENT_TYPES = new Set(["BANG_CHIEN", "SCRIM", "ALL"]);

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
  const { data, error } = await supabase
    .from("formation_templates")
    .select("id, guild_id, name, event_type, layout_config, is_default, updated_at")
    .eq("guild_id", guildId)
    .order("is_default", { ascending: false })
    .order("updated_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: "Không thể tải danh sách Chiến thuật mẫu." },
      { status: 500 }
    );
  }

  return NextResponse.json({ templates: data ?? [] });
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
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  const eventType =
    typeof body.eventType === "string" && ALLOWED_EVENT_TYPES.has(body.eventType)
      ? body.eventType
      : "ALL";
  const isDefault = Boolean(body.isDefault);
  const layoutConfig = parseLayoutConfig(body.layoutConfig);

  if (!guildId || !name || !layoutConfig) {
    return NextResponse.json(
      { error: "Thiếu guildId, tên mẫu chiến thuật hoặc cấu trúc đoàn không hợp lệ." },
      { status: 400 }
    );
  }

  const totalTeams = layoutConfig.reduce((sum, d) => sum + d.teams.length, 0);
  if (isDefault && totalTeams !== REQUIRED_TEAM_COUNT) {
    return NextResponse.json(
      {
        error: `Mẫu mặc định bắt buộc phải đủ ${REQUIRED_TEAM_COUNT} team (60 người) — hiện có ${totalTeams}/10 team.`,
      },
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
  if (isDefault) {
    await supabase
      .from("formation_templates")
      .update({ is_default: false })
      .eq("guild_id", guildId)
      .eq("event_type", eventType)
      .eq("is_default", true);
  }

  const { data, error } = await supabase
    .from("formation_templates")
    .insert({
      guild_id: guildId,
      name,
      event_type: eventType,
      layout_config: layoutConfig,
      is_default: isDefault,
      created_by_discord_id: session.discordId,
    })
    .select("id, guild_id, name, event_type, layout_config, is_default, updated_at")
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: "Không thể lưu Chiến thuật mẫu mới." },
      { status: 500 }
    );
  }

  return NextResponse.json({ template: data }, { status: 201 });
}
