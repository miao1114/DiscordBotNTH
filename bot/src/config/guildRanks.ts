import { Client } from "discord.js";
import {
  GUILD_RANKS,
  GUILD_RANK_BY_TIER,
  GuildRankMeta,
  GuildRankTier,
  RANK_POINT_RULES,
  RankPointSourceType,
  RankProgressParts,
  buildRankProgressBar,
  buildRankProgressParts,
  calculateBaseRankTier,
  calculateRankTier,
  getGuildRankMeta,
} from "../../../shared/guildRanks";

export {
  GUILD_RANKS,
  GUILD_RANK_BY_TIER,
  RANK_POINT_RULES,
  buildRankProgressBar,
  buildRankProgressParts,
  calculateBaseRankTier,
  calculateRankTier,
  getGuildRankMeta,
};
export type { GuildRankMeta, GuildRankTier, RankPointSourceType, RankProgressParts };

const appEmojiByTier = new Map<GuildRankTier, string>();

/**
 * Tự động tải Application Emojis của Bot (nếu đã upload 10 icon rank trong Developer Portal).
 * Biến môi trường `EMOJI_RANK_01`..`EMOJI_RANK_10` luôn được ưu tiên hơn.
 */
export async function preloadRankApplicationEmojis(client: Client): Promise<void> {
  try {
    const emojis = await client.application?.emojis.fetch();
    if (!emojis) return;

    let matched = 0;
    for (const emoji of emojis.values()) {
      const lowerName = (emoji.name ?? "").toLowerCase();
      if (!lowerName) continue;

      for (const meta of GUILD_RANKS) {
        if (meta.emojiNames.includes(lowerName)) {
          const formatted = `<${emoji.animated ? "a" : ""}:${emoji.name}:${emoji.id}>`;
          appEmojiByTier.set(meta.tier, formatted);
          matched += 1;
          break;
        }
      }
    }

    if (matched > 0) {
      console.log(`[RankEmoji] Đã nạp ${matched}/10 Application Emoji bậc rank.`);
    }
  } catch (err) {
    console.warn(
      "[RankEmoji] Không thể nạp Application Emojis rank (sẽ dùng env/fallback):",
      err instanceof Error ? err.message : err
    );
  }
}

/**
 * Trả về emoji Discord cho bậc rank `1..10`.
 * Thứ tự ưu tiên: env `EMOJI_RANK_01..10` -> Application Emoji tự fetch -> Unicode fallback.
 */
export function getRankEmoji(tier: number): string {
  const meta = getGuildRankMeta(tier);
  const fromEnv = process.env[meta.envEmojiKey]?.trim();
  if (fromEnv && fromEnv.length > 0) return fromEnv;

  const fromApp = appEmojiByTier.get(meta.tier);
  if (fromApp) return fromApp;

  return meta.fallbackEmoji;
}
