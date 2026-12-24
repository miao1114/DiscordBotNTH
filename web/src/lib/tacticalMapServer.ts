import { createDefaultBangChienLayout, parseLayoutConfig } from "@shared/divisionConfig";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { buildUnits, MapEvent, parseTokens, ViewMode } from "@/lib/tacticalMap";

export const mapTopic = (roomToken: string) => `map:${roomToken}`;

export async function loadTacticalMap(eventId: string) {
  const supabase = getSupabaseAdmin();
  const [formation, saved] = await Promise.all([
    supabase.from("formations").select("id, layout_config").eq("event_id", eventId).maybeSingle(),
    supabase
      .from("tactical_maps")
      .select("view_mode, tokens_json, room_token, room_enabled, room_expires_at")
      .eq("event_id", eventId)
      .maybeSingle(),
  ]);

  const slots = formation.data
    ? (
        await supabase
          .from("formation_slots")
          .select("team_index, ingame_name, is_team_lead, slot_index")
          .eq("formation_id", formation.data.id)
          .gte("team_index", 1)
          .order("slot_index")
      ).data ?? []
    : [];

  const row = saved.data;
  const open = Boolean(
    row?.room_enabled && row.room_token && Date.parse(row.room_expires_at) > Date.now()
  );
  return {
    units: buildUnits(
      parseLayoutConfig(formation.data?.layout_config) ?? createDefaultBangChienLayout(),
      slots
    ),
    viewMode: (row?.view_mode ?? "DIVISION") as ViewMode,
    tokens: parseTokens(row?.tokens_json) ?? [],
    roomToken: open ? (row!.room_token as string) : null,
  };
}

/** Phát qua REST bằng service_role; người xem không có quyền gửi vào kênh private. */
export async function broadcastMapEvent(roomToken: string, event: MapEvent) {
  const supabase = getSupabaseAdmin();
  const channel = supabase.channel(mapTopic(roomToken), { config: { private: true } });
  try {
    await channel.httpSend("map", event);
  } finally {
    await supabase.removeChannel(channel);
  }
}
