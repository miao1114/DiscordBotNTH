import { randomUUID } from "crypto";
import { AttachmentBuilder, Message } from "discord.js";
import { supabase } from "../config/supabase";
import { normalizeTrigger } from "../utils/memeText";
import { isGuildWhitelisted } from "../utils/whitelist";

const BUCKET = "memes";
const CACHE_TTL_MS = 120_000;

export interface Meme {
  trigger: string;
  file_path: string;
  created_by: string;
}

const cache = new Map<string, { memes: Map<string, Meme>; expiresAt: number }>();

/** Cache theo guild để không query database với từng tin nhắn. */
export async function getMemes(guildId: string): Promise<Map<string, Meme>> {
  const cached = cache.get(guildId);
  if (cached && cached.expiresAt > Date.now()) return cached.memes;

  const { data, error } = await supabase
    .from("memes")
    .select("trigger, file_path, created_by")
    .eq("guild_id", guildId)
    .order("trigger");

  // Lỗi (VD: chưa chạy migration) cũng được cache để không dội query theo từng tin nhắn
  if (error) console.error("[Meme] Lỗi tải danh sách:", error.message);

  const memes = error
    ? cached?.memes ?? new Map<string, Meme>()
    : new Map((data as Meme[]).map((m) => [m.trigger, m]));
  cache.set(guildId, { memes, expiresAt: Date.now() + CACHE_TTL_MS });
  return memes;
}

export async function addMeme(
  guildId: string,
  trigger: string,
  createdBy: string,
  image: Buffer,
  contentType: string
): Promise<"ok" | "duplicate" | "error"> {
  const filePath = `${guildId}/${randomUUID()}.${contentType.split("/")[1]}`;

  const upload = await supabase.storage.from(BUCKET).upload(filePath, image, { contentType });
  if (upload.error) {
    console.error("[Meme] Lỗi upload ảnh:", upload.error.message);
    return "error";
  }

  const { error } = await supabase
    .from("memes")
    .insert({ guild_id: guildId, trigger, file_path: filePath, created_by: createdBy });
  if (error) {
    await supabase.storage.from(BUCKET).remove([filePath]);
    if (error.code === "23505") return "duplicate";
    console.error("[Meme] Lỗi lưu meme:", error.message);
    return "error";
  }

  cache.delete(guildId);
  return "ok";
}

export async function removeMeme(guildId: string, meme: Meme): Promise<boolean> {
  const { error } = await supabase
    .from("memes")
    .delete()
    .eq("guild_id", guildId)
    .eq("trigger", meme.trigger);
  if (error) {
    console.error("[Meme] Lỗi xoá meme:", error.message);
    return false;
  }
  cache.delete(guildId);

  const removed = await supabase.storage.from(BUCKET).remove([meme.file_path]);
  if (removed.error) console.error("[Meme] Lỗi xoá file:", removed.error.message);
  return true;
}

export async function handleMemeMessage(message: Message): Promise<void> {
  if (!message.guildId || message.author.bot || !message.content) return;
  if (!message.channel.isSendable()) return;

  try {
    if (!(await isGuildWhitelisted(message.guildId))) return;

    const meme = (await getMemes(message.guildId)).get(normalizeTrigger(message.content));
    if (!meme) return;

    const { data, error } = await supabase.storage.from(BUCKET).download(meme.file_path);
    if (error) throw error;

    const name = `meme.${meme.file_path.split(".").pop()}`;
    await message.channel.send({
      files: [new AttachmentBuilder(Buffer.from(await data.arrayBuffer()), { name })],
    });
  } catch (err) {
    console.error("[Meme] Lỗi gửi meme:", err);
  }
}
