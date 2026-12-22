import { NextRequest, NextResponse } from "next/server";
import { getDiscordBotToken } from "@/lib/discordAuth";

const MAX_PNG_BYTES = 8 * 1024 * 1024; // 8 MB
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function hasPngSignature(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_MAGIC.length) return false;
  for (let i = 0; i < PNG_MAGIC.length; i += 1) {
    if (bytes[i] !== PNG_MAGIC[i]) return false;
  }
  return true;
}

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { sent: false, error: "Endpoint test Demo chỉ hoạt động ở môi trường dev cục bộ." },
      { status: 403 }
    );
  }

  const botToken = getDiscordBotToken();
  if (!botToken) {
    return NextResponse.json(
      { sent: false, error: "Thiếu biến môi trường DISCORD_TOKEN trong web/.env.local." },
      { status: 500 }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { sent: false, error: "Yêu cầu phải ở định dạng multipart/form-data." },
      { status: 400 }
    );
  }

  const rawChannelId = formData.get("channelId");
  const channelId = typeof rawChannelId === "string" ? rawChannelId.trim() : "";
  if (!/^\d{17,20}$/.test(channelId)) {
    return NextResponse.json(
      { sent: false, error: "Channel ID Discord không hợp lệ (cần 17-20 chữ số)." },
      { status: 400 }
    );
  }

  const imageEntry = formData.get("image");
  if (!(imageEntry instanceof File)) {
    return NextResponse.json(
      { sent: false, error: "Thiếu file ảnh đội hình (image)." },
      { status: 400 }
    );
  }
  if (imageEntry.type !== "image/png") {
    return NextResponse.json(
      { sent: false, error: "Ảnh đội hình bắt buộc phải là PNG (image/png)." },
      { status: 400 }
    );
  }
  if (imageEntry.size <= 0 || imageEntry.size > MAX_PNG_BYTES) {
    return NextResponse.json(
      { sent: false, error: "Dung lượng ảnh PNG phải lớn hơn 0 và không vượt quá 8MB." },
      { status: 400 }
    );
  }

  const imageBytes = new Uint8Array(await imageEntry.arrayBuffer());
  if (!hasPngSignature(imageBytes)) {
    return NextResponse.json(
      { sent: false, error: "File gửi lên không đúng chuẩn PNG." },
      { status: 400 }
    );
  }

  const rawTitle = formData.get("title");
  const cleanTitle =
    typeof rawTitle === "string" && rawTitle.trim().length > 0
      ? rawTitle.trim().slice(0, 120)
      : "Đội hình Bang Chiến (Test Demo)";

  const discordForm = new FormData();
  const pngBlob = new Blob([imageBytes], { type: "image/png" });
  discordForm.append("files[0]", pngBlob, "doi-hinh-demo.png");
  discordForm.append(
    "payload_json",
    JSON.stringify({
      content: `🧪 **[TEST DEMO — Không lưu lịch sử]** ${cleanTitle}`,
      allowed_mentions: { parse: [] },
    })
  );

  let discordRes: Response;
  try {
    discordRes = await fetch(
      `https://discord.com/api/v10/channels/${channelId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bot ${botToken}`,
        },
        body: discordForm,
        cache: "no-store",
      }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Lỗi kết nối Discord API";
    return NextResponse.json(
      { sent: false, error: `Gửi ảnh về Discord thất bại: ${msg}` },
      { status: 502 }
    );
  }

  if (!discordRes.ok) {
    const detail = await discordRes.text().catch(() => "");
    return NextResponse.json(
      {
        sent: false,
        error: `Discord trả về HTTP ${discordRes.status}${
          detail ? `: ${detail.slice(0, 200)}` : ""
        }`,
      },
      { status: discordRes.status >= 400 && discordRes.status < 600 ? discordRes.status : 502 }
    );
  }

  const discordJson = (await discordRes.json().catch(() => null)) as {
    id?: string;
    channel_id?: string;
  } | null;

  if (!discordJson?.id) {
    return NextResponse.json(
      { sent: false, error: "Discord không trả về message.id hợp lệ." },
      { status: 502 }
    );
  }

  const resolvedChannelId = discordJson.channel_id ?? channelId;
  let messageUrl: string | undefined;

  try {
    const chRes = await fetch(`https://discord.com/api/v10/channels/${resolvedChannelId}`, {
      headers: { Authorization: `Bot ${botToken}` },
      cache: "no-store",
    });
    if (chRes.ok) {
      const chJson = (await chRes.json().catch(() => null)) as { guild_id?: string } | null;
      if (chJson?.guild_id) {
        messageUrl = `https://discord.com/channels/${chJson.guild_id}/${resolvedChannelId}/${discordJson.id}`;
      }
    }
  } catch {
    // Best-effort
  }

  return NextResponse.json({
    sent: true,
    messageId: discordJson.id,
    channelId: resolvedChannelId,
    messageUrl,
  });
}
