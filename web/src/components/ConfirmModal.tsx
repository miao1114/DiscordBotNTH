"use client";

import React, { useEffect } from "react";
import { AlertTriangle, Info, Trash2, X } from "lucide-react";

export type ConfirmModalVariant = "danger" | "warning" | "info";

export interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  variant?: ConfirmModalVariant;
  confirmLabel?: string;
  cancelLabel?: string;
  hideCancel?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const VARIANT_CONFIG: Record<
  ConfirmModalVariant,
  {
    Icon: React.ComponentType<{ className?: string }>;
    badgeCls: string;
    confirmBtnCls: string;
    defaultConfirmLabel: string;
  }
> = {
  danger: {
    Icon: Trash2,
    badgeCls: "border border-rose-500/30 bg-rose-500/15 text-rose-400",
    confirmBtnCls: "bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-950/40",
    defaultConfirmLabel: "Xác nhận xóa",
  },
  warning: {
    Icon: AlertTriangle,
    badgeCls: "border border-amber-500/30 bg-amber-500/15 text-amber-400",
    confirmBtnCls: "bg-amber-600 hover:bg-amber-500 text-white shadow-lg shadow-amber-950/40",
    defaultConfirmLabel: "Xác nhận",
  },
  info: {
    Icon: Info,
    badgeCls: "border border-indigo-500/30 bg-indigo-500/15 text-indigo-400",
    confirmBtnCls: "bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-950/40",
    defaultConfirmLabel: "Đã hiểu",
  },
};

export default function ConfirmModal({
  isOpen,
  title,
  description,
  variant = "danger",
  confirmLabel,
  cancelLabel = "Hủy",
  hideCancel = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const cfg = VARIANT_CONFIG[variant];
  const IconComponent = cfg.Icon;
  const resolvedConfirmLabel = confirmLabel ?? cfg.defaultConfirmLabel;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div
        className="animate-modal-in w-full max-w-md rounded-2xl border border-white/10 bg-[#121622] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3.5">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${cfg.badgeCls}`}
          >
            <IconComponent className="h-5 w-5" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h3
                id="confirm-modal-title"
                className="text-base font-bold leading-snug text-white"
              >
                {title}
              </h3>
              <button
                type="button"
                onClick={onCancel}
                aria-label="Đóng"
                className="-mr-1 -mt-1 rounded-lg p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
              {description}
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          {!hideCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl border border-slate-700/80 bg-slate-900/70 px-4 py-2 text-xs font-semibold text-slate-300 transition-all duration-150 hover:border-slate-500 hover:bg-slate-800 hover:text-white"
            >
              {cancelLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition-all duration-150 ${cfg.confirmBtnCls}`}
          >
            {resolvedConfirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
