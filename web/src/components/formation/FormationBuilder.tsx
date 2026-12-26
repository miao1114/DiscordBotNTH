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
  ChevronDown,
  ChevronUp,
  Eye,
  FlaskConical,
  Hand,
  Layers,
  Loader2,
  Megaphone,
  MoreHorizontal,
  Save,
  Sparkles,
  Trash2,
  UserX,
  Users,
  Wand2,
  X,
} from "lucide-react";
import {
  SECTS,
  SectCode,
  TEAM_RULES,
  ToVanSkillType,
  isCustomSkill,
  isTruongCaGroupSkill,
  normalizeSkillCode,
  normalizeSlotNote,
} from "@shared/constants";
import {
  FormationDivisionConfig,
  createDefaultBangChienLayout,
  getDivisionMode,
  parseLayoutConfig,
  suggestTowerHint,
} from "@shared/divisionConfig";
import {
  computeSolverMemoryFromHistory,
  splitRosterByPriority,
} from "@shared/rosterPriority";
import { computeScrimShortage } from "@shared/scrimRecruitment";
import {
  SolverDiagnostics,
  getOrderedRememberedSkills,
  solveFormation,
  suggestFormationSkills,
} from "@shared/teamSolver";
import { validateFormation } from "@shared/validation";
import ConfirmModal, { ConfirmModalVariant } from "@/components/ConfirmModal";
import ToastContainer, { useToast } from "@/components/ToastContainer";
import {
  DEMO_UNREGISTERED_MEMBERS,
  createDemoFilledSlots,
} from "@/lib/demoMockData";
import ExportPreviewModal from "./ExportPreviewModal";
import FormationExportCanvas, {
  getExportCanvasWidth,
  renderFormationCanvasToPng,
} from "./FormationExportCanvas";
import ManualAddModal, { ManualAddTargetSlot } from "./ManualAddModal";
import MobilePoolDrawer, { MobilePoolSheetState } from "./MobilePoolDrawer";
import MobileToolsSheet from "./MobileToolsSheet";
import OnboardingLayoutModal from "./OnboardingLayoutModal";
import PoolPanel from "./PoolPanel";
import RecruitGuestsModal from "./RecruitGuestsModal";
import SlotEditPopover from "./SlotEditPopover";
import StaticGroupsModal from "./StaticGroupsModal";
import StrategyModal from "./StrategyModal";
import TeamGrid from "./TeamGrid";
import UnregisteredMembersModal, {
  UnregisteredMemberItem,
} from "./UnregisteredMembersModal";
import {
  ActiveRecruitmentDto,
  EventBuilderPayload,
  EventSignupDto,
  FormationTemplateDto,
  MemberProfileDto,
  PlacedSlotState,
  PoolPlayerView,
  SlotAnchorRect,
  StaticGroupDto,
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
  const [staticGroups, setStaticGroups] = useState<StaticGroupDto[]>([]);
  const [activeRecruitment, setActiveRecruitment] = useState<ActiveRecruitmentDto | null>(null);
  const [hasRememberedLayout, setHasRememberedLayout] = useState<boolean>(false);
  const [globalNotes, setGlobalNotes] = useState<string>("");

  const [protectMinSupportRoles, setProtectMinSupportRoles] = useState<boolean>(true);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(false);
  const [tapMode, setTapMode] = useState<boolean>(false);
  const [tapSelection, setTapSelection] = useState<TapSelection | null>(null);
  const [mobileToolsOpen, setMobileToolsOpen] = useState<boolean>(false);
  const [mobilePoolSheet, setMobilePoolSheet] = useState<MobilePoolSheetState>({
    open: false,
  });
  const [continuousFill, setContinuousFill] = useState<boolean>(false);
  const [mobileActiveDivision, setMobileActiveDivision] = useState<number | "ALL">("ALL");
  const [editingSlotState, setEditingSlotState] = useState<{
    divisionIndex: number;
    teamIndex: number;
    slotIndex: number;
    anchorRect: SlotAnchorRect | null;
  } | null>(null);
  const [sessionCustomSkills, setSessionCustomSkills] = useState<string[]>([]);

  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(false);
  const [strategyOpen, setStrategyOpen] = useState<boolean>(false);
  const [staticGroupsOpen, setStaticGroupsOpen] = useState<boolean>(false);
  const [recruitOpen, setRecruitOpen] = useState<boolean>(false);
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [unregisteredOpen, setUnregisteredOpen] = useState<boolean>(false);
  const [unregisteredRaw, setUnregisteredRaw] = useState<UnregisteredMemberItem[]>([]);
  const [unregisteredLoading, setUnregisteredLoading] = useState<boolean>(false);
  const [unregisteredWarning, setUnregisteredWarning] = useState<string | null>(null);
  const [unregisteredError, setUnregisteredError] = useState<string | null>(null);
  const [manualAddModalState, setManualAddModalState] = useState<{
    open: boolean;
    targetSlot: ManualAddTargetSlot | null;
  }>({ open: false, targetSlot: null });
  const [removingManualId, setRemovingManualId] = useState<string | null>(null);
  const [showReserveColumn, setShowReserveColumn] = useState<boolean>(true);
  const [solverDiagnostics, setSolverDiagnostics] = useState<SolverDiagnostics | null>(null);
  const [solverBannerCollapsed, setSolverBannerCollapsed] = useState<boolean>(false);
  const [dismissTowerHint, setDismissTowerHint] = useState<boolean>(false);

  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    description: string;
    variant: ConfirmModalVariant;
    confirmLabel?: string;
    onConfirm: () => void;
  } | null>(null);
  const { toasts, showToast, dismissToast } = useToast();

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

  const desktopSensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );
  const mobileSensors = useSensors();

  const effectiveTapMode = isMobileViewport || tapMode;

  // Theo dõi viewport < 1024px bằng matchMedia (tránh hydration mismatch)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 1023px)");
    const apply = (matches: boolean) => {
      setIsMobileViewport(matches);
      if (matches) {
        setTapMode(true);
      } else {
        setMobileToolsOpen(false);
        setMobilePoolSheet({ open: false });
      }
    };
    apply(mq.matches);
    const listener = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  // Khóa cuộn nền body khi Bottom Sheet Mobile đang mở
  useEffect(() => {
    if (
      !isMobileViewport ||
      (!mobileToolsOpen && !mobilePoolSheet.open && !editingSlotState)
    ) {
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isMobileViewport, mobileToolsOpen, mobilePoolSheet.open, editingSlotState]);

  // Reset tab Đoàn Mobile nếu layout đổi làm đoàn đang lọc không còn hoặc 0 team
  useEffect(() => {
    if (mobileActiveDivision === "ALL") return;
    const stillValid = layout.some(
      (d) => d.divisionIndex === mobileActiveDivision && d.teams.length > 0
    );
    if (!stillValid) {
      setMobileActiveDivision("ALL");
    }
  }, [layout, mobileActiveDivision]);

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
      setStaticGroups(demoData.staticGroups ?? []);
      setActiveRecruitment(demoData.activeRecruitment ?? null);
      setGlobalNotes(demoData.formation?.global_notes ?? "");
      const recLayout = parseLayoutConfig(demoData.recommendedLayout);
      setLayout(recLayout ?? createDefaultBangChienLayout());
      setHasRememberedLayout(Boolean(recLayout));
      setSlots([]);
      setSolverDiagnostics(null);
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
        setStaticGroups(json.staticGroups ?? []);
        setActiveRecruitment(json.activeRecruitment ?? null);
        setGlobalNotes(json.formation?.global_notes ?? "");

        const existingLayout = parseLayoutConfig(json.formation?.layout_config);
        const remembered = parseLayoutConfig(json.recommendedLayout);
        if (existingLayout) {
          setLayout(existingLayout);
          setHasRememberedLayout(Boolean(remembered));
        } else if (remembered) {
          setLayout(remembered);
          setHasRememberedLayout(true);
        } else {
          setLayout(createDefaultBangChienLayout());
          setHasRememberedLayout(false);
          // Lần đầu tiên chưa có formation & chưa có bố cục mặc định -> mở modal chọn bố cục 10 team
          setOnboardingOpen(true);
        }

        const manualSignupSet = new Set(
          (json.signups ?? [])
            .filter((sg) => Boolean(sg.is_manual_add))
            .map((sg) => sg.discord_id)
        );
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
            isManualAdd: manualSignupSet.has(s.discord_id!),
            assignedSkill:
              normalizeSkillCode(s.assigned_skill) ?? s.assigned_skill ?? null,
            note: normalizeSlotNote(s.note),
            isTeamLead: Boolean(s.is_team_lead),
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

  const manualAddIds = useMemo(() => {
    const set = new Set<string>();
    for (const s of data?.signups ?? []) {
      if (s.is_manual_add) set.add(s.discord_id);
    }
    return set;
  }, [data?.signups]);

  const existingJoinDiscordIds = useMemo(() => {
    const set = new Set<string>();
    for (const s of data?.signups ?? []) {
      if (s.status === "JOIN") set.add(s.discord_id);
    }
    return set;
  }, [data?.signups]);

  const allSignupDiscordIds = useMemo(() => {
    const set = new Set<string>();
    for (const s of data?.signups ?? []) {
      set.add(s.discord_id);
    }
    return set;
  }, [data?.signups]);

  const unregisteredMembers = useMemo(
    () => unregisteredRaw.filter((m) => !allSignupDiscordIds.has(m.discordId)),
    [unregisteredRaw, allSignupDiscordIds]
  );

  const fetchUnregisteredMembers = useCallback(async () => {
    if (isDemoMode) {
      setUnregisteredRaw(DEMO_UNREGISTERED_MEMBERS);
      setUnregisteredWarning("Chế độ Demo: đang hiển thị danh sách Bang Chúng mẫu.");
      setUnregisteredError(null);
      return;
    }

    setUnregisteredLoading(true);
    setUnregisteredError(null);
    setUnregisteredWarning(null);
    try {
      const res = await fetch(
        `/api/events/${encodeURIComponent(eventId)}/guild-members?mode=unregistered`,
        { cache: "no-store" }
      );
      const json = (await res.json()) as {
        members?: UnregisteredMemberItem[];
        warning?: string | null;
        error?: string;
      };
      if (!res.ok) {
        setUnregisteredError(
          json.error ?? "Không thể tải danh sách thành viên chưa báo danh."
        );
        setUnregisteredRaw([]);
        return;
      }
      setUnregisteredRaw(json.members ?? []);
      setUnregisteredWarning(json.warning ?? null);
    } catch {
      setUnregisteredError(
        "Lỗi kết nối khi tải danh sách thành viên chưa báo danh."
      );
    } finally {
      setUnregisteredLoading(false);
    }
  }, [eventId, isDemoMode]);

  useEffect(() => {
    if (!data) return;
    void fetchUnregisteredMembers();
  }, [data?.event.id, fetchUnregisteredMembers]);

  const canManualAdd = Boolean(
    data &&
      (isDemoMode ||
        data.event.status === "OPEN" ||
        data.event.status === "LOCKED" ||
        data.event.status === "PUBLISHED")
  );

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

    const discordIdentityById = new Map<
      string,
      { username: string | null; displayName: string | null }
    >();
    for (const s of activeSignups) {
      discordIdentityById.set(s.discord_id, {
        username: s.discord_username ?? null,
        displayName: s.discord_display_name ?? null,
      });
    }

    const toView = (
      entry: (typeof split.mainRoster)[number],
      isMainRoster: boolean,
      isLegacyReserve: boolean
    ): PoolPlayerView => {
      const identity = discordIdentityById.get(entry.candidate.discordId);
      return {
        discordId: entry.candidate.discordId,
        discordUsername: identity?.username ?? null,
        discordDisplayName: identity?.displayName ?? null,
        ingameName: entry.candidate.ingameName ?? "Vô danh",
        sectCode: entry.candidate.sectCode ?? "CUU_LINH",
        isGuest: Boolean(entry.candidate.isGuest),
        isManualAdd: manualAddIds.has(entry.candidate.discordId),
        signedAt: String(entry.candidate.signedAt ?? ""),
        isLegacyReserve,
        isMainRoster,
        isRoleProtected: entry.isRoleProtected,
        matchesPlayed: entry.matchesPlayed,
        topDivision: entry.topDivision,
      };
    };

    const mainPlayers = split.mainRoster.map((e) => toView(e, true, false));
    const reservePlayers = [
      ...split.reserveRoster.map((e) => toView(e, false, false)),
      ...legacyReserveSignups.map((s) => ({
        discordId: s.discord_id,
        discordUsername: s.discord_username ?? null,
        discordDisplayName: s.discord_display_name ?? null,
        ingameName: s.ingame_name,
        sectCode: s.sect_code,
        isGuest: s.is_guest,
        isManualAdd: Boolean(s.is_manual_add),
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
  }, [data, activeSignups, totalMainCapacity, protectMinSupportRoles, manualAddIds]);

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

  const towerHint = useMemo(
    () =>
      suggestTowerHint(
        activeSignups.filter((s) => s.status === "JOIN")
      ),
    [activeSignups]
  );

  const currentTowerTeams = useMemo(
    () =>
      layout
        .filter((d) => getDivisionMode(d) === "TOWER")
        .reduce((sum, d) => sum + d.teams.length, 0),
    [layout]
  );

  const currentCombatTeams = useMemo(
    () =>
      layout
        .filter((d) => getDivisionMode(d) === "COMBAT")
        .reduce((sum, d) => sum + d.teams.length, 0),
    [layout]
  );

  const scrimShortage = useMemo(
    () =>
      computeScrimShortage(
        layout,
        activeSignups.filter((s) => s.status === "JOIN")
      ),
    [layout, activeSignups]
  );

  // Trí nhớ đội hình & tuyệt kĩ đã lọc theo đúng môn phái hiện tại (đổi phái tự đặt lại)
  const solverMemory = useMemo(() => {
    const currentSectByDiscordId = new Map<string, SectCode>();
    for (const s of activeSignups) {
      currentSectByDiscordId.set(s.discord_id, s.sect_code);
    }
    return computeSolverMemoryFromHistory(
      data?.historyFormations ?? [],
      data?.historySlots ?? [],
      currentSectByDiscordId
    );
  }, [activeSignups, data?.historyFormations, data?.historySlots]);

  const handleRunAutoSolver = useCallback(
    (targetLayout?: FormationDivisionConfig[]) => {
      if (!data) return;
      const layoutToSolve = targetLayout ?? layout;
      if (layoutToSolve.length === 0) return;

      const mainCandidates = rankedRoster.mainPlayers.map((p) => {
        const prof = profileByDiscordId.get(p.discordId);
        return {
          discordId: p.discordId,
          ingameName: p.ingameName,
          sectCode: p.sectCode,
          isGuest: p.isGuest,
          preferredToVanSkill: prof?.preferred_to_van_skill ?? null,
        };
      });

      const preferredToVanSkill: Record<string, ToVanSkillType | null> = {};
      for (const p of data.profiles ?? []) {
        preferredToVanSkill[p.discord_id] = p.preferred_to_van_skill ?? null;
      }

      const result = solveFormation({
        layout: layoutToSolve,
        roster: mainCandidates,
        staticGroups: staticGroups
          .filter((g) => g.is_active)
          .map((g) => ({
            id: g.id,
            groupName: g.group_name,
            preferredRole: g.preferred_role,
            memberDiscordIds: g.member_discord_ids,
          })),
        divisionHistory: solverMemory.divisionHistory,
        teamHistory: solverMemory.teamHistory,
        pairSynergy: solverMemory.pairSynergy,
        skillMemory: solverMemory.skillMemory,
        preferredToVanSkill,
      });

      setSlots((prev) => {
        const noteByDiscordId = new Map<string, string | null>();
        for (const s of prev) {
          const clean = normalizeSlotNote(s.note);
          if (clean) noteByDiscordId.set(s.discordId, clean);
        }
        return result.slots.map((s) => ({
          divisionIndex: s.divisionIndex,
          teamIndex: s.teamIndex,
          slotIndex: s.slotIndex,
          discordId: s.discordId,
          ingameName: s.ingameName,
          sectCode: s.sectCode,
          isGuest: s.isGuest,
          isManualAdd: manualAddIds.has(s.discordId),
          assignedSkill: s.assignedSkill,
          note: noteByDiscordId.get(s.discordId) ?? null,
          isTeamLead: s.isTeamLead,
          isTowerOverflow: s.isTowerOverflow,
          isTowerFiller: s.isTowerFiller,
        }));
      });
      setSolverDiagnostics(result.diagnostics);
      setSolverBannerCollapsed(false);
      setTapSelection(null);
      setIsDirty(true);
      setSaveStatusText("Chưa lưu");
      showToast(
        result.diagnostics.rememberedSkillCount > 0
          ? `Đã tự động xếp & nhớ lại ${result.diagnostics.rememberedSkillCount} tuyệt kĩ quen dùng`
          : "Đã tự động xếp đội hình",
        "info"
      );
    },
    [
      data,
      layout,
      rankedRoster.mainPlayers,
      profileByDiscordId,
      staticGroups,
      solverMemory,
      manualAddIds,
      showToast,
    ]
  );

  const handleAutoSuggestSkills = useCallback(() => {
    if (!data || slots.length === 0) return;
    const preferredToVanSkill: Record<string, ToVanSkillType | null> = {};
    for (const p of data.profiles ?? []) {
      preferredToVanSkill[p.discord_id] = p.preferred_to_van_skill ?? null;
    }
    setSlots((prev) =>
      suggestFormationSkills(layout, prev, preferredToVanSkill, solverMemory.skillMemory)
    );
    setIsDirty(true);
    setSaveStatusText("Chưa lưu");
    const hasMemory = Object.keys(solverMemory.skillMemory).length > 0;
    showToast(
      hasMemory
        ? "Đã gợi ý tuyệt kĩ (ưu tiên lịch sử quen dùng cùng phái)"
        : "Đã tự động gợi ý tuyệt kĩ theo đoàn Trụ/Công",
      "success"
    );
  }, [data, layout, slots.length, solverMemory.skillMemory, showToast]);

  const buildNewSlotFromPool = useCallback(
    (
      player: PoolPlayerView,
      coord: { divisionIndex: number; teamIndex: number; slotIndex: number },
      currentSlots: PlacedSlotState[]
    ): PlacedSlotState => {
      const profile = profileByDiscordId.get(player.discordId);
      const targetDiv = layout.find((d) => d.divisionIndex === coord.divisionIndex);
      const targetMode = targetDiv ? getDivisionMode(targetDiv) : "COMBAT";
      const remembered = getOrderedRememberedSkills(
        solverMemory.skillMemory[player.discordId],
        targetMode,
        targetDiv?.divisionKey
      );

      let assignedSkill: string | null = null;

      if (player.sectCode === "TO_VAN") {
        // Ưu tiên skill Tố Vấn ghi nhớ (đúng phái) -> thói quen -> skill còn thiếu trong team
        const teamToVanSkills = currentSlots
          .filter(
            (s) =>
              s.divisionIndex === coord.divisionIndex &&
              s.teamIndex === coord.teamIndex &&
              s.sectCode === "TO_VAN"
          )
          .map((s) => normalizeSkillCode(s.assignedSkill));

        const hasLuuPhong = teamToVanSkills.includes("LUU_PHONG");
        const hasTruongCa = teamToVanSkills.some((sk) => isTruongCaGroupSkill(sk));
        const remTvSkill =
          remembered.find(
            (e) =>
              e.skill === "LUU_PHONG" ||
              e.skill === "TRUONG_CA" ||
              e.skill === "DIEP_VU"
          )?.skill ?? null;
        const preferred = profile?.preferred_to_van_skill ?? null;

        if (remTvSkill === "LUU_PHONG" && !hasLuuPhong) {
          assignedSkill = "LUU_PHONG";
        } else if (isTruongCaGroupSkill(remTvSkill) && !hasTruongCa) {
          assignedSkill = remTvSkill;
        } else if (preferred === "LUU_PHONG" && !hasLuuPhong) {
          assignedSkill = "LUU_PHONG";
        } else if (preferred === "TRUONG_CA_DIEP_VU" && !hasTruongCa) {
          assignedSkill = "TRUONG_CA";
        } else if (!hasLuuPhong) {
          assignedSkill = "LUU_PHONG";
        } else if (!hasTruongCa) {
          assignedSkill = isTruongCaGroupSkill(remTvSkill) ? remTvSkill : "TRUONG_CA";
        } else if (remTvSkill) {
          assignedSkill = remTvSkill;
        } else if (preferred === "LUU_PHONG") {
          assignedSkill = "LUU_PHONG";
        } else if (preferred === "TRUONG_CA_DIEP_VU") {
          assignedSkill = "TRUONG_CA";
        }
      } else if (remembered.length > 0) {
        assignedSkill = remembered[0].skill;
      } else if (player.sectCode === "THIET_Y") {
        assignedSkill = "THAI_CUC_DO";
      } else if (player.sectCode === "HUYET_HA") {
        assignedSkill = "TUYET_KI_PHAI";
      }

      return {
        divisionIndex: coord.divisionIndex,
        teamIndex: coord.teamIndex,
        slotIndex: coord.slotIndex,
        discordId: player.discordId,
        ingameName: player.ingameName,
        sectCode: player.sectCode,
        isGuest: player.isGuest,
        isManualAdd: Boolean(player.isManualAdd),
        assignedSkill,
        note: null,
        isTeamLead: false,
      };
    },
    [profileByDiscordId, layout, solverMemory.skillMemory]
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

  const handleManualSignupAdded = useCallback(
    (signup: EventSignupDto, targetSlot: ManualAddTargetSlot | null) => {
      setData((prev) => {
        if (!prev) return prev;
        const idx = prev.signups.findIndex((s) => s.discord_id === signup.discord_id);
        const nextSignups =
          idx >= 0
            ? prev.signups.map((s, i) => (i === idx ? signup : s))
            : [...prev.signups, signup];
        return { ...prev, signups: nextSignups };
      });

      if (targetSlot) {
        const directPlayer: PoolPlayerView = {
          discordId: signup.discord_id,
          ingameName: signup.ingame_name,
          sectCode: signup.sect_code,
          isGuest: Boolean(signup.is_guest),
          isManualAdd: true,
          signedAt: signup.signed_at,
          isLegacyReserve: false,
          isMainRoster: true,
          isRoleProtected: false,
          matchesPlayed: 0,
          topDivision: null,
        };
        setSlots((prev) => {
          const filtered = prev.filter(
            (s) =>
              s.discordId !== signup.discord_id &&
              !(
                s.divisionIndex === targetSlot.divisionIndex &&
                s.teamIndex === targetSlot.teamIndex &&
                s.slotIndex === targetSlot.slotIndex
              )
          );
          const created = buildNewSlotFromPool(directPlayer, targetSlot, filtered);
          return [...filtered, created];
        });
        setIsDirty(true);
        setSaveStatusText("Chưa lưu");
        showToast(
          `Đã thêm ${signup.ingame_name} và xếp vào ${targetSlot.teamName ?? `Team ${targetSlot.teamIndex}`} (#${targetSlot.slotIndex})`,
          "success"
        );
      } else {
        showToast(`Đã thêm ${signup.ingame_name} vào Pool`, "success");
      }
    },
    [buildNewSlotFromPool, showToast]
  );

  const handleRemoveManualSignup = useCallback(
    async (discordId: string, ingameName: string) => {
      if (removingManualId) return;
      setRemovingManualId(discordId);
      try {
        if (!isDemoMode) {
          const res = await fetch(
            `/api/events/${encodeURIComponent(eventId)}/manual-signup?discord_id=${encodeURIComponent(discordId)}`,
            { method: "DELETE" }
          );
          const json = (await res.json().catch(() => ({}))) as { error?: string };
          if (!res.ok) {
            showToast(json.error ?? "Không thể gỡ người thêm tay.", "error");
            return;
          }
        }

        setData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            signups: prev.signups.filter((s) => s.discord_id !== discordId),
          };
        });
        setSlots((prev) => prev.filter((s) => s.discordId !== discordId));
        setTapSelection((prev) => (prev?.discordId === discordId ? null : prev));
        showToast(`Đã gỡ ${ingameName}`, "info");
      } catch {
        showToast("Lỗi kết nối khi gỡ người thêm tay.", "error");
      } finally {
        setRemovingManualId(null);
      }
    },
    [eventId, isDemoMode, removingManualId, showToast]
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
      showToast("Đã trả về Pool", "info");
    },
    [showToast]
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
      // Luồng A trên Mobile: chạm ô [Trống] mở ngay Bottom Sheet chọn người cho ô đó
      if (isMobileViewport && !coord.discordId) {
        setMobilePoolSheet({
          open: true,
          mode: "PICK_FOR_SLOT",
          target: {
            divisionIndex: coord.divisionIndex,
            teamIndex: coord.teamIndex,
            slotIndex: coord.slotIndex,
          },
        });
        return;
      }
      // Nếu không bật tapMode trên Desktop và bấm vào ô đã có người -> mở chỉnh nhanh
      if (!effectiveTapMode) {
        if (coord.discordId) {
          setEditingSlotState({
            divisionIndex: coord.divisionIndex,
            teamIndex: coord.teamIndex,
            slotIndex: coord.slotIndex,
            anchorRect: null,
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

  function handleMobilePoolSelectPlayer(discordId: string) {
    if (mobilePoolSheet.open && mobilePoolSheet.mode === "PICK_FOR_SLOT") {
      const target = mobilePoolSheet.target;
      placeFromPool(discordId, target);

      if (!continuousFill) {
        setMobilePoolSheet({ open: false });
        return;
      }

      // Tính các ô đã có người trong cùng Team (gồm ô target vừa xếp)
      const occupied = new Set<number>([target.slotIndex]);
      for (const s of slots) {
        if (
          s.divisionIndex === target.divisionIndex &&
          s.teamIndex === target.teamIndex
        ) {
          occupied.add(s.slotIndex);
        }
      }

      let nextEmptySlot: number | null = null;
      for (let i = target.slotIndex + 1; i <= TEAM_RULES.TEAM_SIZE; i += 1) {
        if (!occupied.has(i)) {
          nextEmptySlot = i;
          break;
        }
      }
      if (nextEmptySlot === null) {
        for (let i = 1; i < target.slotIndex; i += 1) {
          if (!occupied.has(i)) {
            nextEmptySlot = i;
            break;
          }
        }
      }

      const remainingAfterPlace =
        unplacedMain.length + unplacedReserve.length - 1;

      if (nextEmptySlot !== null && remainingAfterPlace > 0) {
        setMobilePoolSheet({
          open: true,
          mode: "PICK_FOR_SLOT",
          target: {
            divisionIndex: target.divisionIndex,
            teamIndex: target.teamIndex,
            slotIndex: nextEmptySlot,
          },
        });
      } else {
        setMobilePoolSheet({ open: false });
        if (nextEmptySlot === null) {
          const div = layout.find(
            (d) => d.divisionIndex === target.divisionIndex
          );
          const team = div?.teams.find((t) => t.teamIndex === target.teamIndex);
          const teamName = team?.name ?? `Team ${target.teamIndex}`;
          showToast(`Đã xếp đủ 6/6 cho ${teamName}`, "success");
        }
      }
      return;
    }

    // Luồng B: mở từ Bottom Bar -> chọn người -> đóng sheet ngay để chạm thả vào Team
    setTapSelection({ kind: "POOL", discordId });
    setMobilePoolSheet({ open: false });
  }

  async function handleSaveDraft() {
    if (savingDraft) return;
    if (isDemoMode) {
      setIsDirty(false);
      setSaveError(null);
      setSaveStatusText(`(Demo) Đã lưu tạm lúc ${formatTimeHHmm(new Date())}`);
      showToast("Đã lưu nháp", "success");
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
        showToast(json.error ?? "Lưu nháp thất bại", "error");
        return;
      }

      setIsDirty(false);
      setSaveStatusText(
        `Đã lưu lúc ${formatTimeHHmm(new Date(json.updatedAt ?? Date.now()))}`
      );
      showToast("Đã lưu nháp", "success");
    } catch {
      setSaveError("Lỗi kết nối khi lưu nháp.");
      setSaveStatusText("Lỗi lưu nháp");
      showToast("Lỗi kết nối khi lưu nháp", "error");
    } finally {
      setSavingDraft(false);
    }
  }

  function handleClearAllSlots() {
    if (slots.length === 0) return;
    setConfirmDialog({
      title: "Xóa sạch đội hình?",
      description:
        "Toàn bộ người đã xếp vào các team sẽ được trả về lại Pool. Bạn có thể tự động xếp lại bất kỳ lúc nào.",
      variant: "danger",
      confirmLabel: "Xác nhận xóa",
      onConfirm: () => {
        setConfirmDialog(null);
        setSlots([]);
        setTapSelection(null);
        setIsDirty(true);
        setSaveStatusText("Chưa lưu");
        showToast("Đã xóa sạch đội hình", "info");
      },
    });
  }

  const handleGeneratePngDataUrl = useCallback(async () => {
    if (!exportCanvasRef.current) {
      throw new Error("Không tìm thấy canvas xuất ảnh.");
    }
    return renderFormationCanvasToPng(exportCanvasRef.current);
  }, []);

  async function handleTestSendDemoToDiscord(channelId: string, pngDataUrl: string) {
    const blob = dataUrlToPngBlob(pngDataUrl);
    const formData = new FormData();
    formData.append("image", blob, "doi-hinh-demo.png");
    formData.append("channelId", channelId);
    formData.append("title", data?.event.title ?? "Demo Bang Chiến");

    try {
      const res = await fetch("/api/demo/test-send", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as {
        sent?: boolean;
        messageUrl?: string;
        error?: string;
      };
      if (json.sent) {
        showToast("Đã gửi ảnh test lên Discord (không lưu lịch sử)!", "success");
        return { sent: true, messageUrl: json.messageUrl };
      }
      const errMsg = json.error ?? "Gửi ảnh test thất bại.";
      showToast(errMsg, "error");
      return { sent: false, error: errMsg };
    } catch {
      const errMsg = "Lỗi kết nối khi gửi ảnh test lên Discord.";
      showToast(errMsg, "error");
      return { sent: false, error: errMsg };
    }
  }

  async function handlePublishToDiscord(pngDataUrl: string) {
    if (isDemoMode) {
      setIsDirty(false);
      setSaveStatusText(`(Demo) Đã mô phỏng chốt lúc ${formatTimeHHmm(new Date())}`);
      showToast("(Demo) Đã mô phỏng chốt & gửi ảnh về Discord thành công", "success");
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

      if (json.discordSent) {
        showToast("Đã chốt & gửi ảnh đội hình về Discord!", "success");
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
    if (!editingSlotState) return null;
    return (
      slots.find(
        (s) =>
          s.divisionIndex === editingSlotState.divisionIndex &&
          s.teamIndex === editingSlotState.teamIndex &&
          s.slotIndex === editingSlotState.slotIndex
      ) ?? null
    );
  }, [editingSlotState, slots]);

  const recentCustomSkills = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    const addSkill = (raw?: string | null) => {
      if (!raw || !isCustomSkill(raw)) return;
      const trimmed = raw.trim();
      const key = trimmed.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(trimmed);
    };
    for (const sk of sessionCustomSkills) {
      addSkill(sk);
    }
    for (const s of slots) {
      addSkill(s.assignedSkill);
    }
    return out;
  }, [sessionCustomSkills, slots]);

  const handleRememberCustomSkill = useCallback((skill: string) => {
    const trimmed = skill.trim();
    if (!trimmed || !isCustomSkill(trimmed)) return;
    setSessionCustomSkills((prev) => {
      const lower = trimmed.toLowerCase();
      return [trimmed, ...prev.filter((s) => s.toLowerCase() !== lower)].slice(0, 12);
    });
  }, []);

  const editingSlotDivisionMode = useMemo(() => {
    if (!editingSlot) return undefined;
    const div = layout.find((d) => d.divisionIndex === editingSlot.divisionIndex);
    return div ? getDivisionMode(div) : undefined;
  }, [editingSlot, layout]);

  const exportCanvasWidth = useMemo(
    () => getExportCanvasWidth(layout),
    [layout]
  );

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
  const activeDivisions = layout.filter((d) => d.teams.length > 0);
  const selectedPoolPlayer =
    tapSelection?.kind === "POOL"
      ? rankedRoster.allById.get(tapSelection.discordId) ?? null
      : null;
  const selectedPlacedSlot =
    tapSelection?.kind === "SLOT"
      ? slots.find(
          (s) =>
            s.divisionIndex === tapSelection.divisionIndex &&
            s.teamIndex === tapSelection.teamIndex &&
            s.slotIndex === tapSelection.slotIndex
        ) ?? null
      : null;

  return (
    <div className="min-h-screen overflow-x-clip pb-24 lg:pb-8">
      {/* Header: Mobile 1 hàng sticky ~52px | Desktop 2 tầng giữ nguyên 100% */}
      <header className="sticky top-0 z-30 h-[52px] border-b border-white/[0.08] bg-[#0f1117]/95 backdrop-blur-md lg:h-auto">
        {/* Mobile Header (< lg) */}
        <div className="flex h-full items-center justify-between gap-2 px-2.5 lg:hidden">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Link
              href="/"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/80 text-slate-300 transition-colors hover:text-white"
              title="Quay lại Dashboard"
              aria-label="Quay lại Dashboard"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>

            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xs font-bold leading-tight text-slate-100">
                {data.event.title}
              </h1>
              <div className="mt-0.5 flex items-center gap-1.5 text-[10px]">
                <span className="rounded bg-slate-800/90 px-1.5 py-0.5 font-semibold leading-none text-slate-200">
                  {slots.length}/{activeSignups.length}
                </span>
                <span
                  title={saveStatusText}
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    isDirty ? "bg-amber-400" : "bg-emerald-400"
                  }`}
                />
                {errorCount > 0 ? (
                  <span className="rounded bg-rose-500/20 px-1 py-0.5 font-semibold leading-none text-rose-300">
                    {errorCount}L
                  </span>
                ) : warningCount > 0 ? (
                  <span className="rounded bg-amber-500/20 px-1 py-0.5 font-semibold leading-none text-amber-300">
                    {warningCount}C
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => handleRunAutoSolver()}
              className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-2.5 text-[11px] font-bold text-slate-950 shadow-sm active:scale-[0.98]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Tự xếp</span>
            </button>

            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-indigo-600 px-2.5 text-[11px] font-bold text-white shadow-sm active:scale-[0.98]"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Công bố</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileToolsOpen(true)}
              aria-label="Mở menu Công cụ"
              title="Công cụ"
              className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900/90 text-slate-200 transition-colors active:bg-slate-800"
            >
              <MoreHorizontal className="h-4 w-4" />
              {unregisteredMembers.length > 0 && (
                <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-amber-400 ring-2 ring-[#0f1117]" />
              )}
            </button>
          </div>
        </div>

        {/* Desktop Header (>= lg) — giữ nguyên 100% */}
        <div className="hidden lg:block">
        {/* Tầng 1: Thông tin chính + 2 CTA quan trọng nhất */}
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-3 py-2.5 sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <Link
              href="/"
              className="shrink-0 rounded-lg border border-slate-800 bg-slate-900/80 p-2 text-slate-300 transition-colors hover:border-slate-600 hover:bg-slate-800 hover:text-white"
              title="Quay lại Dashboard"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-sm font-bold text-slate-100 sm:text-base">
                  {data.event.title}
                </h1>
                <span className="hidden rounded-md border border-white/[0.08] bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-300 sm:inline-block">
                  {data.guild.guild_name}
                </span>
              </div>

              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="rounded-md bg-slate-800/80 px-1.5 py-0.5 font-medium text-slate-200">
                  {slots.length}/{activeSignups.length}
                </span>

                {errorCount === 0 && warningCount === 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-medium text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" /> Đạt chuẩn
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    {errorCount > 0 && (
                      <span className="rounded-md bg-rose-500/15 px-1.5 py-0.5 font-medium text-rose-300">
                        {errorCount} lỗi
                      </span>
                    )}
                    {warningCount > 0 && (
                      <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 font-medium text-amber-300">
                        {warningCount} cảnh báo
                      </span>
                    )}
                  </span>
                )}

                <span
                  className={`inline-flex items-center gap-1.5 ${
                    isDirty ? "text-amber-300" : "text-slate-400"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isDirty ? "bg-amber-400" : "bg-emerald-400"
                    }`}
                  />
                  {saveStatusText}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => handleRunAutoSolver()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3 py-2 text-xs font-semibold text-slate-950 shadow-lg shadow-amber-950/30 transition-all duration-150 hover:from-amber-400 hover:to-orange-400"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Tự động xếp</span>
            </button>

            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-950/40 transition-all duration-150 hover:bg-indigo-500"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Xem trước & Công bố</span>
            </button>
          </div>
        </div>

        {/* Tầng 2: Công cụ phụ mảnh, gọn */}
        <div className="border-t border-white/[0.06] bg-[#0c0f17]/90">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs sm:px-5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStrategyOpen(true)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800"
              >
                <Layers className="h-3.5 w-3.5 text-indigo-400" />
                <span>Chiến thuật Đoàn</span>
                {hasRememberedLayout && (
                  <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                    {currentTowerTeams}T·{currentCombatTeams}Đ
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setStaticGroupsOpen(true)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800"
              >
                <Users className="h-3.5 w-3.5 text-emerald-400" />
                <span>Nhóm cố định ({staticGroups.length})</span>
              </button>

              <button
                type="button"
                disabled={slots.length === 0}
                onClick={handleAutoSuggestSkills}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/40 hover:bg-amber-500/10 hover:text-amber-200 disabled:pointer-events-none disabled:opacity-40"
                title="Tự động gợi ý tuyệt kĩ cho toàn bộ 8 môn phái theo đoàn Trụ/Công"
              >
                <Wand2 className="h-3.5 w-3.5 text-amber-400" />
                <span>Gợi ý tuyệt kĩ</span>
              </button>

              <button
                type="button"
                onClick={() => setUnregisteredOpen(true)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/40 hover:bg-amber-500/10 hover:text-amber-100"
                title="Xem & copy danh sách thành viên Bang Chúng chưa bấm báo danh"
              >
                <UserX className="h-3.5 w-3.5 text-amber-400" />
                <span>Chưa báo danh</span>
                {unregisteredLoading ? (
                  <Loader2 className="h-3 w-3 animate-spin text-slate-400" />
                ) : (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                      unregisteredMembers.length > 0
                        ? "bg-amber-500/25 text-amber-200"
                        : "bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    {unregisteredMembers.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                aria-pressed={tapMode}
                onClick={() => {
                  setTapMode((v) => !v);
                  setTapSelection(null);
                }}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs transition-all duration-150 ${
                  tapMode
                    ? "border-indigo-400/70 bg-indigo-500/20 font-semibold text-white ring-1 ring-indigo-500/30"
                    : "border-slate-800 bg-slate-900/70 font-medium text-slate-400 hover:border-slate-600 hover:text-slate-200"
                }`}
                title="Bật chế độ chạm để chọn & đổi chỗ (khuyên dùng trên điện thoại)"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    tapMode ? "bg-indigo-300 shadow-[0_0_6px_rgba(165,180,252,0.9)]" : "bg-slate-600"
                  }`}
                />
                <Hand className="h-3.5 w-3.5" />
                <span>Tap-to-Swap</span>
              </button>

              <button
                type="button"
                disabled={savingDraft}
                onClick={() => void handleSaveDraft()}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                  isDirty
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                    : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white"
                }`}
              >
                {savingDraft ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>Lưu nháp</span>
              </button>
            </div>

            <button
              type="button"
              disabled={slots.length === 0}
              onClick={handleClearAllSlots}
              className="ml-auto inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-transparent px-2.5 py-1 text-xs font-medium text-slate-400 transition-colors hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-300 disabled:pointer-events-none disabled:opacity-35"
              title="Xóa sạch đội hình về Pool"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa sạch</span>
            </button>
          </div>
        </div>

        {isDemoMode && data && (
          <div className="border-t border-white/[0.06] bg-slate-900/70 px-3 py-1.5 sm:px-5">
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex min-w-0 items-center gap-2 text-slate-300">
                <FlaskConical className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                <span className="truncate">
                  <strong className="text-slate-100">Demo 65 người:</strong> Dữ liệu giả lập — không ghi DB, không gửi Discord.
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const filled = createDemoFilledSlots(data, layout);
                    setSlots(filled);
                    setTapSelection(null);
                    setIsDirty(true);
                    setSaveStatusText("Chưa lưu");
                    showToast("Đã xếp nhanh 60 người mẫu", "info");
                  }}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-2.5 py-1 font-semibold text-indigo-100 transition-colors hover:bg-indigo-500/30"
                >
                  <Wand2 className="h-3 w-3" />
                  <span>Xếp nhanh 60 mẫu</span>
                </button>
                <button
                  type="button"
                  disabled={slots.length === 0}
                  onClick={() => {
                    if (slots.length === 0) return;
                    setConfirmDialog({
                      title: "Trả toàn bộ về Pool?",
                      description:
                        "Đưa toàn bộ người đã xếp trong phiên Demo về lại danh sách Pool.",
                      variant: "warning",
                      confirmLabel: "Trả về Pool",
                      onConfirm: () => {
                        setConfirmDialog(null);
                        setSlots([]);
                        setTapSelection(null);
                        showToast("Đã trả về Pool", "info");
                      },
                    });
                  }}
                  className="whitespace-nowrap rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-slate-300 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-40"
                >
                  Trả về Pool
                </button>
              </div>
            </div>
          </div>
        )}

        {saveError && (
          <div className="border-t border-rose-500/25 bg-rose-950/40 px-4 py-1.5 text-xs text-rose-200">
            <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5 text-rose-400" />
            {saveError}
          </div>
        )}

        {tapMode && tapSelection && (
          <div className="border-t border-indigo-500/25 bg-indigo-950/40 px-4 py-1.5 text-xs text-indigo-200">
            👉 Đang chọn 1 người/vị trí — hãy chạm vào ô khác để chuyển hoặc đổi chỗ (chạm lại để hủy).
          </div>
        )}
        </div>
      </header>

      {/* Thanh Tab nhảy nhanh Đoàn trên Mobile (< lg) */}
      <div className="sticky top-[52px] z-20 border-b border-white/[0.07] bg-[#0c0f17]/95 backdrop-blur-md lg:hidden">
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-2.5 py-2">
          <button
            type="button"
            onClick={() => {
              setMobileActiveDivision("ALL");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
              mobileActiveDivision === "ALL"
                ? "border-indigo-400 bg-indigo-500/20 font-semibold text-white"
                : "border-slate-800 bg-slate-900/80 text-slate-300"
            }`}
          >
            <span>Tất cả</span>
            <span className="rounded-full bg-black/30 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
              {slots.length}/{totalMainCapacity}
            </span>
          </button>

          {activeDivisions.map((div) => {
            const divCap = div.teams.length * TEAM_RULES.TEAM_SIZE;
            const divPlaced = slots.filter(
              (s) => s.divisionIndex === div.divisionIndex
            ).length;
            const divIssues = issues.filter(
              (i) => i.divisionIndex === div.divisionIndex
            );
            const hasErr = divIssues.some((i) => i.level === "error");
            const hasWarn = divIssues.some((i) => i.level === "warning");
            const isActive = mobileActiveDivision === div.divisionIndex;

            return (
              <button
                key={`${div.divisionIndex}-${div.divisionKey}`}
                type="button"
                onClick={() => {
                  setMobileActiveDivision(div.divisionIndex);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
                  isActive
                    ? "border-indigo-400 bg-indigo-500/20 font-semibold text-white"
                    : "border-slate-800 bg-slate-900/80 text-slate-300"
                }`}
              >
                {divPlaced > 0 && (
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      hasErr
                        ? "bg-rose-400"
                        : hasWarn
                          ? "bg-amber-400"
                          : "bg-emerald-400"
                    }`}
                  />
                )}
                <span>
                  Đoàn {div.divisionIndex} ({div.name})
                </span>
                <span className="rounded-full bg-black/30 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                  {divPlaced}/{divCap}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Khu vực chính: Pool trái + Grid Đoàn/Team phải */}
      <DndContext
        sensors={isMobileViewport ? mobileSensors : desktopSensors}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-3 pt-3 sm:px-5 lg:flex-row lg:pt-4">
          <PoolPanel
            mainPlayers={unplacedMain}
            reservePlayers={unplacedReserve}
            layout={layout}
            protectMinSupportRoles={protectMinSupportRoles}
            onToggleProtectSupport={setProtectMinSupportRoles}
            canManualAdd={canManualAdd}
            onOpenManualAdd={() =>
              setManualAddModalState({ open: true, targetSlot: null })
            }
            onRemoveManualSignup={(player) =>
              void handleRemoveManualSignup(player.discordId, player.ingameName)
            }
            removingDiscordId={removingManualId}
            tapMode={effectiveTapMode}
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
          />

          <div className="min-w-0 flex-1 space-y-3">
            {/* Banner Demo & lỗi lưu trên Mobile (đặt trong vùng cuộn để giữ Header 52px) */}
            {isDemoMode && data && (
              <div className="rounded-xl border border-white/[0.08] bg-slate-900/75 px-3 py-2 text-xs lg:hidden">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5 text-slate-300">
                    <FlaskConical className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                    <span className="truncate">
                      <strong className="text-slate-100">Demo 65 người:</strong>{" "}
                      Không ghi DB, không gửi Discord.
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const filled = createDemoFilledSlots(data, layout);
                        setSlots(filled);
                        setTapSelection(null);
                        setIsDirty(true);
                        setSaveStatusText("Chưa lưu");
                        showToast("Đã xếp nhanh 60 người mẫu", "info");
                      }}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-2 py-1 text-[11px] font-semibold text-indigo-100"
                    >
                      <Wand2 className="h-3 w-3" />
                      <span>Xếp nhanh</span>
                    </button>
                    <button
                      type="button"
                      disabled={slots.length === 0}
                      onClick={() => {
                        if (slots.length === 0) return;
                        setConfirmDialog({
                          title: "Trả toàn bộ về Pool?",
                          description:
                            "Đưa toàn bộ người đã xếp trong phiên Demo về lại danh sách Pool.",
                          variant: "warning",
                          confirmLabel: "Trả về Pool",
                          onConfirm: () => {
                            setConfirmDialog(null);
                            setSlots([]);
                            setTapSelection(null);
                            showToast("Đã trả về Pool", "info");
                          },
                        });
                      }}
                      className="whitespace-nowrap rounded-lg border border-slate-700/80 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 disabled:opacity-40"
                    >
                      Trả Pool
                    </button>
                  </div>
                </div>
              </div>
            )}

            {saveError && (
              <div className="rounded-xl border border-rose-500/25 bg-rose-950/40 px-3 py-2 text-xs text-rose-200 lg:hidden">
                <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5 text-rose-400" />
                {saveError}
              </div>
            )}

            {/* Gợi ý nhẹ nâng team Trụ nếu có nhiều HC/LN */}
            {!dismissTowerHint &&
              towerHint.reason &&
              towerHint.suggestedTowerTeams > currentTowerTeams && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-2 text-xs text-amber-200">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                    <span>{towerHint.reason}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setStrategyOpen(true)}
                      className="rounded-md bg-amber-500/20 px-2.5 py-1 font-semibold text-amber-100 transition-colors hover:bg-amber-500/30"
                    >
                      Chỉnh team Trụ
                    </button>
                    <button
                      type="button"
                      onClick={() => setDismissTowerHint(true)}
                      aria-label="Ẩn gợi ý"
                      className="rounded p-0.5 text-amber-300/70 transition-colors hover:bg-white/10 hover:text-amber-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

            {/* Banner cảnh báo thiếu người & mở bảng Tuyển Scrim */}
            {(scrimShortage.totalMissing > 0 ||
              scrimShortage.isTeamCountShort ||
              scrimShortage.hasCoreSectShortage) && (
              <div
                className={`rounded-xl border p-3 text-xs ${
                  data.event.event_type === "SCRIM"
                    ? "border-cyan-500/25 bg-cyan-500/[0.06] text-cyan-100"
                    : "border-amber-500/25 bg-amber-500/[0.06] text-amber-100"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 font-semibold">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                      <span>
                        {data.event.event_type === "SCRIM"
                          ? "Scrim thiếu quân số / lệch phái cho đội hình 10 team (60 người)"
                          : "Bang Chiến hiện chưa đủ quân số / phái lõi (10 team · 60 người)"}
                      </span>
                      {data.event.event_type === "SCRIM" && activeRecruitment && (
                        <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[11px] font-medium text-cyan-200">
                          Đang mở Tuyển Scrim ({activeRecruitment.total_filled}/
                          {activeRecruitment.total_max} slot đã có người)
                        </span>
                      )}
                    </div>
                    <ul className="space-y-0.5 text-[11px] opacity-90">
                      {scrimShortage.summaryLines.map((line, idx) => (
                        <li key={idx}>• {line}</li>
                      ))}
                    </ul>
                  </div>

                  {data.event.event_type === "SCRIM" && (
                    <button
                      type="button"
                      onClick={() => setRecruitOpen(true)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white shadow transition-colors hover:bg-cyan-500"
                    >
                      <Megaphone className="h-3.5 w-3.5" />
                      {activeRecruitment
                        ? "Cập nhật slot Tuyển Scrim"
                        : "Mở bảng Tuyển Scrim (Discord)"}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Panel Diagnostics từ Auto-Solver (có nút thu gọn & đóng) */}
            {solverDiagnostics && (
              <div className="rounded-xl border border-indigo-500/25 bg-[#121622] px-3.5 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 font-semibold text-indigo-200">
                    ✨ Kết quả Auto-Solver ({solverDiagnostics.elapsedMs}ms)
                    {solverDiagnostics.rememberedSkillCount > 0 && (
                      <span className="ml-2 rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[11px] font-medium text-emerald-200">
                        Nhớ lại {solverDiagnostics.rememberedSkillCount} tuyệt kĩ
                      </span>
                    )}{" "}
                    — Ưu tiên: Quen đi Đoàn/Team &gt; Nhóm cố định &gt; Đồng đội &amp; Tuyệt kĩ quen dùng (tự đặt lại nếu đổi phái)
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSolverBannerCollapsed((v) => !v)}
                      title={solverBannerCollapsed ? "Mở rộng chi tiết" : "Thu gọn"}
                      className="rounded p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      {solverBannerCollapsed ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronUp className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSolverDiagnostics(null)}
                      aria-label="Đóng kết quả Auto-Solver"
                      className="rounded p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {!solverBannerCollapsed &&
                  (solverDiagnostics.splitStaticNotices.length > 0 ||
                    solverDiagnostics.supplyChecks.length > 0 ||
                    solverDiagnostics.overflowSlots.length > 0 ||
                    solverDiagnostics.towerFillerSlots.length > 0) && (
                    <ul className="mt-2 space-y-1 border-t border-white/[0.06] pt-2 text-[11px] text-slate-300">
                      {solverDiagnostics.splitStaticNotices.map((n, idx) => (
                        <li key={`split-${idx}`} className="text-amber-300">
                          • {n.reason}
                        </li>
                      ))}
                      {solverDiagnostics.supplyChecks.map((line, idx) => (
                        <li key={`sup-${idx}`}>• {line}</li>
                      ))}
                      {solverDiagnostics.overflowSlots.length > 0 && (
                        <li className="text-amber-200">
                          • Trụ dư chuyển sang Đánh ({solverDiagnostics.overflowSlots.length}):{" "}
                          {solverDiagnostics.overflowSlots
                            .map((s) => `${s.ingameName} (${s.teamName})`)
                            .join(", ")}
                        </li>
                      )}
                      {solverDiagnostics.towerFillerSlots.length > 0 && (
                        <li className="text-orange-200">
                          • TT/CL bù khung Trụ ({solverDiagnostics.towerFillerSlots.length}):{" "}
                          {solverDiagnostics.towerFillerSlots
                            .map((s) => `${s.ingameName} (${s.teamName})`)
                            .join(", ")}
                        </li>
                      )}
                    </ul>
                  )}
              </div>
            )}

            <TeamGrid
              layout={layout}
              slots={slots}
              issues={issues}
              activeDivisionFilter={
                isMobileViewport && mobileActiveDivision !== "ALL"
                  ? mobileActiveDivision
                  : null
              }
              isShortRoster={scrimShortage.totalMissing > 0}
              canManualAdd={canManualAdd}
              manualAddIds={manualAddIds}
              removingDiscordId={removingManualId}
              onQuickAddToSlot={(coord) =>
                setManualAddModalState({ open: true, targetSlot: coord })
              }
              onRemoveManualSignup={(discordId, ingameName) =>
                void handleRemoveManualSignup(discordId, ingameName)
              }
              tapMode={effectiveTapMode}
              tapSelection={tapSelection}
              onTapSlot={handleTapSlot}
              onOpenSlotEditor={(slot, anchorRect) =>
                setEditingSlotState({
                  divisionIndex: slot.divisionIndex,
                  teamIndex: slot.teamIndex,
                  slotIndex: slot.slotIndex,
                  anchorRect: anchorRect ?? null,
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
      <OnboardingLayoutModal
        isOpen={onboardingOpen}
        guildId={data.guild.guild_id}
        eventType={data.event.event_type}
        towerHint={towerHint}
        isDemoMode={isDemoMode}
        onClose={() => setOnboardingOpen(false)}
        onTemplateSaved={(tpl) => {
          setTemplates((prev) => [tpl, ...prev]);
          setHasRememberedLayout(true);
        }}
        onConfirmAndSolve={(chosenLayout) => {
          setLayout(chosenLayout);
          setOnboardingOpen(false);
          handleRunAutoSolver(chosenLayout);
        }}
      />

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
          showToast("Đã đổi chiến thuật", "success");
        }}
        onTemplatesChanged={setTemplates}
        onNotify={showToast}
      />

      <StaticGroupsModal
        isOpen={staticGroupsOpen}
        guildId={data.guild.guild_id}
        profiles={data.profiles}
        staticGroups={staticGroups}
        isDemoMode={isDemoMode}
        onClose={() => setStaticGroupsOpen(false)}
        onGroupsChanged={setStaticGroups}
      />

      <RecruitGuestsModal
        isOpen={recruitOpen}
        eventId={data.event.id}
        hasGuestChannel={Boolean(data.guild.hasGuestChannel)}
        shortage={scrimShortage}
        activeRecruitment={activeRecruitment}
        isDemoMode={isDemoMode}
        onClose={() => setRecruitOpen(false)}
        onRecruitmentUpdated={setActiveRecruitment}
      />

      <ManualAddModal
        isOpen={manualAddModalState.open}
        eventId={data.event.id}
        eventType={data.event.event_type}
        targetSlot={manualAddModalState.targetSlot}
        existingJoinDiscordIds={existingJoinDiscordIds}
        isDemoMode={isDemoMode}
        onClose={() => setManualAddModalState({ open: false, targetSlot: null })}
        onAdded={handleManualSignupAdded}
      />

      <SlotEditPopover
        slot={editingSlot}
        divisionMode={editingSlotDivisionMode}
        isMobileViewport={isMobileViewport}
        anchorRect={editingSlotState?.anchorRect ?? null}
        recentCustomSkills={recentCustomSkills}
        onRememberCustomSkill={handleRememberCustomSkill}
        onClose={() => setEditingSlotState(null)}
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
        event={data.event}
        guildName={data.guild.guild_name}
        layout={layout}
        slots={slots}
        reserveList={exportReserveList}
        totalRegistered={activeSignups.length}
        isDemoMode={isDemoMode}
        onRenameLayout={(nextLayout) => {
          setLayout(nextLayout);
          setIsDirty(true);
          setSaveStatusText("Chưa lưu");
        }}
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
        onTestSendDemoToDiscord={isDemoMode ? handleTestSendDemoToDiscord : undefined}
        onClose={() => setPreviewOpen(false)}
      />

      <UnregisteredMembersModal
        isOpen={unregisteredOpen}
        eventTitle={data.event.title}
        members={unregisteredMembers}
        loading={unregisteredLoading}
        warning={unregisteredWarning}
        error={unregisteredError}
        onRefresh={() => void fetchUnregisteredMembers()}
        onClose={() => setUnregisteredOpen(false)}
        onCopied={(msg) => showToast(msg, "info")}
      />

      {/* Off-screen PNG Export Canvas (wrapper tách riêng để html-to-image không clone position:fixed) */}
      {previewOpen && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            left: -10000,
            top: 0,
            width: exportCanvasWidth,
            pointerEvents: "none",
            zIndex: -1,
          }}
        >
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
      )}

      <MobilePoolDrawer
        sheetState={mobilePoolSheet}
        onOpenBrowse={() => setMobilePoolSheet({ open: true, mode: "BROWSE" })}
        onCloseSheet={() => setMobilePoolSheet({ open: false })}
        mainPlayers={unplacedMain}
        reservePlayers={unplacedReserve}
        layout={layout}
        placedSlots={slots}
        protectMinSupportRoles={protectMinSupportRoles}
        onToggleProtectSupport={setProtectMinSupportRoles}
        continuousFill={continuousFill}
        onToggleContinuousFill={setContinuousFill}
        canManualAdd={canManualAdd}
        onOpenManualAdd={(targetSlot) =>
          setManualAddModalState({ open: true, targetSlot })
        }
        onRemoveManualSignup={(player) =>
          void handleRemoveManualSignup(player.discordId, player.ingameName)
        }
        removingDiscordId={removingManualId}
        tapSelection={tapSelection}
        selectedPoolPlayer={selectedPoolPlayer}
        selectedPlacedSlot={selectedPlacedSlot}
        onSelectPlayer={handleMobilePoolSelectPlayer}
        onCancelSelection={() => setTapSelection(null)}
        onReturnSelectedToPool={() => {
          if (tapSelection?.kind === "SLOT") {
            removeSlotToPool({
              divisionIndex: tapSelection.divisionIndex,
              teamIndex: tapSelection.teamIndex,
              slotIndex: tapSelection.slotIndex,
            });
            setTapSelection(null);
          }
        }}
      />

      <MobileToolsSheet
        isOpen={mobileToolsOpen}
        onClose={() => setMobileToolsOpen(false)}
        saveStatusText={saveStatusText}
        isDirty={isDirty}
        savingDraft={savingDraft}
        errorCount={errorCount}
        warningCount={warningCount}
        currentTowerTeams={currentTowerTeams}
        currentCombatTeams={currentCombatTeams}
        staticGroupsCount={staticGroups.length}
        unregisteredCount={unregisteredMembers.length}
        unregisteredLoading={unregisteredLoading}
        placedCount={slots.length}
        isDemoMode={isDemoMode}
        onOpenStrategy={() => setStrategyOpen(true)}
        onOpenStaticGroups={() => setStaticGroupsOpen(true)}
        onAutoSuggestSkills={handleAutoSuggestSkills}
        onOpenUnregistered={() => setUnregisteredOpen(true)}
        onSaveDraft={() => void handleSaveDraft()}
        onClearAll={handleClearAllSlots}
        onDemoQuickFill={
          isDemoMode && data
            ? () => {
                const filled = createDemoFilledSlots(data, layout);
                setSlots(filled);
                setTapSelection(null);
                setIsDirty(true);
                setSaveStatusText("Chưa lưu");
                showToast("Đã xếp nhanh 60 người mẫu", "info");
              }
            : undefined
        }
      />

      <ConfirmModal
        isOpen={Boolean(confirmDialog)}
        title={confirmDialog?.title ?? ""}
        description={confirmDialog?.description ?? ""}
        variant={confirmDialog?.variant ?? "danger"}
        confirmLabel={confirmDialog?.confirmLabel}
        onConfirm={() => confirmDialog?.onConfirm()}
        onCancel={() => setConfirmDialog(null)}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
