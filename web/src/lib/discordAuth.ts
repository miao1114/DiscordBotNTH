import { getSupabaseAdmin } from "./supabaseAdmin";

const DISCORD_API_BASE = "https://discord.com/api/v10";
const CACHE_TTL_MS = 60_000;

const PERMISSION_ADMINISTRATOR = 0x8n;
const PERMISSION_MANAGE_GUILD = 0x20n;

interface DiscordGuildMeta {
  id: string;
  name: string;
  ownerId: string;
  rolePermissions: Map<string, bigint>;
  expiresAt: number;
}

interface MemberCheckCacheEntry {
  allowed: boolean;
  reason?: string;
  isLeaderRole: boolean;
  expiresAt: number;
}

const guildMetaCache = new Map<string, DiscordGuildMeta>();
const memberCheckCache = new Map<string, MemberCheckCacheEntry>();

export interface GuildDbRecord {
  guild_id: string;
  guild_name: string;
  is_whitelisted: boolean;
  guest_channel_id: string | null;
  announce_channel_id: string | null;
  bc_role_id: string | null;
  leader_role_id: string | null;
}

export type LeaderVerifyResult =
  | {
      ok: true;
      guild: GuildDbRecord;
    }
  | {
      ok: false;
      status: number;
      code:
        | "MISSING_DISCORD_TOKEN"
        | "GUILD_NOT_WHITELISTED"
        | "NOT_A_MEMBER"
        | "NO_LEADER_PERMISSION"
        | "DISCORD_API_ERROR";
      message: string;
    };

export function getDiscordBotToken(): string | null {
  const token = process.env.DISCORD_TOKEN?.trim();
  return token && token.length > 0 ? token : null;
}

async function fetchDiscordGuildMeta(
  guildId: string,
  botToken: string
): Promise<{ ok: true; meta: DiscordGuildMeta } | { ok: false; status: number; message: string }> {
  const cached = guildMetaCache.get(guildId);
  if (cached && cached.expiresAt > Date.now()) {
    return { ok: true, meta: cached };
  }

  const res = await fetch(`${DISCORD_API_BASE}/guilds/${guildId}`, {
    headers: { Authorization: `Bot ${botToken}` },
    cache: "no-store",
  });

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      message: `Không thể đọc thông tin server Discord (HTTP ${res.status}).`,
    };
  }

  const data = (await res.json()) as {
    id: string;
    name: string;
    owner_id: string;
    roles?: Array<{ id: string; permissions: string }>;
  };

  const rolePermissions = new Map<string, bigint>();
  for (const role of data.roles ?? []) {
    try {
      rolePermissions.set(role.id, BigInt(role.permissions));
    } catch {
      rolePermissions.set(role.id, 0n);
    }
  }

  const meta: DiscordGuildMeta = {
    id: data.id,
    name: data.name,
    ownerId: data.owner_id,
    rolePermissions,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };

  guildMetaCache.set(guildId, meta);
  return { ok: true, meta };
}

export async function verifyLeaderAccessForGuild(
  guildId: string,
  discordUserId: string
): Promise<LeaderVerifyResult> {
  const botToken = getDiscordBotToken();
  if (!botToken) {
    return {
      ok: false,
      status: 500,
      code: "MISSING_DISCORD_TOKEN",
      message:
        "Thiếu biến môi trường DISCORD_TOKEN ở server Web (web/.env.local) để kiểm tra quyền Leader và gửi ảnh về Discord.",
    };
  }

  const supabase = getSupabaseAdmin();
  const { data: guildRow, error: guildErr } = await supabase
    .from("guilds")
    .select("guild_id, guild_name, is_whitelisted, guest_channel_id, announce_channel_id, bc_role_id, leader_role_id")
    .eq("guild_id", guildId)
    .maybeSingle();

  if (guildErr || !guildRow || !guildRow.is_whitelisted) {
    return {
      ok: false,
      status: 403,
      code: "GUILD_NOT_WHITELISTED",
      message: "Server này chưa được cấp quyền (whitelist) trong hệ thống.",
    };
  }

  const guild = guildRow as GuildDbRecord;
  const cacheKey = `${guildId}:${discordUserId}:${guild.leader_role_id ?? ""}`;
  const cachedMember = memberCheckCache.get(cacheKey);
  if (cachedMember && cachedMember.expiresAt > Date.now()) {
    if (cachedMember.allowed) {
      return { ok: true, guild };
    }
    return {
      ok: false,
      status: 403,
      code: "NO_LEADER_PERMISSION",
      message:
        cachedMember.reason ??
        "Bạn chưa có quyền Leader trên server này. Hãy nhờ quản trị viên chạy `/setup-bang role_leader:...`.",
    };
  }

  const metaRes = await fetchDiscordGuildMeta(guildId, botToken);
  if (!metaRes.ok) {
    return {
      ok: false,
      status: 502,
      code: "DISCORD_API_ERROR",
      message: metaRes.message,
    };
  }

  if (metaRes.meta.ownerId === discordUserId) {
    memberCheckCache.set(cacheKey, {
      allowed: true,
      isLeaderRole: true,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
    return { ok: true, guild };
  }

  const memberRes = await fetch(
    `${DISCORD_API_BASE}/guilds/${guildId}/members/${discordUserId}`,
    {
      headers: { Authorization: `Bot ${botToken}` },
      cache: "no-store",
    }
  );

  if (memberRes.status === 404) {
    return {
      ok: false,
      status: 403,
      code: "NOT_A_MEMBER",
      message: "Tài khoản Discord của bạn không nằm trong server này.",
    };
  }

  if (!memberRes.ok) {
    return {
      ok: false,
      status: 502,
      code: "DISCORD_API_ERROR",
      message: `Không thể kiểm tra thành viên Discord (HTTP ${memberRes.status}).`,
    };
  }

  const member = (await memberRes.json()) as { roles?: string[] };
  const memberRoles = member.roles ?? [];

  const hasLeaderRole =
    Boolean(guild.leader_role_id) && memberRoles.includes(guild.leader_role_id!);

  let hasAdminOrManageGuild = false;
  // Tính quyền từ @everyone role (id === guildId) + các role thành viên đang giữ
  const rolesToCheck = [guildId, ...memberRoles];
  for (const roleId of rolesToCheck) {
    const perms = metaRes.meta.rolePermissions.get(roleId) ?? 0n;
    if (
      (perms & PERMISSION_ADMINISTRATOR) === PERMISSION_ADMINISTRATOR ||
      (perms & PERMISSION_MANAGE_GUILD) === PERMISSION_MANAGE_GUILD
    ) {
      hasAdminOrManageGuild = true;
      break;
    }
  }

  if (hasLeaderRole || hasAdminOrManageGuild) {
    memberCheckCache.set(cacheKey, {
      allowed: true,
      isLeaderRole: hasLeaderRole,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
    return { ok: true, guild };
  }

  const denyMessage =
    "Bạn không có quyền Leader trên server này. Cần có Role Leader (cấu hình qua `/setup-bang role_leader:...`) hoặc quyền Quản lý Server / Administrator.";

  memberCheckCache.set(cacheKey, {
    allowed: false,
    reason: denyMessage,
    isLeaderRole: false,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return {
    ok: false,
    status: 403,
    code: "NO_LEADER_PERMISSION",
    message: denyMessage,
  };
}

export interface AccessibleGuildInfo {
  guild_id: string;
  guild_name: string;
  hasAnnounceChannel: boolean;
  hasBcRole: boolean;
  hasLeaderRole: boolean;
}

export async function listAccessibleGuildsForUser(discordUserId: string): Promise<{
  guilds: AccessibleGuildInfo[];
  configError?: string;
}> {
  if (!getDiscordBotToken()) {
    return {
      guilds: [],
      configError:
        "Thiếu biến môi trường DISCORD_TOKEN ở server Web (web/.env.local). Vui lòng cấu hình để xác thực quyền Leader.",
    };
  }

  const supabase = getSupabaseAdmin();
  const { data: whitelistedGuilds, error } = await supabase
    .from("guilds")
    .select("guild_id, guild_name, is_whitelisted, announce_channel_id, bc_role_id, leader_role_id")
    .eq("is_whitelisted", true)
    .order("guild_name", { ascending: true });

  if (error || !whitelistedGuilds) {
    return { guilds: [] };
  }

  const checks = await Promise.all(
    whitelistedGuilds.map(async (g) => {
      const res = await verifyLeaderAccessForGuild(g.guild_id as string, discordUserId);
      if (!res.ok) return null;
      return {
        guild_id: res.guild.guild_id,
        guild_name: res.guild.guild_name,
        hasAnnounceChannel: Boolean(res.guild.announce_channel_id),
        hasBcRole: Boolean(res.guild.bc_role_id),
        hasLeaderRole: Boolean(res.guild.leader_role_id),
      } satisfies AccessibleGuildInfo;
    })
  );

  return {
    guilds: checks.filter((item): item is AccessibleGuildInfo => item !== null),
  };
}
