import { supabase } from "../config/supabase";

const cache = new Map<string, { allowed: boolean; expiresAt: number }>();
const CACHE_TTL_MS = 120_000; // 2 phút
const inflightRefresh = new Set<string>();

async function refreshGuildWhitelist(guildId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("guilds")
    .select("is_whitelisted")
    .eq("guild_id", guildId)
    .maybeSingle();

  if (error) {
    console.error("[Whitelist] Lỗi truy vấn Supabase:", error.message);
    return cache.get(guildId)?.allowed ?? false;
  }

  const allowed = Boolean(data?.is_whitelisted);
  cache.set(guildId, { allowed, expiresAt: Date.now() + CACHE_TTL_MS });
  return allowed;
}

/**
 * Nạp sẵn whitelist toàn bộ guilds khi Bot khởi động để mọi tương tác đầu tiên đạt 0ms.
 */
export async function preloadWhitelistCache(): Promise<void> {
  const { data, error } = await supabase
    .from("guilds")
    .select("guild_id, is_whitelisted");

  if (error || !data) {
    console.error("[Whitelist] Lỗi preload cache:", error?.message);
    return;
  }

  const expiresAt = Date.now() + CACHE_TTL_MS;
  for (const row of data) {
    cache.set(row.guild_id as string, {
      allowed: Boolean(row.is_whitelisted),
      expiresAt,
    });
  }
  console.log(`[Whitelist] Đã nạp sẵn ${data.length} server vào cache.`);
}

export async function isGuildWhitelisted(guildId: string | null): Promise<boolean> {
  if (!guildId) return false;

  const now = Date.now();
  const cached = cache.get(guildId);

  if (cached) {
    // Stale-while-revalidate: trả ngay từ cache, nếu hết hạn thì tự refresh ngầm
    if (cached.expiresAt <= now && !inflightRefresh.has(guildId)) {
      inflightRefresh.add(guildId);
      void refreshGuildWhitelist(guildId).finally(() => {
        inflightRefresh.delete(guildId);
      });
    }
    return cached.allowed;
  }

  return refreshGuildWhitelist(guildId);
}
