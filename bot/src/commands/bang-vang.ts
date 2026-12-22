import {
  APIEmbedField,
  ChatInputCommandInteraction,
  EmbedBuilder,
  SlashCommandBuilder,
} from "discord.js";
import { SECTS, getSectEmoji } from "../config/sects";
import { supabase } from "../config/supabase";
import { EMBED_COLORS, sanitizeDisplayName } from "../utils/embedBuilders";
import {
  PvpKpiTitleRecord,
  PvpMemberProfileLite,
  buildHallOfFame,
} from "../utils/pvpTitles";

export const bangVangCommand = new SlashCommandBuilder()
  .setName("bang-vang")
  .setDescription("Xem Bảng Vàng danh hiệu PvP (Top 3 Bang, Top 1 Phái, Nhiều trận nhất)");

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

export async function handleBangVangCommand(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return;

  const guildId = interaction.guildId;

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

  const hallOfFame = buildHallOfFame(records, profiles);
  if (hallOfFame.length === 0) {
    const emptyEmbed = new EmbedBuilder()
      .setTitle(`🏅 BẢNG VÀNG DANH HIỆU — MÙA ${seasonLabel}`)
      .setDescription("*Chưa có thành viên nào sở hữu danh hiệu mùa này.*")
      .setColor(EMBED_COLORS.PROFILE)
      .setFooter({ text: "Nộp điểm bằng /nop-kpi để tranh danh hiệu" });
    await interaction.editReply({ embeds: [emptyEmbed] });
    return;
  }

  const lines = hallOfFame.map((entry) => {
    const sectText = entry.sectCode
      ? `${getSectEmoji(entry.sectCode)} ${SECTS[entry.sectCode].name}`
      : "Chưa rõ phái";
    return `**${sanitizeDisplayName(entry.ingameName)}** (${sectText}) — **${entry.score.toLocaleString("vi-VN")} pts**\n↳ ${entry.titles.join(" • ")}`;
  });

  const fields: APIEmbedField[] = [];
  pushLinesAsFields(fields, "Danh sách giữ danh hiệu", lines);

  const embed = new EmbedBuilder()
    .setTitle(`🏅 BẢNG VÀNG DANH HIỆU — MÙA ${seasonLabel}`)
    .setColor(0xf59e0b)
    .addFields(fields.slice(0, 24))
    .setFooter({ text: `Tổng cộng ${hallOfFame.length} thành viên giữ danh hiệu` })
    .setTimestamp();

  await interaction.editReply({ embeds: [embed] });
}
