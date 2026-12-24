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
import { getRankEmoji } from "../config/guildRanks";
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

function formatRankLine(
  row: RankScoreLite,
  rank: number,
  profileMap: Map<string, string>
): string {
  const rawName = profileMap.get(row.discord_id);
  const name = rawName ? sanitizeDisplayName(rawName) : `<@${row.discord_id}>`;
  const pts = Math.max(0, row.season_points).toLocaleString("vi-VN");
  return `${getRankBadge(rank)} ${getRankEmoji(row.current_rank_tier)} **${name}** — **${pts} pts**`;
}

function buildPaginationRow(activePage: 1 | 2): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PAGE_BTN_PREFIX}1`)
      .setLabel("Top 1 – 15")
      .setStyle(activePage === 1 ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(activePage === 1),
    new ButtonBuilder()
      .setCustomId(`${PAGE_BTN_PREFIX}2`)
      .setLabel("Top 16 – 30 (Cái Thế)")
      .setStyle(activePage === 2 ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(activePage === 2)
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

  if (page === 1) {
    const top1To5 = rows.slice(0, 5);
    const top6To15 = rows.slice(5, 15);

    const lines1To5 = top1To5.map((row, idx) => formatRankLine(row, idx + 1, profileMap));
    pushLinesAsFields(
      fields,
      `${getRankEmoji(10)} Độc Cô Cầu Bại (Top 1 – 5)`,
      lines1To5.length > 0 ? lines1To5 : ["*Chưa có thành viên*"]
    );

    const lines6To15 = top6To15.map((row, idx) => formatRankLine(row, idx + 6, profileMap));
    pushLinesAsFields(
      fields,
      `${getRankEmoji(9)} Thiên Hạ Vô Song (Top 6 – 15)`,
      lines6To15.length > 0 ? lines6To15 : ["*Chưa có thành viên*"]
    );
  } else {
    const top16To30 = rows.slice(15, 30);
    const lines16To30 = top16To30.map((row, idx) => formatRankLine(row, idx + 16, profileMap));
    pushLinesAsFields(
      fields,
      `${getRankEmoji(8)} Cái Thế Tuyệt Luân (Top 16 – 30)`,
      lines16To30.length > 0 ? lines16To30 : ["*Chưa có thành viên trong nhóm Top 16 – 30.*"]
    );
  }

  const embed = new EmbedBuilder()
    .setTitle(`🏆 BẢNG XẾP HẠNG RANK BANG HỘI — MÙA ${seasonLabel}`)
    .setColor(0xf59e0b)
    .addFields(fields.slice(0, 24))
    .setFooter({ text: footerText })
    .setTimestamp();

  return {
    embeds: [embed],
    components: [buildPaginationRow(page)],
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
