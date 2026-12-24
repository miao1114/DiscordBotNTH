import { randomUUID } from "crypto";
import { AttachmentBuilder, Message, PermissionFlagsBits } from "discord.js";
import { supabase } from "../config/supabase";
import { normalizeTrigger } from "../utils/memeText";
import { isGuildWhitelisted } from "../utils/whitelist";

const BUCKET = "memes";
const CACHE_TTL_MS = 120_000;
const COOLDOWN_MS = 5_000;
export const MAX_MEMES_PER_GUILD = 100;

export interface Meme {
  trigger: string;
  file_path: string;
  created_by: string;
}

const cache = new Map<string, { memes: Map<string, Meme>; expiresAt: number }>();

const loading = new Map<string, Promise<Map<string, Meme>>>();
const lastSentAt = new Map<string, number>();

function invalidate(guildId: string) {
  cache.delete(guildId);
  loading.delete(guildId);
}

/** Cache theo guild để không query database với từng tin nhắn. */
export async function getMemes(guildId: string): Promise<Map<string, Meme>> {
  const cached = cache.get(guildId);
  if (cached && cached.expiresAt > Date.now()) return cached.memes;

  // Nhiều tin nhắn cùng lúc khi cache hết hạn chỉ tạo một query
  let pending = loading.get(guildId);
  if (!pending) {
    pending = loadMemes(guildId, cached?.memes).then((memes) => {
      // Bỏ kết quả nếu vừa có thêm/xoá trong lúc đang tải
      if (loading.get(guildId) === pending) {
        loading.delete(guildId);
        cache.set(guildId, { memes, expiresAt: Date.now() + CACHE_TTL_MS });
      }
      return memes;
    });
    loading.set(guildId, pending);
  }
  return pending;
}

async function loadMemes(guildId: string, stale?: Map<string, Meme>): Promise<Map<string, Meme>> {
  const { data, error } = await supabase
    .from("memes")
    .select("trigger, file_path, created_by")
    .eq("guild_id", guildId)
    .order("trigger");

  // Lỗi (VD: chưa chạy migration) cũng được cache để không dội query theo từng tin nhắn
  if (error) {
    console.error("[Meme] Lỗi tải danh sách:", error.message);
    return stale ?? new Map<string, Meme>();
  }
  return new Map((data as Meme[]).map((m) => [m.trigger, m]));
}

export async function addMeme(
  guildId: string,
  trigger: string,
  createdBy: string,
  image: Buffer,
  contentType: string
): Promise<"ok" | "duplicate" | "full" | "error"> {
  // shortcut: hai lệnh thêm cùng lúc có thể vượt giới hạn 1-2 meme; cần chặt thì dùng trigger DB
  const existing = await getMemes(guildId);
  if (existing.has(trigger)) return "duplicate";
  if (existing.size >= MAX_MEMES_PER_GUILD) return "full";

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

  invalidate(guildId);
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
  invalidate(guildId);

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

    // Kiểm tra quyền trước để không tốn băng thông tải ảnh rồi mới gửi lỗi
    const { channel, client } = message;
    if (!channel.isDMBased()) {
      const needed = [
        PermissionFlagsBits.ViewChannel,
        channel.isThread() ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.AttachFiles,
      ];
      if (!channel.permissionsFor(client.user)?.has(needed)) return;
    }

    const key = `${message.channelId}:${meme.trigger}`;
    if (Date.now() - (lastSentAt.get(key) ?? 0) < COOLDOWN_MS) return;
    lastSentAt.set(key, Date.now());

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
