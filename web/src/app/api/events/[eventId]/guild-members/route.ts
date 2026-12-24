import { NextRequest, NextResponse } from "next/server";
import { SectCode, isManualTextDiscordId } from "@shared/constants";
import { getDiscordBotToken, verifyLeaderAccessForGuild } from "@/lib/discordAuth";
import { getSessionFromCookies } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

const DISCORD_API_BASE = "https://discord.com/api/v10";
const MAX_MEMBER_PAGES = 3;

interface DiscordGuildMemberApi {
  user?: {
    id: string;
    username: string;
    global_name?: string | null;
    avatar?: string | null;
    bot?: boolean;
  };
  nick?: string | null;
  avatar?: string | null;
  roles?: string[];
}

export interface GuildMemberCandidateDto {
  discordId: string;
  username: string;
  globalName: string | null;
  nick: string | null;
  displayName: string;
  avatarUrl: string | null;
  ingameName: string | null;
  sectCode: SectCode | null;
  hasProfile: boolean;
  wasDeclined: boolean;
}

function buildDiscordAvatarUrl(
  guildId: string,
  member: DiscordGuildMemberApi
): string | null {
  const userId = member.user?.id;
  if (!userId) return null;
  if (member.avatar) {
    return `https://cdn.discordapp.com/guilds/${guildId}/users/${userId}/avatars/${member.avatar}.png?size=64`;
  }
  if (member.user?.avatar) {
    return `https://cdn.discordapp.com/avatars/${userId}/${member.user.avatar}.png?size=64`;
  }
  return null;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ eventId: string }> }
) {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const mode = req.nextUrl.searchParams.get("mode");
  const isUnregisteredMode = mode === "unregistered";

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

  const guildId = event.guild_id as string;
  const access = await verifyLeaderAccessForGuild(guildId, session.discordId);
  if (!access.ok) {
    return NextResponse.json(
      { error: access.message, code: access.code },
      { status: access.status }
    );
  }

  const [signupsRes, profilesRes] = await Promise.all([
    supabase
      .from("event_signups")
      .select("discord_id, status")
      .eq("event_id", eventId)
      .eq("guild_id", guildId),
    supabase
      .from("member_profiles")
      .select("discord_id, ingame_name, sect_code")
      .eq("guild_id", guildId),
  ]);

  const joinedIds = new Set<string>();
  const declinedIds = new Set<string>();
  const allSignedUpIds = new Set<string>();
  for (const row of (signupsRes.data ?? []) as Array<{
    discord_id: string;
    status: string;
  }>) {
    allSignedUpIds.add(row.discord_id);
    if (row.status === "JOIN") {
      joinedIds.add(row.discord_id);
    } else if (row.status === "DECLINE") {
      declinedIds.add(row.discord_id);
    }
  }

  const profiles = (profilesRes.data ?? []) as Array<{
    discord_id: string;
    ingame_name: string;
    sect_code: SectCode;
  }>;
  const profileById = new Map<
    string,
    { discord_id: string; ingame_name: string; sect_code: SectCode }
  >();
  for (const p of profiles) {
    profileById.set(p.discord_id, p);
  }

  const bcRoleId = access.guild.bc_role_id;
  const botToken = getDiscordBotToken();

  const buildFallbackFromProfiles = (warning: string) => {
    const fallbackMembers: GuildMemberCandidateDto[] = profiles
      .filter((p) => {
        if (isManualTextDiscordId(p.discord_id)) return false;
        return isUnregisteredMode
          ? !allSignedUpIds.has(p.discord_id)
          : !joinedIds.has(p.discord_id);
      })
      .map((p) => ({
        discordId: p.discord_id,
        username: p.ingame_name,
        globalName: null,
        nick: null,
        displayName: p.ingame_name,
        avatarUrl: null,
        ingameName: p.ingame_name,
        sectCode: p.sect_code,
        hasProfile: true,
        wasDeclined: declinedIds.has(p.discord_id),
      }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName, "vi"));

    return NextResponse.json({
      members: fallbackMembers,
      hasBcRole: Boolean(bcRoleId),
      fallbackUsed: true,
      warning,
    });
  };

  if (!bcRoleId) {
    return buildFallbackFromProfiles(
      "Server chưa cấu hình Role Bang Chúng (`role_bang_chien`). Đang hiển thị tạm từ danh sách hồ sơ (`/hoso`). Hãy chạy `/setup-bang role_bang_chien:...` trên Discord để lọc chuẩn."
    );
  }

  if (!botToken) {
    return buildFallbackFromProfiles(
      "Thiếu DISCORD_TOKEN ở server Web nên đang hiển thị tạm từ danh sách hồ sơ (`/hoso`)."
    );
  }

  const discordMembers: DiscordGuildMemberApi[] = [];
  let after: string | null = null;
  let fetchFailedStatus: number | null = null;

  try {
    for (let page = 0; page < MAX_MEMBER_PAGES; page += 1) {
      const qs = after ? `limit=1000&after=${encodeURIComponent(after)}` : "limit=1000";
      const res = await fetch(`${DISCORD_API_BASE}/guilds/${guildId}/members?${qs}`, {
        headers: { Authorization: `Bot ${botToken}` },
        cache: "no-store",
      });

      if (!res.ok) {
        fetchFailedStatus = res.status;
        break;
      }

      const batch = (await res.json()) as DiscordGuildMemberApi[];
      if (!Array.isArray(batch) || batch.length === 0) break;
      discordMembers.push(...batch);

      if (batch.length < 1000) break;
      const lastId = batch[batch.length - 1]?.user?.id;
      if (!lastId) break;
      after = lastId;
    }
  } catch (err) {
    console.error("[GuildMembers] Lỗi gọi Discord API:", err);
    return buildFallbackFromProfiles(
      "Không thể kết nối Discord API để tải danh sách thành viên. Đang hiển thị tạm từ hồ sơ `/hoso`."
    );
  }

  if (fetchFailedStatus !== null) {
    const hint =
      fetchFailedStatus === 403
        ? " (kiểm tra đã bật **Server Members Intent** trên Discord Developer Portal chưa)"
        : "";
    return buildFallbackFromProfiles(
      `Discord API trả về HTTP ${fetchFailedStatus}${hint}. Đang hiển thị tạm từ hồ sơ \`/hoso\`.`
    );
  }

  const members: GuildMemberCandidateDto[] = [];
  const seenIds = new Set<string>();

  for (const m of discordMembers) {
    const user = m.user;
    if (!user || user.bot) continue;
    if (seenIds.has(user.id)) continue;
    if (!Array.isArray(m.roles) || !m.roles.includes(bcRoleId)) continue;
    if (isUnregisteredMode) {
      if (allSignedUpIds.has(user.id)) continue;
    } else if (joinedIds.has(user.id)) {
      continue;
    }

    seenIds.add(user.id);
    const profile = profileById.get(user.id);
    const displayName =
      m.nick?.trim() || user.global_name?.trim() || user.username;

    members.push({
      discordId: user.id,
      username: user.username,
      globalName: user.global_name ?? null,
      nick: m.nick ?? null,
      displayName,
      avatarUrl: buildDiscordAvatarUrl(guildId, m),
      ingameName: profile?.ingame_name ?? null,
      sectCode: profile?.sect_code ?? null,
      hasProfile: Boolean(profile),
      wasDeclined: declinedIds.has(user.id),
    });
  }

  members.sort((a, b) => {
    if (a.hasProfile !== b.hasProfile) return a.hasProfile ? -1 : 1;
    const labelA = a.ingameName ?? a.displayName;
    const labelB = b.ingameName ?? b.displayName;
    return labelA.localeCompare(labelB, "vi");
  });

  return NextResponse.json({
    members,
    hasBcRole: true,
    fallbackUsed: false,
    warning: null,
  });
}
