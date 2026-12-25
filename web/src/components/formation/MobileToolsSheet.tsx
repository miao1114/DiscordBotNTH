"use client";

import React, { useEffect } from "react";
import {
  CheckCircle2,
  Layers,
  Loader2,
  Save,
  Trash2,
  UserX,
  Users,
  Wand2,
  X,
} from "lucide-react";

interface MobileToolsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  saveStatusText: string;
  isDirty: boolean;
  savingDraft: boolean;
  errorCount: number;
  warningCount: number;
  currentTowerTeams: number;
  currentCombatTeams: number;
  staticGroupsCount: number;
  unregisteredCount: number;
  unregisteredLoading: boolean;
  placedCount: number;
  isDemoMode?: boolean;
  onOpenStrategy: () => void;
  onOpenStaticGroups: () => void;
  onAutoSuggestSkills: () => void;
  onOpenUnregistered: () => void;
  onSaveDraft: () => void;
  onClearAll: () => void;
  onDemoQuickFill?: () => void;
}

export default function MobileToolsSheet({
  isOpen,
  onClose,
  saveStatusText,
  isDirty,
  savingDraft,
  errorCount,
  warningCount,
  currentTowerTeams,
  currentCombatTeams,
  staticGroupsCount,
  unregisteredCount,
  unregisteredLoading,
  placedCount,
  isDemoMode = false,
  onOpenStrategy,
  onOpenStaticGroups,
  onAutoSuggestSkills,
  onOpenUnregistered,
  onSaveDraft,
  onClearAll,
  onDemoQuickFill,
}: MobileToolsSheetProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const runAction = (fn: () => void) => {
    onClose();
    fn();
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end lg:hidden">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Bottom Sheet */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Công cụ xếp đội hình"
        className="animate-sheet-up relative z-10 w-full rounded-t-2xl border-t border-white/10 bg-[#121622] pb-6 shadow-2xl"
      >
        {/* Drag handle */}
        <div className="flex justify-center pt-2.5 pb-1">
          <span className="h-1 w-10 rounded-full bg-slate-700" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-4 pb-3 pt-1">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-100">Công cụ</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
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

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng menu công cụ"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-slate-900/70 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Actions list */}
        <div className="max-h-[70vh] overflow-y-auto px-3 pt-2">
          <button
            type="button"
            onClick={() => runAction(onOpenStrategy)}
            className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm font-medium text-slate-100 transition-colors hover:bg-white/[0.05] active:bg-white/[0.08]"
          >
            <span className="flex items-center gap-3">
              <Layers className="h-4 w-4 shrink-0 text-indigo-400" />
              <span>Chiến thuật Đoàn</span>
            </span>
            <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 text-xs font-semibold text-indigo-300">
              {currentTowerTeams}T·{currentCombatTeams}Đ
            </span>
          </button>

          <button
            type="button"
            onClick={() => runAction(onOpenStaticGroups)}
            className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm font-medium text-slate-100 transition-colors hover:bg-white/[0.05] active:bg-white/[0.08]"
          >
            <span className="flex items-center gap-3">
              <Users className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>Nhóm cố định ({staticGroupsCount})</span>
            </span>
          </button>

          <button
            type="button"
            disabled={placedCount === 0}
            onClick={() => runAction(onAutoSuggestSkills)}
            className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm font-medium text-slate-100 transition-colors hover:bg-white/[0.05] active:bg-white/[0.08] disabled:pointer-events-none disabled:opacity-40"
          >
            <span className="flex items-center gap-3">
              <Wand2 className="h-4 w-4 shrink-0 text-amber-400" />
              <span>Gợi ý tuyệt kĩ</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => runAction(onOpenUnregistered)}
            className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm font-medium text-slate-100 transition-colors hover:bg-white/[0.05] active:bg-white/[0.08]"
          >
            <span className="flex items-center gap-3">
              <UserX className="h-4 w-4 shrink-0 text-amber-400" />
              <span>Chưa báo danh</span>
            </span>
            {unregisteredLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
            ) : (
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-bold leading-none ${
                  unregisteredCount > 0
                    ? "bg-amber-500/25 text-amber-200"
                    : "bg-emerald-500/20 text-emerald-300"
                }`}
              >
                {unregisteredCount}
              </span>
            )}
          </button>

          <button
            type="button"
            disabled={savingDraft}
            onClick={() => runAction(onSaveDraft)}
            className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm font-medium transition-colors active:bg-white/[0.08] disabled:opacity-50 ${
              isDirty
                ? "bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/15"
                : "text-slate-100 hover:bg-white/[0.05]"
            }`}
          >
            <span className="flex items-center gap-3">
              {savingDraft ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <Save className="h-4 w-4 shrink-0 text-emerald-400" />
              )}
              <span>Lưu nháp</span>
            </span>
            <span
              className={`truncate text-xs ${
                isDirty ? "text-amber-300" : "text-slate-400"
              }`}
            >
              {saveStatusText}
            </span>
          </button>

          {isDemoMode && onDemoQuickFill && (
            <button
              type="button"
              onClick={() => runAction(onDemoQuickFill)}
              className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm font-medium text-indigo-200 transition-colors hover:bg-indigo-500/10 active:bg-indigo-500/20"
            >
              <span className="flex items-center gap-3">
                <Wand2 className="h-4 w-4 shrink-0 text-indigo-400" />
                <span>Xếp nhanh 60 mẫu</span>
              </span>
              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-200">
                Demo
              </span>
            </button>
          )}

          <div className="my-2 border-t border-white/[0.08]" />

          <button
            type="button"
            disabled={placedCount === 0}
            onClick={() => runAction(onClearAll)}
            className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-rose-400 transition-colors hover:bg-rose-500/10 active:bg-rose-500/20 disabled:pointer-events-none disabled:opacity-35"
          >
            <Trash2 className="h-4 w-4 shrink-0" />
            <span>Xóa sạch</span>
          </button>
        </div>
      </div>
    </div>
  );
}
