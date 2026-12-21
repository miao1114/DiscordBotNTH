import { NextRequest, NextResponse } from "next/server";
import { verifyLeaderAccessForGuild } from "@/lib/discordAuth";
import { saveFormationDraft } from "@/lib/formationPersist";
import { getSessionFromCookies } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ eventId: string }> }
) {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const { eventId } = await context.params;
  const supabase = getSupabaseAdmin();
  const { data: event } = await supabase
    .from("events")
    .select("id, guild_id")
    .eq("id", eventId)
    .maybeSingle();

  if (!event) {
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

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Dữ liệu gửi lên không đúng định dạng JSON." }, { status: 400 });
  }

  const result = await saveFormationDraft({
    eventId,
    guildId: access.guild.guild_id,
    layoutConfig: body.layoutConfig,
    slots: body.slots,
    globalNotes: typeof body.globalNotes === "string" ? body.globalNotes : null,
    updatedByDiscordId: session.discordId,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    ok: true,
    formationId: result.formationId,
    savedSlotCount: result.savedSlotCount,
    updatedAt: result.updatedAt,
  });
}
