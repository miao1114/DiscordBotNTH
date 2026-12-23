import { NextRequest, NextResponse } from "next/server";
import { GUEST_SLOT_ORDER, GuestSlotKey, SectCode } from "@shared/constants";
import { buildGuestRecruitmentDiscordRestPayload } from "@shared/guestRecruitmentDiscord";
import { getDiscordBotToken, verifyLeaderAccessForGuild } from "@/lib/discordAuth";
import { getSessionFromCookies } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

const DISCORD_API_BASE = "https://discord.com/api/v10";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ eventId: string }> }
) {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const { eventId } = await context.params;
  if (!eventId) {
    return NextResponse.json({ error: "Thiếu eventId." }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data: event, error: evErr } = await supabase
    .from("events")
    .select("id, guild_id, event_type, title, start_time, status")
    .eq("id", eventId)
    .maybeSingle();

  if (evErr || !event) {
    return NextResponse.json({ error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const guildId = event.guild_id as string;
  const access = await verifyLeaderAccessForGuild(guildId, session.discordId);
  if (!access.ok) {
    return NextResponse.json(
      { error: access.message, code: access.code },
      { status: access.status }
    );
  }

  if (event.event_type !== "SCRIM") {
    return NextResponse.json(
      { error: "Bảng Tuyển Scrim chỉ áp dụng cho sự kiện Scrim, không dùng cho Bang Chiến." },
      { status: 400 }
    );
  }

  const eventStatus = String(event.status ?? "");
  if (
    eventStatus === "PUBLISHED" ||
    eventStatus === "ARCHIVED" ||
    eventStatus === "CANCELLED"
  ) {
    return NextResponse.json(
      { error: "Sự kiện này đã công bố đội hình hoặc kết thúc, không thể mở bảng Tuyển Scrim." },
      { status: 400 }
    );
  }

  const guestChannelId = access.guild.guest_channel_id;
  if (!guestChannelId) {
    return NextResponse.json(
      {
        error:
          "Server chưa cấu hình kênh Tuyển Scrim (`kenh_tuyen_scrim`). Hãy chạy `/setup-bang kenh_tuyen_scrim:...` trên Discord hoặc copy lệnh `/tuyen-scrim` dự phòng.",
        code: "MISSING_GUEST_CHANNEL",
      },
      { status: 400 }
    );
  }

  const botToken = getDiscordBotToken();
  if (!botToken) {
    return NextResponse.json(
      { error: "Thiếu biến môi trường DISCORD_TOKEN ở server Web." },
      { status: 500 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Body JSON không hợp lệ." }, { status: 400 });
  }

  const rawSlots = body.slots;
  if (!rawSlots || typeof rawSlots !== "object") {
    return NextResponse.json({ error: "Thiếu dữ liệu `slots`." }, { status: 400 });
  }

  const requestedCounts: Record<GuestSlotKey, number> = {
    TO_VAN: 0,
    THIET_Y: 0,
    CUU_LINH: 0,
    THAN_TUONG: 0,
    HUYET_HA: 0,
    TOAI_MONG: 0,
    LONG_NGAM: 0,
    HUYEN_CO: 0,
    ANY_DPS: 0,
  };

  let totalMax = 0;
  for (const key of GUEST_SLOT_ORDER) {
    const val = Math.max(0, Math.min(30, Math.floor(Number((rawSlots as Record<string, unknown>)[key]) || 0)));
    requestedCounts[key] = val;
    totalMax += val;
  }

  if (totalMax < 1) {
    return NextResponse.json(
      { error: "Phải tuyển ít nhất 1 slot (tổng các phái >= 1)." },
      { status: 400 }
    );
  }

  // Kiểm tra xem sự kiện đã có bảng Tuyển Scrim OPEN chưa
  const { data: existingRec } = await supabase
    .from("guest_recruitments")
    .select("id, channel_id, message_id, status")
    .eq("event_id", eventId)
    .eq("status", "OPEN")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nowIso = new Date().toISOString();

  if (existingRec) {
    const recId = existingRec.id as string;
    const { data: oldSlots } = await supabase
      .from("guest_recruitment_slots")
      .select("slot_key, max_slots, filled_slots")
      .eq("recruitment_id", recId);

    const oldSlotMap = new Map<GuestSlotKey, { max_slots: number; filled_slots: number }>();
    for (const s of (oldSlots ?? []) as Array<{
      slot_key: GuestSlotKey;
      max_slots: number;
      filled_slots: number;
    }>) {
      oldSlotMap.set(s.slot_key, { max_slots: s.max_slots, filled_slots: s.filled_slots });
    }

    // Chặn giảm max_slots xuống thấp hơn filled_slots hiện tại
    for (const key of GUEST_SLOT_ORDER) {
      const filled = oldSlotMap.get(key)?.filled_slots ?? 0;
      if (requestedCounts[key] < filled) {
        return NextResponse.json(
          {
            error: `Slot ${key} đã có ${filled} người nhận, không thể đặt tối đa nhỏ hơn ${filled}.`,
          },
          { status: 400 }
        );
      }
    }

    const upsertRows = GUEST_SLOT_ORDER.filter(
      (k) => requestedCounts[k] > 0 || oldSlotMap.has(k)
    ).map((key) => ({
      recruitment_id: recId,
      slot_key: key,
      max_slots: requestedCounts[key],
      filled_slots: oldSlotMap.get(key)?.filled_slots ?? 0,
    }));

    const { error: upsertErr } = await supabase
      .from("guest_recruitment_slots")
      .upsert(upsertRows, { onConflict: "recruitment_id,slot_key" });

    if (upsertErr) {
      return NextResponse.json(
        { error: "Không thể cập nhật slot bảng Tuyển Scrim." },
        { status: 500 }
      );
    }

    const { data: claimsRows } = await supabase
      .from("guest_recruitment_claims")
      .select("slot_key, ingame_name, sect_code")
      .eq("recruitment_id", recId)
      .order("claimed_at", { ascending: true });

    const finalSlots = upsertRows.map((r) => ({
      slot_key: r.slot_key,
      max_slots: r.max_slots,
      filled_slots: r.filled_slots,
    }));

    const discordPayload = buildGuestRecruitmentDiscordRestPayload({
      recruitmentId: recId,
      eventTitle: event.title as string,
      startTimeIso: event.start_time as string,
      isClosed: false,
      slots: finalSlots,
      claims: (claimsRows ?? []) as Array<{
        slot_key: GuestSlotKey;
        ingame_name: string;
        sect_code: SectCode;
      }>,
    });

    const targetChannelId = (existingRec.channel_id as string) || guestChannelId;
    const oldMessageId = existingRec.message_id as string | null;

    let finalMessageId = oldMessageId;
    let finalChannelId = targetChannelId;
    let patchedOk = false;

    if (oldMessageId) {
      const patchRes = await fetch(
        `${DISCORD_API_BASE}/channels/${targetChannelId}/messages/${oldMessageId}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bot ${botToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(discordPayload),
          cache: "no-store",
        }
      ).catch(() => null);

      if (patchRes?.ok) {
        patchedOk = true;
      }
    }

    if (!patchedOk) {
      const postRes = await fetch(
        `${DISCORD_API_BASE}/channels/${guestChannelId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bot ${botToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(discordPayload),
          cache: "no-store",
        }
      ).catch(() => null);

      if (!postRes || !postRes.ok) {
        return NextResponse.json(
          { error: "Đã cập nhật DB nhưng không thể gửi/cập nhật tin nhắn Discord." },
          { status: 502 }
        );
      }

      const postJson = (await postRes.json().catch(() => null)) as {
        id?: string;
        channel_id?: string;
      } | null;

      if (postJson?.id) {
        finalMessageId = postJson.id;
        finalChannelId = postJson.channel_id ?? guestChannelId;
      }
    }

    await supabase
      .from("guest_recruitments")
      .update({
        channel_id: finalChannelId,
        message_id: finalMessageId,
        updated_at: nowIso,
      })
      .eq("id", recId);

    const totalFilled = finalSlots.reduce((s, r) => s + r.filled_slots, 0);
    const totalActiveMax = finalSlots.reduce((s, r) => s + r.max_slots, 0);

    return NextResponse.json({
      ok: true,
      updated: true,
      recruitment: {
        id: recId,
        channel_id: finalChannelId,
        message_id: finalMessageId,
        status: "OPEN",
        slots: finalSlots.filter((s) => s.max_slots > 0),
        total_filled: totalFilled,
        total_max: totalActiveMax,
        message_url: finalMessageId
          ? `https://discord.com/channels/${guildId}/${finalChannelId}/${finalMessageId}`
          : null,
      },
    });
  }

  // Tạo bảng Tuyển Scrim mới
  const { data: createdRec, error: createErr } = await supabase
    .from("guest_recruitments")
    .insert({
      event_id: eventId,
      guild_id: guildId,
      channel_id: guestChannelId,
      status: "OPEN",
      created_by_discord_id: session.discordId,
    })
    .select("id")
    .single();

  if (createErr || !createdRec) {
    return NextResponse.json(
      { error: "Không thể tạo bảng Tuyển Scrim trong cơ sở dữ liệu." },
      { status: 500 }
    );
  }

  const recruitmentId = createdRec.id as string;
  const slotsToInsert = GUEST_SLOT_ORDER.filter((k) => requestedCounts[k] > 0).map((key) => ({
    recruitment_id: recruitmentId,
    slot_key: key,
    max_slots: requestedCounts[key],
    filled_slots: 0,
  }));

  const { error: slotsErr } = await supabase
    .from("guest_recruitment_slots")
    .insert(slotsToInsert);

  if (slotsErr) {
    await supabase.from("guest_recruitments").delete().eq("id", recruitmentId);
    return NextResponse.json(
      { error: "Không thể lưu danh sách slot Tuyển Scrim." },
      { status: 500 }
    );
  }

  const discordPayload = buildGuestRecruitmentDiscordRestPayload({
    recruitmentId,
    eventTitle: event.title as string,
    startTimeIso: event.start_time as string,
    isClosed: false,
    slots: slotsToInsert,
    claims: [],
  });

  let discordRes: Response;
  try {
    discordRes = await fetch(`${DISCORD_API_BASE}/channels/${guestChannelId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${botToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(discordPayload),
      cache: "no-store",
    });
  } catch (err) {
    await supabase.from("guest_recruitments").delete().eq("id", recruitmentId);
    const msg = err instanceof Error ? err.message : "Lỗi kết nối Discord API";
    return NextResponse.json({ error: `Gửi bảng Tuyển Scrim thất bại: ${msg}` }, { status: 502 });
  }

  if (!discordRes.ok) {
    await supabase.from("guest_recruitments").delete().eq("id", recruitmentId);
    const detail = await discordRes.text().catch(() => "");
    return NextResponse.json(
      {
        error: `Discord từ chối gửi bảng Tuyển Scrim (HTTP ${discordRes.status})${
          detail ? `: ${detail.slice(0, 180)}` : ""
        }`,
      },
      { status: 502 }
    );
  }

  const discordJson = (await discordRes.json().catch(() => null)) as {
    id?: string;
    channel_id?: string;
  } | null;

  if (!discordJson?.id) {
    await supabase.from("guest_recruitments").delete().eq("id", recruitmentId);
    return NextResponse.json(
      { error: "Discord không trả về message.id hợp lệ." },
      { status: 502 }
    );
  }

  const finalChannelId = discordJson.channel_id ?? guestChannelId;
  await supabase
    .from("guest_recruitments")
    .update({
      channel_id: finalChannelId,
      message_id: discordJson.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", recruitmentId);

  return NextResponse.json(
    {
      ok: true,
      updated: false,
      recruitment: {
        id: recruitmentId,
        channel_id: finalChannelId,
        message_id: discordJson.id,
        status: "OPEN",
        slots: slotsToInsert.map((s) => ({
          slot_key: s.slot_key,
          max_slots: s.max_slots,
          filled_slots: 0,
        })),
        total_filled: 0,
        total_max: totalMax,
        message_url: `https://discord.com/channels/${guildId}/${finalChannelId}/${discordJson.id}`,
      },
    },
    { status: 201 }
  );
}
