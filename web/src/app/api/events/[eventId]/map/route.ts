import { NextRequest, NextResponse } from "next/server";
import { requireEventLeader } from "@/lib/eventAccess";
import { parseMapEvent, parseTokens } from "@/lib/tacticalMap";
import { broadcastMapEvent } from "@/lib/tacticalMapServer";

type Context = { params: Promise<{ eventId: string }> };

/** Lưu vị trí quân cờ của trận. */
export async function PUT(req: NextRequest, context: Context) {
  const access = await requireEventLeader((await context.params).eventId);
  if (!access.ok) return access.response;

  const body = await req.json().catch(() => null);
  const tokens = parseTokens(body?.tokens);
  if (!tokens || (body.viewMode !== "DIVISION" && body.viewMode !== "TEAM")) {
    return NextResponse.json({ error: "Dữ liệu vị trí không hợp lệ." }, { status: 400 });
  }

  const { error } = await access.supabase.from("tactical_maps").upsert({
    event_id: access.event.id,
    guild_id: access.event.guild_id,
    view_mode: body.viewMode,
    tokens_json: tokens,
    updated_at: new Date().toISOString(),
  });
  if (error) return NextResponse.json({ error: "Không lưu được vị trí." }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** Phát một thao tác của Leader tới phòng xem đang mở. */
export async function POST(req: NextRequest, context: Context) {
  const access = await requireEventLeader((await context.params).eventId);
  if (!access.ok) return access.response;

  const event = parseMapEvent(await req.json().catch(() => null));
  if (!event) return NextResponse.json({ error: "Sự kiện không hợp lệ." }, { status: 400 });

  const { data: room } = await access.supabase
    .from("tactical_maps")
    .select("room_token, room_enabled, room_expires_at")
    .eq("event_id", access.event.id)
    .maybeSingle();
  if (!room?.room_enabled || !room.room_token || Date.parse(room.room_expires_at) <= Date.now()) {
    return NextResponse.json({ error: "Phòng xem đã đóng hoặc hết hạn." }, { status: 409 });
  }

  try {
    await broadcastMapEvent(room.room_token, event);
  } catch (err) {
    console.error("[MapBroadcast]", err);
    return NextResponse.json({ error: "Không phát được tới người xem." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
