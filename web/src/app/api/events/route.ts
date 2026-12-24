import { NextRequest, NextResponse } from "next/server";
import { SECTS, SectCode } from "@shared/constants";
import { verifyLeaderAccessForGuild } from "@/lib/discordAuth";
import { getSessionFromCookies } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { MATCH_BUCKET, MatchOutcome, MatchResultDto } from "@/lib/matchResult";

export async function GET(req: NextRequest) {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const guildId = req.nextUrl.searchParams.get("guildId")?.trim();
  if (!guildId) {
    return NextResponse.json({ error: "Thiếu tham số guildId." }, { status: 400 });
  }

  const access = await verifyLeaderAccessForGuild(guildId, session.discordId);
  if (!access.ok) {
    return NextResponse.json(
      { error: access.message, code: access.code },
      { status: access.status }
    );
  }

  const supabase = getSupabaseAdmin();

  // Tự động lưu trữ các trận PUBLISHED đã qua > 7 ngày (giữ nguyên toàn bộ lịch sử & synergy)
  try {
    const archiveCutoffIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    await supabase
      .from("events")
      .update({
        status: "ARCHIVED",
        updated_at: new Date().toISOString(),
      })
      .eq("guild_id", guildId)
      .eq("status", "PUBLISHED")
      .lt("start_time", archiveCutoffIso);
  } catch (err) {
    console.error("[EventsGET] Cảnh báo auto-archive:", err);
  }

  const { data: events, error: evErr } = await supabase
    .from("events")
    .select(
      "id, guild_id, event_type, title, start_time, lock_time, status, max_participants, created_at"
    )
    .eq("guild_id", guildId)
    .order("start_time", { ascending: false })
    .limit(100);

  if (evErr) {
    return NextResponse.json(
      { error: "Không thể tải danh sách sự kiện." },
      { status: 500 }
    );
  }

  const eventRows = events ?? [];
  if (eventRows.length === 0) {
    return NextResponse.json({ events: [] });
  }

  const eventIds = eventRows.map((e) => e.id as string);

  const [signupsRes, formationsRes] = await Promise.all([
    supabase
      .from("event_signups")
      .select("event_id, sect_code, status")
      .in("event_id", eventIds)
      .eq("status", "JOIN"),
    supabase
      .from("formations")
      .select("event_id, is_finalized, announced_message_id, announced_at, updated_at")
      .in("event_id", eventIds),
  ]);

  const countsByEvent = new Map<
    string,
    { totalJoin: number; tv: number; ty: number; dps: number }
  >();
  for (const s of (signupsRes.data ?? []) as Array<{
    event_id: string;
    sect_code: SectCode;
    status: string;
  }>) {
    let bucket = countsByEvent.get(s.event_id);
    if (!bucket) {
      bucket = { totalJoin: 0, tv: 0, ty: 0, dps: 0 };
      countsByEvent.set(s.event_id, bucket);
    }
    bucket.totalJoin += 1;
    const role = SECTS[s.sect_code]?.role;
    if (role === "HEALER") bucket.tv += 1;
    else if (role === "TANK") bucket.ty += 1;
    else bucket.dps += 1;
  }

  const formationByEvent = new Map<
    string,
    {
      is_finalized: boolean;
      announced_message_id: string | null;
      announced_at: string | null;
      updated_at: string;
    }
  >();
  for (const f of (formationsRes.data ?? []) as Array<{
    event_id: string;
    is_finalized: boolean;
    announced_message_id: string | null;
    announced_at: string | null;
    updated_at: string;
  }>) {
    formationByEvent.set(f.event_id, f);
  }

  // Chưa chạy migration thì danh sách vẫn hiện, chỉ không có kết quả
  const { data: resultRows, error: resultErr } = await supabase
    .from("match_results")
    .select("event_id, result, opponent_name, notes, screenshot_path")
    .in("event_id", eventIds);
  if (resultErr) console.error("[EventsGET] Không tải được match_results:", resultErr.message);

  const paths = (resultRows ?? []).flatMap((r) => (r.screenshot_path ? [r.screenshot_path as string] : []));
  const signed = paths.length
    ? (await supabase.storage.from(MATCH_BUCKET).createSignedUrls(paths, 3600)).data ?? []
    : [];
  const urlByPath = new Map(signed.map((s) => [s.path, s.signedUrl]));
  const resultByEvent = new Map<string, MatchResultDto>(
    (resultRows ?? []).map((r) => [
      r.event_id as string,
      {
        result: r.result as MatchOutcome,
        opponentName: r.opponent_name as string | null,
        notes: r.notes as string | null,
        screenshotUrl: urlByPath.get(r.screenshot_path as string) ?? null,
      },
    ])
  );

  const enriched = eventRows.map((ev) => {
    const id = ev.id as string;
    const counts = countsByEvent.get(id) ?? { totalJoin: 0, tv: 0, ty: 0, dps: 0 };
    const form = formationByEvent.get(id);
    const hasAnnounced = Boolean(
      form?.is_finalized && form?.announced_message_id && form?.announced_at
    );

    return {
      ...ev,
      counts,
      hasFormationDraft: Boolean(form),
      isFinalized: Boolean(form?.is_finalized),
      hasAnnounced,
      announcedAt: form?.announced_at ?? null,
      matchResult: resultByEvent.get(id) ?? null,
    };
  });

  return NextResponse.json({ events: enriched });
}
