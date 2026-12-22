"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  Check,
  Plus,
  Save,
  Trash2,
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

const ACTIVE_INDIGO_CLS =
  "border-indigo-400 bg-indigo-500/20 text-white font-semibold ring-2 ring-indigo-500/30";
const ACTIVE_AMBER_CLS =
  "border-amber-400 bg-amber-500/15 text-white font-semibold ring-2 ring-amber-500/30";
const ACTIVE_ROSE_CLS =
  "border-rose-400 bg-rose-500/15 text-white font-semibold ring-2 ring-rose-500/30";
const INACTIVE_CHOICE_CLS =
  "border-slate-700/70 bg-slate-900/70 text-slate-400 hover:border-slate-500 hover:text-slate-200";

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
        className="animate-modal-in flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#121622] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3.5 sm:px-6">
          <div>
            <h2 className="text-base font-bold text-white sm:text-lg">
              Setup Chiến thuật Đoàn
            </h2>
            <p className="text-xs text-slate-400">
              Tổng cộng <strong className="text-white">{divisions.length} Đoàn</strong> •{" "}
              <strong className="text-white">{totalTeams} Team</strong> ({totalTeams * 6} chỗ)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {/* Chọn nhanh Preset & Template đã lưu */}
          <div className="space-y-3 rounded-xl border border-white/[0.08] bg-slate-950/50 p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Chọn nhanh Preset hoặc Chiến thuật mẫu của bang
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                aria-pressed={isStandard5DivPreset}
                onClick={handleApplyStandardPreset}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-all duration-150 ${
                  isStandard5DivPreset ? ACTIVE_INDIGO_CLS : INACTIVE_CHOICE_CLS
                }`}
              >
                {isStandard5DivPreset && (
                  <Check className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
                )}
                <span>🏯 Chuẩn 5 Đoàn (2 Trụ · 10 Team)</span>
              </button>

              <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-white/[0.08] bg-slate-900/50 px-2.5 py-1">
                <span className="text-xs font-medium text-slate-300">
                  🗼 Team Trụ:
                </span>
                {QUICK_TOWER_TEAM_OPTIONS.map((n) => {
                  const active = currentTowerTeamCount === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleRebalanceTowerCount(n)}
                      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs transition-all duration-150 ${
                        active ? ACTIVE_AMBER_CLS : INACTIVE_CHOICE_CLS
                      }`}
                    >
                      {active && (
                        <Check className="h-3 w-3 shrink-0 text-amber-300" />
                      )}
                      <span>{n} Trụ</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {templates.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {templates.map((tpl) => {
                  const active = selectedTemplateId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition-all duration-150 ${
                        active ? ACTIVE_INDIGO_CLS : INACTIVE_CHOICE_CLS
                      }`}
                    >
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleApplyTemplate(tpl)}
                        className="flex items-center gap-1.5"
                      >
                        {active ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
                        ) : (
                          <BookMarked className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        )}
                        <span>{tpl.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTemplate(tpl)}
                        title="Xóa mẫu"
                        className="ml-1 rounded p-0.5 text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-300"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Danh sách các Đoàn */}
          <div className="space-y-3">
            {divisions.map((div, dIdx) => {
              const isTower = div.divisionMode === "TOWER";
              return (
                <div
                  key={div.uid}
                  className="rounded-xl border border-white/[0.08] bg-slate-900/40 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <span className="rounded-md bg-indigo-500/20 px-2 py-0.5 text-xs font-bold text-indigo-300">
                        Đoàn {dIdx + 1}
                      </span>
                      <input
                        type="text"
                        value={div.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDivisions((prev) =>
                            prev.map((item) =>
                              item.uid === div.uid ? { ...item, name: val } : item
                            )
                          );
                        }}
                        className="min-w-[160px] flex-1 rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-sm font-semibold text-white outline-none transition-colors focus:border-indigo-400"
                      />
                      <span className="text-[11px] text-slate-500">
                        {div.divisionKey}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Segmented control: Đánh / Trụ */}
                      <div
                        className="inline-flex rounded-lg border border-slate-700/70 bg-slate-950/70 p-0.5"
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
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-all duration-150 ${
                            !isTower
                              ? ACTIVE_INDIGO_CLS
                              : "border-transparent text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {!isTower && <Check className="h-3 w-3 text-indigo-300" />}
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
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-all duration-150 ${
                            isTower
                              ? ACTIVE_AMBER_CLS
                              : "border-transparent text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {isTower && <Check className="h-3 w-3 text-amber-300" />}
                          Trụ
                        </button>
                      </div>

                      {/* Segmented control: Số Team 0..6 */}
                      <div className="flex items-center gap-1 rounded-lg border border-slate-700/70 bg-slate-950/70 px-1.5 py-0.5">
                        <span className="pr-1 text-[11px] text-slate-400">
                          Team:
                        </span>
                        {[0, 1, 2, 3, 4, 5, 6].map((n) => {
                          const active = div.teams.length === n;
                          return (
                            <button
                              key={n}
                              type="button"
                              aria-pressed={active}
                              onClick={() => handleChangeTeamCount(div.uid, n)}
                              className={`min-w-[24px] rounded border px-1.5 py-0.5 text-[11px] transition-all duration-150 ${
                                active
                                  ? ACTIVE_INDIGO_CLS
                                  : "border-transparent text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                              }`}
                            >
                              {n}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveDivision(dIdx, -1)}
                          disabled={dIdx === 0}
                          className="rounded-lg border border-slate-700/70 bg-slate-900/70 p-1.5 text-slate-400 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-30"
                          title="Đưa lên"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveDivision(dIdx, 1)}
                          disabled={dIdx === divisions.length - 1}
                          className="rounded-lg border border-slate-700/70 bg-slate-900/70 p-1.5 text-slate-400 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-30"
                          title="Đưa xuống"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDivision(div.uid)}
                          className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-400 transition-colors hover:bg-rose-500/20"
                          title="Xóa đoàn"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Tên từng Team */}
                  {div.teams.length > 0 && (
                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {div.teams.map((team, tIdx) => (
                        <input
                          key={team.uid}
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
                          className="rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1.5 text-xs text-slate-200 outline-none transition-colors focus:border-indigo-400"
                          placeholder={`Tên Team ${tIdx + 1}`}
                        />
                      ))}
                    </div>
                  )}

                  {/* Quy tắc DPS Bắt buộc & Ưu tiên */}
                  <div className="mt-3 grid gap-3 border-t border-white/[0.06] pt-3 sm:grid-cols-2">
                    {(["required", "preferred"] as const).map((kind) => {
                      const rules =
                        kind === "required"
                          ? div.requiredDps
                          : div.preferredDps;
                      const isReq = kind === "required";

                      return (
                        <div key={kind} className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span
                              className={`text-[11px] font-semibold ${
                                isReq ? "text-rose-300" : "text-amber-300"
                              }`}
                            >
                              {isReq
                                ? "DPS Bắt buộc (lỗi đỏ)"
                                : "DPS Ưu tiên (cảnh báo vàng)"}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              Chạm phái để bật/tắt
                            </span>
                          </div>

                          {/* Chip chọn nhanh 6 phái DPS */}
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
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition-all duration-150 ${
                                    active
                                      ? isReq
                                        ? ACTIVE_ROSE_CLS
                                        : ACTIVE_AMBER_CLS
                                      : INACTIVE_CHOICE_CLS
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

                          {/* Chi tiết số lượng & phạm vi của các rule đang bật */}
                          {rules.length > 0 && (
                            <div className="space-y-1.5">
                              {rules.map((rule, rIdx) => {
                                const sect = SECTS[rule.sectCode];
                                const isPerTeam = rule.scope === "PER_TEAM";
                                return (
                                  <div
                                    key={`${rule.sectCode}-${rIdx}`}
                                    className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-2 py-1"
                                  >
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-200">
                                      <img
                                        src={`/icons/${sect.iconFile}`}
                                        alt={sect.shortName}
                                        className="h-3.5 w-3.5 object-contain"
                                      />
                                      {sect.name}
                                    </span>

                                    <div className="flex items-center gap-1.5">
                                      <div className="flex items-center gap-1">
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
                                          className="h-5 w-5 rounded border border-slate-700 bg-slate-900 text-[11px] text-slate-300 hover:border-slate-500 hover:text-white"
                                        >
                                          −
                                        </button>
                                        <span className="w-5 text-center text-[11px] font-semibold text-white">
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
                                          className="h-5 w-5 rounded border border-slate-700 bg-slate-900 text-[11px] text-slate-300 hover:border-slate-500 hover:text-white"
                                        >
                                          +
                                        </button>
                                      </div>

                                      <div className="inline-flex rounded-md border border-slate-700/70 bg-slate-900/70 p-0.5">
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
                                          className={`rounded px-1.5 py-0.5 text-[10px] transition-all duration-150 ${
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
                                          className={`rounded px-1.5 py-0.5 text-[10px] transition-all duration-150 ${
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
                                        className="rounded p-0.5 text-slate-500 transition-colors hover:text-rose-400"
                                        title="Xóa điều kiện"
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
              );
            })}
          </div>

          {/* Thêm đoàn tự đặt tên */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-slate-700/80 bg-slate-900/30 p-3">
            <input
              type="text"
              value={newDivName}
              onChange={(e) => setNewDivName(e.target.value)}
              placeholder="VD: Đoàn Ép Cổng, Đoàn Cướp Cờ..."
              className="min-w-[200px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white outline-none focus:border-indigo-400"
            />
            <button
              type="button"
              onClick={handleAddDivision}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-700"
            >
              <Plus className="h-4 w-4" />
              Thêm đoàn mới
            </button>
          </div>

          {/* Lưu thành Chiến thuật mẫu */}
          <div className="space-y-2 rounded-xl border border-white/[0.08] bg-slate-900/50 p-3.5">
            <div className="text-xs font-semibold text-slate-300">
              Lưu thành Chiến thuật mẫu cho bang (dùng lại cho các tuần sau)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="Tên mẫu (VD: Chiến thuật Def 2-2-2)"
                className="min-w-[200px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white outline-none focus:border-indigo-400"
              />
              <button
                type="button"
                disabled={savingTemplate}
                onClick={() => void handleSaveTemplate(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/20 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition-colors hover:bg-indigo-500/30 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                Lưu mẫu mới
              </button>
              {selectedTemplateId && (
                <button
                  type="button"
                  disabled={savingTemplate}
                  onClick={() => void handleSaveTemplate(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/30 disabled:opacity-50"
                >
                  Cập nhật mẫu đang chọn
                </button>
              )}
            </div>
            {templateMessage && (
              <div className="text-xs text-indigo-300">{templateMessage}</div>
            )}
          </div>

          <div className="rounded-lg border border-white/[0.06] bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
            💡 Thứ tự ưu tiên Auto-Solver (GĐ3):{" "}
            <strong className="text-slate-200">
              Quen đi Đoàn đó &gt; Nhóm cố định (static_groups) &gt; Lịch sử đi cùng (player_synergy)
            </strong>
            .
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.08] bg-[#0e121d] px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/50 bg-indigo-500/20 px-4 py-2 text-xs font-semibold text-indigo-100 transition-colors hover:bg-indigo-500/30"
          >
            <Check className="h-4 w-4" />
            Chỉ áp dụng trận này
          </button>
          <button
            type="button"
            disabled={savingDefault || totalTeams !== REQUIRED_TEAM_COUNT}
            onClick={() => void handleSaveAsNewDefault()}
            title={
              totalTeams !== REQUIRED_TEAM_COUNT
                ? "Cần đủ 10 team để lưu làm mặc định"
                : "Lưu làm bố cục mặc định cho các trận sau"
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-50"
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
