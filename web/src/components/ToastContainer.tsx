"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

export type ToastVariant = "success" | "info" | "warning" | "error";

export interface ToastItem {
  id: string;
  message: string;
  variant?: ToastVariant;
}

const TOAST_STYLES: Record<
  ToastVariant,
  {
    Icon: React.ComponentType<{ className?: string }>;
    containerCls: string;
    iconCls: string;
  }
> = {
  success: {
    Icon: CheckCircle2,
    containerCls: "border-emerald-500/35 bg-[#121a1d]/95 text-emerald-100",
    iconCls: "text-emerald-400",
  },
  info: {
    Icon: Info,
    containerCls: "border-indigo-500/35 bg-[#121625]/95 text-indigo-100",
    iconCls: "text-indigo-400",
  },
  warning: {
    Icon: AlertTriangle,
    containerCls: "border-amber-500/35 bg-[#1b1710]/95 text-amber-100",
    iconCls: "text-amber-400",
  },
  error: {
    Icon: AlertCircle,
    containerCls: "border-rose-500/35 bg-[#1d1218]/95 text-rose-100",
    iconCls: "text-rose-400",
  },
};

export function useToast(autoDismissMs = 2800) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, variant: ToastVariant = "success") => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, variant }]);

      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, autoDismissMs);
      timersRef.current.set(id, timer);
    },
    [autoDismissMs]
  );

  useEffect(() => {
    const map = timersRef.current;
    return () => {
      for (const timer of map.values()) {
        clearTimeout(timer);
      }
      map.clear();
    };
  }, []);

  return { toasts, showToast, dismissToast };
}

export default function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-20 left-3 right-3 z-[70] flex max-w-sm flex-col gap-2 sm:left-auto sm:right-4 lg:bottom-5 lg:right-5"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const variant = toast.variant ?? "success";
        const cfg = TOAST_STYLES[variant];
        const IconComponent = cfg.Icon;
        return (
          <div
            key={toast.id}
            className={`animate-toast-in pointer-events-auto flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-2xl backdrop-blur-md ${cfg.containerCls}`}
          >
            <IconComponent className={`h-4 w-4 shrink-0 ${cfg.iconCls}`} />
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Đóng thông báo"
              className="rounded p-0.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
