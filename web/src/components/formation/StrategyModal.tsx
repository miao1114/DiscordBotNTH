"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  Check,
  Minus,
  Pencil,
  Plus,
  Save,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { SECTS } from "@shared/constants";
import {
  DPS_SECT_CODES,
  DivisionMode,
  DpsRuleItem,
  DpsRuleScope,
  DpsSectCode,
  FormationDivisionConfig,
  QUICK_TOWER_TEAM_OPTIONS,
  REQUIRED_TEAM_COUNT,
  createDefaultBangChienLayout,
  getDivisionMode,
  normalizeLayoutConfig,
  rebalanceRemainingDivisions,
  slugifyDivisionKey,
} from "@shared/divisionConfig";
import ConfirmModal, { ConfirmModalVariant } from "@/components/ConfirmModal";
import type { ToastVariant } from "@/components/ToastContainer";
import { FormationTemplateDto, PlacedSlotState } from "./types";

interface EditableTeam {
  uid: string;
  name: string;
}

interface EditableDivision {
  uid: string;
  divisionKey: string;
  name: string;
  divisionMode: DivisionMode;
  isCustom: boolean;
  minThietY: number;
  requiredDps: DpsRuleItem[];
  preferredDps: DpsRuleItem[];
  teams: EditableTeam[];
  originalTeamMap: Map<string, number>; // teamUid -> old 1-based teamIndex
}

interface ConfirmDialogState {
  title: string;
  description: string;
  variant: ConfirmModalVariant;
  confirmLabel?: string;
  hideCancel?: boolean;
  onConfirm: () => void;
}

interface StrategyModalProps {
  isOpen: boolean;
  guildId: string;
  eventType: "BANG_CHIEN" | "SCRIM";
  currentLayout: FormationDivisionConfig[];
  currentSlots: PlacedSlotState[];
  templates: FormationTemplateDto[];
  isDemoMode?: boolean;
  onClose: () => void;
  onApplyLayout: (
    newLayout: FormationDivisionConfig[],
    remappedSlots: PlacedSlotState[]
  ) => void;
  onTemplatesChanged: (templates: FormationTemplateDto[]) => void;
  onNotify?: (message: string, variant?: ToastVariant) => void;
}

const ACTIVE_PRESET_CLS =
  "border-indigo-400 bg-indigo-500/20 text-white font-semibold";
const ACTIVE_TOWER_CLS =
  "border-amber-400/80 bg-amber-500/15 text-amber-300 font-semibold";
const ACTIVE_MODE_COMBAT_CLS =
  "border-indigo-400/80 bg-indigo-500/20 text-indigo-200 font-semibold";
const ACTIVE_DPS_REQ_CLS =
  "border-rose-400 bg-rose-500/20 text-white font-semibold";
const ACTIVE_DPS_PREF_CLS =
  "border-amber-400 bg-amber-500/20 text-amber-200 font-semibold";
const INACTIVE_TAB_CLS =
  "border-transparent text-slate-400 hover:bg-white/[0.05] hover:text-slate-200";
const INACTIVE_CHIP_CLS =
  "border-white/10 bg-slate-900/60 text-slate-400 hover:border-white/25 hover:text-slate-200";

function toEditable(
  layout: FormationDivisionConfig[],
  mapOldIndices = false
): EditableDivision[] {
  return layout.map((div, dIdx) => {
    const origMap = new Map<string, number>();
    const teams: EditableTeam[] = div.teams.map((t, tIdx) => {
      const uid = `t-${dIdx}-${tIdx}-${Math.random().toString(36).slice(2, 7)}`;
      if (mapOldIndices) {
        origMap.set(uid, t.teamIndex);
      }
      return {
        uid,
        name: t.name,
      };
    });

    return {
      uid: `d-${dIdx}-${Math.random().toString(36).slice(2, 7)}`,
      divisionKey: div.divisionKey,
      name: div.name,
      divisionMode: getDivisionMode(div),
      isCustom: Boolean(div.isCustom),
      minThietY: Math.max(1, div.minThietY || 1),
      requiredDps: div.requiredDps.map((r) => ({ ...r })),
      preferredDps: div.preferredDps.map((r) => ({ ...r })),
      teams,
      originalTeamMap: origMap,
    };
  });
}

function toNormalizedLayoutAndMap(editable: EditableDivision[]): {
  layout: FormationDivisionConfig[];
  oldTeamToNew: Map<
    number,
    { divisionIndex: number; teamIndex: number; divisionKey: string }
  >;
} {
  const rawDivs: FormationDivisionConfig[] = editable.map((d, dIdx) => ({
    divisionIndex: dIdx + 1,
    divisionKey: d.divisionKey,
    name: d.name,
    divisionMode: d.divisionMode,
    isCustom: d.isCustom,
    minThietY: d.minThietY,
    requiredDps: d.requiredDps,
    preferredDps: d.preferredDps,
    teams: d.teams.map((t, tIdx) => ({
      teamIndex: tIdx + 1,
      name: t.name,
    })),
  }));

  const layout = normalizeLayoutConfig(rawDivs);
  const oldTeamToNew = new Map<
    number,
    { divisionIndex: number; teamIndex: number; divisionKey: string }
  >();

  editable.forEach((d, dIdx) => {
    const normDiv = layout[dIdx];
    if (!normDiv) return;
    d.teams.forEach((t, tIdx) => {
      const oldTeamIdx = d.originalTeamMap.get(t.uid);
      const normTeam = normDiv.teams[tIdx];
      if (oldTeamIdx !== undefined && normTeam) {
        oldTeamToNew.set(oldTeamIdx, {
          divisionIndex: normDiv.divisionIndex,
          teamIndex: normTeam.teamIndex,
          divisionKey: normDiv.divisionKey,
        });
      }
    });
  });

  return { layout, oldTeamToNew };
}

export default function StrategyModal({
  isOpen,
  guildId,
  eventType,
  currentLayout,
  currentSlots,
  templates,
  isDemoMode = false,
  onClose,
  onApplyLayout,
  onTemplatesChanged,
  onNotify,
}: StrategyModalProps) {
  const [divisions, setDivisions] = useState<EditableDivision[]>([]);
  const [newDivName, setNewDivName] = useState<string>("");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [templateName, setTemplateName] = useState<string>("");
  const [templateMessage, setTemplateMessage] = useState<string | null>(null);
  const [savingTemplate, setSavingTemplate] = useState<boolean>(false);
  const [savingDefault, setSavingDefault] = useState<boolean>(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(
    null
  );

  useEffect(() => {
    if (!isOpen) return;
    setDivisions(toEditable(currentLayout, true));
    setTemplateMessage(null);
    setNewDivName("");
    setConfirmDialog(null);
  }, [isOpen, currentLayout]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !confirmDialog) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, confirmDialog, onClose]);

  if (!isOpen) return null;

  const totalTeams = divisions.reduce((sum, d) => sum + d.teams.length, 0);
  const totalSlots = totalTeams * 6;
  const isStandardRosterSize = totalTeams === REQUIRED_TEAM_COUNT;
  const currentTowerTeamCount = divisions
    .filter((d) => d.divisionMode === "TOWER")
    .reduce((sum, d) => sum + d.teams.length, 0);

  const isStandard5DivPreset =
    divisions.length === 5 &&
    divisions.every(
      (d, idx) =>
        d.divisionKey ===
          (["DEF_TOP", "DEF_MID", "DEF_BOT", "TRU", "FLEX"][idx] ?? "") &&
        d.teams.length === 2
    );
  const isStandardTabActive = !selectedTemplateId && isStandard5DivPreset;
  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId);

  function countPlacedInDivision(div: EditableDivision): number {
    const oldIndices = new Set<number>(div.originalTeamMap.values());
    if (oldIndices.size === 0) return 0;
    return currentSlots.filter((s) => oldIndices.has(s.teamIndex)).length;
  }

  function countPlacedInTeam(div: EditableDivision, teamUid: string): number {
    const oldIdx = div.originalTeamMap.get(teamUid);
    if (oldIdx === undefined) return 0;
    return currentSlots.filter((s) => s.teamIndex === oldIdx).length;
  }

  function handleRebalanceTowerCount(towerTeams: number) {
    const { layout } = toNormalizedLayoutAndMap(divisions);
    const rebalanced = rebalanceRemainingDivisions(
      layout,
      towerTeams,
      REQUIRED_TEAM_COUNT
    );
    setDivisions(toEditable(rebalanced, false));
    setSelectedTemplateId("");
  }

  function handleApplyStandardPreset() {
    const apply = () => {
      setDivisions(toEditable(createDefaultBangChienLayout(), false));
      setSelectedTemplateId("");
    };
    if (currentSlots.length > 0) {
      setConfirmDialog({
        title: "Áp dụng Preset chuẩn 5 Đoàn?",
        description:
          "Áp dụng preset mới sẽ đưa toàn bộ người đã xếp về lại Pool.",
        variant: "warning",
        confirmLabel: "Áp dụng preset",
        onConfirm: () => {
          setConfirmDialog(null);
          apply();
        },
      });
      return;
    }
    apply();
  }

  function handleApplyTemplate(tpl: FormationTemplateDto) {
    const apply = () => {
      setDivisions(toEditable(tpl.layout_config, false));
      setSelectedTemplateId(tpl.id);
      setTemplateName(tpl.name);
    };
    if (currentSlots.length > 0) {
      setConfirmDialog({
        title: `Áp dụng mẫu "${tpl.name}"?`,
        description:
          "Áp dụng mẫu này sẽ đưa toàn bộ người đã xếp về Pool.",
        variant: "warning",
        confirmLabel: "Áp dụng mẫu",
        onConfirm: () => {
          setConfirmDialog(null);
          apply();
        },
      });
      return;
    }
    apply();
  }

  function handleMoveDivision(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= divisions.length) return;
    setDivisions((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  function handleAddDivision() {
    const clean = newDivName.trim();
    if (!clean) return;
    const existingKeys = divisions.map((d) => d.divisionKey);
    const key = slugifyDivisionKey(clean, existingKeys);
    const nextTeamNum = totalTeams + 1;

    setDivisions((prev) => [
      ...prev,
      {
        uid: `d-new-${Date.now()}`,
        divisionKey: key,
        name: clean,
        divisionMode: "COMBAT",
        isCustom: true,
        minThietY: 1,
        requiredDps: [{ sectCode: "CUU_LINH", count: 1, scope: "PER_DIVISION" }],
        preferredDps: [{ sectCode: "CUU_LINH", count: 1, scope: "PER_TEAM" }],
        teams: [{ uid: `t-new-${Date.now()}`, name: `Team ${nextTeamNum}` }],
        originalTeamMap: new Map(),
      },
    ]);
    setNewDivName("");
  }

  function handleDeleteDivision(divUid: string) {
    if (divisions.length <= 1) {
      setConfirmDialog({
        title: "Không thể xóa Đoàn cuối cùng",
        description: "Bảng đội hình phải có ít nhất 1 Đoàn.",
        variant: "warning",
        confirmLabel: "Đã hiểu",
        hideCancel: true,
        onConfirm: () => setConfirmDialog(null),
      });
      return;
    }
    const target = divisions.find((d) => d.uid === divUid);
    if (!target) return;
    const placedCount = countPlacedInDivision(target);
    if (placedCount > 0) {
      setConfirmDialog({
        title: `Xóa "${target.name}"?`,
        description: `Đoàn "${target.name}" đang có ${placedCount} người đã xếp. Xóa đoàn sẽ trả họ về Pool.`,
        variant: "danger",
        confirmLabel: "Xác nhận xóa",
        onConfirm: () => {
          setConfirmDialog(null);
          setDivisions((prev) => prev.filter((d) => d.uid !== divUid));
        },
      });
      return;
    }
    setDivisions((prev) => prev.filter((d) => d.uid !== divUid));
  }

  function applyTeamCountChange(divUid: string, clamped: number) {
    setDivisions((prev) =>
      prev.map((d) => {
        if (d.uid !== divUid) return d;
        if (clamped === d.teams.length) return d;
        if (clamped < d.teams.length) {
          return { ...d, teams: d.teams.slice(0, clamped) };
        }
        const added: EditableTeam[] = [];
        for (let i = d.teams.length; i < clamped; i += 1) {
          added.push({
            uid: `t-add-${Date.now()}-${i}`,
            name: `Team ${totalTeams + added.length + 1}`,
          });
        }
        return { ...d, teams: [...d.teams, ...added] };
      })
    );
  }

  function handleChangeTeamCount(divUid: string, newCount: number) {
    const clamped = Math.max(0, Math.min(6, newCount));
    const target = divisions.find((d) => d.uid === divUid);
    if (!target || clamped === target.teams.length) return;

    if (clamped < target.teams.length) {
      const removedTeams = target.teams.slice(clamped);
      const affectedCount = removedTeams.reduce(
        (sum, t) => sum + countPlacedInTeam(target, t.uid),
        0
      );
      if (affectedCount > 0) {
        setConfirmDialog({
          title: `Giảm số team của "${target.name}"?`,
          description: `Giảm số team sẽ xóa ${removedTeams.length} team cuối và trả ${affectedCount} người về Pool.`,
          variant: "warning",
          confirmLabel: "Xác nhận giảm",
          onConfirm: () => {
            setConfirmDialog(null);
            applyTeamCountChange(divUid, clamped);
          },
        });
        return;
      }
    }

    applyTeamCountChange(divUid, clamped);
  }

  function handleToggleDpsSect(
    divUid: string,
    kind: "required" | "preferred",
    sectCode: DpsSectCode
  ) {
    setDivisions((prev) =>
      prev.map((d) => {
        if (d.uid !== divUid) return d;
        const list = kind === "required" ? d.requiredDps : d.preferredDps;
        const exists = list.some((r) => r.sectCode === sectCode);
        const nextList = exists
          ? list.filter((r) => r.sectCode !== sectCode)
          : [...list, { sectCode, count: 1, scope: "PER_TEAM" as DpsRuleScope }];
        return kind === "required"
          ? { ...d, requiredDps: nextList }
          : { ...d, preferredDps: nextList };
      })
    );
  }

  function handleUpdateDpsRule(
    divUid: string,
    kind: "required" | "preferred",
    idx: number,
    patch: Partial<DpsRuleItem>
  ) {
    setDivisions((prev) =>
      prev.map((d) => {
        if (d.uid !== divUid) return d;
        const list =
          kind === "required" ? [...d.requiredDps] : [...d.preferredDps];
        if (!list[idx]) return d;
        list[idx] = { ...list[idx], ...patch };
        return kind === "required"
          ? { ...d, requiredDps: list }
          : { ...d, preferredDps: list };
      })
    );
  }

  function handleRemoveDpsRule(
    divUid: string,
    kind: "required" | "preferred",
    idx: number
  ) {
    setDivisions((prev) =>
      prev.map((d) => {
        if (d.uid !== divUid) return d;
        const list =
          kind === "required"
            ? d.requiredDps.filter((_, i) => i !== idx)
            : d.preferredDps.filter((_, i) => i !== idx);
        return kind === "required"
          ? { ...d, requiredDps: list }
          : { ...d, preferredDps: list };
      })
    );
  }

  async function handleSaveTemplate(updateExisting: boolean) {
    const name = templateName.trim();
    if (!name) {
      setTemplateMessage("Vui lòng nhập tên Chiến thuật mẫu trước khi lưu.");
      return;
    }

    const { layout } = toNormalizedLayoutAndMap(divisions);

    if (isDemoMode) {
      const nowIso = new Date().toISOString();
      if (updateExisting && selectedTemplateId) {
        onTemplatesChanged(
          templates.map((t) =>
            t.id === selectedTemplateId
              ? {
                  ...t,
                  name,
                  event_type: eventType,
                  layout_config: layout,
                  updated_at: nowIso,
                }
              : t
          )
        );
        setTemplateMessage(
          `(Demo) Đã cập nhật mẫu "${name}" trong phiên hiện tại.`
        );
      } else {
        const newTpl: FormationTemplateDto = {
          id: `demo-tpl-${Date.now()}`,
          guild_id: guildId,
          name,
          event_type: eventType,
          layout_config: layout,
          is_default: false,
          updated_at: nowIso,
        };
        onTemplatesChanged([newTpl, ...templates]);
        setSelectedTemplateId(newTpl.id);
        setTemplateMessage(`(Demo) Đã lưu mẫu "${name}" trong phiên hiện tại.`);
      }
      return;
    }

    setSavingTemplate(true);
    setTemplateMessage(null);

    try {
      if (updateExisting && selectedTemplateId) {
        const res = await fetch(`/api/templates/${selectedTemplateId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            eventType,
            layoutConfig: layout,
          }),
        });
        const data = (await res.json()) as {
          template?: FormationTemplateDto;
          error?: string;
        };
        if (!res.ok || !data.template) {
          setTemplateMessage(data.error ?? "Không thể cập nhật mẫu.");
          return;
        }
        onTemplatesChanged(
          templates.map((t) => (t.id === data.template!.id ? data.template! : t))
        );
        setTemplateMessage(`Đã cập nhật mẫu "${data.template.name}".`);
      } else {
        const res = await fetch("/api/templates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            guildId,
            name,
            eventType,
            layoutConfig: layout,
          }),
        });
        const data = (await res.json()) as {
          template?: FormationTemplateDto;
          error?: string;
        };
        if (!res.ok || !data.template) {
          setTemplateMessage(data.error ?? "Không thể lưu mẫu mới.");
          return;
        }
        onTemplatesChanged([data.template, ...templates]);
        setSelectedTemplateId(data.template.id);
        setTemplateMessage(`Đã lưu mẫu mới "${data.template.name}".`);
      }
    } catch {
      setTemplateMessage("Lỗi mạng khi lưu mẫu chiến thuật.");
    } finally {
      setSavingTemplate(false);
    }
  }

  async function executeDeleteTemplate(id: string) {
    if (isDemoMode) {
      onTemplatesChanged(templates.filter((t) => t.id !== id));
      if (selectedTemplateId === id) {
        setSelectedTemplateId("");
      }
      onNotify?.("Đã xóa mẫu chiến thuật", "info");
      return;
    }
    try {
      const res = await fetch(`/api/templates/${id}`, { method: "DELETE" });
      if (res.ok) {
        onTemplatesChanged(templates.filter((t) => t.id !== id));
        if (selectedTemplateId === id) {
          setSelectedTemplateId("");
        }
        onNotify?.("Đã xóa mẫu chiến thuật", "info");
      }
    } catch {
      onNotify?.("Không thể xóa mẫu chiến thuật", "error");
    }
  }

  function handleDeleteTemplate(tpl: FormationTemplateDto) {
    setConfirmDialog({
      title: `Xóa mẫu "${tpl.name}"?`,
      description: "Mẫu chiến thuật này sẽ bị xóa khỏi danh sách của bang.",
      variant: "danger",
      confirmLabel: "Xác nhận xóa",
      onConfirm: () => {
        setConfirmDialog(null);
        void executeDeleteTemplate(tpl.id);
      },
    });
  }

  function handleApply() {
    const { layout, oldTeamToNew } = toNormalizedLayoutAndMap(divisions);
    const remappedSlots: PlacedSlotState[] = [];

    for (const slot of currentSlots) {
      const mapped = oldTeamToNew.get(slot.teamIndex);
      if (!mapped) continue;
      remappedSlots.push({
        ...slot,
        divisionIndex: mapped.divisionIndex,
        teamIndex: mapped.teamIndex,
      });
    }

    onApplyLayout(layout, remappedSlots);
    onClose();
  }

  async function handleSaveAsNewDefault() {
    const { layout, oldTeamToNew } = toNormalizedLayoutAndMap(divisions);
    const activeTeams = layout.reduce((sum, d) => sum + d.teams.length, 0);
    if (activeTeams !== REQUIRED_TEAM_COUNT) {
      setTemplateMessage(
        `Lưu làm mặc định bắt buộc phải đủ ${REQUIRED_TEAM_COUNT} team (60 người) — hiện có ${activeTeams}/10 team.`
      );
      return;
    }

    const remappedSlots: PlacedSlotState[] = [];
    for (const slot of currentSlots) {
      const mapped = oldTeamToNew.get(slot.teamIndex);
      if (!mapped) continue;
      remappedSlots.push({
        ...slot,
        divisionIndex: mapped.divisionIndex,
        teamIndex: mapped.teamIndex,
      });
    }

    if (isDemoMode) {
      onApplyLayout(layout, remappedSlots);
      onClose();
      return;
    }

    setSavingDefault(true);
    setTemplateMessage(null);
    try {
      const towerTeams = layout
        .filter((d) => getDivisionMode(d) === "TOWER")
        .reduce((sum, d) => sum + d.teams.length, 0);
      const res = await fetch("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guildId,
          name: `Mặc định ${eventType === "SCRIM" ? "Scrim" : "Bang Chiến"} (${towerTeams} Trụ)`,
          eventType,
          layoutConfig: layout,
          isDefault: true,
        }),
      });
      const json = (await res.json()) as {
        template?: FormationTemplateDto;
        error?: string;
      };
      if (!res.ok || !json.template) {
        setTemplateMessage(json.error ?? "Không thể lưu mặc định mới.");
        return;
      }
      onTemplatesChanged([
        json.template,
        ...templates.map((t) =>
          t.event_type === eventType ? { ...t, is_default: false } : t
        ),
      ]);
      onApplyLayout(layout, remappedSlots);
      onClose();
    } catch {
      setTemplateMessage("Lỗi mạng khi lưu mặc định mới.");
    } finally {
      setSavingDefault(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="animate-modal-in flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#121622] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/10 px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-lg font-bold tracking-tight text-white">
              Setup Chiến thuật Đoàn
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              <span>
                Tổng cộng{" "}
                <strong className="font-semibold text-slate-100">
                  {divisions.length} Đoàn
                </strong>
              </span>
              <span className="text-slate-600" aria-hidden="true">
                •
              </span>
              <span>
                <strong className="font-semibold text-slate-100">
                  {totalTeams} Team
                </strong>{" "}
                ({totalSlots} chỗ)
              </span>
              <span className="text-slate-600" aria-hidden="true">
                •
              </span>
              <span
                className={`font-medium ${
                  isStandardRosterSize ? "text-emerald-400" : "text-amber-400"
                }`}
              >
                {isStandardRosterSize
                  ? `Đạt chuẩn ${totalSlots}/60 người`
                  : `Lệch chuẩn ${totalSlots}/60 người`}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          {/* Cấu hình chiến thuật chung */}
          <section className="space-y-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Cấu hình chiến thuật chung
            </h3>

            <div className="grid grid-cols-1 gap-4 rounded-xl border border-white/10 bg-[#171c2b]/60 p-4 lg:grid-cols-2">
              {/* Bên trái: Mẫu chiến thuật (Presets) */}
              <div className="min-w-0">
                <div className="mb-2 text-xs font-medium text-slate-300">
                  Mẫu chiến thuật (Presets)
                </div>
                <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-slate-900/70 p-1">
                  <button
                    type="button"
                    aria-pressed={isStandardTabActive}
                    onClick={handleApplyStandardPreset}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-all duration-150 ${
                      isStandardTabActive ? ACTIVE_PRESET_CLS : INACTIVE_TAB_CLS
                    }`}
                  >
                    {isStandardTabActive && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
                    )}
                    <span>Chuẩn 5 Đoàn (2 Trụ · 10 Team)</span>
                  </button>

                  {templates.map((tpl) => {
                    const active = selectedTemplateId === tpl.id;
                    return (
                      <div
                        key={tpl.id}
                        className="group relative inline-flex max-w-full"
                      >
                        <button
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleApplyTemplate(tpl)}
                          className={`inline-flex max-w-full items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-all duration-150 ${
                            active ? ACTIVE_PRESET_CLS : INACTIVE_TAB_CLS
                          }`}
                        >
                          {active ? (
                            <Check className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
                          ) : (
                            <BookMarked className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                          )}
                          <span className="truncate">{tpl.name}</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteTemplate(tpl);
                          }}
                          title={`Xóa mẫu "${tpl.name}"`}
                          aria-label={`Xóa mẫu ${tpl.name}`}
                          className="pointer-events-none absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full border border-white/15 bg-slate-800 text-slate-300 opacity-0 shadow-sm transition-all hover:border-rose-400 hover:bg-rose-500 hover:text-white focus-visible:pointer-events-auto focus-visible:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bên phải: Số Team Trụ */}
              <div className="min-w-0">
                <div className="mb-2 text-xs font-medium text-slate-300">
                  Số Team Trụ
                </div>
                <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-slate-900/70 p-1 sm:flex-nowrap">
                  {QUICK_TOWER_TEAM_OPTIONS.map((n) => {
                    const active = currentTowerTeamCount === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleRebalanceTowerCount(n)}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-xs transition-all duration-150 ${
                          active ? ACTIVE_TOWER_CLS : INACTIVE_TAB_CLS
                        }`}
                      >
                        {active && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                        )}
                        <span>{n === 2 ? "2 Trụ (Khuyên dùng)" : `${n} Trụ`}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Danh sách đoàn chiến thuật */}
          <section className="space-y-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Danh sách đoàn chiến thuật
            </h3>

            {divisions.map((div, dIdx) => {
              const isTower = div.divisionMode === "TOWER";
              return (
                <div
                  key={div.uid}
                  className="space-y-3.5 rounded-xl border border-white/10 bg-[#171c2b]/80 p-4"
                >
                  {/* Hàng 1: Định danh & Điều khiển Đoàn */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
                      <span className="shrink-0 rounded-md border border-indigo-400/25 bg-indigo-500/15 px-2.5 py-1 text-xs font-semibold text-indigo-300">
                        Đoàn {dIdx + 1}
                      </span>
                      <div className="relative flex min-w-[170px] max-w-[260px] flex-1 items-center">
                        <input
                          type="text"
                          value={div.name}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDivisions((prev) =>
                              prev.map((item) =>
                                item.uid === div.uid
                                  ? { ...item, name: val }
                                  : item
                              )
                            );
                          }}
                          className="w-full rounded-lg border border-white/10 bg-slate-900/60 py-1.5 pl-3 pr-8 text-sm font-semibold text-white outline-none transition-colors hover:border-white/20 focus:border-indigo-400 focus:bg-slate-950/90"
                        />
                        <Pencil className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-500" />
                      </div>
                      <span className="shrink-0 rounded-md border border-white/[0.06] bg-white/[0.03] px-2 py-0.5 font-mono text-[11px] text-slate-500">
                        {div.divisionKey}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {/* Segmented pill: Đánh / Trụ */}
                      <div
                        className="inline-flex items-center rounded-lg border border-white/10 bg-slate-900/80 p-0.5"
                        role="group"
                        aria-label="Chế độ Đoàn"
                      >
                        <button
                          type="button"
                          aria-pressed={!isTower}
                          onClick={() =>
                            setDivisions((prev) =>
                              prev.map((item) =>
                                item.uid === div.uid
                                  ? { ...item, divisionMode: "COMBAT" }
                                  : item
                              )
                            )
                          }
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs transition-all duration-150 ${
                            !isTower
                              ? ACTIVE_MODE_COMBAT_CLS
                              : "border-transparent text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {!isTower && (
                            <Check className="h-3 w-3 shrink-0 text-indigo-300" />
                          )}
                          Đánh
                        </button>
                        <button
                          type="button"
                          aria-pressed={isTower}
                          onClick={() =>
                            setDivisions((prev) =>
                              prev.map((item) =>
                                item.uid === div.uid
                                  ? { ...item, divisionMode: "TOWER" }
                                  : item
                              )
                            )
                          }
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs transition-all duration-150 ${
                            isTower
                              ? ACTIVE_TOWER_CLS
                              : "border-transparent text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {isTower && (
                            <Check className="h-3 w-3 shrink-0 text-amber-300" />
                          )}
                          Trụ
                        </button>
                      </div>

                      {/* Stepper gọn số lượng Team */}
                      <div
                        className="inline-flex items-center rounded-lg border border-white/10 bg-slate-900/80 p-0.5"
                        role="group"
                        aria-label={`Số team của ${div.name}`}
                      >
                        <button
                          type="button"
                          disabled={div.teams.length <= 0}
                          onClick={() =>
                            handleChangeTeamCount(div.uid, div.teams.length - 1)
                          }
                          aria-label="Giảm số team"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[66px] px-2 text-center text-xs font-semibold tabular-nums text-white">
                          {div.teams.length} Team
                        </span>
                        <button
                          type="button"
                          disabled={div.teams.length >= 6}
                          onClick={() =>
                            handleChangeTeamCount(div.uid, div.teams.length + 1)
                          }
                          aria-label="Tăng số team"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Di chuyển & Xóa đoàn */}
                      <div className="flex items-center gap-1 border-l border-white/10 pl-2.5">
                        <button
                          type="button"
                          onClick={() => handleMoveDivision(dIdx, -1)}
                          disabled={dIdx === 0}
                          className="rounded-lg border border-white/10 bg-slate-900/60 p-1.5 text-slate-400 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                          title="Đưa lên"
                          aria-label="Đưa đoàn lên"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveDivision(dIdx, 1)}
                          disabled={dIdx === divisions.length - 1}
                          className="rounded-lg border border-white/10 bg-slate-900/60 p-1.5 text-slate-400 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                          title="Đưa xuống"
                          aria-label="Đưa đoàn xuống"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDivision(div.uid)}
                          className="rounded-lg border border-white/10 bg-slate-900/60 p-1.5 text-slate-400 transition-colors hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-400"
                          title="Xóa đoàn"
                          aria-label="Xóa đoàn"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Hàng 2: Danh sách các Team con */}
                  {div.teams.length > 0 ? (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {div.teams.map((team, tIdx) => (
                        <div key={team.uid} className="relative flex items-center">
                          <Users className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-500" />
                          <input
                            type="text"
                            value={team.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDivisions((prev) =>
                                prev.map((d) =>
                                  d.uid === div.uid
                                    ? {
                                        ...d,
                                        teams: d.teams.map((t, i) =>
                                          i === tIdx ? { ...t, name: val } : t
                                        ),
                                      }
                                    : d
                                )
                              );
                            }}
                            className="w-full rounded-lg border border-white/10 bg-slate-900/60 py-1.5 pl-8 pr-3 text-sm text-slate-100 placeholder:text-slate-500 outline-none transition-colors hover:border-white/20 focus:border-indigo-400 focus:bg-slate-950/90"
                            placeholder={`Team ${tIdx + 1}`}
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs italic text-slate-500">
                      Đoàn này hiện có 0 Team (tạm ẩn khỏi sơ đồ)
                    </div>
                  )}

                  {/* Hàng 3: Yêu cầu đội hình & ưu tiên */}
                  <div className="space-y-2.5 border-t border-white/[0.08] pt-3.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Yêu cầu đội hình &amp; ưu tiên
                    </div>

                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                      {(["required", "preferred"] as const).map((kind) => {
                        const rules =
                          kind === "required"
                            ? div.requiredDps
                            : div.preferredDps;
                        const isReq = kind === "required";

                        return (
                          <div
                            key={kind}
                            className={`space-y-2.5 rounded-lg border p-3 ${
                              isReq
                                ? "border-rose-500/25 bg-rose-500/[0.04]"
                                : "border-amber-500/25 bg-amber-500/[0.04]"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  isReq ? "bg-rose-400" : "bg-amber-400"
                                }`}
                              />
                              <span
                                className={`text-[11px] font-bold uppercase tracking-wide ${
                                  isReq ? "text-rose-300" : "text-amber-300"
                                }`}
                              >
                                {isReq ? "DPS Bắt buộc" : "DPS Ưu tiên"}
                              </span>
                              <span
                                className={`text-[11px] ${
                                  isReq
                                    ? "text-rose-300/70"
                                    : "text-amber-300/70"
                                }`}
                              >
                                {isReq
                                  ? "(Lỗi đỏ nếu thiếu)"
                                  : "(Cảnh báo vàng)"}
                              </span>
                            </div>

                            {/* Dòng 1: Chip chọn 6 phái DPS */}
                            <div className="flex flex-wrap gap-1.5">
                              {DPS_SECT_CODES.map((code) => {
                                const active = rules.some(
                                  (r) => r.sectCode === code
                                );
                                const sect = SECTS[code];
                                return (
                                  <button
                                    key={code}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() =>
                                      handleToggleDpsSect(div.uid, kind, code)
                                    }
                                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-all duration-150 ${
                                      active
                                        ? isReq
                                          ? ACTIVE_DPS_REQ_CLS
                                          : ACTIVE_DPS_PREF_CLS
                                        : INACTIVE_CHIP_CLS
                                    }`}
                                  >
                                    {active && (
                                      <Check
                                        className={`h-3 w-3 shrink-0 ${
                                          isReq
                                            ? "text-rose-300"
                                            : "text-amber-300"
                                        }`}
                                      />
                                    )}
                                    <img
                                      src={`/icons/${sect.iconFile}`}
                                      alt={sect.shortName}
                                      className="h-3.5 w-3.5 shrink-0 object-contain"
                                    />
                                    <span>{sect.shortName}</span>
                                  </button>
                                );
                              })}
                            </div>

                            {/* Dòng 2: Tinh chỉnh số lượng & phạm vi cho phái đang chọn */}
                            {rules.length > 0 && (
                              <div className="space-y-1.5">
                                {rules.map((rule, rIdx) => {
                                  const sect = SECTS[rule.sectCode];
                                  const isPerTeam = rule.scope === "PER_TEAM";
                                  return (
                                    <div
                                      key={`${rule.sectCode}-${rIdx}`}
                                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-slate-950/60 px-2.5 py-1.5 sm:flex-nowrap"
                                    >
                                      <span className="flex min-w-0 flex-1 items-center gap-1.5">
                                        <img
                                          src={`/icons/${sect.iconFile}`}
                                          alt={sect.shortName}
                                          className="h-3.5 w-3.5 shrink-0 object-contain"
                                        />
                                        <span className="truncate text-xs text-slate-400">
                                          Môn phái:{" "}
                                          <strong className="font-semibold text-slate-100">
                                            {sect.name}
                                          </strong>
                                        </span>
                                      </span>

                                      <div className="flex shrink-0 items-center gap-1.5">
                                        <div className="inline-flex items-center rounded-md border border-white/10 bg-slate-900/90">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleUpdateDpsRule(
                                                div.uid,
                                                kind,
                                                rIdx,
                                                {
                                                  count: Math.max(
                                                    1,
                                                    rule.count - 1
                                                  ),
                                                }
                                              )
                                            }
                                            aria-label="Giảm số lượng"
                                            className="inline-flex h-6 w-6 items-center justify-center rounded-l-md text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                                          >
                                            <Minus className="h-3 w-3" />
                                          </button>
                                          <span className="w-6 text-center text-xs font-semibold tabular-nums text-white">
                                            {rule.count}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleUpdateDpsRule(
                                                div.uid,
                                                kind,
                                                rIdx,
                                                {
                                                  count: Math.min(
                                                    20,
                                                    rule.count + 1
                                                  ),
                                                }
                                              )
                                            }
                                            aria-label="Tăng số lượng"
                                            className="inline-flex h-6 w-6 items-center justify-center rounded-r-md text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                                          >
                                            <Plus className="h-3 w-3" />
                                          </button>
                                        </div>

                                        <div className="inline-flex shrink-0 items-center rounded-md border border-white/10 bg-slate-900/90 p-0.5">
                                          <button
                                            type="button"
                                            aria-pressed={isPerTeam}
                                            onClick={() =>
                                              handleUpdateDpsRule(
                                                div.uid,
                                                kind,
                                                rIdx,
                                                { scope: "PER_TEAM" }
                                              )
                                            }
                                            className={`whitespace-nowrap rounded px-2 py-0.5 text-[11px] transition-all duration-150 ${
                                              isPerTeam
                                                ? "bg-indigo-500/25 font-semibold text-white"
                                                : "text-slate-400 hover:text-slate-200"
                                            }`}
                                          >
                                            Mỗi Team
                                          </button>
                                          <button
                                            type="button"
                                            aria-pressed={!isPerTeam}
                                            onClick={() =>
                                              handleUpdateDpsRule(
                                                div.uid,
                                                kind,
                                                rIdx,
                                                { scope: "PER_DIVISION" }
                                              )
                                            }
                                            className={`whitespace-nowrap rounded px-2 py-0.5 text-[11px] transition-all duration-150 ${
                                              !isPerTeam
                                                ? "bg-indigo-500/25 font-semibold text-white"
                                                : "text-slate-400 hover:text-slate-200"
                                            }`}
                                          >
                                            Cả Đoàn
                                          </button>
                                        </div>

                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleRemoveDpsRule(
                                              div.uid,
                                              kind,
                                              rIdx
                                            )
                                          }
                                          className="rounded p-1 text-slate-500 transition-colors hover:bg-rose-500/15 hover:text-rose-400"
                                          title="Xóa điều kiện"
                                          aria-label="Xóa điều kiện"
                                        >
                                          <X className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Thêm đoàn tự đặt tên */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-white/15 bg-slate-900/30 p-3">
            <input
              type="text"
              value={newDivName}
              onChange={(e) => setNewDivName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddDivision();
                }
              }}
              placeholder="VD: Đoàn Ép Cổng, Đoàn Cướp Cờ..."
              className="min-w-[200px] flex-1 rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-white placeholder:text-slate-500 outline-none transition-colors focus:border-indigo-400"
            />
            <button
              type="button"
              onClick={handleAddDivision}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12]"
            >
              <Plus className="h-4 w-4" />
              Thêm đoàn mới
            </button>
          </div>

          {/* Lưu thành Chiến thuật mẫu */}
          <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#171c2b]/60 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Lưu thành Chiến thuật mẫu cho bang
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="Tên mẫu (VD: Chiến thuật Def 2-2-2)"
                className="min-w-[200px] flex-1 rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none transition-colors focus:border-indigo-400"
              />
              <button
                type="button"
                disabled={savingTemplate}
                onClick={() => void handleSaveTemplate(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-200 transition-colors hover:bg-indigo-500/25 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                Lưu mẫu mới
              </button>
              {selectedTemplate && (
                <>
                  <button
                    type="button"
                    disabled={savingTemplate}
                    onClick={() => void handleSaveTemplate(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    Cập nhật mẫu đang chọn
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteTemplate(selectedTemplate)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900/60 px-2.5 py-2 text-xs text-slate-400 transition-colors hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-400"
                    title={`Xóa mẫu "${selectedTemplate.name}"`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Xóa mẫu</span>
                  </button>
                </>
              )}
            </div>
            {templateMessage && (
              <div className="text-xs text-indigo-300">{templateMessage}</div>
            )}
          </div>

          <div className="rounded-lg border border-white/[0.06] bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
            Thứ tự ưu tiên Auto-Solver (GĐ3):{" "}
            <strong className="text-slate-200">
              Quen đi Đoàn đó &gt; Nhóm cố định (static_groups) &gt; Lịch sử đi cùng (player_synergy)
            </strong>
            .
          </div>
        </div>

        {/* Footer cố định */}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-white/10 bg-[#121622] px-4 py-3.5 sm:px-6 sm:py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 bg-transparent px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-100 transition-colors hover:border-white/25 hover:bg-white/[0.08]"
          >
            <Check className="h-4 w-4" />
            Chỉ áp dụng trận này
          </button>
          <button
            type="button"
            disabled={savingDefault || !isStandardRosterSize}
            onClick={() => void handleSaveAsNewDefault()}
            title={
              !isStandardRosterSize
                ? "Cần đủ 10 team để lưu làm mặc định"
                : "Lưu làm bố cục mặc định cho các trận sau"
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 transition-colors hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Save className="h-4 w-4" />
            Lưu làm mặc định mới
          </button>
        </div>
      </div>

      <ConfirmModal
        isOpen={Boolean(confirmDialog)}
        title={confirmDialog?.title ?? ""}
        description={confirmDialog?.description ?? ""}
        variant={confirmDialog?.variant ?? "warning"}
        confirmLabel={confirmDialog?.confirmLabel}
        hideCancel={confirmDialog?.hideCancel}
        onConfirm={() => confirmDialog?.onConfirm()}
        onCancel={() => setConfirmDialog(null)}
      />
    </div>
  );
}
