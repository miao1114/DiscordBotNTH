import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireEventLeader } from "@/lib/eventAccess";

const ROOM_HOURS = 12;

export async function POST(req: NextRequest, context: { params: Promise<{ eventId: string }> }) {
  const access = await requireEventLeader((await context.params).eventId);
  if (!access.ok) return access.response;

  // Mỗi lần mở là token mới, link cũ hết tác dụng
  const open = (await req.json().catch(() => null))?.action === "open";
  const roomToken = open ? randomBytes(24).toString("base64url") : null;
  const { error } = await access.supabase.from("tactical_maps").upsert({
    event_id: access.event.id,
    guild_id: access.event.guild_id,
    room_token: roomToken,
    room_enabled: open,
    room_expires_at: open ? new Date(Date.now() + ROOM_HOURS * 3600_000).toISOString() : null,
  });
  if (error) return NextResponse.json({ error: "Không cập nhật được phòng xem." }, { status: 500 });
  return NextResponse.json({ roomToken });
}
