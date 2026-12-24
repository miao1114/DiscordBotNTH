"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Pencil,
  Send,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { FormationDivisionConfig } from "@shared/divisionConfig";
import { FormationValidationIssue } from "@shared/validation";
import FormationExportCanvas, { getExportCanvasWidth } from "./FormationExportCanvas";
import { EventDetailDto, PlacedSlotState, PoolPlayerView } from "./types";

interface ExportPreviewModalProps {
  isOpen: boolean;
  event: EventDetailDto;
  guildName: string;
  layout: FormationDivisionConfig[];
  slots: PlacedSlotState[];
  reserveList: PoolPlayerView[];
  totalRegistered: number;
  isDemoMode?: boolean;
  onRenameLayout: (nextLayout: FormationDivisionConfig[]) => void;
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
  onTestSendDemoToDiscord?: (
    channelId: string,
    pngDataUrl: string
  ) => Promise<{
    sent: boolean;
    messageUrl?: string;
    error?: string;
  }>;
  onClose: () => void;
}

export default function ExportPreviewModal({
  isOpen,
  event,
  guildName,
  layout,
  slots,
  reserveList,
  totalRegistered,
  isDemoMode = false,
  onRenameLayout,
  issues,
  globalNotes,
  onChangeGlobalNotes,
  showReserveColumn,
  onToggleReserveColumn,
  onGeneratePngDataUrl,
  onPublishToDiscord,
  onTestSendDemoToDiscord,
  onClose,
}: ExportPreviewModalProps) {
  const [downloading, setDownloading] = useState<boolean>(false);
  const [publishing, setPublishing] = useState<boolean>(false);
  const [fullZoom, setFullZoom] = useState<boolean>(false);
  const [renameOpen, setRenameOpen] = useState<boolean>(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [testChannelId, setTestChannelId] = useState<string>("1584782795337637929");
  const [testSending, setTestSending] = useState<boolean>(false);
  const [testSendResult, setTestSendResult] = useState<{
    sent: boolean;
    messageUrl?: string;
    error?: string;
  } | null>(null);
  const [publishResult, setPublishResult] = useState<{
    saved: boolean;
    discordSent: boolean;
    messageUrl?: string;
    warning?: string;
    error?: string;
  } | null>(null);

  const previewFitRef = useRef<HTMLDivElement | null>(null);
  const liveCanvasRef = useRef<HTMLDivElement | null>(null);
  const [fitWidth, setFitWidth] = useState<number>(880);
  const [canvasHeight, setCanvasHeight] = useState<number>(0);

  useEffect(() => {
    if (isOpen) {
      setPublishResult(null);
      setExportError(null);
      setTestSendResult(null);
    }
  }, [isOpen]);

  useLayoutEffect(() => {
    if (!isOpen) return;

    const updateSizes = () => {
      if (previewFitRef.current) {
        setFitWidth(previewFitRef.current.clientWidth);
      }
      if (liveCanvasRef.current) {
        setCanvasHeight(liveCanvasRef.current.offsetHeight);
      }
    };

    updateSizes();

    const observer = new ResizeObserver(updateSizes);
    if (previewFitRef.current) observer.observe(previewFitRef.current);
    if (liveCanvasRef.current) observer.observe(liveCanvasRef.current);
    window.addEventListener("resize", updateSizes);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateSizes);
    };
  }, [isOpen, layout, slots, reserveList, globalNotes, showReserveColumn, fullZoom]);

  if (!isOpen) return null;

  const errorCount = issues.filter((i) => i.level === "error").length;
  const warningCount = issues.filter((i) => i.level === "warning").length;

  const canvasWidth = getExportCanvasWidth(layout);
  const availableWidth = Math.max(240, (fitWidth > 0 ? fitWidth : 880) - 2);
  const scale = fullZoom ? 1 : Math.min(1, availableWidth / canvasWidth);
  const scaledWidth = Math.floor(canvasWidth * scale);
  const scaledHeight = canvasHeight > 0 ? Math.ceil(canvasHeight * scale) : undefined;

  async function handleDownloadPng() {
    if (downloading) return;
    setDownloading(true);
    setExportError(null);
    try {
      const dataUrl = await onGeneratePngDataUrl();
      const link = document.createElement("a");
      link.download =
        event.event_type === "SCRIM" ? "doi-hinh-scrim.png" : "doi-hinh-bang-chien.png";
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Không thể xuất ảnh PNG. Vui lòng thử lại."
      );
    } finally {
      setDownloading(false);
    }
  }

  async function handlePublish() {
    if (publishing) return;
    setPublishing(true);
    setPublishResult(null);
    setExportError(null);
    try {
      const pngDataUrl = isDemoMode ? "" : await onGeneratePngDataUrl();
      const res = await onPublishToDiscord(pngDataUrl);
      setPublishResult(res);
    } catch (err) {
      setPublishResult({
        saved: false,
        discordSent: false,
        error:
          err instanceof Error
            ? err.message
            : "Không thể render ảnh PNG để gửi về Discord.",
      });
    } finally {
      setPublishing(false);
    }
  }

  async function handleTestSendDemo() {
    if (!onTestSendDemoToDiscord || testSending) return;
    const trimmedChannel = testChannelId.trim();
    if (!trimmedChannel) {
      setTestSendResult({ sent: false, error: "Vui lòng nhập Channel ID Discord." });
      return;
    }
    setTestSending(true);
    setTestSendResult(null);
    setExportError(null);
    try {
      const pngDataUrl = await onGeneratePngDataUrl();
      const res = await onTestSendDemoToDiscord(trimmedChannel, pngDataUrl);
      setTestSendResult(res);
    } catch (err) {
      setTestSendResult({
        sent: false,
        error:
          err instanceof Error
            ? err.message
            : "Không thể render ảnh PNG để gửi test.",
      });
    } finally {
      setTestSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-gray-800 bg-[#121622] shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-gray-800 px-4 py-3 sm:px-6">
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
            aria-label="Đóng xem trước"
            className="shrink-0 rounded-lg p-1.5 text-gray-400 hover:bg-gray-800 hover:text-white"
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

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRenameOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs ${
                    renameOpen
                      ? "border-indigo-500 bg-indigo-500/20 text-indigo-200"
                      : "border-gray-700 bg-gray-900 text-gray-200 hover:bg-gray-800"
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Sửa tên đoàn / team trước khi in
                </button>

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
          </div>

          {renameOpen && (
            <div className="space-y-2 rounded-xl border border-indigo-500/30 bg-gray-900/70 p-3">
              <div className="text-xs font-semibold text-indigo-200">
                Đổi nhanh tên Đoàn / Team (cập nhật trực tiếp, không mất người đã xếp):
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {layout
                  .filter((d) => d.teams.length > 0)
                  .map((div) => (
                    <div
                      key={`${div.divisionIndex}-${div.divisionKey}`}
                      className="space-y-1.5 rounded-lg border border-gray-800 bg-gray-950/70 p-2"
                    >
                      <input
                        type="text"
                        value={div.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          onRenameLayout(
                            layout.map((d) =>
                              d.divisionIndex === div.divisionIndex
                                ? { ...d, name: val }
                                : d
                            )
                          );
                        }}
                        className="w-full rounded border border-gray-700 bg-gray-900 px-2 py-1 text-xs font-semibold text-white outline-none focus:border-indigo-500"
                      />
                      <div className="grid grid-cols-2 gap-1">
                        {div.teams.map((tm) => (
                          <input
                            key={tm.teamIndex}
                            type="text"
                            value={tm.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              onRenameLayout(
                                layout.map((d) =>
                                  d.divisionIndex === div.divisionIndex
                                    ? {
                                        ...d,
                                        teams: d.teams.map((t) =>
                                          t.teamIndex === tm.teamIndex
                                            ? { ...t, name: val }
                                            : t
                                        ),
                                      }
                                    : d
                                )
                              );
                            }}
                            className="rounded border border-gray-800 bg-gray-900 px-2 py-1 text-[11px] text-gray-200 outline-none focus:border-indigo-500"
                          />
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Khung Preview trực tiếp */}
          <div
            className={`min-h-[300px] rounded-xl border border-gray-800 bg-[#090b12] p-3 ${
              fullZoom ? "overflow-auto" : "overflow-y-auto overflow-x-hidden"
            }`}
          >
            <div ref={previewFitRef} className="w-full">
              <div
                style={{
                  width: scaledWidth,
                  height: scaledHeight,
                  margin: fullZoom ? "0" : "0 auto",
                  position: "relative",
                  overflow: "hidden",
                  borderRadius: 8,
                }}
              >
                <div
                  style={{
                    width: canvasWidth,
                    transform: `scale(${scale})`,
                    transformOrigin: "top left",
                  }}
                >
                  <FormationExportCanvas
                    ref={liveCanvasRef}
                    event={event}
                    guildName={guildName}
                    layout={layout}
                    slots={slots}
                    reserveList={reserveList}
                    totalRegistered={totalRegistered}
                    globalNotes={globalNotes}
                    showReserveColumn={showReserveColumn}
                  />
                </div>
              </div>
            </div>
          </div>

          {exportError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs font-medium text-rose-200">
              {exportError}
            </div>
          )}

          {/* Gửi ảnh test từ Demo lên Discord (không lưu DB / không tính lịch sử / không tag role) */}
          {isDemoMode && onTestSendDemoToDiscord && (
            <div className="space-y-2.5 rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-cyan-200">
                  Test gửi ảnh thật lên kênh Discord (không lưu DB / không tính lịch sử ghép trận / không tag role)
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={testChannelId}
                  onChange={(e) => setTestChannelId(e.target.value)}
                  placeholder="Nhập Channel ID Discord..."
                  className="min-w-[220px] flex-1 rounded-lg border border-cyan-500/30 bg-gray-950 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                />
                <button
                  type="button"
                  onClick={() => void handleTestSendDemo()}
                  disabled={testSending || downloading || publishing}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
                >
                  {testSending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  {testSending ? "Đang gửi test..." : "Gửi ảnh test lên Discord"}
                </button>
              </div>
              {testSendResult && (
                <div
                  className={`rounded-lg border p-2.5 ${
                    testSendResult.sent
                      ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                      : "border-rose-500/40 bg-rose-950/30 text-rose-200"
                  }`}
                >
                  {testSendResult.sent ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        Đã gửi ảnh test lên Discord (không lưu lịch sử)!
                      </span>
                      {testSendResult.messageUrl && (
                        <a
                          href={testSendResult.messageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-600/30 px-2 py-1 text-emerald-100 hover:bg-emerald-600/50"
                        >
                          Mở tin nhắn Discord <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  ) : (
                    <span className="font-medium">
                      {testSendResult.error || "Gửi ảnh test thất bại."}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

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

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-gray-800 bg-[#10131d] px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => void handleDownloadPng()}
            disabled={downloading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 bg-gray-900 px-4 py-2 text-xs font-semibold text-gray-200 hover:bg-gray-800 disabled:opacity-50"
          >
            {downloading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {downloading ? "Đang xuất PNG..." : "Tải ảnh PNG"}
          </button>

          <button
            type="button"
            onClick={() => void handlePublish()}
            disabled={publishing || downloading}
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
