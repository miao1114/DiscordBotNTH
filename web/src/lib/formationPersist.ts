import {
  SECTS,
  SectCode,
  TEAM_RULES,
  normalizeAssignedSkill,
  normalizeSlotNote,
} from "@shared/constants";
import { FormationDivisionConfig, parseLayoutConfig } from "@shared/divisionConfig";
import { getSupabaseAdmin } from "./supabaseAdmin";

export interface IncomingFormationSlot {
  divisionIndex: number;
  teamIndex: number;
  slotIndex: number;
  discordId: string;
  ingameName: string;
  sectCode: SectCode;
  isGuest: boolean;
  assignedSkill: string | null;
  note: string | null;
  isTeamLead: boolean;
}

export interface SaveFormationInput {
  eventId: string;
  guildId: string;
  layoutConfig: unknown;
  slots: unknown;
  globalNotes?: string | null;
  updatedByDiscordId: string;
}

export type SaveFormationResult =
  | {
      ok: true;
      formationId: string;
      layoutConfig: FormationDivisionConfig[];
      savedSlotCount: number;
      updatedAt: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

function isValidSectCode(code: unknown): code is SectCode {
  return typeof code === "string" && Object.prototype.hasOwnProperty.call(SECTS, code);
}

export async function saveFormationDraft(
  input: SaveFormationInput
): Promise<SaveFormationResult> {
  const layoutConfig = parseLayoutConfig(input.layoutConfig);
  if (!layoutConfig) {
    return {
      ok: false,
      status: 400,
      error: "Cấu trúc Chiến thuật Đoàn (`layoutConfig`) không hợp lệ.",
    };
  }

  if (!Array.isArray(input.slots)) {
    return {
      ok: false,
      status: 400,
      error: "Danh sách vị trí (`slots`) phải là một mảng.",
    };
  }

  // Tạo map kiểm tra nhanh tọa độ 1-based hợp lệ theo layoutConfig
  const validTeamToDiv = new Map<number, { divisionIndex: number; divisionKey: string }>();
  for (const div of layoutConfig) {
    for (const team of div.teams) {
      validTeamToDiv.set(team.teamIndex, {
        divisionIndex: div.divisionIndex,
        divisionKey: div.divisionKey,
      });
    }
  }

  const seenCoords = new Set<string>();
  const seenDiscordIds = new Set<string>();
  const validatedSlots: Array<IncomingFormationSlot & { divisionKey: string }> = [];

  for (const raw of input.slots) {
    if (!raw || typeof raw !== "object") {
      return { ok: false, status: 400, error: "Có phần tử slot không hợp lệ." };
    }
    const s = raw as Record<string, unknown>;

    const divisionIndex = Number(s.divisionIndex);
    const teamIndex = Number(s.teamIndex);
    const slotIndex = Number(s.slotIndex);

    if (
      !Number.isInteger(divisionIndex) ||
      divisionIndex < 1 ||
      !Number.isInteger(teamIndex) ||
      teamIndex < 1 ||
      !Number.isInteger(slotIndex) ||
      slotIndex < 1 ||
      slotIndex > TEAM_RULES.TEAM_SIZE
    ) {
      return {
        ok: false,
        status: 400,
        error: "Tọa độ slot phải là số nguyên 1-based (teamIndex >= 1, slotIndex từ 1..6).",
      };
    }

    const expectedDiv = validTeamToDiv.get(teamIndex);
    if (!expectedDiv || expectedDiv.divisionIndex !== divisionIndex) {
      return {
        ok: false,
        status: 400,
        error: `Team ${teamIndex} không khớp với Đoàn ${divisionIndex} trong layoutConfig.`,
      };
    }

    if (typeof s.discordId !== "string" || s.discordId.trim().length === 0) {
      continue;
    }
    const discordId = s.discordId.trim();

    if (typeof s.ingameName !== "string" || s.ingameName.trim().length === 0) {
      return {
        ok: false,
        status: 400,
        error: `Thiếu tên In-game cho người chơi ${discordId}.`,
      };
    }

    if (!isValidSectCode(s.sectCode)) {
      return {
        ok: false,
        status: 400,
        error: `Môn phái không hợp lệ cho ${s.ingameName}.`,
      };
    }

    const coordKey = `${divisionIndex}:${teamIndex}:${slotIndex}`;
    if (seenCoords.has(coordKey)) {
      return {
        ok: false,
        status: 400,
        error: `Trùng tọa độ vị trí (${coordKey}).`,
      };
    }
    seenCoords.add(coordKey);

    if (seenDiscordIds.has(discordId)) {
      return {
        ok: false,
        status: 400,
        error: `Người chơi ${s.ingameName} bị xếp trùng ở nhiều vị trí.`,
      };
    }
    seenDiscordIds.add(discordId);

    const assignedSkill = normalizeAssignedSkill(
      typeof s.assignedSkill === "string" ? s.assignedSkill : null
    );
    const note = normalizeSlotNote(typeof s.note === "string" ? s.note : null);

    validatedSlots.push({
      divisionIndex,
      divisionKey: expectedDiv.divisionKey,
      teamIndex,
      slotIndex,
      discordId,
      ingameName: s.ingameName.trim().slice(0, 60),
      sectCode: s.sectCode,
      isGuest: Boolean(s.isGuest),
      assignedSkill,
      note,
      isTeamLead: Boolean(s.isTeamLead),
    });
  }

  const supabase = getSupabaseAdmin();
  const nowIso = new Date().toISOString();
  const cleanNotes =
    typeof input.globalNotes === "string" && input.globalNotes.trim().length > 0
      ? input.globalNotes.trim().slice(0, 1000)
      : null;

  // Giữ nguyên các trường is_finalized / finalized_at / announced_* cũ khi lưu nháp
  const { data: upsertedFormation, error: formErr } = await supabase
    .from("formations")
    .upsert(
      {
        event_id: input.eventId,
        guild_id: input.guildId,
        layout_config: layoutConfig,
        global_notes: cleanNotes,
        updated_by_discord_id: input.updatedByDiscordId,
        updated_at: nowIso,
      },
      { onConflict: "event_id" }
    )
    .select("id")
    .single();

  if (formErr || !upsertedFormation) {
    console.error("[FormationPersist] Lỗi upsert formations:", formErr?.message);
    return {
      ok: false,
      status: 500,
      error: "Không thể lưu thông tin bảng đội hình vào cơ sở dữ liệu.",
    };
  }

  const formationId = upsertedFormation.id as string;

  // Upsert các slot hiện có trước
  if (validatedSlots.length > 0) {
    const rowsToUpsert = validatedSlots.map((slot) => ({
      formation_id: formationId,
      division_index: slot.divisionIndex,
      division_key: slot.divisionKey,
      team_index: slot.teamIndex,
      slot_index: slot.slotIndex,
      discord_id: slot.discordId,
      ingame_name: slot.ingameName,
      sect_code: slot.sectCode,
      is_guest: slot.isGuest,
      assigned_skill: slot.assignedSkill,
      note: slot.note,
      is_team_lead: slot.isTeamLead,
    }));

    const { error: upsertSlotsErr } = await supabase
      .from("formation_slots")
      .upsert(rowsToUpsert, {
        onConflict: "formation_id,division_index,team_index,slot_index",
      });

    if (upsertSlotsErr) {
      console.error("[FormationPersist] Lỗi upsert formation_slots:", upsertSlotsErr.message);
      return {
        ok: false,
        status: 500,
        error: "Không thể lưu danh sách vị trí đội hình.",
      };
    }
  }

  // Sau khi upsert thành công mới xóa các tọa độ thừa không còn trong bảng
  const { data: existingSlots, error: readSlotsErr } = await supabase
    .from("formation_slots")
    .select("id, division_index, team_index, slot_index")
    .eq("formation_id", formationId);

  if (readSlotsErr) {
    console.error("[FormationPersist] Lỗi đọc formation_slots cũ:", readSlotsErr.message);
    return {
      ok: false,
      status: 500,
      error: "Đã lưu slot mới nhưng lỗi khi dọn dẹp slot cũ.",
    };
  }

  const staleIds = ((existingSlots ?? []) as Array<{
    id: string;
    division_index: number;
    team_index: number;
    slot_index: number;
  }>)
    .filter((row) => !seenCoords.has(`${row.division_index}:${row.team_index}:${row.slot_index}`))
    .map((row) => row.id);

  if (staleIds.length > 0) {
    const { error: deleteStaleErr } = await supabase
      .from("formation_slots")
      .delete()
      .in("id", staleIds);

    if (deleteStaleErr) {
      console.error("[FormationPersist] Lỗi xóa slot thừa:", deleteStaleErr.message);
      return {
        ok: false,
        status: 500,
        error: "Lỗi khi xóa các vị trí cũ đã gỡ khỏi đội hình.",
      };
    }
  }

  return {
    ok: true,
    formationId,
    layoutConfig,
    savedSlotCount: validatedSlots.length,
    updatedAt: nowIso,
  };
}
