import { NextResponse } from "next/server";
import { verifyLeaderAccessForGuild } from "@/lib/discordAuth";
import { getSessionFromCookies } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

/** Đăng nhập + quyền Leader trên đúng guild của sự kiện. */
export async function requireEventLeader(eventId: string) {
  const fail = (error: string, status: number) =>
    ({ ok: false, response: NextResponse.json({ error }, { status }) }) as const;

  const session = await getSessionFromCookies();
  if (!session) return fail("Chưa đăng nhập.", 401);

  const supabase = getSupabaseAdmin();
  const { data: event } = await supabase
    .from("events")
    .select("id, guild_id, title, status")
    .eq("id", eventId)
    .maybeSingle();
  if (!event) return fail("Không tìm thấy sự kiện.", 404);

  const access = await verifyLeaderAccessForGuild(event.guild_id as string, session.discordId);
  if (!access.ok) return fail(access.message, access.status);

  return {
    ok: true,
    supabase,
    discordId: session.discordId,
    event: event as { id: string; guild_id: string; title: string; status: string },
  } as const;
}
