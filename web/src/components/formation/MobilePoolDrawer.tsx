"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Loader2,
  Plus,
  Repeat,
  Search,
  Shield,
  Undo2,
  Users,
  X,
} from "lucide-react";
import {
  SECT_LIST,
  SECTS,
  SectCode,
  TEAM_RULES,
  isManualTextDiscordId,
} from "@shared/constants";
import {
  FormationDivisionConfig,
  getDivisionShortLabel,
} from "@shared/divisionConfig";
import { ManualAddTargetSlot } from "./ManualAddModal";
import { PlacedSlotState, PoolPlayerView, TapSelection } from "./types";

export type MobilePoolSheetState =
  | { open: false }
  | { open: true; mode: "BROWSE" }
  | {
      open: true;
      mode: "PICK_FOR_SLOT";
      target: {
        divisionIndex: number;
        teamIndex: number;
        slotIndex: number;
      };
    };

interface MobilePoolDrawerProps {
  sheetState: MobilePoolSheetState;
  onOpenBrowse: () => void;
  onCloseSheet: () => void;
  mainPlayers: PoolPlayerView[];
  reservePlayers: PoolPlayerView[];
  layout: FormationDivisionConfig[];
  placedSlots: PlacedSlotState[];
  protectMinSupportRoles: boolean;
  onToggleProtectSupport: (val: boolean) => void;
  continuousFill: boolean;
  onToggleContinuousFill: (val: boolean) => void;
  canManualAdd?: boolean;
  onOpenManualAdd?: (targetSlot: ManualAddTargetSlot | null) => void;
  onRemoveManualSignup?: (player: PoolPlayerView) => void;
  removingDiscordId?: string | null;
  tapSelection: TapSelection | null;
  selectedPoolPlayer: PoolPlayerView | null;
  selectedPlacedSlot: PlacedSlotState | null;
  onSelectPlayer: (discordId: string) => void;
  onCancelSelection: () => void;
  onReturnSelectedToPool: () => void;
}

function MobilePoolCard({
  player,
  layout,
  isSelected,
  canManualAdd,
  removing,
  onSelect,
  onRemoveManual,
}: {
  player: PoolPlayerView;
  layout: FormationDivisionConfig[];
  isSelected: boolean;
  canManualAdd?: boolean;
  removing?: boolean;
  onSelect: () => void;
  onRemoveManual?: () => void;
}) {
  const sect = SECTS[player.sectCode];
  const topDivLabel = player.topDivision
    ? `${getDivisionShortLabel(player.topDivision.divisionKey, layout)} (${player.topDivision.count})`
    : null;

  const discordDisplayName = player.discordDisplayName?.trim() || "";
  const discordUsername = player.discordUsername?.trim() || "";
  const showBothDiscordNames =
    Boolean(discordDisplayName) &&
    Boolean(discordUsername) &&
    discordDisplayName.toLowerCase() !== discordUsername.toLowerCase();

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      style={{ borderLeftColor: sect.colorHex, borderLeftWidth: 3 }}
      className={`flex min-h-[48px] cursor-pointer select-none items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors active:bg-indigo-500/25 ${
        isSelected
          ? "border-indigo-400 bg-indigo-500/20 ring-1 ring-indigo-500/40"
          : "border-white/[0.07] bg-[#0e121c] hover:border-slate-600/80"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <img
          src={`/icons/${sect.iconFile}`}
          alt={sect.name}
          className="h-6 w-6 shrink-0 object-contain"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="truncate text-sm font-semibold text-slate-100">
              {player.ingameName}
            </span>
            <span className="shrink-0 text-xs font-medium text-slate-400">
              - {sect.shortName}
            </span>
            {player.isGuest && (
              <span className="shrink-0 rounded-md border border-cyan-500/25 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300">
                [Scrim]
              </span>
            )}
            {player.isManualAdd && (
              <span className="shrink-0 rounded-md border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-200/80">
                Thêm tay
              </span>
            )}
            {player.isRoleProtected && (
              <span
                title="Được giữ suất TV/TY tối thiểu"
                className="inline-flex shrink-0 items-center text-emerald-400"
              >
                <Shield className="h-3 w-3" />
              </span>
            )}
          </div>
          <div className="truncate text-[11px] text-slate-400">
            {showBothDiscordNames ? (
              <>
                <span className="text-slate-300">{discordDisplayName}</span>{" "}
                <span>@{discordUsername}</span>
              </>
            ) : discordUsername ? (
              <span>@{discordUsername}</span>
            ) : discordDisplayName ? (
              <span className="text-slate-300">{discordDisplayName}</span>
            ) : isManualTextDiscordId(player.discordId) ? (
              <span className="italic text-slate-500">
                Nhập tay (chưa gắn Discord)
              </span>
            ) : (
              <span className="text-slate-500">Chưa rõ Discord</span>
            )}
            {topDivLabel && (
              <span className="ml-1.5 text-slate-500">· {topDivLabel}</span>
            )}
          </div>
        </div>
      </div>

      {player.isManualAdd && canManualAdd && onRemoveManual && (
        <button
          type="button"
          disabled={removing}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onRemoveManual();
          }}
          title="Gỡ người thêm tay"
          aria-label={`Gỡ ${player.ingameName}`}
          className="shrink-0 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-300 disabled:opacity-40"
        >
          {removing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <X className="h-4 w-4" />
          )}
        </button>
      )}
    </div>
  );
}

export default function MobilePoolDrawer({
  sheetState,
  onOpenBrowse,
  onCloseSheet,
  mainPlayers,
  reservePlayers,
  layout,
  placedSlots,
  protectMinSupportRoles,
  onToggleProtectSupport,
  continuousFill,
  onToggleContinuousFill,
  canManualAdd = false,
  onOpenManualAdd,
  onRemoveManualSignup,
  removingDiscordId = null,
  tapSelection,
  selectedPoolPlayer,
  selectedPlacedSlot,
  onSelectPlayer,
  onCancelSelection,
  onReturnSelectedToPool,
}: MobilePoolDrawerProps) {
  const [sectFilter, setSectFilter] = useState<SectCode | "ALL">("ALL");
  const [search, setSearch] = useState<string>("");

  useEffect(() => {
    if (!sheetState.open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseSheet();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sheetState.open, onCloseSheet]);

  const allRemaining = useMemo(
    () => [...mainPlayers, ...reservePlayers],
    [mainPlayers, reservePlayers]
  );

  const sectCounts = useMemo(() => {
    const map: Record<SectCode, number> = {
      TO_VAN: 0,
      THIET_Y: 0,
      CUU_LINH: 0,
      THAN_TUONG: 0,
      HUYET_HA: 0,
      TOAI_MONG: 0,
      LONG_NGAM: 0,
      HUYEN_CO: 0,
    };
    for (const p of allRemaining) {
      map[p.sectCode] += 1;
    }
    return map;
  }, [allRemaining]);

  const filterFn = (p: PoolPlayerView) => {
    if (sectFilter !== "ALL" && p.sectCode !== sectFilter) return false;
    const q = search.trim().toLowerCase();
    if (q.length > 0) {
      return p.ingameName.toLowerCase().includes(q);
    }
    return true;
  };

  const filteredMain = mainPlayers.filter(filterFn);
  const filteredReserve = reservePlayers.filter(filterFn);

  const targetContext = useMemo(() => {
    if (!sheetState.open || sheetState.mode !== "PICK_FOR_SLOT") return null;
    const { divisionIndex, teamIndex, slotIndex } = sheetState.target;
    const div = layout.find((d) => d.divisionIndex === divisionIndex);
    const team = div?.teams.find((t) => t.teamIndex === teamIndex);
    const teamPlacedCount = placedSlots.filter(
      (s) => s.divisionIndex === divisionIndex && s.teamIndex === teamIndex
    ).length;
    return {
      divisionIndex,
      teamIndex,
      slotIndex,
      divisionName: div?.name ?? `Đoàn ${divisionIndex}`,
      teamName: team?.name ?? `Team ${teamIndex}`,
      teamPlacedCount,
    };
  }, [sheetState, layout, placedSlots]);

  const activeSelectionSect =
    tapSelection?.kind === "POOL" && selectedPoolPlayer
      ? SECTS[selectedPoolPlayer.sectCode]
      : tapSelection?.kind === "SLOT" && selectedPlacedSlot
        ? SECTS[selectedPlacedSlot.sectCode]
        : null;

  return (
    <>
      {/* 1. Thanh Bottom Bar cố định đáy màn hình (Luồng B & C) */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#121622]/95 px-3 py-2 backdrop-blur-md lg:hidden">
        {!tapSelection ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenBrowse}
              className="flex min-h-[44px] min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-indigo-500/35 bg-indigo-500/15 px-3 text-left transition-colors active:bg-indigo-500/25"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Users className="h-4 w-4 shrink-0 text-indigo-300" />
                <span className="truncate text-xs font-bold text-white">
                  Pool chưa xếp ({allRemaining.length})
                </span>
              </span>
              <span className="shrink-0 rounded-md bg-slate-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200">
                TV {sectCounts.TO_VAN} · TY {sectCounts.THIET_Y}
              </span>
            </button>

            {canManualAdd && onOpenManualAdd && (
              <button
                type="button"
                onClick={() => onOpenManualAdd(null)}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-white/10 bg-slate-900/90 px-3 text-xs font-semibold text-slate-100 transition-colors active:bg-slate-800"
              >
                <Plus className="h-4 w-4 text-indigo-300" />
                <span>Thêm</span>
              </button>
            )}
          </div>
        ) : tapSelection.kind === "POOL" && selectedPoolPlayer && activeSelectionSect ? (
          <div className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-indigo-400/50 bg-indigo-950/70 px-2.5 py-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <img
                src={`/icons/${activeSelectionSect.iconFile}`}
                alt={activeSelectionSect.shortName}
                className="h-6 w-6 shrink-0 object-contain"
              />
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-white">
                  Đang chọn: {selectedPoolPlayer.ingameName} ({activeSelectionSect.shortName})
                </div>
                <div className="truncate text-[10px] text-indigo-200">
                  Chạm ô Team để đặt
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancelSelection}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-slate-900/80 px-2.5 py-1.5 text-xs font-semibold text-slate-100 active:bg-slate-800"
            >
              <span>Hủy</span>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : tapSelection.kind === "SLOT" && selectedPlacedSlot && activeSelectionSect ? (
          <div className="flex min-h-[44px] items-center justify-between gap-1.5 rounded-xl border border-indigo-400/50 bg-indigo-950/70 px-2.5 py-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <img
                src={`/icons/${activeSelectionSect.iconFile}`}
                alt={activeSelectionSect.shortName}
                className="h-6 w-6 shrink-0 object-contain"
              />
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-white">
                  Đang chọn: {selectedPlacedSlot.ingameName} ({activeSelectionSect.shortName})
                </div>
                <div className="truncate text-[10px] text-indigo-200">
                  Chạm người/ô khác để đổi chỗ
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={onReturnSelectedToPool}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2 py-1.5 text-[11px] font-semibold text-amber-200 active:bg-amber-500/25"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span className="hidden min-[380px]:inline">Trả Pool</span>
              </button>
              <button
                type="button"
                onClick={onCancelSelection}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-slate-900/80 px-2 py-1.5 text-[11px] font-semibold text-slate-100 active:bg-slate-800"
              >
                <span>Hủy</span>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-indigo-400/40 bg-indigo-950/60 px-3">
            <span className="truncate text-xs font-medium text-indigo-100">
              Đang chọn 1 vị trí — chạm ô khác để chuyển/đổi chỗ
            </span>
            <button
              type="button"
              onClick={onCancelSelection}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-slate-900/80 px-2.5 py-1.5 text-xs font-semibold text-slate-100"
            >
              <span>Hủy</span>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* 2. Bottom Sheet chọn người (Luồng A & Luồng B) */}
      {sheetState.open && (
        <div className="fixed inset-0 z-40 flex items-end lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={onCloseSheet}
            aria-hidden="true"
          />

          <div
            role="dialog"
            aria-modal="true"
            aria-label="Chọn người từ Pool"
            className="animate-sheet-up relative z-10 flex h-[74vh] max-h-[78vh] w-full flex-col rounded-t-2xl border-t border-white/10 bg-[#121622] shadow-2xl"
          >
            {/* Drag handle */}
            <div className="flex shrink-0 justify-center pt-2.5 pb-1">
              <span className="h-1 w-10 rounded-full bg-slate-700" />
            </div>

            {/* Header */}
            <div className="shrink-0 space-y-2.5 border-b border-white/[0.08] px-3 pb-2.5 pt-1">
              <div className="flex items-start justify-between gap-2">
                {targetContext ? (
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h2 className="truncate text-sm font-bold text-white">
                        Chọn người cho {targetContext.divisionName} · {targetContext.teamName} (Ô #{targetContext.slotIndex})
                      </h2>
                      <span className="shrink-0 rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold text-indigo-200">
                        {targetContext.teamPlacedCount}/{TEAM_RULES.TEAM_SIZE}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <Users className="h-4 w-4 shrink-0 text-indigo-400" />
                    <h2 className="truncate text-sm font-bold text-white">
                      Pool chưa xếp ({allRemaining.length})
                    </h2>
                  </div>
                )}

                <button
                  type="button"
                  onClick={onCloseSheet}
                  aria-label="Đóng danh sách Pool"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-slate-900/70 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Hàng điều khiển nhỏ */}
              <div className="flex items-center justify-between gap-2">
                {targetContext ? (
                  <button
                    type="button"
                    aria-pressed={continuousFill}
                    onClick={() => onToggleContinuousFill(!continuousFill)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                      continuousFill
                        ? "border-indigo-400/70 bg-indigo-500/20 text-indigo-100"
                        : "border-slate-700/80 bg-slate-900/70 text-slate-300"
                    }`}
                  >
                    <Repeat className="h-3.5 w-3.5" />
                    <span>Xếp liên tiếp</span>
                  </button>
                ) : (
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      checked={protectMinSupportRoles}
                      onChange={(e) => onToggleProtectSupport(e.target.checked)}
                      className="rounded border-gray-700 bg-gray-950 text-indigo-500"
                    />
                    Giữ suất TV/TY tối thiểu
                  </label>
                )}

                {canManualAdd && onOpenManualAdd && (
                  <button
                    type="button"
                    onClick={() => {
                      const slotTarget = targetContext
                        ? {
                            divisionIndex: targetContext.divisionIndex,
                            teamIndex: targetContext.teamIndex,
                            slotIndex: targetContext.slotIndex,
                            teamName: targetContext.teamName,
                          }
                        : null;
                      onCloseSheet();
                      onOpenManualAdd(slotTarget);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-100 transition-colors hover:bg-indigo-500/30"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Thêm người</span>
                  </button>
                )}
              </div>

              {/* Ô tìm kiếm */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-gray-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm tên In-game..."
                  className="w-full rounded-lg border border-gray-800 bg-gray-950 py-2 pl-8 pr-8 text-xs text-white outline-none focus:border-indigo-500"
                />
                {search.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Xóa từ khóa tìm kiếm"
                    className="absolute right-2 top-2 rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Dãy chip lọc 8 môn phái cuộn ngang */}
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  aria-pressed={sectFilter === "ALL"}
                  onClick={() => setSectFilter("ALL")}
                  className={`shrink-0 rounded-md border px-2.5 py-1 text-[11px] transition-colors ${
                    sectFilter === "ALL"
                      ? "border-indigo-400 bg-indigo-500/20 font-semibold text-white"
                      : "border-slate-800 bg-slate-900/70 text-slate-400"
                  }`}
                >
                  Tất cả ({allRemaining.length})
                </button>
                {SECT_LIST.map((sect) => {
                  const active = sectFilter === sect.code;
                  return (
                    <button
                      key={sect.code}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setSectFilter((prev) =>
                          prev === sect.code ? "ALL" : sect.code
                        )
                      }
                      className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors ${
                        active
                          ? "border-indigo-400 bg-indigo-500/20 font-semibold text-white"
                          : "border-slate-800 bg-slate-900/70 text-slate-400"
                      }`}
                    >
                      <img
                        src={`/icons/${sect.iconFile}`}
                        alt={sect.shortName}
                        className="h-3.5 w-3.5 object-contain"
                      />
                      <span>
                        {sect.shortName} {sectCounts[sect.code]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Danh sách 2 nhóm */}
            <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 pb-6 pt-3">
              <div>
                <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  <span>Suất chính ưu tiên ({filteredMain.length})</span>
                  {targetContext ? (
                    <label className="flex cursor-pointer items-center gap-1.5 text-[10px] font-normal normal-case tracking-normal text-slate-300">
                      <input
                        type="checkbox"
                        checked={protectMinSupportRoles}
                        onChange={(e) => onToggleProtectSupport(e.target.checked)}
                        className="rounded border-gray-700 bg-gray-950 text-indigo-500"
                      />
                      Giữ TV/TY tối thiểu
                    </label>
                  ) : (
                    <span className="text-[10px] font-normal text-gray-500">
                      Top 60
                    </span>
                  )}
                </div>

                {filteredMain.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-gray-800 p-3 text-center text-[11px] text-gray-500">
                    Không còn ai trong nhóm chính.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {filteredMain.map((p) => (
                      <MobilePoolCard
                        key={p.discordId}
                        player={p}
                        layout={layout}
                        canManualAdd={canManualAdd}
                        removing={removingDiscordId === p.discordId}
                        isSelected={
                          tapSelection?.kind === "POOL" &&
                          tapSelection.discordId === p.discordId
                        }
                        onSelect={() => onSelectPlayer(p.discordId)}
                        onRemoveManual={
                          onRemoveManualSignup
                            ? () => onRemoveManualSignup(p)
                            : undefined
                        }
                      />
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <span>Dự bị từ #61+ ({filteredReserve.length})</span>
                </div>
                {filteredReserve.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-gray-800 p-3 text-center text-[11px] text-gray-500">
                    Không có người dự bị.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {filteredReserve.map((p) => (
                      <MobilePoolCard
                        key={p.discordId}
                        player={p}
                        layout={layout}
                        canManualAdd={canManualAdd}
                        removing={removingDiscordId === p.discordId}
                        isSelected={
                          tapSelection?.kind === "POOL" &&
                          tapSelection.discordId === p.discordId
                        }
                        onSelect={() => onSelectPlayer(p.discordId)}
                        onRemoveManual={
                          onRemoveManualSignup
                            ? () => onRemoveManualSignup(p)
                            : undefined
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
