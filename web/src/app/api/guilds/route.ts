import { NextResponse } from "next/server";
import { listAccessibleGuildsForUser } from "@/lib/discordAuth";
import { getSessionFromCookies } from "@/lib/session";

export async function GET() {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const result = await listAccessibleGuildsForUser(session.discordId);
  if (result.configError) {
    return NextResponse.json(
      { error: result.configError, code: "MISSING_DISCORD_TOKEN", guilds: [] },
      { status: 500 }
    );
  }

  return NextResponse.json({ guilds: result.guilds });
}
