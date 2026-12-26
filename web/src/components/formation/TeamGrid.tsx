"use client";

import React from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { AlertCircle, AlertTriangle, CheckCircle2, Crown, Loader2, Plus, SlidersHorizontal, X } from "lucide-react";
import {
  SECTS,
  TEAM_RULES,
  getSkillDisplay,
  normalizeSlotNote,
} from "@shared/constants";
import { FormationDivisionConfig, getDivisionMode } from "@shared/divisionConfig";
import { FormationValidationIssue } from "@shared/validation";
import { PlacedSlotState, SlotAnchorRect, TapSelection } from "./types";

interface TeamGridProps {
  layout: FormationDivisionConfig[];
  slots: PlacedSlotState[];
  issues: FormationValidationIssue[];
  activeDivisionFilter?: number | null;
  isShortRoster?: boolean;
  canManualAdd?: boolean;
  manualAddIds?: ReadonlySet<string>;
  removingDiscordId?: string | null;
  onQuickAddToSlot?: (coord: {
    divisionIndex: number;
    teamIndex: number;
    slotIndex: number;
    teamName: string;
  }) => void;
  onRemoveManualSignup?: (discordId: string, ingameName: string) => void;
  tapMode: boolean;
  tapSelection: TapSelection | null;
  onTapSlot: (coord: {
    divisionIndex: number;
    teamIndex: number;
    slotIndex: number;
    discordId: string | null;
  }) => void;
  onOpenSlotEditor: (
    slot: PlacedSlotState,
    anchorRect?: SlotAnchorRect | null
  ) => void;
}

function readAnchorRect(target: HTMLElement): SlotAnchorRect | null {
  const card = target.closest("[data-slot-card='1']") ?? target;
  const r = card.getBoundingClientRect();
  return {
    top: r.top,
    bottom: r.bottom,
    left: r.left,
    right: r.right,
    width: r.width,
    height: r.height,
  };
}

function SlotRow({
  divisionIndex,
  teamIndex,
  slotIndex,
  placed,
  isShortRoster,
  canManualAdd,
  isManualAdd,
  removing,
  tapMode,
  hasActiveTapSelection,
  isSelected,
  onTap,
  onQuickAdd,
  onRemoveManual,
  onEdit,
}: {
  divisionIndex: number;
  teamIndex: number;
  slotIndex: number;
  placed: PlacedSlotState | undefined;
  isShortRoster?: boolean;
  canManualAdd?: boolean;
  isManualAdd?: boolean;
  removing?: boolean;
  tapMode: boolean;
  hasActiveTapSelection: boolean;
  isSelected: boolean;
  onTap: () => void;
  onQuickAdd?: () => void;
  onRemoveManual?: () => void;
  onEdit: (anchorRect: SlotAnchorRect | null) => void;
}) {
  const dropId = `slot:${divisionIndex}:${teamIndex}:${slotIndex}`;
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: dropId,
    data: { kind: "SLOT", divisionIndex, teamIndex, slotIndex },
  });

  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({
    id: `placed:${divisionIndex}:${teamIndex}:${slotIndex}`,
    data: {
      kind: "SLOT",
      divisionIndex,
      teamIndex,
      slotIndex,
      discordId: placed?.discordId ?? null,
    },
    disabled: tapMode || !placed,
  });

  if (!placed) {
    return (
      <div
        ref={setDropRef}
        onClick={onTap}
        className={`flex min-h-[44px] items-center justify-between rounded-lg border border-dashed px-3 py-1 text-xs transition-all duration-150 lg:h-11 lg:py-0 ${
          isOver
            ? "border-indigo-400 bg-indigo-500/20 text-indigo-200 ring-2 ring-indigo-500/30"
            : isSelected
              ? "border-indigo-400 bg-indigo-500/15 text-indigo-200 ring-2 ring-indigo-500/25"
              : hasActiveTapSelection
                ? "border-indigo-400/60 bg-indigo-500/10 text-indigo-200 hover:border-indigo-400 hover:bg-indigo-500/15"
                : "border-slate-700/80 bg-slate-950/30 text-slate-500 hover:border-indigo-400/60 hover:bg-indigo-500/[0.06] hover:text-slate-300"
        } ${tapMode || hasActiveTapSelection ? "cursor-pointer" : ""}`}
      >
        <span className="font-medium">Ô #{slotIndex}</span>
        <div className="flex items-center gap-1.5">
          <span className={`text-[11px] ${isShortRoster ? "text-amber-400/80" : ""}`}>
            {isShortRoster ? "Trống • Cần tuyển" : "Trống"}
          </span>
          {canManualAdd && onQuickAdd && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onQuickAdd();
              }}
              title="Thêm người thẳng vào ô này"
              aria-label={`Thêm người vào ô ${slotIndex}`}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-indigo-500/30 bg-indigo-500/10 text-indigo-300 transition-colors hover:border-indigo-400 hover:bg-indigo-500/25 hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  const sect = SECTS[placed.sectCode];
  const skillDisplay = getSkillDisplay(placed.assignedSkill);
  const cleanNote = normalizeSlotNote(placed.note);

  return (
    <div
      data-slot-card="1"
      ref={(node) => {
        setDropRef(node);
        setDragRef(node);
      }}
      {...(tapMode ? {} : listeners)}
      {...(tapMode ? {} : attributes)}
      onClick={onTap}
      style={{ borderLeftColor: sect.colorHex, borderLeftWidth: 3 }}
      className={`group flex select-none items-center justify-between gap-2 rounded-lg border px-2.5 text-xs transition-all duration-150 ${
        cleanNote
          ? "min-h-[54px] py-1.5 lg:min-h-[52px] lg:h-auto lg:py-1.5"
          : "min-h-[44px] py-1 lg:h-11 lg:py-0"
      } ${
        isOver
          ? "border-indigo-400 bg-indigo-500/25 ring-2 ring-indigo-500/30"
          : isSelected
            ? "border-indigo-400 bg-indigo-500/20 ring-2 ring-indigo-500/35"
            : "border-white/[0.07] bg-[#141926] hover:border-slate-600/80 hover:bg-[#192030]"
      } ${isDragging ? "opacity-40" : "opacity-100"} ${
        tapMode ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <img
          src={`/icons/${sect.iconFile}`}
          alt={sect.shortName}
          className="h-5 w-5 shrink-0 object-contain"
        />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-semibold leading-tight text-slate-100">
              {placed.ingameName}
            </span>
            {placed.isGuest && (
              <span className="shrink-0 rounded-md border border-cyan-500/25 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300">
                [Scrim]
              </span>
            )}
            {isManualAdd && (
              <span className="shrink-0 rounded-md border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-200/80">
                Thêm tay
              </span>
            )}
          </div>
          {cleanNote && (
            <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[10px] leading-tight text-amber-300/90">
              <span className="shrink-0" aria-hidden="true">
                ✎
              </span>
              <span className="truncate italic">{cleanNote}</span>
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {placed.isTowerOverflow && (
          <span
            title="Dư từ Đoàn Trụ chuyển sang Đánh"
            className="rounded-md border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-300"
          >
            Trụ dư
          </span>
        )}
        {placed.isTowerFiller && (
          <span
            title="TT/CL bù vào khung Trụ"
            className="rounded-md border border-orange-500/25 bg-orange-500/10 px-1.5 py-0.5 text-[10px] font-medium text-orange-300"
          >
            Bù Trụ
          </span>
        )}
        {placed.isTeamLead && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onEdit(readAnchorRect(e.currentTarget));
            }}
            title="Team Lead"
            aria-label={`Chỉnh vai trò Lead cho ${placed.ingameName}`}
            className="inline-flex items-center rounded-md border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300 transition-colors hover:border-amber-400/60 hover:bg-amber-500/20"
          >
            <Crown className="h-3 w-3" />
          </button>
        )}
        {skillDisplay &&
          (skillDisplay.isCustom || !skillDisplay.meta ? (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onEdit(readAnchorRect(e.currentTarget));
              }}
              title={`Tuyệt kĩ tự nhập: ${skillDisplay.label}`}
              aria-label={`Đổi tuyệt kĩ cho ${placed.ingameName}`}
              className="max-w-[120px] shrink-0 truncate whitespace-nowrap rounded-md border border-dashed border-slate-400/60 bg-slate-700/60 px-1.5 py-0.5 text-[10px] font-semibold text-slate-100 transition-opacity hover:opacity-90"
            >
              {skillDisplay.label}
            </button>
          ) : (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onEdit(readAnchorRect(e.currentTarget));
              }}
              style={{
                borderColor: skillDisplay.meta.borderHex,
                background:
                  skillDisplay.meta.bgGradient ?? skillDisplay.meta.bgRgba,
                color: skillDisplay.meta.textHex,
              }}
              title="Đổi tuyệt kĩ"
              aria-label={`Đổi tuyệt kĩ cho ${placed.ingameName}`}
              className="max-w-[120px] shrink-0 truncate whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-opacity hover:opacity-90"
            >
              {skillDisplay.label}
            </button>
          ))}
        {isManualAdd && canManualAdd && onRemoveManual && (
          <button
            type="button"
            disabled={removing}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onRemoveManual();
            }}
            title="Gỡ người thêm tay"
            aria-label={`Gỡ ${placed.ingameName}`}
            className="rounded-md p-1 text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-300 disabled:opacity-40"
          >
            {removing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <X className="h-3.5 w-3.5" />
            )}
          </button>
        )}
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onEdit(readAnchorRect(e.currentTarget));
          }}
          title="Chỉnh tuyệt kĩ / ghi chú / gỡ"
          aria-label={`Chỉnh ô ${placed.ingameName}`}
          className="flex h-8 w-8 items-center justify-center rounded-md border border-white/[0.08] bg-slate-900/70 text-slate-300 transition-colors hover:bg-white/10 hover:text-white lg:h-auto lg:w-auto lg:border-transparent lg:bg-transparent lg:p-1 lg:text-slate-400"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export default function TeamGrid({
  layout,
  slots,
  issues,
  activeDivisionFilter = null,
  isShortRoster = false,
  canManualAdd = false,
  manualAddIds,
  removingDiscordId = null,
  onQuickAddToSlot,
  onRemoveManualSignup,
  tapMode,
  tapSelection,
  onTapSlot,
  onOpenSlotEditor,
}: TeamGridProps) {
  const slotMap = new Map<string, PlacedSlotState>();
  for (const s of slots) {
    slotMap.set(`${s.divisionIndex}:${s.teamIndex}:${s.slotIndex}`, s);
  }

  return (
    <div className="space-y-6">
      {layout
        .filter(
          (division) =>
            division.teams.length > 0 &&
            (activeDivisionFilter === null ||
              division.divisionIndex === activeDivisionFilter)
        )
        .map((division) => {
        const mode = getDivisionMode(division);
        const divIssues = issues.filter(
          (i) => i.divisionIndex === division.divisionIndex && i.scope === "DIVISION"
        );
        const divHasErr = divIssues.some((i) => i.level === "error");
        const divHasWarn = divIssues.some((i) => i.level === "warning");

        const divPlacedCount = slots.filter(
          (s) => s.divisionIndex === division.divisionIndex
        ).length;

        return (
          <section
            key={`${division.divisionIndex}-${division.divisionKey}`}
            className="rounded-2xl border border-white/[0.08] bg-[#121622] p-3 sm:p-4 lg:p-5"
          >
            {/* Header Đoàn */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-gray-800 pb-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-indigo-500/20 px-2 py-0.5 text-xs font-bold text-indigo-300">
                  Đoàn {division.divisionIndex}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    mode === "TOWER"
                      ? "bg-amber-500/20 text-amber-300"
                      : "bg-sky-500/20 text-sky-300"
                  }`}
                >
                  {mode === "TOWER" ? "TRỤ" : "ĐÁNH"}
                </span>
                <h3 className="text-sm font-bold text-white sm:text-base">{division.name}</h3>
                <span className="text-xs text-gray-400">
                  ({divPlacedCount}/{division.teams.length * TEAM_RULES.TEAM_SIZE})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {divPlacedCount > 0 && !divHasErr && !divHasWarn && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Đoàn hợp lệ
                  </span>
                )}
                {divIssues.map((iss, idx) => (
                  <span
                    key={idx}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 ${
                      iss.level === "error"
                        ? "bg-rose-500/20 text-rose-200"
                        : "bg-amber-500/20 text-amber-200"
                    }`}
                  >
                    {iss.level === "error" ? (
                      <AlertCircle className="h-3.5 w-3.5" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5" />
                    )}
                    {iss.message}
                  </span>
                ))}
              </div>
            </div>

            {/* Grid các Team */}
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-3.5 xl:grid-cols-2">
              {division.teams.map((team) => {
                const teamIssues = issues.filter(
                  (i) =>
                    i.divisionIndex === division.divisionIndex &&
                    i.teamIndex === team.teamIndex
                );
                const teamCount = slots.filter(
                  (s) =>
                    s.divisionIndex === division.divisionIndex &&
                    s.teamIndex === team.teamIndex
                ).length;

                const hasErr = teamIssues.some((i) => i.level === "error");
                const hasWarn = teamIssues.some((i) => i.level === "warning");

                const badgeCls =
                  teamCount === 0
                    ? "bg-gray-800 text-gray-400"
                    : hasErr
                      ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                      : hasWarn
                        ? "bg-amber-500/20 text-amber-200 border border-amber-500/40"
                        : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40";

                return (
                  <div
                    key={team.teamIndex}
                    className="rounded-xl border border-white/[0.07] bg-[#0d1018] p-2.5 lg:p-3.5"
                  >
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-100 sm:text-sm">
                        {team.name}
                      </div>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeCls}`}>
                        {teamCount}/{TEAM_RULES.TEAM_SIZE}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {[1, 2, 3, 4, 5, 6].map((slotIdx) => {
                        const placed = slotMap.get(
                          `${division.divisionIndex}:${team.teamIndex}:${slotIdx}`
                        );
                        const isSelected =
                          tapSelection?.kind === "SLOT" &&
                          tapSelection.divisionIndex === division.divisionIndex &&
                          tapSelection.teamIndex === team.teamIndex &&
                          tapSelection.slotIndex === slotIdx;

                        return (
                          <SlotRow
                            key={slotIdx}
                            divisionIndex={division.divisionIndex}
                            teamIndex={team.teamIndex}
                            slotIndex={slotIdx}
                            placed={placed}
                            isShortRoster={isShortRoster}
                            canManualAdd={canManualAdd}
                            isManualAdd={
                              Boolean(placed?.isManualAdd) ||
                              Boolean(placed && manualAddIds?.has(placed.discordId))
                            }
                            removing={Boolean(placed && removingDiscordId === placed.discordId)}
                            tapMode={tapMode}
                            hasActiveTapSelection={Boolean(tapSelection)}
                            isSelected={isSelected}
                            onTap={() =>
                              onTapSlot({
                                divisionIndex: division.divisionIndex,
                                teamIndex: team.teamIndex,
                                slotIndex: slotIdx,
                                discordId: placed?.discordId ?? null,
                              })
                            }
                            onQuickAdd={
                              onQuickAddToSlot
                                ? () =>
                                    onQuickAddToSlot({
                                      divisionIndex: division.divisionIndex,
                                      teamIndex: team.teamIndex,
                                      slotIndex: slotIdx,
                                      teamName: team.name,
                                    })
                                : undefined
                            }
                            onRemoveManual={
                              placed && onRemoveManualSignup
                                ? () => onRemoveManualSignup(placed.discordId, placed.ingameName)
                                : undefined
                            }
                            onEdit={(anchorRect) => {
                              if (placed) onOpenSlotEditor(placed, anchorRect);
                            }}
                          />
                        );
                      })}
                    </div>

                    {teamIssues.length > 0 && (
                      <div className="mt-2.5 space-y-1 border-t border-gray-800/80 pt-2">
                        {teamIssues.map((iss, idx) => (
                          <div
                            key={idx}
                            className={`flex items-start gap-1.5 text-[11px] ${
                              iss.level === "error" ? "text-rose-300" : "text-amber-300"
                            }`}
                          >
                            {iss.level === "error" ? (
                              <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                            ) : (
                              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                            )}
                            <span>{iss.message}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
