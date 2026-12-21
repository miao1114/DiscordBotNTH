"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Send,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { FormationValidationIssue } from "@shared/validation";

interface ExportPreviewModalProps {
  isOpen: boolean;
  issues: FormationValidationIssue[];
  globalNotes: string;
  onChangeGlobalNotes: (notes: string) => void;
  showReserveColumn: boolean;
  onToggleReserveColumn: (val: boolean) => void;
  onGeneratePngDataUrl: () => Promise<string>;
  onPublishToDiscord: (pngDataUrl: string) => Promise<{
    saved: boolean;
    discordSent: boolean;
    messageUrl?: string;
    warning?: string;
    error?: string;
  }>;
  onClose: () => void;
}

export default function ExportPreviewModal({
  isOpen,
  issues,
  globalNotes,
  onChangeGlobalNotes,
  showReserveColumn,
  onToggleReserveColumn,
  onGeneratePngDataUrl,
  onPublishToDiscord,
  onClose,
}: ExportPreviewModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [rendering, setRendering] = useState<boolean>(false);
  const [publishing, setPublishing] = useState<boolean>(false);
  const [fullZoom, setFullZoom] = useState<boolean>(false);
  const [publishResult, setPublishResult] = useState<{
    saved: boolean;
    discordSent: boolean;
    messageUrl?: string;
    warning?: string;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setRendering(true);
    setPublishResult(null);

    const timer = setTimeout(() => {
      onGeneratePngDataUrl()
        .then((url) => {
          if (!cancelled) setPreviewUrl(url);
        })
        .catch(() => {
          if (!cancelled) setPreviewUrl("");
        })
        .finally(() => {
          if (!cancelled) setRendering(false);
        });
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, globalNotes, showReserveColumn, onGeneratePngDataUrl]);

  if (!isOpen) return null;

  const errorCount = issues.filter((i) => i.level === "error").length;
  const warningCount = issues.filter((i) => i.level === "warning").length;

  function handleDownloadPng() {
    if (!previewUrl) return;
    const link = document.createElement("a");
    link.download = "doi-hinh-bang-chien.png";
    link.href = previewUrl;
    link.click();
  }

  async function handlePublish() {
    if (!previewUrl || publishing) return;
    setPublishing(true);
    setPublishResult(null);
    try {
      const res = await onPublishToDiscord(previewUrl);
      setPublishResult(res);
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-gray-800 bg-[#121622] shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-800 px-4 py-3 sm:px-6">
          <div>
            <h2 className="text-base font-bold text-white sm:text-lg">
              Xem trước & Công bố ảnh đội hình
            </h2>
            <p className="text-xs text-gray-400">
              Kiểm tra bảng chính + cột Dự bị trước khi tải về hoặc gửi thẳng về Discord.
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
          {/* Tóm tắt cảnh báo */}
          {(errorCount > 0 || warningCount > 0) && (
            <div className="rounded-xl border border-gray-800 bg-gray-900/70 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-3 font-semibold">
                {errorCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-rose-300">
                    <AlertCircle className="h-4 w-4" />
                    {errorCount} lỗi luật cứng
                  </span>
                )}
                {warningCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <AlertTriangle className="h-4 w-4" />
                    {warningCount} cảnh báo
                  </span>
                )}
              </div>
              <ul className="mt-2 max-h-24 space-y-1 overflow-y-auto text-[11px] text-gray-300">
                {issues.slice(0, 10).map((iss, idx) => (
                  <li
                    key={idx}
                    className={iss.level === "error" ? "text-rose-300" : "text-amber-300"}
                  >
                    • {iss.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Tùy chọn ảnh & ghi chú */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-300">
                Ghi chú chung cuối ảnh (global_notes)
              </label>
              <input
                type="text"
                value={globalNotes}
                onChange={(e) => onChangeGlobalNotes(e.target.value)}
                placeholder="VD: Tập trung voice trước 19:45, uống thuốc đầy đủ..."
                className="w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex flex-wrap items-end justify-between gap-2 pb-1">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-gray-200">
                <input
                  type="checkbox"
                  checked={showReserveColumn}
                  onChange={(e) => onToggleReserveColumn(e.target.checked)}
                  className="rounded border-gray-700 bg-gray-950 text-indigo-500"
                />
                Hiện cột Dự bị trên ảnh
              </label>

              <button
                type="button"
                onClick={() => setFullZoom((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs text-gray-200 hover:bg-gray-800"
              >
                {fullZoom ? (
                  <>
                    <ZoomOut className="h-3.5 w-3.5" /> Thu vừa khung
                  </>
                ) : (
                  <>
                    <ZoomIn className="h-3.5 w-3.5" /> Phóng to 100%
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Khung Preview ảnh PNG */}
          <div className="overflow-auto rounded-xl border border-gray-800 bg-[#090b12] p-3">
            {rendering ? (
              <div className="flex h-64 items-center justify-center gap-2 text-sm text-gray-400">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
                Đang render ảnh PNG độ nét cao...
              </div>
            ) : previewUrl ? (
              <img
                src={previewUrl}
                alt="Xem trước đội hình"
                className={fullZoom ? "max-w-none" : "h-auto w-full rounded-lg"}
              />
            ) : (
              <div className="flex h-48 items-center justify-center text-sm text-rose-300">
                Không thể tạo ảnh xem trước.
              </div>
            )}
          </div>

          {/* Kết quả gửi Discord */}
          {publishResult && (
            <div
              className={`rounded-xl border p-3.5 text-xs ${
                publishResult.discordSent
                  ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                  : "border-amber-500/40 bg-amber-950/30 text-amber-200"
              }`}
            >
              {publishResult.discordSent ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    Đã lưu đội hình & gửi ảnh thành công về kênh Discord!
                  </div>
                  {publishResult.messageUrl && (
                    <a
                      href={publishResult.messageUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/30 px-2.5 py-1 text-emerald-100 hover:bg-emerald-600/50"
                    >
                      Mở tin nhắn Discord <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              ) : (
                <div className="font-semibold">
                  {publishResult.error || publishResult.warning || "Chưa gửi được về Discord."}
                </div>
              )}
              {publishResult.discordSent && publishResult.warning && (
                <div className="mt-1.5 text-amber-300">⚠️ {publishResult.warning}</div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-gray-800 bg-[#10131d] px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={!previewUrl || rendering}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 bg-gray-900 px-4 py-2 text-xs font-semibold text-gray-200 hover:bg-gray-800 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Tải ảnh PNG
          </button>

          <button
            type="button"
            onClick={() => void handlePublish()}
            disabled={!previewUrl || rendering || publishing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {publishing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            Chốt & Gửi về Discord
          </button>
        </div>
      </div>
    </div>
  );
}
