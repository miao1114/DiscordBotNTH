"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Plus, Sparkles, X } from "lucide-react";
import {
  DEFAULT_TOWER_TEAM_COUNT,
  FormationDivisionConfig,
  QUICK_TOWER_TEAM_OPTIONS,
  REQUIRED_TEAM_COUNT,
  TowerHintResult,
  createLayoutByTowerCount,
  getDivisionMode,
  normalizeLayoutConfig,
  rebalanceRemainingDivisions,
  slugifyDivisionKey,
} from "@shared/divisionConfig";
import { FormationTemplateDto } from "./types";

interface OnboardingLayoutModalProps {
  isOpen: boolean;
  guildId: string;
  eventType: "BANG_CHIEN" | "SCRIM";
  towerHint: TowerHintResult;
  isDemoMode?: boolean;
  onClose: () => void;
  onConfirmAndSolve: (layout: FormationDivisionConfig[]) => void;
  onTemplateSaved?: (tpl: FormationTemplateDto) => void;
}

export default function OnboardingLayoutModal({
  isOpen,
  guildId,
  eventType,
  towerHint,
  isDemoMode = false,
  onClose,
  onConfirmAndSolve,
  onTemplateSaved,
}: OnboardingLayoutModalProps) {
  const [towerCount, setTowerCount] = useState<number>(DEFAULT_TOWER_TEAM_COUNT);
  const [divisions, setDivisions] = useState<FormationDivisionConfig[]>(() =>
    createLayoutByTowerCount(DEFAULT_TOWER_TEAM_COUNT, REQUIRED_TEAM_COUNT)
  );
  const [newDivName, setNewDivName] = useState<string>("");
  const [saveAsDefault, setSaveAsDefault] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTowerCount(DEFAULT_TOWER_TEAM_COUNT);
    setDivisions(createLayoutByTowerCount(DEFAULT_TOWER_TEAM_COUNT, REQUIRED_TEAM_COUNT));
    setNewDivName("");
    setSaveAsDefault(true);
    setErrorMsg(null);
  }, [isOpen]);

  const totalTeams = useMemo(
    () => divisions.reduce((sum, d) => sum + d.teams.length, 0),
    [divisions]
  );

  if (!isOpen) return null;

  function handleSelectTowerCount(nextTower: number) {
    setTowerCount(nextTower);
    setDivisions((prev) =>
      rebalanceRemainingDivisions(prev, nextTower, REQUIRED_TEAM_COUNT)
    );
  }

  function handleChangeDivTeamCount(divIndex: number, delta: number) {
    setDivisions((prev) => {
      const next = prev.map((d, idx) => {
        if (idx !== divIndex) return d;
        const nextCount = Math.max(0, Math.min(8, d.teams.length + delta));
        if (nextCount === d.teams.length) return d;
        if (nextCount < d.teams.length) {
          return { ...d, teams: d.teams.slice(0, nextCount) };
        }
        const added = [...d.teams];
        while (added.length < nextCount) {
          added.push({
            teamIndex: added.length + 1,
            name: `Team ${added.length + 1}`,
          });
        }
        return { ...d, teams: added };
      });
      return normalizeLayoutConfig(next);
    });
  }

  function handleAddDivision() {
    const clean = newDivName.trim();
    if (!clean) return;
    const key = slugifyDivisionKey(
      clean,
      divisions.map((d) => d.divisionKey)
    );
    const next = normalizeLayoutConfig([
      ...divisions,
      {
        divisionIndex: divisions.length + 1,
        divisionKey: key,
        name: clean,
        divisionMode: "COMBAT",
        isCustom: true,
        minThietY: 1,
        requiredDps: [{ sectCode: "CUU_LINH", count: 1, scope: "PER_DIVISION" }],
        preferredDps: [{ sectCode: "CUU_LINH", count: 1, scope: "PER_TEAM" }],
        teams: [{ teamIndex: totalTeams + 1, name: `Team ${totalTeams + 1}` }],
      },
    ]);
    setDivisions(next);
    setNewDivName("");
  }

  async function handleConfirm() {
    const normalized = normalizeLayoutConfig(divisions);
    const count = normalized.reduce((sum, d) => sum + d.teams.length, 0);
    if (count < 1) {
      setErrorMsg("Đội hình phải có ít nhất 1 team.");
      return;
    }

    if (saveAsDefault && !isDemoMode) {
      if (count !== REQUIRED_TEAM_COUNT) {
        setErrorMsg(
          `Để lưu làm mặc định cho các trận sau, tổng số team bắt buộc phải đủ ${REQUIRED_TEAM_COUNT} team (hiện có ${count}/10).`
        );
        return;
      }
      setSaving(true);
      setErrorMsg(null);
      try {
        const res = await fetch("/api/templates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            guildId,
            name: `Mặc định ${eventType === "SCRIM" ? "Scrim" : "Bang Chiến"} (${towerCount} Trụ)`,
            eventType,
            layoutConfig: normalized,
            isDefault: true,
          }),
        });
        const json = (await res.json()) as {
          template?: FormationTemplateDto;
          error?: string;
        };
        if (!res.ok) {
          setErrorMsg(json.error ?? "Không thể lưu bố cục mặc định.");
          setSaving(false);
          return;
        }
        if (json.template && onTemplateSaved) {
          onTemplateSaved(json.template);
        }
      } catch {
        setErrorMsg("Lỗi kết nối khi lưu bố cục mặc định.");
        setSaving(false);
        return;
      } finally {
        setSaving(false);
      }
    }

    onConfirmAndSolve(normalized);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="animate-modal-in flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#121622] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-800 px-4 py-3 sm:px-6">
          <div>
            <h2 className="text-base font-bold text-white sm:text-lg">
              Chọn bố cục 10 team (mặc định 2 team Trụ)
            </h2>
            <p className="text-xs text-gray-400">
              Cả Bang Chiến và Scrim đều dùng chuẩn 10 team (60 người). Bạn có thể đổi tên đoàn & số team ngay bên dưới.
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

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {/* Chọn nhanh số team Trụ */}
          <div className="space-y-2 rounded-xl border border-gray-800 bg-gray-900/60 p-3.5">
            <div className="text-xs font-semibold text-gray-300">
              Chọn nhanh Số team Trụ (tự cân đối lại các đoàn Đánh đủ 10 team):
            </div>
            <div className="flex flex-wrap gap-2">
              {QUICK_TOWER_TEAM_OPTIONS.map((opt) => {
                const active = towerCount === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectTowerCount(opt)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-all duration-150 ${
                      active
                        ? "border-amber-400 bg-amber-500/15 font-semibold text-white ring-2 ring-amber-500/30"
                        : "border-slate-700/70 bg-slate-900/70 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                    }`}
                  >
                    {active && <Check className="h-3.5 w-3.5 shrink-0 text-amber-300" />}
                    <span>
                      {opt} Team Trụ{opt === 2 ? " (Mặc định)" : ""}
                    </span>
                  </button>
                );
              })}
            </div>

            {towerHint.reason && towerHint.suggestedTowerTeams > towerCount && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                <span>{towerHint.reason}</span>
              </div>
            )}
          </div>

          {/* Bộ đếm live */}
          <div
            className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              totalTeams === REQUIRED_TEAM_COUNT
                ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                : "border-rose-500/40 bg-rose-950/30 text-rose-200"
            }`}
          >
            <span>
              Tổng: {totalTeams} / {REQUIRED_TEAM_COUNT} team ({totalTeams * 6} / 60 người)
            </span>
            {totalTeams !== REQUIRED_TEAM_COUNT && (
              <span>Cần chỉnh lại cho đủ đúng 10 team!</span>
            )}
          </div>

          {/* Bảng chỉnh sửa các đoàn */}
          <div className="space-y-2.5">
            {divisions.map((div, dIdx) => {
              const mode = getDivisionMode(div);
              return (
                <div
                  key={`${div.divisionKey}-${dIdx}`}
                  className="rounded-xl border border-gray-800 bg-gray-900/50 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-1 items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          mode === "TOWER"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-indigo-500/20 text-indigo-300"
                        }`}
                      >
                        {mode === "TOWER" ? "TRỤ" : "ĐÁNH"}
                      </span>
                      <input
                        type="text"
                        value={div.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDivisions((prev) =>
                            prev.map((item, idx) =>
                              idx === dIdx ? { ...item, name: val } : item
                            )
                          );
                        }}
                        className="min-w-[150px] flex-1 rounded-lg border border-gray-700 bg-gray-950 px-2.5 py-1 text-xs font-semibold text-white outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleChangeDivTeamCount(dIdx, -1)}
                        disabled={div.teams.length <= 0}
                        className="h-7 w-7 rounded border border-gray-700 bg-gray-950 text-xs font-bold text-gray-200 hover:bg-gray-800 disabled:opacity-30"
                      >
                        −
                      </button>
                      <span className="w-16 text-center text-xs font-semibold text-white">
                        {div.teams.length} team
                      </span>
                      <button
                        type="button"
                        onClick={() => handleChangeDivTeamCount(dIdx, 1)}
                        disabled={div.teams.length >= 8}
                        className="h-7 w-7 rounded border border-gray-700 bg-gray-950 text-xs font-bold text-gray-200 hover:bg-gray-800 disabled:opacity-30"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {div.teams.length > 0 ? (
                    <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {div.teams.map((t, tIdx) => (
                        <input
                          key={t.teamIndex}
                          type="text"
                          value={t.name}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDivisions((prev) =>
                              prev.map((item, idx) =>
                                idx === dIdx
                                  ? {
                                      ...item,
                                      teams: item.teams.map((tm, j) =>
                                        j === tIdx ? { ...tm, name: val } : tm
                                      ),
                                    }
                                  : item
                              )
                            );
                          }}
                          className="rounded border border-gray-800 bg-gray-950/80 px-2 py-1 text-[11px] text-gray-200 outline-none focus:border-indigo-500"
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="mt-2 text-[11px] italic text-gray-500">
                      Đang ẩn (0 team)
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Thêm đoàn mới */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-gray-700 bg-gray-900/30 p-3">
            <input
              type="text"
              value={newDivName}
              onChange={(e) => setNewDivName(e.target.value)}
              placeholder="Tên đoàn mới (VD: Đoàn Ép Cổng)..."
              className="min-w-[180px] flex-1 rounded-lg border border-gray-700 bg-gray-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-indigo-500"
            />
            <button
              type="button"
              onClick={handleAddDivision}
              className="inline-flex items-center gap-1 rounded-lg bg-gray-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-gray-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm đoàn mới
            </button>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-gray-200">
            <input
              type="checkbox"
              checked={saveAsDefault}
              onChange={(e) => setSaveAsDefault(e.target.checked)}
              className="rounded border-gray-700 bg-gray-950 text-indigo-500"
            />
            Lưu làm đội hình mặc định cho các trận sau
          </label>

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-gray-800 bg-[#10131d] px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-700 px-4 py-2 text-xs font-medium text-gray-300 hover:bg-gray-800"
          >
            Để sau
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {saving ? <Check className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
            Áp dụng & Tự động xếp
          </button>
        </div>
      </div>
    </div>
  );
}
