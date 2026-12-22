"use client";

import React, { useEffect } from "react";
import { Check, Crown, Trash2, X } from "lucide-react";
import { SECTS } from "@shared/constants";
import { normalizeToVanSkill } from "@shared/validation";
import { PlacedSlotState } from "./types";

interface SlotEditPopoverProps {
  slot: PlacedSlotState | null;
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
  const currentSkill = normalizeToVanSkill(slot.assignedSkill);
  const coord = {
    divisionIndex: slot.divisionIndex,
    teamIndex: slot.teamIndex,
    slotIndex: slot.slotIndex,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-modal-in w-full max-w-sm rounded-2xl border border-white/10 bg-[#121622] p-4 shadow-2xl"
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
                {sect.name} • Team {slot.teamIndex} - Vị trí {slot.slotIndex}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-gray-400 hover:bg-gray-800 hover:text-white"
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

          {slot.sectCode === "TO_VAN" && (
            <div className="space-y-1.5 rounded-xl border border-pink-500/25 bg-pink-950/15 p-3">
              <div className="text-xs font-semibold text-pink-200">
                Chọn Skill Tố Vấn (1 chạm)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={currentSkill === "LUU_PHONG"}
                  onClick={() =>
                    onUpdateSlot(coord, { assignedSkill: "Lưu Phong" })
                  }
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs transition-all duration-150 ${
                    currentSkill === "LUU_PHONG"
                      ? "border-indigo-400 bg-indigo-500/20 font-semibold text-white ring-2 ring-indigo-500/30"
                      : "border-slate-700/70 bg-slate-900/70 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                  }`}
                >
                  {currentSkill === "LUU_PHONG" && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
                  )}
                  Lưu Phong
                </button>
                <button
                  type="button"
                  aria-pressed={currentSkill === "TRUONG_CA_DIEP_VU"}
                  onClick={() =>
                    onUpdateSlot(coord, { assignedSkill: "Trường Ca / Điệp Vũ" })
                  }
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs transition-all duration-150 ${
                    currentSkill === "TRUONG_CA_DIEP_VU"
                      ? "border-indigo-400 bg-indigo-500/20 font-semibold text-white ring-2 ring-indigo-500/30"
                      : "border-slate-700/70 bg-slate-900/70 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                  }`}
                >
                  {currentSkill === "TRUONG_CA_DIEP_VU" && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
                  )}
                  Trường Ca / Điệp Vũ
                </button>
              </div>
            </div>
          )}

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
