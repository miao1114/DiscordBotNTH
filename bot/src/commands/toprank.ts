import {
  APIEmbedField,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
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
const PAGE_BTN_PREFIX = "toprank_page:";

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

function pushLinesAsFields(
  target: APIEmbedField[],
  baseName: string,
  lines: string[],
  maxChars = 980
): void {
  const chunks: string[] = [];
  let current = "";

  for (const line of lines) {
    const safeLine = line.length > maxChars ? `${line.slice(0, maxChars - 3)}...` : line;
    const candidate = current ? `${current}\n${safeLine}` : safeLine;
    if (candidate.length > maxChars) {
      if (current) chunks.push(current);
      current = safeLine;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);

  chunks.forEach((value, idx) => {
    target.push({
      name: chunks.length === 1 ? baseName : `${baseName} (${idx + 1}/${chunks.length})`,
      value,
      inline: false,
    });
  });
}

function getEffectiveDisplayTier(row: RankScoreLite): GuildRankTier {
  const base = calculateBaseRankTier(row.season_points);
  if (base < 7) return base;
  return Math.min(10, Math.max(7, Math.floor(row.current_rank_tier || 7))) as GuildRankTier;
}

function formatTierSectionTitle(tier: GuildRankTier): string {
  const emoji = getRankEmoji(tier);
  if (tier === 10) return `${emoji} Độc Cô Cầu Bại (Top 1 – 5)`;
  if (tier === 9) return `${emoji} Thiên Hạ Vô Song (Top 6 – 15)`;
  if (tier === 8) return `${emoji} Cái Thế Tuyệt Luân (Top 16 – 30)`;
  if (tier === 7) {
    return `${emoji} Truyền Thuyết (≥ ${GUILD_RANK_BY_TIER[7].minPoints.toLocaleString("vi-VN")} pts)`;
  }
  const meta = getGuildRankMeta(tier);
  return `${emoji} ${meta.name} (${meta.minPoints.toLocaleString("vi-VN")} – ${(meta.maxPoints ?? 0).toLocaleString("vi-VN")} pts)`;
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

function buildPaginationRow(activePage: 1 | 2, hasPage2: boolean): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PAGE_BTN_PREFIX}1`)
      .setLabel("Top 1 – 15")
      .setStyle(activePage === 1 ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(activePage === 1),
    new ButtonBuilder()
      .setCustomId(`${PAGE_BTN_PREFIX}2`)
      .setLabel("Top 16 – 30")
      .setStyle(activePage === 2 ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(activePage === 2 || !hasPage2)
  );
}

async function buildToprankReply(guildId: string, page: 1 | 2) {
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

  const rows = (scoresRes.data ?? []) as RankScoreLite[];
  if (rows.length === 0) {
    const emptyEmbed = new EmbedBuilder()
      .setTitle(`🏆 BẢNG XẾP HẠNG RANK BANG HỘI — MÙA ${seasonLabel}`)
      .setDescription("*Chưa có thành viên nào ghi điểm Rank trong mùa này.*")
      .setColor(EMBED_COLORS.PROFILE)
      .setFooter({ text: footerText });

    return { embeds: [emptyEmbed], components: [] as ActionRowBuilder<ButtonBuilder>[] };
  }

  const topDiscordIds = rows.map((r) => r.discord_id);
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

  const fields: APIEmbedField[] = [];
  const startIndex = page === 1 ? 0 : 15;
  const pageRows = rows.slice(startIndex, startIndex + 15);
  const hasPage2 = rows.length > 15;
  const tier7Min = GUILD_RANK_BY_TIER[7].minPoints;
  const hasTopTierHolder = rows.some((r) => r.season_points >= tier7Min);

  if (pageRows.length === 0) {
    fields.push({
      name: "Top 16 – 30",
      value: "*Chưa có thành viên trong nhóm Top 16 – 30.*",
      inline: false,
    });
  } else {
    const groupedByTier = new Map<GuildRankTier, string[]>();
    for (let i = 0; i < pageRows.length; i += 1) {
      const row = pageRows[i];
      const rank = startIndex + i + 1;
      const displayTier = getEffectiveDisplayTier(row);
      const line = formatRankLine(row, rank, displayTier, profileMap);
      const bucket = groupedByTier.get(displayTier);
      if (bucket) {
        bucket.push(line);
      } else {
        groupedByTier.set(displayTier, [line]);
      }
    }

    for (let tier = 10; tier >= 1; tier -= 1) {
      const lines = groupedByTier.get(tier as GuildRankTier);
      if (!lines || lines.length === 0) continue;
      pushLinesAsFields(fields, formatTierSectionTitle(tier as GuildRankTier), lines);
    }
  }

  const embed = new EmbedBuilder()
    .setTitle(`🏆 BẢNG XẾP HẠNG RANK BANG HỘI — MÙA ${seasonLabel}`)
    .setColor(0xf59e0b)
    .addFields(fields.slice(0, 24))
    .setFooter({ text: footerText })
    .setTimestamp();

  if (!hasTopTierHolder) {
    embed.setDescription(
      `*Đạt mốc **${tier7Min.toLocaleString("vi-VN")} pts** để mở khóa Top 30: Cái Thế Tuyệt Luân / Thiên Hạ Vô Song / Độc Cô Cầu Bại.*`
    );
  }

  return {
    embeds: [embed],
    components: [buildPaginationRow(page, hasPage2)],
  };
}

export async function handleToprankCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;

  const payload = await buildToprankReply(interaction.guildId, 1);
  await interaction.editReply(payload);
}

export async function handleToprankPageButton(interaction: ButtonInteraction) {
  if (!interaction.guildId) return;

  const rawPage = interaction.customId.slice(PAGE_BTN_PREFIX.length);
  const page: 1 | 2 = rawPage === "2" ? 2 : 1;

  await interaction.deferUpdate();
  const payload = await buildToprankReply(interaction.guildId, page);
  await interaction.editReply(payload);
}
