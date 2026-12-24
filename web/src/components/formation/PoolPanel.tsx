"use client";

import React, { useMemo, useState } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { ChevronDown, ChevronUp, Loader2, Plus, Search, Shield, Users, X } from "lucide-react";
import { SECT_LIST, SECTS, SectCode, isManualTextDiscordId } from "@shared/constants";
import { FormationDivisionConfig, getDivisionShortLabel } from "@shared/divisionConfig";
import { PoolPlayerView, TapSelection } from "./types";

interface PoolPanelProps {
  mainPlayers: PoolPlayerView[];
  reservePlayers: PoolPlayerView[];
  layout: FormationDivisionConfig[];
  protectMinSupportRoles: boolean;
  onToggleProtectSupport: (val: boolean) => void;
  canManualAdd?: boolean;
  onOpenManualAdd?: () => void;
  onRemoveManualSignup?: (player: PoolPlayerView) => void;
  removingDiscordId?: string | null;
  tapMode: boolean;
  tapSelection: TapSelection | null;
  onTapPoolPlayer: (discordId: string) => void;
  onTapPoolBackground: () => void;
  mobileOpen: boolean;
  onToggleMobileOpen: () => void;
}

function PoolPlayerCard({
  player,
  layout,
  tapMode,
  isSelected,
  canManualAdd,
  removing,
  onSelect,
  onRemoveManual,
}: {
  player: PoolPlayerView;
  layout: FormationDivisionConfig[];
  tapMode: boolean;
  isSelected: boolean;
  canManualAdd?: boolean;
  removing?: boolean;
  onSelect: () => void;
  onRemoveManual?: () => void;
}) {
  const sect = SECTS[player.sectCode];
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `pool:${player.discordId}`,
    data: { kind: "POOL", discordId: player.discordId },
    disabled: tapMode,
  });

  const topDivLabel = player.topDivision
    ? `${getDivisionShortLabel(player.topDivision.divisionKey, layout)} (${player.topDivision.count})`
    : null;

  const discordDisplayName = player.discordDisplayName?.trim() || "";
  const discordUsername = player.discordUsername?.trim() || "";
  const showBothDiscordNames =
    Boolean(discordDisplayName) &&
    Boolean(discordUsername) &&
    discordDisplayName.toLowerCase() !== discordUsername.toLowerCase();

  const discordTooltipLabel = showBothDiscordNames
    ? `${discordDisplayName} @${discordUsername}`
    : discordUsername
      ? `@${discordUsername}`
      : discordDisplayName
        ? discordDisplayName
        : isManualTextDiscordId(player.discordId)
          ? "Nhập tay (chưa gắn Discord)"
          : "Chưa rõ Discord";

  const tooltipParts = [
    `${player.ingameName} - ${sect.shortName}`,
    discordTooltipLabel,
    player.matchesPlayed > 0 ? `${player.matchesPlayed} trận` : null,
    topDivLabel ? `hay đi ${topDivLabel}` : null,
  ].filter(Boolean);

  return (
    <div
      ref={setNodeRef}
      {...(tapMode ? {} : listeners)}
      {...(tapMode ? {} : attributes)}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      title={tooltipParts.join(" • ")}
      style={{ borderLeftColor: sect.colorHex, borderLeftWidth: 3 }}
      className={`group flex min-h-[48px] select-none items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition-all duration-150 ${
        isSelected
          ? "border-indigo-400 bg-indigo-500/20 ring-2 ring-indigo-500/30"
          : "border-white/[0.07] bg-[#0e121c] hover:border-slate-600/80 hover:bg-[#141926]"
      } ${isDragging ? "opacity-40" : "opacity-100"} ${
        tapMode ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <img
          src={`/icons/${sect.iconFile}`}
          alt={sect.name}
          className="h-6 w-6 shrink-0 object-contain"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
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
          className="shrink-0 rounded-md p-1 text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-300 disabled:opacity-40"
        >
          {removing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <X className="h-3.5 w-3.5" />
          )}
        </button>
      )}
    </div>
  );
}

export default function PoolPanel({
  mainPlayers,
  reservePlayers,
  layout,
  protectMinSupportRoles,
  onToggleProtectSupport,
  canManualAdd = false,
  onOpenManualAdd,
  onRemoveManualSignup,
  removingDiscordId = null,
  tapMode,
  tapSelection,
  onTapPoolPlayer,
  onTapPoolBackground,
  mobileOpen,
  onToggleMobileOpen,
}: PoolPanelProps) {
  const [sectFilter, setSectFilter] = useState<SectCode | "ALL">("ALL");
  const [search, setSearch] = useState<string>("");

  const { setNodeRef: setPoolDropRef, isOver: isOverPool } = useDroppable({
    id: "pool-dropzone",
    data: { kind: "POOL_DROP" },
  });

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
    if (search.trim().length > 0) {
      return p.ingameName.toLowerCase().includes(search.trim().toLowerCase());
    }
    return true;
  };

  const filteredMain = mainPlayers.filter(filterFn);
  const filteredReserve = reservePlayers.filter(filterFn);

  const content = (
    <div
      ref={setPoolDropRef}
      onClick={() => {
        if (tapSelection?.kind === "SLOT") {
          onTapPoolBackground();
        }
      }}
      className={`flex h-full flex-col rounded-xl border bg-[#121622] transition ${
        isOverPool ? "border-indigo-500 ring-2 ring-indigo-500/40" : "border-gray-800"
      }`}
    >
      <div className="space-y-2.5 border-b border-gray-800 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <Users className="h-4 w-4 text-indigo-400" />
            Pool chưa xếp ({allRemaining.length})
          </div>
          {canManualAdd && onOpenManualAdd && (
            <button
              type="button"
              onClick={onOpenManualAdd}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-2 py-1 text-[11px] font-semibold text-indigo-100 transition-colors hover:bg-indigo-500/30"
            >
              <Plus className="h-3 w-3" />
              Thêm người
            </button>
          )}
        </div>
        <div className="flex items-center justify-end">
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-gray-300">
            <input
              type="checkbox"
              checked={protectMinSupportRoles}
              onChange={(e) => onToggleProtectSupport(e.target.checked)}
              className="rounded border-gray-700 bg-gray-950 text-indigo-500"
            />
            Giữ suất TV/TY tối thiểu
          </label>
        </div>

        {/* Ô tìm theo tên In-game */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-gray-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm tên In-game..."
            className="w-full rounded-lg border border-gray-800 bg-gray-950 py-1.5 pl-8 pr-2.5 text-xs text-white outline-none focus:border-indigo-500"
          />
        </div>

        {/* Chip lọc đếm dư theo 8 phái */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            aria-pressed={sectFilter === "ALL"}
            onClick={() => setSectFilter("ALL")}
            className={`rounded-md border px-2 py-1 text-[11px] transition-all duration-150 ${
              sectFilter === "ALL"
                ? "border-indigo-400 bg-indigo-500/20 font-semibold text-white"
                : "border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-600 hover:text-slate-200"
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
                  setSectFilter((prev) => (prev === sect.code ? "ALL" : sect.code))
                }
                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-1 text-[11px] transition-all duration-150 ${
                  active
                    ? "border-indigo-400 bg-indigo-500/20 font-semibold text-white"
                    : "border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-600 hover:text-slate-200"
                }`}
              >
                <img
                  src={`/icons/${sect.iconFile}`}
                  alt={sect.shortName}
                  className="h-3.5 w-3.5 object-contain"
                />
                {sect.shortName} {sectCounts[sect.code]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Danh sách 2 nhóm */}
      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        <div>
          <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            <span>Suất chính ưu tiên ({filteredMain.length})</span>
            <span className="text-[10px] font-normal text-gray-500">Top 60</span>
          </div>
          {filteredMain.length === 0 ? (
            <div className="rounded-lg border border-dashed border-gray-800 p-3 text-center text-[11px] text-gray-500">
              Không còn ai trong nhóm chính.
            </div>
          ) : (
            <div className="space-y-1.5">
              {filteredMain.map((p) => (
                <PoolPlayerCard
                  key={p.discordId}
                  player={p}
                  layout={layout}
                  tapMode={tapMode}
                  canManualAdd={canManualAdd}
                  removing={removingDiscordId === p.discordId}
                  isSelected={
                    tapSelection?.kind === "POOL" &&
                    tapSelection.discordId === p.discordId
                  }
                  onSelect={() => onTapPoolPlayer(p.discordId)}
                  onRemoveManual={
                    onRemoveManualSignup ? () => onRemoveManualSignup(p) : undefined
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
                <PoolPlayerCard
                  key={p.discordId}
                  player={p}
                  layout={layout}
                  tapMode={tapMode}
                  canManualAdd={canManualAdd}
                  removing={removingDiscordId === p.discordId}
                  isSelected={
                    tapSelection?.kind === "POOL" &&
                    tapSelection.discordId === p.discordId
                  }
                  onSelect={() => onTapPoolPlayer(p.discordId)}
                  onRemoveManual={
                    onRemoveManualSignup ? () => onRemoveManualSignup(p) : undefined
                  }
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* PC Sidebar cố định >= 1024px */}
      <aside className="hidden lg:block lg:w-80 lg:shrink-0">
        <div className="sticky top-28 h-[calc(100vh-8rem)]">{content}</div>
      </aside>

      {/* Mobile Bottom Drawer < 1024px */}
      <div className="fixed inset-x-0 bottom-0 z-30 lg:hidden">
        <div className="border-t border-gray-800 bg-[#121622] shadow-2xl">
          <button
            type="button"
            onClick={onToggleMobileOpen}
            className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-white"
          >
            <span className="flex items-center gap-2">
              <Users className="h-4 w-4 text-indigo-400" />
              Pool chưa xếp: {allRemaining.length} người (Chính {mainPlayers.length} • Dự bị{" "}
              {reservePlayers.length})
            </span>
            {mobileOpen ? (
              <ChevronDown className="h-4 w-4 text-gray-400" />
            ) : (
              <ChevronUp className="h-4 w-4 text-gray-400" />
            )}
          </button>
          {mobileOpen && <div className="h-[55vh] border-t border-gray-800">{content}</div>}
        </div>
      </div>
    </>
  );
}
