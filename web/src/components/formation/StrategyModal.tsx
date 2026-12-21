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
  DpsRuleItem,
  DpsRuleScope,
  DpsSectCode,
  FormationDivisionConfig,
  createDefaultBangChienLayout,
  createQuickScrimLayout,
  normalizeLayoutConfig,
  slugifyDivisionKey,
} from "@shared/divisionConfig";
import { FormationTemplateDto, PlacedSlotState } from "./types";

interface EditableTeam {
  uid: string;
  name: string;
}

interface EditableDivision {
  uid: string;
  divisionKey: string;
  name: string;
  isCustom: boolean;
  minThietY: number;
  requiredDps: DpsRuleItem[];
  preferredDps: DpsRuleItem[];
  teams: EditableTeam[];
  originalTeamMap: Map<string, number>; // teamUid -> old 1-based teamIndex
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
}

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
      isCustom: Boolean(div.isCustom),
      minThietY: Math.max(1, div.minThietY || 1),
      requiredDps: div.requiredDps.map((r) => ({ ...r })),
      preferredDps: div.preferredDps.map((r) => ({ ...r })),
      teams,
      originalTeamMap: origMap,
    };
  });
}

function toNormalizedLayoutAndMap(
  editable: EditableDivision[]
): {
  layout: FormationDivisionConfig[];
  oldTeamToNew: Map<number, { divisionIndex: number; teamIndex: number; divisionKey: string }>;
} {
  const rawDivs: FormationDivisionConfig[] = editable.map((d, dIdx) => ({
    divisionIndex: dIdx + 1,
    divisionKey: d.divisionKey,
    name: d.name,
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
}: StrategyModalProps) {
  const [divisions, setDivisions] = useState<EditableDivision[]>([]);
  const [scrimTeamCount, setScrimTeamCount] = useState<number>(6);
  const [newDivName, setNewDivName] = useState<string>("");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [templateName, setTemplateName] = useState<string>("");
  const [templateMessage, setTemplateMessage] = useState<string | null>(null);
  const [savingTemplate, setSavingTemplate] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    setDivisions(toEditable(currentLayout, true));
    setTemplateMessage(null);
    setNewDivName("");
  }, [isOpen, currentLayout]);

  if (!isOpen) return null;

  const totalTeams = divisions.reduce((sum, d) => sum + d.teams.length, 0);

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

  function handleLoadPreset(presetLayout: FormationDivisionConfig[]) {
    if (
      currentSlots.length > 0 &&
      !window.confirm(
        "Áp dụng preset mới sẽ đưa toàn bộ người đã xếp về Pool. Bạn có chắc muốn tiếp tục?"
      )
    ) {
      return;
    }
    setDivisions(toEditable(presetLayout, false));
  }

  function handleApplyTemplate(tpl: FormationTemplateDto) {
    handleLoadPreset(tpl.layout_config);
    setSelectedTemplateId(tpl.id);
    setTemplateName(tpl.name);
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
        isCustom: true,
        minThietY: 1,
        requiredDps: [],
        preferredDps: [],
        teams: [{ uid: `t-new-${Date.now()}`, name: `Team ${nextTeamNum}` }],
        originalTeamMap: new Map(),
      },
    ]);
    setNewDivName("");
  }

  function handleDeleteDivision(divUid: string) {
    if (divisions.length <= 1) {
      window.alert("Bảng đội hình phải có ít nhất 1 Đoàn.");
      return;
    }
    const target = divisions.find((d) => d.uid === divUid);
    if (!target) return;
    const placedCount = countPlacedInDivision(target);
    if (
      placedCount > 0 &&
      !window.confirm(
        `Đoàn "${target.name}" đang có ${placedCount} người đã xếp. Xóa đoàn sẽ trả họ về Pool. Tiếp tục?`
      )
    ) {
      return;
    }
    setDivisions((prev) => prev.filter((d) => d.uid !== divUid));
  }

  function handleChangeTeamCount(divUid: string, newCount: number) {
    const clamped = Math.max(1, Math.min(10, newCount));
    const target = divisions.find((d) => d.uid === divUid);
    if (!target) return;

    if (clamped < target.teams.length) {
      const removedTeams = target.teams.slice(clamped);
      const affectedCount = removedTeams.reduce(
        (sum, t) => sum + countPlacedInTeam(target, t.uid),
        0
      );
      if (
        affectedCount > 0 &&
        !window.confirm(
          `Giảm số team sẽ xóa ${removedTeams.length} team cuối và trả ${affectedCount} người về Pool. Tiếp tục?`
        )
      ) {
        return;
      }
    }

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

  function handleAddDpsRule(divUid: string, kind: "required" | "preferred") {
    const defaultRule: DpsRuleItem = {
      sectCode: "HUYET_HA",
      count: 1,
      scope: "PER_TEAM",
    };
    setDivisions((prev) =>
      prev.map((d) => {
        if (d.uid !== divUid) return d;
        if (kind === "required") {
          return { ...d, requiredDps: [...d.requiredDps, defaultRule] };
        }
        return { ...d, preferredDps: [...d.preferredDps, defaultRule] };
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
        const list = kind === "required" ? [...d.requiredDps] : [...d.preferredDps];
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
              ? { ...t, name, event_type: eventType, layout_config: layout, updated_at: nowIso }
              : t
          )
        );
        setTemplateMessage(`(Demo) Đã cập nhật mẫu "${name}" trong phiên hiện tại.`);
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

  async function handleDeleteTemplate(id: string) {
    if (!window.confirm("Xóa mẫu chiến thuật này khỏi danh sách của bang?")) return;
    if (isDemoMode) {
      onTemplatesChanged(templates.filter((t) => t.id !== id));
      if (selectedTemplateId === id) {
        setSelectedTemplateId("");
      }
      return;
    }
    try {
      const res = await fetch(`/api/templates/${id}`, { method: "DELETE" });
      if (res.ok) {
        onTemplatesChanged(templates.filter((t) => t.id !== id));
        if (selectedTemplateId === id) {
          setSelectedTemplateId("");
        }
      }
    } catch {
      // ignore
    }
  }

  function handleApply() {
    const { layout, oldTeamToNew } = toNormalizedLayoutAndMap(divisions);
    const remappedSlots: PlacedSlotState[] = [];

    for (const slot of currentSlots) {
      const mapped = oldTeamToNew.get(slot.teamIndex);
      if (!mapped) continue; // Team đã bị xóa -> trả về Pool
      remappedSlots.push({
        ...slot,
        divisionIndex: mapped.divisionIndex,
        teamIndex: mapped.teamIndex,
      });
    }

    onApplyLayout(layout, remappedSlots);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-gray-800 bg-[#131722] shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-800 px-4 py-3 sm:px-6">
          <div>
            <h2 className="text-base font-bold text-white sm:text-lg">
              Setup Chiến thuật Đoàn
            </h2>
            <p className="text-xs text-gray-400">
              Tổng cộng <strong className="text-white">{divisions.length} Đoàn</strong> •{" "}
              <strong className="text-white">{totalTeams} Team</strong> ({totalTeams * 6} chỗ)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {/* Chọn nhanh Preset & Template đã lưu */}
          <div className="space-y-3 rounded-xl border border-gray-800 bg-gray-900/60 p-3.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-gray-400">
              Chọn nhanh Preset hoặc Chiến thuật mẫu của bang
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleLoadPreset(createDefaultBangChienLayout())}
                className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
              >
                🏯 Bang Chiến 5 Đoàn mặc định (10 Team)
              </button>

              <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1">
                <span className="text-xs font-medium text-amber-200">⚔️ Scrim nhanh:</span>
                <select
                  value={scrimTeamCount}
                  onChange={(e) => setScrimTeamCount(Number(e.target.value))}
                  className="rounded bg-gray-950 px-1.5 py-0.5 text-xs text-white"
                >
                  {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                    <option key={n} value={n}>
                      {n} Team ({n * 6})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleLoadPreset(createQuickScrimLayout(scrimTeamCount))}
                  className="rounded bg-amber-600 px-2 py-0.5 text-xs font-semibold text-white hover:bg-amber-500"
                >
                  Áp dụng
                </button>
              </div>
            </div>

            {templates.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {templates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs ${
                      selectedTemplateId === tpl.id
                        ? "border-indigo-500 bg-indigo-500/20 text-indigo-200"
                        : "border-gray-700 bg-gray-950/70 text-gray-300"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleApplyTemplate(tpl)}
                      className="flex items-center gap-1.5 font-medium hover:text-white"
                    >
                      <BookMarked className="h-3.5 w-3.5 text-indigo-400" />
                      {tpl.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTemplate(tpl.id)}
                      title="Xóa mẫu"
                      className="ml-1 text-gray-500 hover:text-rose-400"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Danh sách các Đoàn */}
          <div className="space-y-3">
            {divisions.map((div, dIdx) => (
              <div
                key={div.uid}
                className="rounded-xl border border-gray-800 bg-gray-900/50 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    <span className="rounded bg-indigo-500/20 px-2 py-0.5 text-xs font-bold text-indigo-300">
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
                      className="min-w-[160px] flex-1 rounded-lg border border-gray-700 bg-gray-950 px-2.5 py-1.5 text-sm font-semibold text-white outline-none focus:border-indigo-500"
                    />
                    <span className="text-[11px] text-gray-500">{div.divisionKey}</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <label className="flex items-center gap-1 text-xs text-gray-400">
                      Team:
                      <select
                        value={div.teams.length}
                        onChange={(e) =>
                          handleChangeTeamCount(div.uid, Number(e.target.value))
                        }
                        className="rounded border border-gray-700 bg-gray-950 px-2 py-1 text-xs text-white"
                      >
                        {[1, 2, 3, 4, 5, 6].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={() => handleMoveDivision(dIdx, -1)}
                      disabled={dIdx === 0}
                      className="rounded border border-gray-700 p-1 text-gray-400 hover:text-white disabled:opacity-30"
                      title="Đưa lên"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveDivision(dIdx, 1)}
                      disabled={dIdx === divisions.length - 1}
                      className="rounded border border-gray-700 p-1 text-gray-400 hover:text-white disabled:opacity-30"
                      title="Đưa xuống"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDivision(div.uid)}
                      className="rounded border border-rose-500/30 p-1 text-rose-400 hover:bg-rose-500/20"
                      title="Xóa đoàn"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Tên từng Team */}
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
                      className="rounded-lg border border-gray-800 bg-gray-950/80 px-2.5 py-1.5 text-xs text-gray-200 outline-none focus:border-indigo-500"
                      placeholder={`Tên Team ${tIdx + 1}`}
                    />
                  ))}
                </div>

                {/* Quy tắc DPS Bắt buộc & Ưu tiên */}
                <div className="mt-3 grid gap-2 border-t border-gray-800/80 pt-3 sm:grid-cols-2">
                  {(["required", "preferred"] as const).map((kind) => {
                    const rules = kind === "required" ? div.requiredDps : div.preferredDps;
                    const isReq = kind === "required";
                    return (
                      <div key={kind} className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-[11px] font-semibold ${
                              isReq ? "text-rose-300" : "text-amber-300"
                            }`}
                          >
                            {isReq ? "DPS Bắt buộc (lỗi đỏ)" : "DPS Ưu tiên (cảnh báo vàng)"}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAddDpsRule(div.uid, kind)}
                            className="inline-flex items-center gap-1 rounded border border-gray-700 px-1.5 py-0.5 text-[11px] text-gray-300 hover:border-gray-500 hover:text-white"
                          >
                            <Plus className="h-3 w-3" /> Thêm
                          </button>
                        </div>

                        {rules.map((rule, rIdx) => (
                          <div key={rIdx} className="flex items-center gap-1.5">
                            <select
                              value={rule.sectCode}
                              onChange={(e) =>
                                handleUpdateDpsRule(div.uid, kind, rIdx, {
                                  sectCode: e.target.value as DpsSectCode,
                                })
                              }
                              className="rounded border border-gray-700 bg-gray-950 px-1.5 py-1 text-xs text-white"
                            >
                              {DPS_SECT_CODES.map((code) => (
                                <option key={code} value={code}>
                                  {SECTS[code].name}
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min={1}
                              max={20}
                              value={rule.count}
                              onChange={(e) =>
                                handleUpdateDpsRule(div.uid, kind, rIdx, {
                                  count: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className="w-12 rounded border border-gray-700 bg-gray-950 px-1.5 py-1 text-xs text-white"
                            />
                            <select
                              value={rule.scope}
                              onChange={(e) =>
                                handleUpdateDpsRule(div.uid, kind, rIdx, {
                                  scope: e.target.value as DpsRuleScope,
                                })
                              }
                              className="rounded border border-gray-700 bg-gray-950 px-1.5 py-1 text-xs text-white"
                            >
                              <option value="PER_TEAM">Mỗi Team</option>
                              <option value="PER_DIVISION">Cả Đoàn</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => handleRemoveDpsRule(div.uid, kind, rIdx)}
                              className="text-gray-500 hover:text-rose-400"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Thêm đoàn tự đặt tên */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-gray-700 bg-gray-900/30 p-3">
            <input
              type="text"
              value={newDivName}
              onChange={(e) => setNewDivName(e.target.value)}
              placeholder="VD: Đoàn Ép Cổng, Đoàn Cướp Cờ..."
              className="min-w-[200px] flex-1 rounded-lg border border-gray-700 bg-gray-950 px-3 py-1.5 text-sm text-white outline-none focus:border-indigo-500"
            />
            <button
              type="button"
              onClick={handleAddDivision}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gray-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-gray-700"
            >
              <Plus className="h-4 w-4" />
              Thêm đoàn mới
            </button>
          </div>

          {/* Lưu thành Chiến thuật mẫu */}
          <div className="space-y-2 rounded-xl border border-gray-800 bg-gray-900/60 p-3.5">
            <div className="text-xs font-semibold text-gray-300">
              Lưu thành Chiến thuật mẫu cho bang (dùng lại cho các tuần sau)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="Tên mẫu (VD: Chiến thuật Def 2-2-2)"
                className="min-w-[200px] flex-1 rounded-lg border border-gray-700 bg-gray-950 px-3 py-1.5 text-xs text-white outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                disabled={savingTemplate}
                onClick={() => void handleSaveTemplate(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/20 px-3 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/30 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                Lưu mẫu mới
              </button>
              {selectedTemplateId && (
                <button
                  type="button"
                  disabled={savingTemplate}
                  onClick={() => void handleSaveTemplate(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
                >
                  Cập nhật mẫu đang chọn
                </button>
              )}
            </div>
            {templateMessage && (
              <div className="text-xs text-indigo-300">{templateMessage}</div>
            )}
          </div>

          <div className="rounded-lg border border-gray-800 bg-gray-950/60 px-3 py-2 text-[11px] text-gray-400">
            💡 Thứ tự ưu tiên Auto-Solver (GĐ3):{" "}
            <strong className="text-gray-200">
              Quen đi Đoàn đó &gt; Nhóm cố định (static_groups) &gt; Lịch sử đi cùng (player_synergy)
            </strong>
            .
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-gray-800 bg-[#10131d] px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-700 px-4 py-2 text-xs font-medium text-gray-300 hover:bg-gray-800"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Check className="h-4 w-4" />
            Áp dụng bố cục
          </button>
        </div>
      </div>
    </div>
  );
}
