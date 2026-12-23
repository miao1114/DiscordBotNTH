import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  MANUAL_DISCORD_ID_PREFIX,
  SECTS,
  SectCode,
  isManualTextDiscordId,
} from "@shared/constants";
import { isCountableFormation } from "@shared/rosterPriority";
import { verifyLeaderAccessForGuild } from "@/lib/discordAuth";
import { awardFormationRankPointsOnWeb } from "@/lib/rankPointsServer";
import { getSessionFromCookies } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { recomputeGuildPlayerSynergy } from "@/lib/synergyServer";

const ALLOWED_STATUSES = new Set(["OPEN", "LOCKED", "PUBLISHED"]);
const SNOWFLAKE_REGEX = /^\d{15,25}$/;

function isValidSectCode(code: unknown): code is SectCode {
  return typeof code === "string" && Object.prototype.hasOwnProperty.call(SECTS, code);
}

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
    .select("id, guild_id, event_type, status")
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

  if (!ALLOWED_STATUSES.has(event.status as string)) {
    return NextResponse.json(
      {
        error:
          "Không thể thêm người vào sự kiện đã Lưu trữ hoặc đã hủy (chỉ hỗ trợ OPEN, LOCKED, PUBLISHED).",
      },
      { status: 400 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Dữ liệu gửi lên không đúng định dạng JSON." },
      { status: 400 }
    );
  }

  const mode = body.mode;
  if (mode !== "MEMBER" && mode !== "MANUAL_TEXT") {
    return NextResponse.json(
      { error: "Chế độ thêm người (`mode`) phải là 'MEMBER' hoặc 'MANUAL_TEXT'." },
      { status: 400 }
    );
  }

  const sectCodeRaw = body.sect_code;
  if (!isValidSectCode(sectCodeRaw)) {
    return NextResponse.json(
      { error: "Vui lòng chọn đúng 1 trong 8 môn phái." },
      { status: 400 }
    );
  }
  const sectCode: SectCode = sectCodeRaw;
  const nowIso = new Date().toISOString();

  if (mode === "MEMBER") {
    const discordId =
      typeof body.discord_id === "string" ? body.discord_id.trim() : "";
    if (!SNOWFLAKE_REGEX.test(discordId) || isManualTextDiscordId(discordId)) {
      return NextResponse.json(
        { error: "discord_id thành viên Discord không hợp lệ." },
        { status: 400 }
      );
    }

    const { data: existingSignup } = await supabase
      .from("event_signups")
      .select("discord_id, status, is_manual_add")
      .eq("event_id", eventId)
      .eq("guild_id", guildId)
      .eq("discord_id", discordId)
      .maybeSingle();

    if (
      existingSignup &&
      existingSignup.status === "JOIN" &&
      existingSignup.is_manual_add === false
    ) {
      return NextResponse.json(
        { error: "Thành viên này đã báo danh tham gia rồi." },
        { status: 409 }
      );
    }

    let ingameName =
      typeof body.ingame_name === "string" ? body.ingame_name.trim() : "";
    if (!ingameName) {
      const { data: profile } = await supabase
        .from("member_profiles")
        .select("ingame_name")
        .eq("guild_id", guildId)
        .eq("discord_id", discordId)
        .maybeSingle();
      ingameName = (profile?.ingame_name as string | undefined)?.trim() ?? "";
    }

    if (!ingameName) {
      return NextResponse.json(
        { error: "Vui lòng nhập Tên In-game cho thành viên này." },
        { status: 400 }
      );
    }

    ingameName = ingameName.slice(0, 60);
    const isGuest =
      typeof body.is_guest === "boolean" ? body.is_guest : false;

    const { data: upserted, error: upsertErr } = await supabase
      .from("event_signups")
      .upsert(
        {
          event_id: eventId,
          guild_id: guildId,
          discord_id: discordId,
          ingame_name: ingameName,
          sect_code: sectCode,
          status: "JOIN",
          is_guest: isGuest,
          is_manual_add: true,
          added_by_discord_id: session.discordId,
          note: "Leader thêm tay",
          updated_at: nowIso,
        },
        { onConflict: "event_id,discord_id" }
      )
      .select(
        "id, event_id, guild_id, discord_id, ingame_name, sect_code, status, is_guest, is_manual_add, added_by_discord_id, note, signed_at, updated_at"
      )
      .single();

    if (upsertErr || !upserted) {
      console.error("[ManualSignup] Lỗi upsert MEMBER:", upsertErr?.message);
      return NextResponse.json(
        { error: "Không thể lưu thành viên vào danh sách báo danh." },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, signup: upserted });
  }

  // mode === "MANUAL_TEXT"
  let ingameName =
    typeof body.ingame_name === "string" ? body.ingame_name.trim() : "";
  if (!ingameName) {
    return NextResponse.json(
      { error: "Vui lòng nhập Tên In-game cho người nhập chay." },
      { status: 400 }
    );
  }
  ingameName = ingameName.slice(0, 60);

  const isGuest =
    typeof body.is_guest === "boolean"
      ? body.is_guest
      : event.event_type === "SCRIM";
  const generatedId = `${MANUAL_DISCORD_ID_PREFIX}${crypto.randomUUID()}`;

  const { data: inserted, error: insertErr } = await supabase
    .from("event_signups")
    .insert({
      event_id: eventId,
      guild_id: guildId,
      discord_id: generatedId,
      ingame_name: ingameName,
      sect_code: sectCode,
      status: "JOIN",
      is_guest: isGuest,
      is_manual_add: true,
      added_by_discord_id: session.discordId,
      note: "Leader thêm tay",
      signed_at: nowIso,
      updated_at: nowIso,
    })
    .select(
      "id, event_id, guild_id, discord_id, ingame_name, sect_code, status, is_guest, is_manual_add, added_by_discord_id, note, signed_at, updated_at"
    )
    .single();

  if (insertErr || !inserted) {
    console.error("[ManualSignup] Lỗi insert MANUAL_TEXT:", insertErr?.message);
    return NextResponse.json(
      { error: "Không thể thêm người nhập chay vào danh sách." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, signup: inserted });
}

export async function DELETE(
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
    .select("id, guild_id, event_type, status")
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

  if (!ALLOWED_STATUSES.has(event.status as string)) {
    return NextResponse.json(
      { error: "Không thể gỡ người khỏi sự kiện đã Lưu trữ hoặc đã hủy." },
      { status: 400 }
    );
  }

  let discordId = req.nextUrl.searchParams.get("discord_id")?.trim() ?? "";
  if (!discordId) {
    try {
      const body = (await req.json()) as { discord_id?: string };
      discordId = typeof body.discord_id === "string" ? body.discord_id.trim() : "";
    } catch {
      discordId = "";
    }
  }

  if (!discordId) {
    return NextResponse.json({ error: "Thiếu discord_id cần gỡ." }, { status: 400 });
  }

  const { data: existingSignup } = await supabase
    .from("event_signups")
    .select("discord_id, is_manual_add")
    .eq("event_id", eventId)
    .eq("guild_id", guildId)
    .eq("discord_id", discordId)
    .maybeSingle();

  if (!existingSignup) {
    return NextResponse.json(
      { error: "Không tìm thấy bản ghi báo danh cần gỡ." },
      { status: 404 }
    );
  }

  if (existingSignup.is_manual_add !== true) {
    return NextResponse.json(
      { error: "Chỉ có thể gỡ những người được Leader thêm tay (`is_manual_add = true`)." },
      { status: 400 }
    );
  }

  const { error: delSignupErr } = await supabase
    .from("event_signups")
    .delete()
    .eq("event_id", eventId)
    .eq("guild_id", guildId)
    .eq("discord_id", discordId)
    .eq("is_manual_add", true);

  if (delSignupErr) {
    console.error("[ManualSignup] Lỗi xóa event_signups:", delSignupErr.message);
    return NextResponse.json(
      { error: "Không thể gỡ người này khỏi danh sách." },
      { status: 500 }
    );
  }

  const { data: formRow } = await supabase
    .from("formations")
    .select("id, is_finalized, announced_message_id, announced_at")
    .eq("event_id", eventId)
    .eq("guild_id", guildId)
    .maybeSingle();

  if (formRow?.id) {
    await supabase
      .from("formation_slots")
      .delete()
      .eq("formation_id", formRow.id)
      .eq("discord_id", discordId);

    if (
      isCountableFormation(
        formRow as {
          is_finalized: boolean;
          announced_message_id: string | null;
          announced_at: string | null;
        },
        event.status as string
      )
    ) {
      try {
        await recomputeGuildPlayerSynergy(guildId);
      } catch (err) {
        console.error("[ManualSignup] Cảnh báo recompute player_synergy:", err);
      }
      try {
        await awardFormationRankPointsOnWeb({
          guildId,
          formationId: formRow.id as string,
          eventType: event.event_type as "BANG_CHIEN" | "SCRIM",
        });
      } catch (err) {
        console.error("[ManualSignup] Cảnh báo đồng bộ điểm Rank:", err);
      }
    }
  }

  return NextResponse.json({ ok: true, removedDiscordId: discordId });
}
