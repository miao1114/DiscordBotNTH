import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ChatInputCommandInteraction,
  EmbedBuilder,
  SlashCommandBuilder,
} from "discord.js";
import {
  GUILD_RANK_BY_TIER,
  GuildRankTier,
  calculateBaseRankTier,
  getGuildRankMeta,
  getRankEmoji,
} from "../config/guildRanks";
import { supabase } from "../config/supabase";
import { EMBED_COLORS, sanitizeDisplayName } from "../utils/embedBuilders";

const TOP_LIMIT = 30;
const MAX_EMBED_DESCRIPTION = 4000;

type RankScoreLite = {
  discord_id: string;
  season_points: number;
  current_rank_tier: number;
  updated_at: string;
};

type MemberNameLite = {
  discord_id: string;
  ingame_name: string;
};

export const toprankCommand = new SlashCommandBuilder()
  .setName("toprank")
  .setDescription("Xem bảng xếp hạng Rank Bang Hội (Top 30)");

function getRankBadge(rank: number): string {
  if (rank === 1) return "🥇";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return `\`#${rank}\``;
}

function getEffectiveDisplayTier(row: RankScoreLite): GuildRankTier {
  const base = calculateBaseRankTier(row.season_points);
  if (base < 7) return base;
  return Math.min(10, Math.max(7, Math.floor(row.current_rank_tier || 7))) as GuildRankTier;
}

function formatTierSectionTitle(tier: GuildRankTier): string {
  return `${getRankEmoji(tier)} **${getGuildRankMeta(tier).name}**`;
}

function formatRankLine(
  row: RankScoreLite,
  rank: number,
  displayTier: GuildRankTier,
  profileMap: Map<string, string>
): string {
  const rawName = profileMap.get(row.discord_id);
  const name = rawName ? sanitizeDisplayName(rawName) : `<@${row.discord_id}>`;
  const pts = Math.max(0, row.season_points).toLocaleString("vi-VN");
  return `${getRankBadge(rank)} ${getRankEmoji(displayTier)} **${name}** — **${pts} pts**`;
}

function splitDescriptionSafely(text: string, maxLen = MAX_EMBED_DESCRIPTION): string[] {
  if (text.length <= maxLen) return [text];

  const chunks: string[] = [];
  let current = "";
  for (const line of text.split("\n")) {
    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length > maxLen) {
      if (current) chunks.push(current);
      current = line.length > maxLen ? `${line.slice(0, maxLen - 3)}...` : line;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function buildToprankReply(guildId: string) {
  const guildRes = await supabase
    .from("guilds")
    .select("rank_season_label")
    .eq("guild_id", guildId)
    .maybeSingle();

  if (guildRes.error) {
    console.error("[toprank] Lỗi đọc rank_season_label:", guildRes.error.message);
  }

  const seasonLabel =
    (guildRes.data as { rank_season_label?: string | null } | null)?.rank_season_label?.trim() ||
    "S1";

  const footerText = `Mùa ${seasonLabel} • Cập nhật Top 30 mỗi ngày lúc 00:00`;

  const scoresRes = await supabase
    .from("member_rank_scores")
    .select("discord_id, season_points, current_rank_tier, updated_at")
    .eq("guild_id", guildId)
    .eq("season_label", seasonLabel)
    .gt("season_points", 0)
    .order("season_points", { ascending: false })
    .order("updated_at", { ascending: true })
    .order("discord_id", { ascending: true })
    .limit(TOP_LIMIT);

  if (scoresRes.error) {
    throw new Error(`Không thể tải BXH Rank Bang Hội: ${scoresRes.error.message}`);
  }

  const topRows = (scoresRes.data ?? []) as RankScoreLite[];
  if (topRows.length === 0) {
    const emptyEmbed = new EmbedBuilder()
      .setTitle(`🏆 BẢNG XẾP HẠNG RANK BANG HỘI — MÙA ${seasonLabel}`)
      .setDescription("*Chưa có thành viên nào ghi điểm Rank trong mùa này.*")
      .setColor(EMBED_COLORS.PROFILE)
      .setFooter({ text: footerText });

    return { embeds: [emptyEmbed], components: [] as ActionRowBuilder<ButtonBuilder>[] };
  }

  const topDiscordIds = topRows.map((r) => r.discord_id);
  const profilesRes = await supabase
    .from("member_profiles")
    .select("discord_id, ingame_name")
    .eq("guild_id", guildId)
    .in("discord_id", topDiscordIds);

  if (profilesRes.error) {
    console.error("[toprank] Lỗi đọc member_profiles:", profilesRes.error.message);
  }

  const profileMap = new Map<string, string>();
  for (const p of (profilesRes.data ?? []) as MemberNameLite[]) {
    if (p.discord_id && p.ingame_name) {
      profileMap.set(p.discord_id, p.ingame_name);
    }
  }

  const groupedByTier = new Map<GuildRankTier, string[]>();
  for (let i = 0; i < topRows.length; i += 1) {
    const row = topRows[i];
    const displayTier = getEffectiveDisplayTier(row);
    const line = formatRankLine(row, i + 1, displayTier, profileMap);
    const bucket = groupedByTier.get(displayTier);
    if (bucket) {
      bucket.push(line);
    } else {
      groupedByTier.set(displayTier, [line]);
    }
  }

  const tier7Min = GUILD_RANK_BY_TIER[7].minPoints;
  const hasTopTierHolder = topRows.some((r) => r.season_points >= tier7Min);
  const sections: string[] = [];

  if (!hasTopTierHolder) {
    sections.push(
      `*Đạt mốc **${tier7Min.toLocaleString("vi-VN")} pts** để mở khóa Top 30: Cái Thế Tuyệt Luân / Thiên Hạ Vô Song / Độc Cô Cầu Bại.*`
    );
  }

  for (let tier = 10; tier >= 1; tier -= 1) {
    const typedTier = tier as GuildRankTier;
    const lines = groupedByTier.get(typedTier);
    if (!lines || lines.length === 0) continue;

    sections.push(`${formatTierSectionTitle(typedTier)}\n${lines.join("\n")}`);
  }

  const descChunks = splitDescriptionSafely(sections.join("\n\n"));
  const embeds = descChunks.slice(0, 2).map((chunk, idx, arr) => {
    const embed = new EmbedBuilder().setDescription(chunk).setColor(0xf59e0b);
    if (idx === 0) {
      embed.setTitle(`🏆 BẢNG XẾP HẠNG RANK BANG HỘI — MÙA ${seasonLabel}`);
    }
    if (idx === arr.length - 1) {
      embed.setFooter({ text: footerText }).setTimestamp();
    }
    return embed;
  });

  return {
    embeds,
    components: [] as ActionRowBuilder<ButtonBuilder>[],
  };
}

export async function handleToprankCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;

  const payload = await buildToprankReply(interaction.guildId);
  await interaction.editReply(payload);
}

/**
 * Tương thích ngược cho các nút phân trang trên tin nhắn /toprank cũ:
 * khi bấm sẽ cập nhật thẳng sang bảng Top 1 – 30 mới và gỡ nút cũ.
 */
export async function handleToprankPageButton(interaction: ButtonInteraction) {
  if (!interaction.guildId) return;

  await interaction.deferUpdate();
  const payload = await buildToprankReply(interaction.guildId);
  await interaction.editReply(payload);
}
