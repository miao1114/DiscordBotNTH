import {
  COUNTABLE_EVENT_STATUSES,
  EventStatus,
  GuildSynergyStore,
  HistoricalFormationRecord,
  HistoricalFormationSlot,
  PlayerSynergyRow,
  RecomputeSynergyResult,
  recomputeGuildPlayerSynergyWithStore,
} from "../../../shared/rosterPriority";
import { supabase } from "../config/supabase";

const QUERY_CHUNK_SIZE = 200;
const UPSERT_CHUNK_SIZE = 500;

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

const supabaseSynergyStore: GuildSynergyStore = {
  async loadCountableFormationData(guildId: string): Promise<{
    formations: HistoricalFormationRecord[];
    slots: HistoricalFormationSlot[];
  }> {
    const { data: eventsData, error: eventsErr } = await supabase
      .from("events")
      .select("id, status")
      .eq("guild_id", guildId)
      .in("status", [...COUNTABLE_EVENT_STATUSES]);

    if (eventsErr) {
      throw new Error(`Không thể truy vấn events để tính synergy: ${eventsErr.message}`);
    }

    const eventRows = (eventsData ?? []) as Array<{ id: string; status: EventStatus }>;
    if (eventRows.length === 0) {
      return { formations: [], slots: [] };
    }

    const eventStatusById = new Map<string, EventStatus>();
    const eventIds: string[] = [];
    for (const ev of eventRows) {
      eventStatusById.set(ev.id, ev.status);
      eventIds.push(ev.id);
    }

    const formations: HistoricalFormationRecord[] = [];
    for (const eventChunk of chunkArray(eventIds, QUERY_CHUNK_SIZE)) {
      const { data: formationRows, error: formErr } = await supabase
        .from("formations")
        .select(
          "id, event_id, guild_id, is_finalized, finalized_at, announced_message_id, announced_at"
        )
        .eq("guild_id", guildId)
        .eq("is_finalized", true)
        .not("announced_message_id", "is", null)
        .not("announced_at", "is", null)
        .in("event_id", eventChunk);

      if (formErr) {
        throw new Error(`Không thể truy vấn formations để tính synergy: ${formErr.message}`);
      }

      for (const row of (formationRows ?? []) as Array<{
        id: string;
        event_id: string;
        guild_id: string;
        is_finalized: boolean;
        finalized_at: string | null;
        announced_message_id: string | null;
        announced_at: string | null;
      }>) {
        formations.push({
          ...row,
          event_status: eventStatusById.get(row.event_id) ?? null,
        });
      }
    }

    if (formations.length === 0) {
      return { formations: [], slots: [] };
    }

    const formationIds = formations.map((f) => f.id);
    const slots: HistoricalFormationSlot[] = [];

    for (const formChunk of chunkArray(formationIds, QUERY_CHUNK_SIZE)) {
      const { data: slotRows, error: slotErr } = await supabase
        .from("formation_slots")
        .select("formation_id, division_index, team_index, slot_index, discord_id")
        .in("formation_id", formChunk)
        .gt("team_index", 0)
        .not("discord_id", "is", null);

      if (slotErr) {
        throw new Error(`Không thể truy vấn formation_slots để tính synergy: ${slotErr.message}`);
      }

      for (const slot of (slotRows ?? []) as HistoricalFormationSlot[]) {
        slots.push(slot);
      }
    }

    return { formations, slots };
  },

  async replaceGuildSynergyRows(guildId: string, rows: PlayerSynergyRow[]): Promise<void> {
    const { data: existingRows, error: existingErr } = await supabase
      .from("player_synergy")
      .select("player_a_discord_id, player_b_discord_id")
      .eq("guild_id", guildId);

    if (existingErr) {
      throw new Error(`Không thể đọc player_synergy hiện tại: ${existingErr.message}`);
    }

    for (const rowChunk of chunkArray(rows, UPSERT_CHUNK_SIZE)) {
      const { error: upsertErr } = await supabase.from("player_synergy").upsert(rowChunk, {
        onConflict: "guild_id,player_a_discord_id,player_b_discord_id",
      });

      if (upsertErr) {
        throw new Error(`Không thể cập nhật player_synergy: ${upsertErr.message}`);
      }
    }

    if (rows.length === 0) {
      if ((existingRows ?? []).length > 0) {
        const { error: deleteAllErr } = await supabase
          .from("player_synergy")
          .delete()
          .eq("guild_id", guildId);

        if (deleteAllErr) {
          throw new Error(`Không thể dọn sạch player_synergy: ${deleteAllErr.message}`);
        }
      }
      return;
    }

    const activePairKeys = new Set<string>(
      rows.map((r) => `${r.player_a_discord_id}::${r.player_b_discord_id}`)
    );

    const stalePairs = ((existingRows ?? []) as Array<{
      player_a_discord_id: string;
      player_b_discord_id: string;
    }>).filter(
      (row) => !activePairKeys.has(`${row.player_a_discord_id}::${row.player_b_discord_id}`)
    );

    for (const stale of stalePairs) {
      const { error: delErr } = await supabase
        .from("player_synergy")
        .delete()
        .eq("guild_id", guildId)
        .eq("player_a_discord_id", stale.player_a_discord_id)
        .eq("player_b_discord_id", stale.player_b_discord_id);

      if (delErr) {
        throw new Error(`Không thể xóa cặp player_synergy cũ: ${delErr.message}`);
      }
    }
  },
};

/**
 * Tính toán lại toàn bộ bảng `player_synergy` cho một `guild_id` một cách idempotent.
 * Chỉ tính các trận có `formations.is_finalized = true`, đã gửi Discord thành công
 * (`announced_message_id IS NOT NULL` & `announced_at IS NOT NULL`), và
 * `events.status IN ('PUBLISHED', 'ARCHIVED')`.
 */
export async function recomputeGuildPlayerSynergy(
  guildId: string
): Promise<RecomputeSynergyResult> {
  return recomputeGuildPlayerSynergyWithStore(guildId, supabaseSynergyStore);
}
