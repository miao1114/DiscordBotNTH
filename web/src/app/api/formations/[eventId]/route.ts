import { NextRequest, NextResponse } from "next/server";
import { isCountableFormation } from "@shared/rosterPriority";
import { verifyLeaderAccessForGuild } from "@/lib/discordAuth";
import { saveFormationDraft } from "@/lib/formationPersist";
import { awardFormationRankPointsOnWeb } from "@/lib/rankPointsServer";
import { getSessionFromCookies } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { recomputeGuildPlayerSynergy } from "@/lib/synergyServer";

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ eventId: string }> }
) {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }

  const { eventId } = await context.params;
  const supabase = getSupabaseAdmin();
  const { data: event } = await supabase
    .from("events")
    .select("id, guild_id, event_type, status")
    .eq("id", eventId)
    .maybeSingle();

  if (!event) {
    return NextResponse.json({ error: "Không tìm thấy sự kiện." }, { status: 404 });
  }

  const access = await verifyLeaderAccessForGuild(
    event.guild_id as string,
    session.discordId
  );
  if (!access.ok) {
    return NextResponse.json(
      { error: access.message, code: access.code },
      { status: access.status }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Dữ liệu gửi lên không đúng định dạng JSON." }, { status: 400 });
  }

  const result = await saveFormationDraft({
    eventId,
    guildId: access.guild.guild_id,
    layoutConfig: body.layoutConfig,
    slots: body.slots,
    globalNotes: typeof body.globalNotes === "string" ? body.globalNotes : null,
    updatedByDiscordId: session.discordId,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  // Nếu trận đã công bố trước đó, tự động tính lại synergy và đối soát điểm 2 chiều
  const { data: formMeta } = await supabase
    .from("formations")
    .select("id, is_finalized, announced_message_id, announced_at")
    .eq("id", result.formationId)
    .maybeSingle();

  let syncedPublishedFormation = false;
  if (
    formMeta &&
    isCountableFormation(
      formMeta as {
        is_finalized: boolean;
        announced_message_id: string | null;
        announced_at: string | null;
      },
      event.status as string
    )
  ) {
    syncedPublishedFormation = true;
    try {
      await recomputeGuildPlayerSynergy(access.guild.guild_id);
    } catch (err) {
      console.error("[FormationSave] Cảnh báo recompute player_synergy:", err);
    }
    try {
      await awardFormationRankPointsOnWeb({
        guildId: access.guild.guild_id,
        formationId: result.formationId,
        eventType: event.event_type as "BANG_CHIEN" | "SCRIM",
      });
    } catch (err) {
      console.error("[FormationSave] Cảnh báo đồng bộ điểm Rank Bang Hội:", err);
    }
  }

  return NextResponse.json({
    ok: true,
    formationId: result.formationId,
    savedSlotCount: result.savedSlotCount,
    updatedAt: result.updatedAt,
    syncedPublishedFormation,
  });
}
