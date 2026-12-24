"use client";

import React, { useEffect } from "react";
import { Check, Crown, Trash2, X } from "lucide-react";
import {
  OPTIONAL_SKILL_CODES,
  PRIORITY_SKILL_CODES,
  SECTS,
  SKILLS,
  SkillCode,
  TO_VAN_SKILL_CODES,
  normalizeSkillCode,
} from "@shared/constants";
import { DivisionMode } from "@shared/divisionConfig";
import { PlacedSlotState } from "./types";

interface SlotEditPopoverProps {
  slot: PlacedSlotState | null;
  divisionMode?: DivisionMode;
  onClose: () => void;
  onUpdateSlot: (
    coord: { divisionIndex: number; teamIndex: number; slotIndex: number },
    patch: Partial<Pick<PlacedSlotState, "isTeamLead" | "assignedSkill">>
  ) => void;
  onRemoveToPool: (coord: {
    divisionIndex: number;
    teamIndex: number;
    slotIndex: number;
  }) => void;
}

export default function SlotEditPopover({
  slot,
  divisionMode,
  onClose,
  onUpdateSlot,
  onRemoveToPool,
}: SlotEditPopoverProps) {
  useEffect(() => {
    if (!slot) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [slot, onClose]);

  if (!slot) return null;

  const sect = SECTS[slot.sectCode];
  const currentSkill = normalizeSkillCode(slot.assignedSkill);
  const coord = {
    divisionIndex: slot.divisionIndex,
    teamIndex: slot.teamIndex,
    slotIndex: slot.slotIndex,
  };

  const groups: Array<{
    key: string;
    title: string;
    codes: readonly SkillCode[];
  }> =
    slot.sectCode === "TO_VAN"
      ? [
          { key: "TO_VAN", title: "Tuyệt kĩ Tố Vấn", codes: TO_VAN_SKILL_CODES },
          {
            key: "PRIORITY",
            title: "Ưu tiên theo Đoàn (Trụ / Công)",
            codes: PRIORITY_SKILL_CODES,
          },
          { key: "OPTIONAL", title: "Tùy chọn khác", codes: OPTIONAL_SKILL_CODES },
        ]
      : [
          {
            key: "PRIORITY",
            title: "Ưu tiên theo Đoàn (Trụ / Công)",
            codes: PRIORITY_SKILL_CODES,
          },
          { key: "OPTIONAL", title: "Tùy chọn khác", codes: OPTIONAL_SKILL_CODES },
          { key: "TO_VAN", title: "Nhóm Tố Vấn", codes: TO_VAN_SKILL_CODES },
        ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-modal-in max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-[#121622] p-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-800 pb-3">
          <div className="flex items-center gap-2.5">
            <img
              src={`/icons/${sect.iconFile}`}
              alt={sect.name}
              className="h-8 w-8 object-contain"
            />
            <div>
              <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                {slot.ingameName}
                {slot.isGuest && (
                  <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                    [Scrim]
                  </span>
                )}
              </div>
              <div className="text-xs text-gray-400">
                {sect.name} • Team {slot.teamIndex}
                {divisionMode
                  ? ` (${divisionMode === "TOWER" ? "Trụ" : "Công"})`
                  : ""}{" "}
                - Vị trí {slot.slotIndex}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-gray-400 hover:bg-gray-800 hover:text-white"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <button
            type="button"
            aria-pressed={slot.isTeamLead}
            onClick={() =>
              onUpdateSlot(coord, { isTeamLead: !slot.isTeamLead })
            }
            className={`flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs transition-all duration-150 ${
              slot.isTeamLead
                ? "border-amber-400 bg-amber-500/15 font-semibold text-white ring-2 ring-amber-500/30"
                : "border-slate-700/70 bg-slate-900/70 text-slate-400 hover:border-slate-500 hover:text-slate-200"
            }`}
          >
            {slot.isTeamLead && <Check className="h-3.5 w-3.5 text-amber-300" />}
            <Crown className="h-4 w-4" />
            (Lead)
          </button>

          {/* Picker Tuyệt kĩ cho toàn bộ 8 môn phái (1 người / 1 tuyệt kĩ) */}
          <div className="space-y-3 rounded-xl border border-slate-700/60 bg-slate-950/50 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-100">
                Chọn Tuyệt kĩ (1 người / 1 tuyệt kĩ)
              </div>
              <button
                type="button"
                aria-pressed={currentSkill === null}
                onClick={() => onUpdateSlot(coord, { assignedSkill: null })}
                className={`rounded-md border px-2 py-0.5 text-[11px] transition-colors ${
                  currentSkill === null
                    ? "border-slate-400 bg-slate-700/60 font-semibold text-white"
                    : "border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                }`}
              >
                Không gắn
              </button>
            </div>

            {groups.map((group) => (
              <div key={group.key} className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-400">
                  {group.title}
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {group.codes.map((code) => {
                    const meta = SKILLS[code];
                    const active = currentSkill === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateSlot(coord, { assignedSkill: code })
                        }
                        style={
                          active
                            ? {
                                borderColor: meta.borderHex,
                                background: meta.bgGradient ?? meta.bgRgba,
                                color: meta.textHex,
                                boxShadow: `0 0 0 1px ${meta.borderHex}66`,
                              }
                            : {
                                borderColor: `${meta.borderHex}55`,
                                background: "rgba(15, 23, 42, 0.7)",
                                color: meta.textHex,
                              }
                        }
                        className={`flex items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-2 py-2 text-[11px] transition-all duration-150 ${
                          active
                            ? "font-bold"
                            : "font-medium opacity-80 hover:opacity-100"
                        }`}
                      >
                        {active && <Check className="h-3 w-3 shrink-0" />}
                        <span>{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              onRemoveToPool(coord);
              onClose();
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
          >
            <Trash2 className="h-4 w-4" />
            Gỡ khỏi team (trả về Pool)
          </button>
        </div>
      </div>
    </div>
  );
}
