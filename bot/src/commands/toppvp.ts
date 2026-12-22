import {
  APIEmbedField,
  ChatInputCommandInteraction,
  EmbedBuilder,
  SlashCommandBuilder,
} from "discord.js";
import { DISPLAY_SECT_ORDER, SECTS, getSectEmoji } from "../config/sects";
import { supabase } from "../config/supabase";
import { EMBED_COLORS, sanitizeDisplayName } from "../utils/embedBuilders";
import {
  PvpKpiTitleRecord,
  PvpMemberProfileLite,
  buildTopBySect,
  computePvpTitles,
  sortApprovedKpiRecords,
  toFiniteNumber,
} from "../utils/pvpTitles";

const MAX_LEADERBOARD_ROWS = 50;

export const toppvpCommand = new SlashCommandBuilder()
  .setName("toppvp")
  .setDescription("Xem bảng xếp hạng KPI PvP toàn bang hoặc Top 1 từng môn phái")
  .addStringOption((opt) =>
    opt
      .setName("loai")
      .setDescription("Chọn kiểu bảng xếp hạng (mặc định: Toàn bang)")
      .setRequired(false)
      .addChoices(
        { name: "Toàn bang", value: "toan_bang" },
        { name: "Theo môn phái", value: "mon_phai" }
      )
  );

function pushLinesAsFields(
  target: APIEmbedField[],
  baseName: string,
  lines: string[],
  maxChars = 980
): void {
  const chunks: string[] = [];
  let current = "";

  for (const line of lines) {
    const safeLine = line.length > maxChars ? line.slice(0, maxChars - 3) + "..." : line;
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

function getRankBadge(rank: number): string {
  if (rank === 1) return "🥇";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return `\`#${rank}\``;
}

export async function handleToppvpCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;

  const guildId = interaction.guildId;
  const mode = interaction.options.getString("loai") ?? "toan_bang";

  const [guildRes, kpiRes, profilesRes] = await Promise.all([
    supabase
      .from("guilds")
      .select("pvp_season_label")
      .eq("guild_id", guildId)
      .maybeSingle(),
    supabase
      .from("pvp_kpi_records")
      .select("discord_id, score, matches_played, win_rate, status, updated_at")
      .eq("guild_id", guildId)
      .eq("status", "APPROVED")
      .not("score", "is", null),
    supabase
      .from("member_profiles")
      .select("discord_id, ingame_name, sect_code")
      .eq("guild_id", guildId),
  ]);

  const seasonLabel = guildRes.data?.pvp_season_label?.trim() || "S1";
  const records = (kpiRes.data ?? []) as PvpKpiTitleRecord[];
  const profiles = (profilesRes.data ?? []) as PvpMemberProfileLite[];

  if (mode === "mon_phai") {
    const topBySect = buildTopBySect(records, profiles);
    const lines = DISPLAY_SECT_ORDER.map((sectCode) => {
      const emoji = getSectEmoji(sectCode);
      const sectName = SECTS[sectCode].name;
      const top = topBySect[sectCode];
      if (!top) {
        return `${emoji} **${sectName}:** *Chưa có*`;
      }
      const optional: string[] = [];
      if (top.matchesPlayed !== null) optional.push(`${top.matchesPlayed} trận`);
      if (top.winRate !== null) optional.push(`${top.winRate}% thắng`);
      const extraText = optional.length > 0 ? ` _(${optional.join(" • ")})_` : "";
      return `${emoji} **${sectName}:** 👑 **${sanitizeDisplayName(top.ingameName)}** — **${top.score.toLocaleString("vi-VN")} pts**${extraText}`;
    });

    const embed = new EmbedBuilder()
      .setTitle(`👑 TOP 1 MỖI MÔN PHÁI — MÙA ${seasonLabel}`)
      .setDescription(lines.join("\n"))
      .setColor(0xf59e0b)
      .setFooter({ text: "Cập nhật tự động theo KPI đã duyệt" })
      .setTimestamp();

    await interaction.editReply({ embeds: [embed] });
    return;
  }

  // Chế độ toan_bang
  const sorted = sortApprovedKpiRecords(records);
  if (sorted.length === 0) {
    const emptyEmbed = new EmbedBuilder()
      .setTitle(`🏆 BẢNG XẾP HẠNG KPI PvP — MÙA ${seasonLabel}`)
      .setDescription("*Chưa có thành viên nào được duyệt điểm mùa này.*")
      .setColor(EMBED_COLORS.PROFILE)
      .setFooter({ text: "Nộp điểm bằng /nop-kpi để lên bảng xếp hạng" });
    await interaction.editReply({ embeds: [emptyEmbed] });
    return;
  }

  const profileMap = new Map<string, PvpMemberProfileLite>();
  for (const p of profiles) {
    profileMap.set(p.discord_id, p);
  }
  const titlesMap = computePvpTitles(sorted, profiles);

  const visible = sorted.slice(0, MAX_LEADERBOARD_ROWS);
  const lines = visible.map((rec, idx) => {
    const rank = idx + 1;
    const profile = profileMap.get(rec.discord_id);
    const sectIcon = profile ? `${getSectEmoji(profile.sect_code)} ` : "";
    const name = profile ? sanitizeDisplayName(profile.ingame_name) : `<@${rec.discord_id}>`;
    const score = toFiniteNumber(rec.score) ?? 0;
    const titles = titlesMap.get(rec.discord_id)?.titles ?? [];
    const titleSuffix = titles.length > 0 ? ` — ${titles.join(" • ")}` : "";
    return `${getRankBadge(rank)} ${sectIcon}**${name}** — **${score.toLocaleString("vi-VN")} pts**${titleSuffix}`;
  });

  const fields: APIEmbedField[] = [];
  pushLinesAsFields(fields, "Xếp hạng toàn bang", lines);

  const footerText =
    sorted.length > MAX_LEADERBOARD_ROWS
      ? `Hiển thị Top ${MAX_LEADERBOARD_ROWS} / ${sorted.length} thành viên đã duyệt`
      : `Tổng cộng ${sorted.length} thành viên đã duyệt`;

  const embed = new EmbedBuilder()
    .setTitle(`🏆 BẢNG XẾP HẠNG KPI PvP — MÙA ${seasonLabel}`)
    .setColor(0xf59e0b)
    .addFields(fields.slice(0, 24))
    .setFooter({ text: footerText })
    .setTimestamp();

  await interaction.editReply({ embeds: [embed] });
}
