import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { isCountableFormation } from "@shared/rosterPriority";
import { requireEventLeader } from "@/lib/eventAccess";
import { MATCH_BUCKET, MAX_SCREENSHOT_BYTES, sniffImage } from "@/lib/matchResult";

type Context = { params: Promise<{ eventId: string }> };

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

function text(form: FormData, key: string, max: number): string | null {
  const value = form.get(key);
  return typeof value === "string" ? value.trim().slice(0, max) || null : null;
}

export async function PUT(req: NextRequest, context: Context) {
  const access = await requireEventLeader((await context.params).eventId);
  if (!access.ok) return access.response;
  const { supabase, event, discordId } = access;

  const { data: formation } = await supabase
    .from("formations")
    .select("is_finalized, announced_message_id, announced_at")
    .eq("event_id", event.id)
    .maybeSingle();
  if (!isCountableFormation(formation, event.status)) {
    return bad("Chỉ nhập kết quả cho trận đã công bố đội hình lên Discord.", 409);
  }

  const form = await req.formData().catch(() => null);
  if (!form) return bad("Dữ liệu gửi lên không hợp lệ.");
  const result = form.get("result");
  if (result !== "WIN" && result !== "LOSS") return bad("Hãy chọn Thắng hoặc Thua.");

  const { data: previous, error: prevError } = await supabase
    .from("match_results")
    .select("screenshot_path, screenshot_size")
    .eq("event_id", event.id)
    .maybeSingle();
  if (prevError) return bad("Không đọc được kết quả cũ (đã chạy migration chưa?).", 500);

  let path: string | null = previous?.screenshot_path ?? null;
  let size: number = previous?.screenshot_size ?? 0;
  if (form.get("removeImage") === "1") {
    path = null;
    size = 0;
  }

  let uploaded: string | null = null;
  const file = form.get("image");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_SCREENSHOT_BYTES) return bad("Ảnh vượt quá 2 MB.", 413);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniffImage(bytes);
    if (!kind) return bad("Chỉ nhận ảnh PNG, JPEG hoặc WebP.", 415);

    uploaded = `${event.guild_id}/${randomUUID()}.${kind.ext}`;
    const { error } = await supabase.storage
      .from(MATCH_BUCKET)
      .upload(uploaded, bytes, { contentType: kind.mime });
    if (error) return bad("Không tải được ảnh lên, thử lại sau.", 500);
    path = uploaded;
    size = file.size;
  }

  // shortcut: hai Leader thay ảnh cùng một giây có thể để lại 1 file mồ côi
  const { error } = await supabase.from("match_results").upsert({
    event_id: event.id,
    guild_id: event.guild_id,
    result,
    opponent_name: text(form, "opponentName", 100),
    notes: text(form, "notes", 1000),
    screenshot_path: path,
    screenshot_size: size,
    updated_by_discord_id: discordId,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    if (uploaded) await supabase.storage.from(MATCH_BUCKET).remove([uploaded]);
    return bad("Không lưu được kết quả.", 500);
  }

  const old = previous?.screenshot_path;
  if (old && old !== path) await supabase.storage.from(MATCH_BUCKET).remove([old]);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, context: Context) {
  const access = await requireEventLeader((await context.params).eventId);
  if (!access.ok) return access.response;
  const { supabase, event } = access;

  const { data, error } = await supabase
    .from("match_results")
    .delete()
    .eq("event_id", event.id)
    .select("screenshot_path");
  if (error) return bad("Không xóa được kết quả.", 500);

  const path = data?.[0]?.screenshot_path;
  if (path) await supabase.storage.from(MATCH_BUCKET).remove([path]);
  return NextResponse.json({ ok: true });
}
