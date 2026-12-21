"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  FlaskConical,
  Hand,
  Layers,
  Loader2,
  Save,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { SECTS, TEAM_RULES } from "@shared/constants";
import {
  FormationDivisionConfig,
  createDefaultBangChienLayout,
  createQuickScrimLayout,
  parseLayoutConfig,
} from "@shared/divisionConfig";
import { splitRosterByPriority } from "@shared/rosterPriority";
import { normalizeToVanSkill, validateFormation } from "@shared/validation";
import { createDemoFilledSlots } from "@/lib/demoMockData";
import ExportPreviewModal from "./ExportPreviewModal";
import FormationExportCanvas, { renderFormationCanvasToPng } from "./FormationExportCanvas";
import PoolPanel from "./PoolPanel";
import SlotEditPopover from "./SlotEditPopover";
import StrategyModal from "./StrategyModal";
import TeamGrid from "./TeamGrid";
import {
  EventBuilderPayload,
  FormationTemplateDto,
  MemberProfileDto,
  PlacedSlotState,
  PoolPlayerView,
  TapSelection,
} from "./types";

function formatTimeHHmm(date: Date): string {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function dataUrlToPngBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(",");
  const base64 = parts[1] ?? "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: "image/png" });
}

export default function FormationBuilder({
  eventId,
  demoData,
  isDemoMode = false,
}: {
  eventId: string;
  demoData?: EventBuilderPayload;
  isDemoMode?: boolean;
}) {
  const [data, setData] = useState<EventBuilderPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [layout, setLayout] = useState<FormationDivisionConfig[]>([]);
  const [slots, setSlots] = useState<PlacedSlotState[]>([]);
  const [templates, setTemplates] = useState<FormationTemplateDto[]>([]);
  const [globalNotes, setGlobalNotes] = useState<string>("");

  const [protectMinSupportRoles, setProtectMinSupportRoles] = useState<boolean>(true);
  const [tapMode, setTapMode] = useState<boolean>(false);
  const [tapSelection, setTapSelection] = useState<TapSelection | null>(null);
  const [mobilePoolOpen, setMobilePoolOpen] = useState<boolean>(false);
  const [editingSlotCoord, setEditingSlotCoord] = useState<{
    divisionIndex: number;
    teamIndex: number;
    slotIndex: number;
  } | null>(null);

  const [strategyOpen, setStrategyOpen] = useState<boolean>(false);
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [showReserveColumn, setShowReserveColumn] = useState<boolean>(true);

  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [savingDraft, setSavingDraft] = useState<boolean>(false);
  const [saveStatusText, setSaveStatusText] = useState<string>("Chưa lưu");
  const [saveError, setSaveError] = useState<string | null>(null);

  const [activeDragData, setActiveDragData] = useState<{
    discordId: string;
    ingameName: string;
    sectCode: keyof typeof SECTS;
  } | null>(null);

  const exportCanvasRef = useRef<HTMLDivElement | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  // Tự động bật Tap-to-Swap mặc định trên màn hình nhỏ (< 1024px)
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setTapMode(true);
    }
  }, []);

  // Cảnh báo rời trang khi có thay đổi chưa lưu
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  useEffect(() => {
    if (isDemoMode && demoData) {
      setData(demoData);
      setTemplates(demoData.templates ?? []);
      setGlobalNotes(demoData.formation?.global_notes ?? "");
      setLayout(createDefaultBangChienLayout());
      setSlots([]);
      setIsDirty(false);
      setSaveStatusText("Chế độ Demo");
      setLoading(false);
      setLoadError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    fetch(`/api/events/${encodeURIComponent(eventId)}`, { cache: "no-store" })
      .then(async (res) => {
        const json = (await res.json()) as EventBuilderPayload & { error?: string };
        if (cancelled) return;
        if (!res.ok) {
          setLoadError(json.error ?? "Không thể tải dữ liệu sự kiện.");
          return;
        }

        setData(json);
        setTemplates(json.templates ?? []);
        setGlobalNotes(json.formation?.global_notes ?? "");

        const existingLayout = parseLayoutConfig(json.formation?.layout_config);
        if (existingLayout) {
          setLayout(existingLayout);
        } else {
          const defaultLayout =
            json.event.event_type === "BANG_CHIEN"
              ? createDefaultBangChienLayout()
              : createQuickScrimLayout(6);
          setLayout(defaultLayout);
          // Mở sẵn modal Chiến thuật Đoàn khi trận chưa có formation
          setStrategyOpen(true);
        }

        const loadedSlots: PlacedSlotState[] = (json.slots ?? [])
          .filter(
            (s) =>
              s.division_index >= 1 &&
              s.team_index >= 1 &&
              s.slot_index >= 1 &&
              s.slot_index <= TEAM_RULES.TEAM_SIZE &&
              typeof s.discord_id === "string" &&
              s.discord_id.trim().length > 0 &&
              s.sect_code !== null
          )
          .map((s) => ({
            divisionIndex: s.division_index,
            teamIndex: s.team_index,
            slotIndex: s.slot_index,
            discordId: s.discord_id!,
            ingameName: s.ingame_name ?? "Vô danh",
            sectCode: s.sect_code!,
            isGuest: Boolean(s.is_guest),
            assignedSkill: s.assigned_skill ?? null,
            isTeamLead: Boolean(s.is_team_lead),
            hasMic: Boolean(s.has_mic),
          }));

        setSlots(loadedSlots);
        setIsDirty(false);
        setSaveStatusText(
          json.formation?.updated_at
            ? `Đã lưu lúc ${formatTimeHHmm(new Date(json.formation.updated_at))}`
            : "Chưa lưu"
        );
      })
      .catch(() => {
        if (!cancelled) setLoadError("Lỗi kết nối khi tải dữ liệu đội hình.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [eventId, isDemoMode, demoData]);

  const profileByDiscordId = useMemo(() => {
    const map = new Map<string, MemberProfileDto>();
    for (const p of data?.profiles ?? []) {
      map.set(p.discord_id, p);
    }
    return map;
  }, [data?.profiles]);

  const activeSignups = useMemo(() => {
    if (!data) return [];
    return data.signups.filter((s) => s.status === "JOIN" || s.status === "RESERVE");
  }, [data]);

  const totalMainCapacity = useMemo(() => {
    const teams = layout.reduce((sum, d) => sum + d.teams.length, 0);
    return teams > 0
      ? teams * TEAM_RULES.TEAM_SIZE
      : data?.event.max_participants ?? TEAM_RULES.DEFAULT_MAX_PARTICIPANTS;
  }, [layout, data?.event.max_participants]);

  const rankedRoster = useMemo(() => {
    if (!data) {
      return {
        mainPlayers: [] as PoolPlayerView[],
        reservePlayers: [] as PoolPlayerView[],
        allById: new Map<string, PoolPlayerView>(),
      };
    }

    const joinCandidates = activeSignups
      .filter((s) => s.status === "JOIN")
      .map((s) => ({
        discordId: s.discord_id,
        ingameName: s.ingame_name,
        sectCode: s.sect_code,
        isGuest: s.is_guest,
        signedAt: s.signed_at,
      }));

    const legacyReserveSignups = activeSignups.filter((s) => s.status === "RESERVE");
    const split = splitRosterByPriority(
      joinCandidates,
      data.historyFormations ?? [],
      data.historySlots ?? [],
      totalMainCapacity,
      { protectMinSupportRoles }
    );

    const toView = (
      entry: (typeof split.mainRoster)[number],
      isMainRoster: boolean,
      isLegacyReserve: boolean
    ): PoolPlayerView => ({
      discordId: entry.candidate.discordId,
      ingameName: entry.candidate.ingameName ?? "Vô danh",
      sectCode: entry.candidate.sectCode ?? "CUU_LINH",
      isGuest: Boolean(entry.candidate.isGuest),
      signedAt: String(entry.candidate.signedAt ?? ""),
      isLegacyReserve,
      isMainRoster,
      isRoleProtected: entry.isRoleProtected,
      matchesPlayed: entry.matchesPlayed,
      topDivision: entry.topDivision,
    });

    const mainPlayers = split.mainRoster.map((e) => toView(e, true, false));
    const reservePlayers = [
      ...split.reserveRoster.map((e) => toView(e, false, false)),
      ...legacyReserveSignups.map((s) => ({
        discordId: s.discord_id,
        ingameName: s.ingame_name,
        sectCode: s.sect_code,
        isGuest: s.is_guest,
        signedAt: s.signed_at,
        isLegacyReserve: true,
        isMainRoster: false,
        isRoleProtected: false,
        matchesPlayed: 0,
        topDivision: null,
      })),
    ];

    const allById = new Map<string, PoolPlayerView>();
    for (const p of [...mainPlayers, ...reservePlayers]) {
      allById.set(p.discordId, p);
    }

    return { mainPlayers, reservePlayers, allById };
  }, [data, activeSignups, totalMainCapacity, protectMinSupportRoles]);

  const placedDiscordIds = useMemo(
    () => new Set(slots.map((s) => s.discordId)),
    [slots]
  );

  const unplacedMain = useMemo(
    () => rankedRoster.mainPlayers.filter((p) => !placedDiscordIds.has(p.discordId)),
    [rankedRoster.mainPlayers, placedDiscordIds]
  );

  const unplacedReserve = useMemo(
    () => rankedRoster.reservePlayers.filter((p) => !placedDiscordIds.has(p.discordId)),
    [rankedRoster.reservePlayers, placedDiscordIds]
  );

  // Danh sách cột DỰ BỊ khi xuất ảnh PNG = toàn bộ người đã đăng ký chưa xếp vào team chính
  const exportReserveList = useMemo(
    () => [...unplacedMain, ...unplacedReserve],
    [unplacedMain, unplacedReserve]
  );

  const issues = useMemo(
    () =>
      validateFormation(
        layout,
        slots.map((s) => ({
          divisionIndex: s.divisionIndex,
          teamIndex: s.teamIndex,
          slotIndex: s.slotIndex,
          discordId: s.discordId,
          sectCode: s.sectCode,
          assignedSkill: s.assignedSkill,
        }))
      ),
    [layout, slots]
  );

  const buildNewSlotFromPool = useCallback(
    (
      player: PoolPlayerView,
      coord: { divisionIndex: number; teamIndex: number; slotIndex: number },
      currentSlots: PlacedSlotState[]
    ): PlacedSlotState => {
      const profile = profileByDiscordId.get(player.discordId);
      let assignedSkill: string | null = null;

      if (player.sectCode === "TO_VAN") {
        // Ưu tiên skill thói quen nếu chưa trùng trong team, ngược lại chọn skill còn thiếu
        const teamToVanSkills = currentSlots
          .filter(
            (s) =>
              s.divisionIndex === coord.divisionIndex &&
              s.teamIndex === coord.teamIndex &&
              s.sectCode === "TO_VAN"
          )
          .map((s) => normalizeToVanSkill(s.assignedSkill));

        const preferred = profile?.preferred_to_van_skill ?? null;
        if (preferred === "LUU_PHONG" && !teamToVanSkills.includes("LUU_PHONG")) {
          assignedSkill = "Lưu Phong";
        } else if (
          preferred === "TRUONG_CA_DIEP_VU" &&
          !teamToVanSkills.includes("TRUONG_CA_DIEP_VU")
        ) {
          assignedSkill = "Trường Ca / Điệp Vũ";
        } else if (!teamToVanSkills.includes("LUU_PHONG")) {
          assignedSkill = "Lưu Phong";
        } else if (!teamToVanSkills.includes("TRUONG_CA_DIEP_VU")) {
          assignedSkill = "Trường Ca / Điệp Vũ";
        } else if (preferred === "LUU_PHONG") {
          assignedSkill = "Lưu Phong";
        } else if (preferred === "TRUONG_CA_DIEP_VU") {
          assignedSkill = "Trường Ca / Điệp Vũ";
        }
      }

      return {
        divisionIndex: coord.divisionIndex,
        teamIndex: coord.teamIndex,
        slotIndex: coord.slotIndex,
        discordId: player.discordId,
        ingameName: player.ingameName,
        sectCode: player.sectCode,
        isGuest: player.isGuest,
        assignedSkill,
        isTeamLead: false,
        hasMic: Boolean(profile?.has_mic),
      };
    },
    [profileByDiscordId]
  );

  const placeFromPool = useCallback(
    (
      discordId: string,
      targetCoord: { divisionIndex: number; teamIndex: number; slotIndex: number }
    ) => {
      const player = rankedRoster.allById.get(discordId);
      if (!player) return;

      setSlots((prev) => {
        const filtered = prev.filter(
          (s) =>
            s.discordId !== discordId &&
            !(
              s.divisionIndex === targetCoord.divisionIndex &&
              s.teamIndex === targetCoord.teamIndex &&
              s.slotIndex === targetCoord.slotIndex
            )
        );
        const created = buildNewSlotFromPool(player, targetCoord, filtered);
        return [...filtered, created];
      });
      setIsDirty(true);
      setSaveStatusText("Chưa lưu");
    },
    [rankedRoster.allById, buildNewSlotFromPool]
  );

  const moveOrSwapSlots = useCallback(
    (
      sourceCoord: { divisionIndex: number; teamIndex: number; slotIndex: number },
      targetCoord: { divisionIndex: number; teamIndex: number; slotIndex: number }
    ) => {
      if (
        sourceCoord.divisionIndex === targetCoord.divisionIndex &&
        sourceCoord.teamIndex === targetCoord.teamIndex &&
        sourceCoord.slotIndex === targetCoord.slotIndex
      ) {
        return;
      }

      setSlots((prev) => {
        const src = prev.find(
          (s) =>
            s.divisionIndex === sourceCoord.divisionIndex &&
            s.teamIndex === sourceCoord.teamIndex &&
            s.slotIndex === sourceCoord.slotIndex
        );
        if (!src) return prev;

        const dst = prev.find(
          (s) =>
            s.divisionIndex === targetCoord.divisionIndex &&
            s.teamIndex === targetCoord.teamIndex &&
            s.slotIndex === targetCoord.slotIndex
        );

        const rest = prev.filter(
          (s) =>
            !(
              s.divisionIndex === sourceCoord.divisionIndex &&
              s.teamIndex === sourceCoord.teamIndex &&
              s.slotIndex === sourceCoord.slotIndex
            ) &&
            !(
              s.divisionIndex === targetCoord.divisionIndex &&
              s.teamIndex === targetCoord.teamIndex &&
              s.slotIndex === targetCoord.slotIndex
            )
        );

        const movedSrc: PlacedSlotState = {
          ...src,
          divisionIndex: targetCoord.divisionIndex,
          teamIndex: targetCoord.teamIndex,
          slotIndex: targetCoord.slotIndex,
        };

        if (dst) {
          const movedDst: PlacedSlotState = {
            ...dst,
            divisionIndex: sourceCoord.divisionIndex,
            teamIndex: sourceCoord.teamIndex,
            slotIndex: sourceCoord.slotIndex,
          };
          return [...rest, movedSrc, movedDst];
        }

        return [...rest, movedSrc];
      });
      setIsDirty(true);
      setSaveStatusText("Chưa lưu");
    },
    []
  );

  const removeSlotToPool = useCallback(
    (coord: { divisionIndex: number; teamIndex: number; slotIndex: number }) => {
      setSlots((prev) =>
        prev.filter(
          (s) =>
            !(
              s.divisionIndex === coord.divisionIndex &&
              s.teamIndex === coord.teamIndex &&
              s.slotIndex === coord.slotIndex
            )
        )
      );
      setIsDirty(true);
      setSaveStatusText("Chưa lưu");
    },
    []
  );

  function handleDragStart(event: DragStartEvent) {
    const d = event.active.data.current as
      | {
          kind: "POOL" | "SLOT";
          discordId?: string | null;
          divisionIndex?: number;
          teamIndex?: number;
          slotIndex?: number;
        }
      | undefined;

    if (!d?.discordId) return;
    const fromPool = rankedRoster.allById.get(d.discordId);
    if (fromPool) {
      setActiveDragData({
        discordId: fromPool.discordId,
        ingameName: fromPool.ingameName,
        sectCode: fromPool.sectCode,
      });
      return;
    }
    const fromSlot = slots.find((s) => s.discordId === d.discordId);
    if (fromSlot) {
      setActiveDragData({
        discordId: fromSlot.discordId,
        ingameName: fromSlot.ingameName,
        sectCode: fromSlot.sectCode,
      });
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveDragData(null);
    const { active, over } = event;
    if (!over) return;

    const src = active.data.current as
      | {
          kind: "POOL" | "SLOT";
          discordId?: string | null;
          divisionIndex?: number;
          teamIndex?: number;
          slotIndex?: number;
        }
      | undefined;

    const dst = over.data.current as
      | {
          kind: "SLOT" | "POOL_DROP";
          divisionIndex?: number;
          teamIndex?: number;
          slotIndex?: number;
        }
      | undefined;

    if (!src || !dst) return;

    if (dst.kind === "POOL_DROP" && src.kind === "SLOT") {
      if (src.divisionIndex && src.teamIndex && src.slotIndex) {
        removeSlotToPool({
          divisionIndex: src.divisionIndex,
          teamIndex: src.teamIndex,
          slotIndex: src.slotIndex,
        });
      }
      return;
    }

    if (
      dst.kind === "SLOT" &&
      dst.divisionIndex &&
      dst.teamIndex &&
      dst.slotIndex
    ) {
      const targetCoord = {
        divisionIndex: dst.divisionIndex,
        teamIndex: dst.teamIndex,
        slotIndex: dst.slotIndex,
      };
      if (src.kind === "POOL" && src.discordId) {
        placeFromPool(src.discordId, targetCoord);
      } else if (
        src.kind === "SLOT" &&
        src.divisionIndex &&
        src.teamIndex &&
        src.slotIndex
      ) {
        moveOrSwapSlots(
          {
            divisionIndex: src.divisionIndex,
            teamIndex: src.teamIndex,
            slotIndex: src.slotIndex,
          },
          targetCoord
        );
      }
    }
  }

  function handleTapPoolPlayer(discordId: string) {
    if (!tapSelection) {
      setTapSelection({ kind: "POOL", discordId });
      return;
    }
    if (tapSelection.kind === "POOL") {
      if (tapSelection.discordId === discordId) {
        setTapSelection(null);
      } else {
        setTapSelection({ kind: "POOL", discordId });
      }
      return;
    }
    if (tapSelection.kind === "SLOT") {
      placeFromPool(discordId, {
        divisionIndex: tapSelection.divisionIndex,
        teamIndex: tapSelection.teamIndex,
        slotIndex: tapSelection.slotIndex,
      });
      setTapSelection(null);
    }
  }

  function handleTapSlot(coord: {
    divisionIndex: number;
    teamIndex: number;
    slotIndex: number;
    discordId: string | null;
  }) {
    if (!tapSelection) {
      // Nếu không bật tapMode và bấm vào ô đã có người -> mở chỉnh nhanh
      if (!tapMode) {
        if (coord.discordId) {
          setEditingSlotCoord({
            divisionIndex: coord.divisionIndex,
            teamIndex: coord.teamIndex,
            slotIndex: coord.slotIndex,
          });
        }
        return;
      }
      if (coord.discordId) {
        setTapSelection({ kind: "SLOT", ...coord });
      }
      return;
    }

    if (tapSelection.kind === "POOL") {
      placeFromPool(tapSelection.discordId, coord);
      setTapSelection(null);
      return;
    }

    if (tapSelection.kind === "SLOT") {
      if (
        tapSelection.divisionIndex === coord.divisionIndex &&
        tapSelection.teamIndex === coord.teamIndex &&
        tapSelection.slotIndex === coord.slotIndex
      ) {
        setTapSelection(null);
        return;
      }
      moveOrSwapSlots(
        {
          divisionIndex: tapSelection.divisionIndex,
          teamIndex: tapSelection.teamIndex,
          slotIndex: tapSelection.slotIndex,
        },
        coord
      );
      setTapSelection(null);
    }
  }

  async function handleSaveDraft() {
    if (savingDraft) return;
    if (isDemoMode) {
      setIsDirty(false);
      setSaveError(null);
      setSaveStatusText(`(Demo) Đã lưu tạm lúc ${formatTimeHHmm(new Date())}`);
      return;
    }

    setSavingDraft(true);
    setSaveError(null);
    setSaveStatusText("Đang lưu...");

    try {
      const res = await fetch(`/api/formations/${encodeURIComponent(eventId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          layoutConfig: layout,
          slots,
          globalNotes,
        }),
      });
      const json = (await res.json()) as { error?: string; updatedAt?: string };
      if (!res.ok) {
        setSaveError(json.error ?? "Lưu nháp thất bại.");
        setSaveStatusText("Lỗi lưu nháp");
        return;
      }

      setIsDirty(false);
      setSaveStatusText(
        `Đã lưu lúc ${formatTimeHHmm(new Date(json.updatedAt ?? Date.now()))}`
      );
    } catch {
      setSaveError("Lỗi kết nối khi lưu nháp.");
      setSaveStatusText("Lỗi lưu nháp");
    } finally {
      setSavingDraft(false);
    }
  }

  function handleClearAllSlots() {
    if (slots.length === 0) return;
    if (
      !window.confirm("Xóa sạch toàn bộ người đã xếp về lại Pool?")
    ) {
      return;
    }
    setSlots([]);
    setTapSelection(null);
    setIsDirty(true);
    setSaveStatusText("Chưa lưu");
  }

  const handleGeneratePngDataUrl = useCallback(async () => {
    if (!exportCanvasRef.current) {
      throw new Error("Không tìm thấy canvas xuất ảnh.");
    }
    return renderFormationCanvasToPng(exportCanvasRef.current);
  }, []);

  async function handlePublishToDiscord(pngDataUrl: string) {
    if (isDemoMode) {
      setIsDirty(false);
      setSaveStatusText(`(Demo) Đã mô phỏng chốt lúc ${formatTimeHHmm(new Date())}`);
      return {
        saved: true,
        discordSent: true,
        warning:
          "Chế độ Demo: Ảnh PNG đã sẵn sàng để bạn bấm 'Tải ảnh PNG' kiểm tra — không gửi tin nhắn thật lên Discord và không ghi DB.",
      };
    }

    const blob = dataUrlToPngBlob(pngDataUrl);
    const formData = new FormData();
    formData.append("image", blob, "doi-hinh.png");
    formData.append(
      "payload",
      JSON.stringify({
        layoutConfig: layout,
        slots,
        globalNotes,
      })
    );

    try {
      const res = await fetch(
        `/api/formations/${encodeURIComponent(eventId)}/publish`,
        {
          method: "POST",
          body: formData,
        }
      );
      const json = (await res.json()) as {
        saved?: boolean;
        discordSent?: boolean;
        messageUrl?: string;
        warning?: string;
        error?: string;
      };

      if (json.saved) {
        setIsDirty(false);
        setSaveStatusText(`Đã lưu lúc ${formatTimeHHmm(new Date())}`);
      }

      return {
        saved: Boolean(json.saved),
        discordSent: Boolean(json.discordSent),
        messageUrl: json.messageUrl,
        warning: json.warning,
        error: json.error,
      };
    } catch {
      return {
        saved: false,
        discordSent: false,
        error: "Lỗi kết nối khi gửi ảnh về Discord.",
      };
    }
  }

  const editingSlot = useMemo(() => {
    if (!editingSlotCoord) return null;
    return (
      slots.find(
        (s) =>
          s.divisionIndex === editingSlotCoord.divisionIndex &&
          s.teamIndex === editingSlotCoord.teamIndex &&
          s.slotIndex === editingSlotCoord.slotIndex
      ) ?? null
    );
  }, [editingSlotCoord, slots]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2 text-sm text-gray-400">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
        Đang tải dữ liệu đội hình...
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-6 text-rose-200">
          <div className="flex items-center gap-2 text-base font-bold">
            <AlertCircle className="h-5 w-5 text-rose-400" />
            Không thể mở bảng xếp đội hình
          </div>
          <p className="mt-2 text-sm text-rose-200/90">
            {loadError ?? "Dữ liệu không khả dụng."}
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-gray-800 px-4 py-2 text-xs font-semibold text-white hover:bg-gray-700"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const errorCount = issues.filter((i) => i.level === "error").length;
  const warningCount = issues.filter((i) => i.level === "warning").length;

  return (
    <div className="min-h-screen pb-20 lg:pb-8">
      {/* Toolbar sticky */}
      <header className="sticky top-0 z-20 border-b border-gray-800 bg-[#0f1117]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              className="rounded-lg border border-gray-800 bg-gray-900 p-2 text-gray-300 hover:bg-gray-800 hover:text-white"
              title="Quay lại Dashboard"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-bold text-white sm:text-base">
                  {data.event.title}
                </h1>
                <span className="hidden rounded bg-gray-800 px-2 py-0.5 text-[11px] text-gray-300 sm:inline-block">
                  {data.guild.guild_name}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-400">
                <span>
                  Đã xếp <strong className="text-white">{slots.length}</strong>/{activeSignups.length}
                </span>
                <span>•</span>
                {errorCount === 0 && warningCount === 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" /> Đạt chuẩn
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    {errorCount > 0 && (
                      <span className="text-rose-300">{errorCount} lỗi</span>
                    )}
                    {warningCount > 0 && (
                      <span className="text-amber-300">{warningCount} cảnh báo</span>
                    )}
                  </span>
                )}
                <span>•</span>
                <span className={isDirty ? "text-amber-300" : "text-gray-400"}>
                  {saveStatusText}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setStrategyOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 bg-gray-900 px-2.5 py-1.5 text-xs font-semibold text-gray-200 hover:bg-gray-800"
            >
              <Layers className="h-3.5 w-3.5 text-indigo-400" />
              Chiến thuật Đoàn
            </button>

            <button
              type="button"
              onClick={() => {
                setTapMode((v) => !v);
                setTapSelection(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                tapMode
                  ? "border-indigo-500 bg-indigo-600/25 text-indigo-200"
                  : "border-gray-700 bg-gray-900 text-gray-300 hover:bg-gray-800"
              }`}
              title="Bật chế độ chạm để chọn & đổi chỗ (khuyên dùng trên điện thoại)"
            >
              <Hand className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Tap-to-Swap</span>
            </button>

            <button
              type="button"
              disabled={savingDraft}
              onClick={() => void handleSaveDraft()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600/20 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-600/30 disabled:opacity-50"
            >
              {savingDraft ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Lưu nháp
            </button>

            <button
              type="button"
              onClick={handleClearAllSlots}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-700 bg-gray-900 px-2.5 py-1.5 text-xs font-medium text-gray-300 hover:border-rose-500/40 hover:text-rose-300"
              title="Xóa sạch đội hình về Pool"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Xóa sạch</span>
            </button>

            <button
              type="button"
              disabled
              title="Tính năng Auto-Solver sẽ mở khóa ở Giai đoạn 3"
              className="hidden items-center gap-1.5 rounded-lg border border-gray-800 bg-gray-900/50 px-2.5 py-1.5 text-xs font-medium text-gray-500 opacity-60 md:inline-flex"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Tự động xếp (GĐ3)
            </button>

            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow hover:bg-indigo-500"
            >
              <Eye className="h-3.5 w-3.5" />
              Xem trước & Công bố
            </button>
          </div>
        </div>

        {isDemoMode && data && (
          <div className="border-t border-indigo-500/30 bg-indigo-950/50 px-3 py-2 sm:px-5">
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-indigo-200">
                <FlaskConical className="h-4 w-4 shrink-0 text-indigo-400" />
                <span>
                  <strong>Chế độ Demo 65 người:</strong> Dữ liệu giả lập 100% — không ghi Supabase, không gửi tin nhắn thật lên Discord.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const filled = createDemoFilledSlots(data, layout);
                    setSlots(filled);
                    setTapSelection(null);
                    setIsDirty(true);
                    setSaveStatusText("Chưa lưu");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1 font-semibold text-white hover:bg-indigo-500"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  Xếp nhanh 60 người mẫu (dư 5 Dự bị)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSlots([]);
                    setTapSelection(null);
                  }}
                  className="rounded-lg border border-gray-700 bg-gray-900 px-2.5 py-1 text-gray-300 hover:bg-gray-800"
                >
                  Trả về Pool
                </button>
              </div>
            </div>
          </div>
        )}

        {saveError && (
          <div className="border-t border-rose-500/30 bg-rose-950/50 px-4 py-1.5 text-xs text-rose-200">
            <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5 text-rose-400" />
            {saveError}
          </div>
        )}

        {tapMode && tapSelection && (
          <div className="border-t border-indigo-500/30 bg-indigo-950/60 px-4 py-1.5 text-xs text-indigo-200">
            👉 Đang chọn 1 người/vị trí — hãy chạm vào ô khác để chuyển hoặc đổi chỗ (chạm lại để hủy).
          </div>
        )}
      </header>

      {/* Khu vực chính: Pool trái + Grid Đoàn/Team phải */}
      <DndContext
        sensors={sensors}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-3 pt-4 sm:px-5 lg:flex-row">
          <PoolPanel
            mainPlayers={unplacedMain}
            reservePlayers={unplacedReserve}
            layout={layout}
            protectMinSupportRoles={protectMinSupportRoles}
            onToggleProtectSupport={setProtectMinSupportRoles}
            tapMode={tapMode}
            tapSelection={tapSelection}
            onTapPoolPlayer={handleTapPoolPlayer}
            onTapPoolBackground={() => {
              if (tapSelection?.kind === "SLOT") {
                removeSlotToPool({
                  divisionIndex: tapSelection.divisionIndex,
                  teamIndex: tapSelection.teamIndex,
                  slotIndex: tapSelection.slotIndex,
                });
                setTapSelection(null);
              }
            }}
            mobileOpen={mobilePoolOpen}
            onToggleMobileOpen={() => setMobilePoolOpen((v) => !v)}
          />

          <div className="min-w-0 flex-1">
            <TeamGrid
              layout={layout}
              slots={slots}
              issues={issues}
              tapMode={tapMode}
              tapSelection={tapSelection}
              onTapSlot={handleTapSlot}
              onOpenSlotEditor={(slot) =>
                setEditingSlotCoord({
                  divisionIndex: slot.divisionIndex,
                  teamIndex: slot.teamIndex,
                  slotIndex: slot.slotIndex,
                })
              }
            />
          </div>
        </div>

        <DragOverlay>
          {activeDragData ? (
            <div
              style={{ borderLeftColor: SECTS[activeDragData.sectCode].colorHex, borderLeftWidth: 3 }}
              className="flex items-center gap-2 rounded-lg border border-indigo-400 bg-[#171c2b] px-3 py-2 text-xs font-semibold text-white shadow-2xl"
            >
              <img
                src={`/icons/${SECTS[activeDragData.sectCode].iconFile}`}
                alt={activeDragData.sectCode}
                className="h-5 w-5 object-contain"
              />
              <span>{activeDragData.ingameName}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* Modals */}
      <StrategyModal
        isOpen={strategyOpen}
        guildId={data.guild.guild_id}
        eventType={data.event.event_type}
        currentLayout={layout}
        currentSlots={slots}
        templates={templates}
        isDemoMode={isDemoMode}
        onClose={() => setStrategyOpen(false)}
        onApplyLayout={(newLayout, remappedSlots) => {
          setLayout(newLayout);
          setSlots(remappedSlots);
          setTapSelection(null);
          setIsDirty(true);
          setSaveStatusText("Chưa lưu");
        }}
        onTemplatesChanged={setTemplates}
      />

      <SlotEditPopover
        slot={editingSlot}
        onClose={() => setEditingSlotCoord(null)}
        onUpdateSlot={(coord, patch) => {
          setSlots((prev) =>
            prev.map((s) =>
              s.divisionIndex === coord.divisionIndex &&
              s.teamIndex === coord.teamIndex &&
              s.slotIndex === coord.slotIndex
                ? { ...s, ...patch }
                : s
            )
          );
          setIsDirty(true);
          setSaveStatusText("Chưa lưu");
        }}
        onRemoveToPool={removeSlotToPool}
      />

      <ExportPreviewModal
        isOpen={previewOpen}
        issues={issues}
        globalNotes={globalNotes}
        onChangeGlobalNotes={(val) => {
          setGlobalNotes(val);
          setIsDirty(true);
        }}
        showReserveColumn={showReserveColumn}
        onToggleReserveColumn={setShowReserveColumn}
        onGeneratePngDataUrl={handleGeneratePngDataUrl}
        onPublishToDiscord={handlePublishToDiscord}
        onClose={() => setPreviewOpen(false)}
      />

      {/* Off-screen PNG Export Canvas */}
      <FormationExportCanvas
        ref={exportCanvasRef}
        event={data.event}
        guildName={data.guild.guild_name}
        layout={layout}
        slots={slots}
        reserveList={exportReserveList}
        totalRegistered={activeSignups.length}
        globalNotes={globalNotes}
        showReserveColumn={showReserveColumn}
      />
    </div>
  );
}
