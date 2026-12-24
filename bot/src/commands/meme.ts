import { AutocompleteInteraction, ChatInputCommandInteraction, SlashCommandBuilder } from "discord.js";
import { getGuildConfig } from "../services/eventService";
import { addMeme, getMemes, MAX_MEMES_PER_GUILD, removeMeme } from "../services/memeService";
import { isCommonPhrase, MIN_TRIGGER_LENGTH, normalizeTrigger } from "../utils/memeText";
import {
  buildMemberOrFriendOnlyMessage,
  isGuildMemberOrFriendOrLeader,
  isKpiAdminOrLeader,
} from "../utils/permissions";

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

export const memeCommand = new SlashCommandBuilder()
  .setName("meme")
  .setDescription("Dạy bot gửi ảnh khi có người chat đúng câu nhắc")
  .addSubcommand((sub) =>
    sub
      .setName("them")
      .setDescription("Thêm meme mới")
      .addStringOption((opt) =>
        opt
          .setName("cau")
          .setDescription("Câu nhắc để gọi ảnh")
          .setMinLength(MIN_TRIGGER_LENGTH)
          .setMaxLength(100)
          .setRequired(true)
      )
      .addAttachmentOption((opt) =>
        opt.setName("anh").setDescription("png, jpg, gif, webp (tối đa 2 MB)").setRequired(true)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("xoa")
      .setDescription("Xoá meme (người thêm hoặc Leader/Admin)")
      .addStringOption((opt) =>
        opt.setName("cau").setDescription("Câu nhắc cần xoá").setRequired(true).setAutocomplete(true)
      )
  )
  .addSubcommand((sub) => sub.setName("danh-sach").setDescription("Xem các câu nhắc đang có"));

export async function handleMemeAutocomplete(interaction: AutocompleteInteraction) {
  if (!interaction.guildId) return interaction.respond([]);

  // Autocomplete chỉ dùng cho /meme xoa: gợi ý đúng những meme người này được xoá
  const guildConfig = await getGuildConfig(interaction.guildId);
  const member = interaction.member;
  if (!isGuildMemberOrFriendOrLeader(member, guildConfig)) return interaction.respond([]);
  const canDeleteAll = isKpiAdminOrLeader(member, guildConfig);

  const query = normalizeTrigger(interaction.options.getFocused());
  const choices = [...(await getMemes(interaction.guildId)).values()]
    .filter((m) => canDeleteAll || m.created_by === interaction.user.id)
    .filter((m) => m.trigger.includes(query))
    .slice(0, 25)
    .map((m) => ({ name: m.trigger, value: m.trigger }));
  await interaction.respond(choices);
}

export async function handleMemeCommand(interaction: ChatInputCommandInteraction) {
  const guildId = interaction.guildId;
  if (!guildId) {
    await interaction.editReply("❌ Lệnh này chỉ dùng trong server.");
    return;
  }

  const guildConfig = await getGuildConfig(guildId);
  const member = interaction.member;
  if (!isGuildMemberOrFriendOrLeader(member, guildConfig)) {
    await interaction.editReply({
      content: buildMemberOrFriendOnlyMessage(guildConfig, "dùng lệnh meme"),
      allowedMentions: { parse: [] },
    });
    return;
  }

  const sub = interaction.options.getSubcommand();

  if (sub === "danh-sach") {
    const triggers = [...(await getMemes(guildId)).keys()];
    let text = "";
    let shown = 0;
    for (const trigger of triggers) {
      if (text.length + trigger.length > 1800) break;
      text += `• ${trigger}\n`;
      shown += 1;
    }
    if (shown < triggers.length) text += `…và ${triggers.length - shown} câu khác.`;
    await interaction.editReply({
      content: text || "Chưa có meme nào. Thêm bằng `/meme them`.",
      allowedMentions: { parse: [] },
    });
    return;
  }

  const trigger = normalizeTrigger(interaction.options.getString("cau", true));

  if (sub === "xoa") {
    const meme = (await getMemes(guildId)).get(trigger);
    if (!meme) {
      await interaction.editReply("⚠️ Không có meme nào với câu đó.");
      return;
    }
    if (meme.created_by !== interaction.user.id && !isKpiAdminOrLeader(member, guildConfig)) {
      await interaction.editReply("⛔ Chỉ người thêm hoặc Leader/Admin mới được xoá meme này.");
      return;
    }
    const ok = await removeMeme(guildId, meme);
    await interaction.editReply(ok ? "🗑️ Đã xoá meme." : "❌ Không xoá được, thử lại sau.");
    return;
  }

  if (trigger.length < MIN_TRIGGER_LENGTH) {
    await interaction.editReply(`❌ Câu nhắc cần ít nhất ${MIN_TRIGGER_LENGTH} ký tự.`);
    return;
  }
  if (isCommonPhrase(trigger)) {
    await interaction.editReply("❌ Câu này hay xuất hiện khi chat thường, hãy chọn câu khác.");
    return;
  }

  const image = interaction.options.getAttachment("anh", true);
  const contentType = image.contentType?.split(";")[0].trim().toLowerCase() ?? "";
  if (!IMAGE_TYPES.includes(contentType) || image.size > MAX_IMAGE_BYTES) {
    await interaction.editReply("❌ Chỉ nhận ảnh png, jpg, gif, webp tối đa 2 MB.");
    return;
  }

  const data = await fetch(image.url, { signal: AbortSignal.timeout(10_000) })
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .catch(() => null);
  if (!data) {
    await interaction.editReply("❌ Không tải được ảnh từ Discord, thử lại nhé.");
    return;
  }
  const result = await addMeme(
    guildId,
    trigger,
    interaction.user.id,
    Buffer.from(data),
    contentType
  );

  await interaction.editReply({
    content: {
      ok: `✅ Đã lưu. Chat "${trigger}" để gọi ảnh.`,
      duplicate: "⚠️ Câu này đã có meme. Xoá bằng `/meme xoa` rồi thêm lại.",
      full: `⚠️ Kho meme đã đầy (tối đa ${MAX_MEMES_PER_GUILD} meme hoặc 50 MB). Xoá bớt bằng \`/meme xoa\`.`,
      error: "❌ Không lưu được meme, thử lại sau.",
    }[result],
    allowedMentions: { parse: [] },
  });
}
