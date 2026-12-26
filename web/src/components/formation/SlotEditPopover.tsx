"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Crown, Trash2, X } from "lucide-react";
import {
  MAX_CUSTOM_SKILL_LENGTH,
  MAX_SLOT_NOTE_LENGTH,
  OPTIONAL_SKILL_CODES,
  PRIORITY_SKILL_CODES,
  SECTS,
  SKILLS,
  SkillCode,
  TO_VAN_SKILL_CODES,
  isCustomSkill,
  normalizeAssignedSkill,
  normalizeSkillCode,
  normalizeSlotNote,
} from "@shared/constants";
import { DivisionMode } from "@shared/divisionConfig";
import { PlacedSlotState, SlotAnchorRect } from "./types";

interface SlotEditPopoverProps {
  slot: PlacedSlotState | null;
  divisionMode?: DivisionMode;
  isMobileViewport: boolean;
  anchorRect: SlotAnchorRect | null;
  recentCustomSkills: readonly string[];
  onRememberCustomSkill?: (skill: string) => void;
  onClose: () => void;
  onUpdateSlot: (
    coord: { divisionIndex: number; teamIndex: number; slotIndex: number },
    patch: Partial<Pick<PlacedSlotState, "isTeamLead" | "assignedSkill" | "note">>
  ) => void;
  onRemoveToPool: (coord: {
    divisionIndex: number;
    teamIndex: number;
    slotIndex: number;
  }) => void;
}

const POPOVER_WIDTH = 360;
const VIEWPORT_MARGIN = 12;

export default function SlotEditPopover({
  slot,
  divisionMode,
  isMobileViewport,
  anchorRect,
  recentCustomSkills,
  onRememberCustomSkill,
  onClose,
  onUpdateSlot,
  onRemoveToPool,
}: SlotEditPopoverProps) {
  const [customSkillInput, setCustomSkillInput] = useState<string>("");
  const [noteInput, setNoteInput] = useState<string>("");
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number } | null>(
    null
  );
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const slotIdentity = slot
    ? `${slot.divisionIndex}:${slot.teamIndex}:${slot.slotIndex}:${slot.discordId}`
    : null;

  useEffect(() => {
    if (!slot) {
      setCustomSkillInput("");
      setNoteInput("");
      setPopoverPos(null);
      return;
    }
    setCustomSkillInput(
      slot.assignedSkill && isCustomSkill(slot.assignedSkill)
        ? slot.assignedSkill.trim()
        : ""
    );
    setNoteInput(slot.note ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotIdentity]);

  useEffect(() => {
    if (!slot) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [slot, onClose]);

  useLayoutEffect(() => {
    if (!slot || isMobileViewport) {
      setPopoverPos(null);
      return;
    }
    if (!anchorRect || !popoverRef.current) {
      setPopoverPos(null);
      return;
    }

    const updatePosition = () => {
      const el = popoverRef.current;
      if (!el) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = el.offsetWidth || POPOVER_WIDTH;
      const height = el.offsetHeight || 420;

      // Prefer right-aligned or left-aligned inside viewport margins
      let left = anchorRect.left;
      if (left + width > vw - VIEWPORT_MARGIN) {
        left = anchorRect.right - width;
      }
      left = Math.max(VIEWPORT_MARGIN, Math.min(left, vw - width - VIEWPORT_MARGIN));

      // Prefer opening below slot; flip above if insufficient space below
      const spaceBelow = vh - anchorRect.bottom - VIEWPORT_MARGIN;
      const spaceAbove = anchorRect.top - VIEWPORT_MARGIN;
      let top = anchorRect.bottom + 6;
      if (spaceBelow < height && spaceAbove > spaceBelow) {
        top = anchorRect.top - height - 6;
      }
      top = Math.max(VIEWPORT_MARGIN, Math.min(top, vh - height - VIEWPORT_MARGIN));

      setPopoverPos({ top, left });
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [slot, isMobileViewport, anchorRect, recentCustomSkills.length]);

  if (!slot) return null;

  const sect = SECTS[slot.sectCode];
  const currentBuiltInSkill = normalizeSkillCode(slot.assignedSkill);
  const currentCustomSkill =
    slot.assignedSkill && isCustomSkill(slot.assignedSkill)
      ? slot.assignedSkill.trim()
      : null;
  const hasNoSkill = currentBuiltInSkill === null && currentCustomSkill === null;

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

  const applyCustomSkill = () => {
    const normalized = normalizeAssignedSkill(customSkillInput);
    if (!normalized) {
      onUpdateSlot(coord, { assignedSkill: null });
      setCustomSkillInput("");
      return;
    }
    onUpdateSlot(coord, { assignedSkill: normalized });
    if (isCustomSkill(normalized)) {
      onRememberCustomSkill?.(normalized);
      setCustomSkillInput(normalized);
    } else {
      setCustomSkillInput("");
    }
  };

  const handleNoteChange = (nextVal: string) => {
    const capped = nextVal.slice(0, MAX_SLOT_NOTE_LENGTH);
    setNoteInput(capped);
    onUpdateSlot(coord, { note: normalizeSlotNote(capped) });
  };

  const editorBody = (
    <>
      {isMobileViewport && (
        <div className="mb-2 flex justify-center">
          <div className="h-1 w-10 rounded-full bg-slate-600/80" />
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-gray-800 pb-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <img
            src={`/icons/${sect.iconFile}`}
            alt={sect.name}
            className="h-8 w-8 shrink-0 object-contain"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-bold text-white">
              <span className="truncate">{slot.ingameName}</span>
              {slot.isGuest && (
                <span className="shrink-0 rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                  [Scrim]
                </span>
              )}
            </div>
            <div className="text-[11px] text-gray-400">
              {sect.name} • Team {slot.teamIndex}
              {divisionMode
                ? ` (${divisionMode === "TOWER" ? "Trụ" : "Công"})`
                : ""}{" "}
              - Ô #{slot.slotIndex}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-800 hover:text-white lg:min-h-0 lg:min-w-0 lg:p-1"
          aria-label="Đóng"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 space-y-3">
        {/* Toggle Lead */}
        <button
          type="button"
          aria-pressed={slot.isTeamLead}
          onClick={() => onUpdateSlot(coord, { isTeamLead: !slot.isTeamLead })}
          className={`flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs transition-all duration-150 lg:min-h-0 ${
            slot.isTeamLead
              ? "border-amber-400 bg-amber-500/15 font-semibold text-white ring-2 ring-amber-500/30"
              : "border-slate-700/70 bg-slate-900/70 text-slate-400 hover:border-slate-500 hover:text-slate-200"
          }`}
        >
          {slot.isTeamLead && <Check className="h-3.5 w-3.5 text-amber-300" />}
          <Crown className="h-4 w-4" />
          (Lead)
        </button>

        {/* Phần 1 — Chọn hoặc Tự nhập Tuyệt kĩ */}
        <div className="space-y-2.5 rounded-xl border border-slate-700/60 bg-slate-950/50 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-100">
              Chọn Tuyệt kĩ (1 người / 1 tuyệt kĩ)
            </div>
            <button
              type="button"
              aria-pressed={hasNoSkill}
              onClick={() => {
                onUpdateSlot(coord, { assignedSkill: null });
                setCustomSkillInput("");
              }}
              className={`min-h-[32px] rounded-md border px-2 py-0.5 text-[11px] transition-colors lg:min-h-0 ${
                hasNoSkill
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
                  const active = currentBuiltInSkill === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        onUpdateSlot(coord, { assignedSkill: active ? null : code });
                        if (!active) setCustomSkillInput("");
                      }}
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
                      className={`flex min-h-[40px] items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1.5 text-[11px] transition-all duration-150 lg:min-h-0 ${
                        active
                          ? "font-bold"
                          : "font-medium opacity-80 hover:opacity-100"
                      }`}
                    >
                      {active && <Check className="h-3 w-3 shrink-0" />}
                      <span className="truncate">{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Nhập tuyệt kĩ mới... */}
          <div className="space-y-2 border-t border-slate-800 pt-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="custom-skill-input"
                className="text-[11px] font-semibold text-slate-200"
              >
                Nhập tuyệt kĩ mới...
              </label>
              <span className="text-[10px] text-slate-400">
                {customSkillInput.trim().length}/{MAX_CUSTOM_SKILL_LENGTH}
              </span>
            </div>

            {recentCustomSkills.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {recentCustomSkills.map((skillLabel) => {
                  const active =
                    currentCustomSkill !== null &&
                    currentCustomSkill.toLowerCase() === skillLabel.toLowerCase();
                  return (
                    <button
                      key={skillLabel}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        if (active) {
                          onUpdateSlot(coord, { assignedSkill: null });
                          setCustomSkillInput("");
                        } else {
                          onUpdateSlot(coord, { assignedSkill: skillLabel });
                          setCustomSkillInput(skillLabel);
                          onRememberCustomSkill?.(skillLabel);
                        }
                      }}
                      className={`inline-flex min-h-[34px] max-w-[160px] items-center gap-1 rounded-md border border-dashed px-2 py-1 text-[11px] font-medium transition-colors lg:min-h-0 lg:py-0.5 ${
                        active
                          ? "border-slate-200 bg-slate-600/80 font-semibold text-white ring-1 ring-slate-300/40"
                          : "border-slate-400/60 bg-slate-700/60 text-slate-100 hover:bg-slate-700/90"
                      }`}
                    >
                      {active && <Check className="h-3 w-3 shrink-0" />}
                      <span className="truncate">{skillLabel}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <input
                id="custom-skill-input"
                type="text"
                value={customSkillInput}
                onChange={(e) =>
                  setCustomSkillInput(e.target.value.slice(0, MAX_CUSTOM_SKILL_LENGTH))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    applyCustomSkill();
                  }
                }}
                maxLength={MAX_CUSTOM_SKILL_LENGTH}
                placeholder="VD: Hỗn Nguyên..."
                className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-base text-slate-100 placeholder:text-slate-500 outline-none focus:border-slate-400 lg:min-h-0 lg:text-xs"
              />
              <button
                type="button"
                onClick={applyCustomSkill}
                className="min-h-[40px] shrink-0 whitespace-nowrap rounded-lg border border-slate-400/50 bg-slate-700/70 px-3 py-1.5 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-600/80 lg:min-h-0"
              >
                Áp dụng
              </button>
            </div>
          </div>
        </div>

        {/* Phần 2 — Ghi chú chiến thuật (Note dạng 2B) */}
        <div className="space-y-1.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.04] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="slot-note-input"
              className="text-xs font-semibold text-amber-200"
            >
              Ghi chú riêng (hiển thị dưới tên)
            </label>
            <span className="text-[10px] text-amber-200/70">
              {noteInput.trim().length}/{MAX_SLOT_NOTE_LENGTH}
            </span>
          </div>
          <div className="relative flex items-center">
            <input
              id="slot-note-input"
              type="text"
              value={noteInput}
              onChange={(e) => handleNoteChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onUpdateSlot(coord, { note: normalizeSlotNote(noteInput) });
                  onClose();
                }
              }}
              maxLength={MAX_SLOT_NOTE_LENGTH}
              placeholder="VD: Def Mid, Cầm cờ, Bắt Healer..."
              className="min-h-[40px] w-full rounded-lg border border-slate-700 bg-slate-900 py-1.5 pl-2.5 pr-9 text-base text-amber-100 placeholder:text-slate-500 outline-none focus:border-amber-400/70 lg:min-h-0 lg:text-xs"
            />
            {noteInput.length > 0 && (
              <button
                type="button"
                onClick={() => handleNoteChange("")}
                aria-label="Xóa ghi chú"
                title="Xóa ghi chú"
                className="absolute right-1.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => {
              onRemoveToPool(coord);
              onClose();
            }}
            className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 lg:min-h-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Gỡ khỏi team</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onUpdateSlot(coord, { note: normalizeSlotNote(noteInput) });
              onClose();
            }}
            className="min-h-[40px] shrink-0 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 lg:min-h-0"
          >
            Xong
          </button>
        </div>
      </div>
    </>
  );

  if (isMobileViewport) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-[2px]"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Chỉnh ô ${slot.ingameName}`}
          className="animate-sheet-up max-h-[88vh] w-full overflow-y-auto rounded-t-2xl border-t border-white/15 bg-[#121622] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2.5 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          {editorBody}
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/20"
      onClick={onClose}
    >
      <div
        ref={popoverRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Chỉnh ô ${slot.ingameName}`}
        style={
          popoverPos
            ? {
                position: "fixed",
                top: popoverPos.top,
                left: popoverPos.left,
                width: POPOVER_WIDTH,
              }
            : {
                position: "fixed",
                top: "50%",
                left: "50%",
                transform: "translate(-50%, -50%)",
                width: POPOVER_WIDTH,
              }
        }
        className="animate-modal-in max-h-[82vh] max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl border border-white/15 bg-[#121622] p-3.5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {editorBody}
      </div>
    </div>
  );
}
