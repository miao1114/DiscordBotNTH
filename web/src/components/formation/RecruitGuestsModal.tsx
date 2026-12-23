"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Check, Copy, ExternalLink, Loader2, Megaphone, X } from "lucide-react";
import { GUEST_SLOT_ORDER, GuestSlotKey, SECTS } from "@shared/constants";
import { ScrimShortageResult } from "@shared/scrimRecruitment";
import { ActiveRecruitmentDto } from "./types";

interface RecruitGuestsModalProps {
  isOpen: boolean;
  eventId: string;
  hasGuestChannel: boolean;
  shortage: ScrimShortageResult;
  activeRecruitment: ActiveRecruitmentDto | null;
  isDemoMode?: boolean;
  onClose: () => void;
  onRecruitmentUpdated: (rec: ActiveRecruitmentDto) => void;
}

function getSlotTitle(key: GuestSlotKey): string {
  return key === "ANY_DPS" ? "DPS tự do (bất kỳ)" : SECTS[key].name;
}

export default function RecruitGuestsModal({
  isOpen,
  eventId,
  hasGuestChannel,
  shortage,
  activeRecruitment,
  isDemoMode = false,
  onClose,
  onRecruitmentUpdated,
}: RecruitGuestsModalProps) {
  const [counts, setCounts] = useState<Record<GuestSlotKey, number>>({
    TO_VAN: 0,
    THIET_Y: 0,
    CUU_LINH: 0,
    THAN_TUONG: 0,
    HUYET_HA: 0,
    TOAI_MONG: 0,
    LONG_NGAM: 0,
    HUYEN_CO: 0,
    ANY_DPS: 0,
  });
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [copiedCmd, setCopiedCmd] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successUrl, setSuccessUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSuccessUrl(null);
    setCopiedCmd(false);

    const initial: Record<GuestSlotKey, number> = { ...shortage.missingBySect };
    if (activeRecruitment) {
      for (const s of activeRecruitment.slots) {
        initial[s.slot_key] = Math.max(initial[s.slot_key] ?? 0, s.max_slots);
      }
    }
    setCounts(initial);
  }, [isOpen, shortage.missingBySect, activeRecruitment]);

  const filledByKey = useMemo(() => {
    const map = new Map<GuestSlotKey, number>();
    for (const s of activeRecruitment?.slots ?? []) {
      map.set(s.slot_key, s.filled_slots);
    }
    return map;
  }, [activeRecruitment]);

  const totalRecruitSlots = useMemo(
    () => GUEST_SLOT_ORDER.reduce((sum, k) => sum + (counts[k] ?? 0), 0),
    [counts]
  );

  // Số slot chưa có người nhận (tránh đếm trùng người đã claim vào tổng dự kiến)
  const additionalOpenSlots = useMemo(
    () =>
      GUEST_SLOT_ORDER.reduce((sum, k) => {
        const filled = filledByKey.get(k) ?? 0;
        return sum + Math.max(0, (counts[k] ?? 0) - filled);
      }, 0),
    [counts, filledByKey]
  );

  const projectedPlayers = shortage.currentPlayers + additionalOpenSlots;

  if (!isOpen) return null;

  async function handleCopyCommand() {
    const cliParts = GUEST_SLOT_ORDER.filter((k) => (counts[k] ?? 0) > 0).map((k) => {
      const optName = k.toLowerCase();
      return `${optName}:${counts[k]}`;
    });
    const cmd = `/tuyen-scrim ${cliParts.join(" ")}`;
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2000);
    } catch {
      // ignore
    }
  }

  async function handleSubmit() {
    if (totalRecruitSlots < 1) {
      setErrorMsg("Cần tuyển ít nhất 1 slot.");
      return;
    }

    if (isDemoMode) {
      const mockRec: ActiveRecruitmentDto = {
        id: activeRecruitment?.id ?? `demo-rec-${Date.now()}`,
        channel_id: "demo-guest-channel",
        message_id: "130000000000000999",
        status: "OPEN",
        slots: GUEST_SLOT_ORDER.filter((k) => counts[k] > 0).map((k) => ({
          slot_key: k,
          max_slots: counts[k],
          filled_slots: filledByKey.get(k) ?? 0,
        })),
        total_filled: activeRecruitment?.total_filled ?? 0,
        total_max: totalRecruitSlots,
        message_url: null,
      };
      onRecruitmentUpdated(mockRec);
      setSuccessUrl("demo");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setSuccessUrl(null);

    try {
      const res = await fetch(
        `/api/events/${encodeURIComponent(eventId)}/recruit-guests`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slots: counts }),
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        recruitment?: ActiveRecruitmentDto;
      };
      if (!res.ok || !json.recruitment) {
        setErrorMsg(json.error ?? "Không thể đăng bảng Tuyển Scrim.");
        return;
      }

      onRecruitmentUpdated(json.recruitment);
      setSuccessUrl(json.recruitment.message_url ?? "sent");
    } catch {
      setErrorMsg("Lỗi kết nối khi đăng bảng Tuyển Scrim.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-gray-800 bg-[#131722] shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-800 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-cyan-400" />
            <div>
              <h2 className="text-base font-bold text-white">
                {activeRecruitment
                  ? "Cập nhật bảng Tuyển Scrim (Discord)"
                  : "Mở bảng Tuyển Scrim (Discord)"}
              </h2>
              <p className="text-xs text-gray-400">
                Người ngoài bấm nhận slot trên Discord sẽ tự trừ slot real-time & vào thẳng danh sách xếp team.
              </p>
            </div>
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
          {!hasGuestChannel && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
              ⚠️ Server chưa cài kênh Tuyển Scrim (`kenh_tuyen_scrim`). Bạn hãy chạy{" "}
              <code className="rounded bg-black/40 px-1 py-0.5">/setup-bang kenh_tuyen_scrim:...</code>{" "}
              trên Discord, hoặc dùng nút <strong>Copy lệnh /tuyen-scrim</strong> bên dưới.
            </div>
          )}

          {/* Tổng quan quân số dự kiến */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl border border-gray-800 bg-gray-900/60 p-3 text-xs">
              <div className="text-gray-400">Hiện có</div>
              <div className="mt-0.5 text-base font-bold text-white">
                {shortage.currentPlayers} / 60
              </div>
            </div>
            <div className="rounded-xl border border-gray-800 bg-gray-900/60 p-3 text-xs">
              <div className="text-gray-400">Tổng slot đang tuyển</div>
              <div className="mt-0.5 text-base font-bold text-cyan-300">
                {totalRecruitSlots} slot
              </div>
            </div>
            <div className="col-span-2 rounded-xl border border-gray-800 bg-gray-900/60 p-3 text-xs sm:col-span-1">
              <div className="text-gray-400">Dự kiến sau tuyển</div>
              <div
                className={`mt-0.5 text-base font-bold ${
                  projectedPlayers >= 60 ? "text-emerald-300" : "text-amber-300"
                }`}
              >
                {projectedPlayers} / 60
              </div>
            </div>
          </div>

          {/* Bảng chỉnh số lượng từng phái */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {GUEST_SLOT_ORDER.map((key) => {
              const filled = filledByKey.get(key) ?? 0;
              const sectMeta = key === "ANY_DPS" ? null : SECTS[key];
              return (
                <div
                  key={key}
                  className="flex items-center justify-between rounded-xl border border-gray-800 bg-gray-900/50 px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    {sectMeta ? (
                      <img
                        src={`/icons/${sectMeta.iconFile}`}
                        alt={sectMeta.shortName}
                        className="h-5 w-5 object-contain"
                      />
                    ) : (
                      <span className="flex h-5 w-5 items-center justify-center text-sm">⚔️</span>
                    )}
                    <div>
                      <div className="text-xs font-semibold text-white">
                        {getSlotTitle(key)}
                      </div>
                      {filled > 0 && (
                        <div className="text-[10px] text-cyan-300">
                          Đã có {filled} người nhận
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setCounts((prev) => ({
                          ...prev,
                          [key]: Math.max(filled, (prev[key] ?? 0) - 1),
                        }))
                      }
                      disabled={(counts[key] ?? 0) <= filled}
                      className="h-7 w-7 rounded border border-gray-700 bg-gray-950 text-xs font-bold text-gray-200 hover:bg-gray-800 disabled:opacity-30"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min={filled}
                      max={30}
                      value={counts[key] ?? 0}
                      onChange={(e) => {
                        const val = Math.max(
                          filled,
                          Math.min(30, Math.floor(Number(e.target.value) || 0))
                        );
                        setCounts((prev) => ({ ...prev, [key]: val }));
                      }}
                      className="w-12 rounded border border-gray-700 bg-gray-950 py-1 text-center text-xs font-bold text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCounts((prev) => ({
                          ...prev,
                          [key]: Math.min(30, (prev[key] ?? 0) + 1),
                        }))
                      }
                      className="h-7 w-7 rounded border border-gray-700 bg-gray-950 text-xs font-bold text-gray-200 hover:bg-gray-800"
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {successUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs text-emerald-200">
              <span className="font-semibold">
                {successUrl === "demo"
                  ? "✅ (Demo) Đã mô phỏng đăng bảng Tuyển Scrim!"
                  : "✅ Đã đăng / cập nhật bảng Tuyển Scrim lên Discord thành công!"}
              </span>
              {successUrl.startsWith("https://") && (
                <a
                  href={successUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded bg-emerald-600/30 px-2.5 py-1 text-emerald-100 hover:bg-emerald-600/50"
                >
                  Mở tin nhắn <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-800 bg-[#10131d] px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => void handleCopyCommand()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-xs font-medium text-gray-200 hover:bg-gray-800"
          >
            {copiedCmd ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                Đã copy lệnh
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy lệnh /tuyen-scrim
              </>
            )}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-gray-700 px-4 py-2 text-xs font-medium text-gray-300 hover:bg-gray-800"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={submitting || !hasGuestChannel}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Megaphone className="h-4 w-4" />
              )}
              {activeRecruitment ? "Cập nhật bảng Tuyển Scrim" : "Đăng bảng Tuyển Scrim"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
