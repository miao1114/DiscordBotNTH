"use client";

import React, { useEffect, useState } from "react";
import { MatchOutcome, MatchResultDto, MAX_SCREENSHOT_BYTES } from "@/lib/matchResult";

/** Resize cạnh dài tối đa 1920px rồi xuất WebP (JPEG nếu trình duyệt không hỗ trợ). */
async function compressImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const toBlob = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.82));
  let blob = await toBlob("image/webp");
  if (blob?.type !== "image/webp") blob = await toBlob("image/jpeg");
  if (!blob || blob.size > MAX_SCREENSHOT_BYTES) throw new Error("Ảnh sau khi nén vẫn vượt 2 MB.");
  return blob;
}

export default function MatchResultModal({
  eventId,
  title,
  current,
  onClose,
  onSaved,
}: {
  eventId: string;
  title: string;
  current: MatchResultDto | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [result, setResult] = useState<MatchOutcome | null>(current?.result ?? null);
  const [opponent, setOpponent] = useState(current?.opponentName ?? "");
  const [notes, setNotes] = useState(current?.notes ?? "");
  const [image, setImage] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(current?.screenshotUrl ?? null);
  const [removeImage, setRemoveImage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!image) return;
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      setImage(await compressImage(file));
      setRemoveImage(false);
    } catch (err) {
      setError(err instanceof Error && err.message.includes("2 MB") ? err.message : "Không đọc được ảnh.");
    }
  }

  async function send(method: "PUT" | "DELETE") {
    if (method === "DELETE" && !window.confirm("Xóa kết quả và ảnh của trận này?")) return;
    setBusy(true);
    setError(null);
    let body: FormData | undefined;
    if (method === "PUT") {
      body = new FormData();
      body.set("result", result!);
      body.set("opponentName", opponent);
      body.set("notes", notes);
      if (image) body.set("image", image, "result");
      if (removeImage) body.set("removeImage", "1");
    }
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(eventId)}/result`, { method, body });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Không lưu được.");
        return;
      }
      onSaved();
    } catch {
      setError("Lỗi kết nối.");
    } finally {
      setBusy(false);
    }
  }

  const input = "w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-100";

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Kết quả trận ${title}`}
        className="max-h-full w-full max-w-md space-y-3 overflow-y-auto rounded-xl border border-gray-800 bg-gray-900 p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-bold text-white">Kết quả: {title}</h2>
        <div className="grid grid-cols-2 gap-2">
          {(["WIN", "LOSS"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={result === value}
              onClick={() => setResult(value)}
              className={`rounded-lg border py-2 text-sm font-bold ${
                result !== value
                  ? "border-gray-700 text-gray-400"
                  : value === "WIN"
                    ? "border-emerald-500 bg-emerald-500/20 text-emerald-200"
                    : "border-rose-500 bg-rose-500/20 text-rose-200"
              }`}
            >
              {value === "WIN" ? "Thắng" : "Thua"}
            </button>
          ))}
        </div>
        <input className={input} aria-label="Tên đối thủ" placeholder="Tên đối thủ (tùy chọn)" maxLength={100} value={opponent} onChange={(e) => setOpponent(e.target.value)} />
        <textarea className={input} aria-label="Ghi chú" placeholder="Ghi chú sau trận (tùy chọn)" rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        <label
          className="block cursor-pointer rounded-lg border border-dashed border-gray-700 p-3 text-center text-xs text-gray-400"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void pick(e.dataTransfer.files[0]);
          }}
        >
          Chọn hoặc kéo thả ảnh kết quả (tùy chọn)
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
        </label>
        {preview && (
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Ảnh kết quả" className="max-h-48 w-full rounded-lg object-contain" />
            <button
              type="button"
              className="mt-1 text-xs text-rose-300 underline"
              onClick={() => {
                setImage(null);
                setPreview(null);
                setRemoveImage(true);
              }}
            >
              Xóa ảnh
            </button>
          </div>
        )}
        {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
        <div className="flex items-center gap-2">
          {current && (
            <button type="button" disabled={busy} onClick={() => void send("DELETE")} className="text-xs text-rose-300 underline">
              Xóa kết quả
            </button>
          )}
          <button type="button" onClick={onClose} className="ml-auto rounded-lg border border-gray-700 px-3 py-2 text-xs text-gray-300">
            Hủy
          </button>
          <button type="button" disabled={busy || !result} onClick={() => void send("PUT")} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
            {busy ? "Đang lưu..." : "Lưu"}
          </button>
        </div>
      </div>
    </div>
  );
}
