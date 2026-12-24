"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  RefreshCw,
  Search,
  UserX,
  X,
} from "lucide-react";
import { SECTS, SectCode } from "@shared/constants";

export interface UnregisteredMemberItem {
  discordId: string;
  username: string;
  globalName: string | null;
  nick: string | null;
  displayName: string;
  avatarUrl: string | null;
  ingameName: string | null;
  sectCode: SectCode | null;
  hasProfile: boolean;
  wasDeclined: boolean;
}

interface UnregisteredMembersModalProps {
  isOpen: boolean;
  eventTitle: string;
  members: UnregisteredMemberItem[];
  loading: boolean;
  warning: string | null;
  error: string | null;
  onRefresh: () => void;
  onClose: () => void;
  onCopied?: (message: string) => void;
}

function formatDiscordLine(m: UnregisteredMemberItem): {
  display: string;
  username: string;
  showBoth: boolean;
} {
  const display = (m.nick ?? m.globalName ?? m.displayName ?? "").trim();
  const username = (m.username ?? "").trim();
  const showBoth =
    Boolean(display) &&
    Boolean(username) &&
    display.toLowerCase() !== username.toLowerCase();
  return { display, username, showBoth };
}

function buildCopyText(
  eventTitle: string,
  members: readonly UnregisteredMemberItem[]
): string {
  const lines = [
    `Danh sách chưa báo danh (${members.length}) — ${eventTitle}:`,
    ...members.map((m) => {
      const { display, username, showBoth } = formatDiscordLine(m);
      const discordLabel = showBoth
        ? `${display} (@${username})`
        : username
          ? `@${username}`
          : display || m.discordId;

      if (m.hasProfile && m.ingameName && m.sectCode) {
        return `- ${m.ingameName} - ${SECTS[m.sectCode].name} (${discordLabel})`;
      }
      return `- ${discordLabel}`;
    }),
  ];
  return lines.join("\n");
}

export default function UnregisteredMembersModal({
  isOpen,
  eventTitle,
  members,
  loading,
  warning,
  error,
  onRefresh,
  onClose,
  onCopied,
}: UnregisteredMembersModalProps) {
  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSearch("");
    setCopied(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => {
      const sectName = m.sectCode ? SECTS[m.sectCode].name.toLowerCase() : "";
      return (
        (m.ingameName ?? "").toLowerCase().includes(q) ||
        sectName.includes(q) ||
        m.displayName.toLowerCase().includes(q) ||
        (m.nick ?? "").toLowerCase().includes(q) ||
        (m.globalName ?? "").toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q)
      );
    });
  }, [members, search]);

  if (!isOpen) return null;

  async function handleCopy() {
    if (filtered.length === 0) return;
    const text = buildCopyText(eventTitle, filtered);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onCopied?.(`Đã copy ${filtered.length} người chưa báo danh`);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onCopied?.("Không thể truy cập clipboard. Vui lòng thử lại.");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-modal-in flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#121622] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-gray-800 px-4 py-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-bold text-white sm:text-base">
              <UserX className="h-4 w-4 text-amber-400" />
              <span>Chưa báo danh (Bang Chúng)</span>
              <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-amber-200">
                {members.length}
              </span>
            </h2>
            <p className="mt-0.5 text-[11px] text-gray-400">
              Những thành viên có role Bang Chúng nhưng chưa bấm Tham gia hay Vắng mặt.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              title="Làm mới danh sách"
              className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-800 hover:text-white disabled:opacity-40"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col gap-3 overflow-hidden p-4">
          {warning && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>{warning}</span>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Search + Copy */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-gray-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên In-game hoặc tên Discord..."
                className="w-full rounded-lg border border-gray-800 bg-gray-950 py-2 pl-8 pr-3 text-xs text-white outline-none focus:border-indigo-500"
              />
            </div>

            <button
              type="button"
              disabled={loading || filtered.length === 0}
              onClick={() => void handleCopy()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-3 py-2 text-xs font-semibold text-indigo-100 transition-colors hover:bg-indigo-500/30 disabled:opacity-40"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-300" />
                  <span>Đã copy!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy danh sách</span>
                </>
              )}
            </button>
          </div>

          {/* Danh sách thẻ giống style PoolPlayerCard */}
          <div className="flex-1 space-y-1.5 overflow-y-auto pr-0.5">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-gray-400">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                Đang tải danh sách thành viên Bang Chúng...
              </div>
            ) : members.length === 0 && !error ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/20 py-10 text-center">
                <CheckCircle2 className="h-7 w-7 text-emerald-400" />
                <div className="text-sm font-semibold text-emerald-200">
                  Tất cả thành viên Bang Chúng đều đã báo danh!
                </div>
              </div>
            ) : filtered.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-800 py-8 text-center text-xs text-gray-500">
                Không tìm thấy thành viên nào khớp từ khóa.
              </div>
            ) : (
              filtered.map((m) => {
                const { display, username, showBoth } = formatDiscordLine(m);
                const hasFullProfile = Boolean(m.hasProfile && m.ingameName && m.sectCode);
                const sect = hasFullProfile && m.sectCode ? SECTS[m.sectCode] : null;

                return (
                  <div
                    key={m.discordId}
                    style={{
                      borderLeftColor: sect ? sect.colorHex : "#475569",
                      borderLeftWidth: 3,
                    }}
                    className="flex min-h-[48px] items-center gap-2.5 rounded-lg border border-white/[0.07] bg-[#0e121c] px-2.5 py-2 text-xs"
                  >
                    {sect ? (
                      <>
                        <img
                          src={`/icons/${sect.iconFile}`}
                          alt={sect.name}
                          className="h-6 w-6 shrink-0 object-contain"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-slate-100">
                            {m.ingameName}{" "}
                            <span className="font-medium text-slate-400">
                              - {sect.name}
                            </span>
                          </div>
                          <div className="truncate text-[11px] text-slate-400">
                            {showBoth ? (
                              <>
                                <span className="text-slate-300">{display}</span>{" "}
                                <span>@{username}</span>
                              </>
                            ) : username ? (
                              <span>@{username}</span>
                            ) : (
                              <span className="text-slate-300">{display}</span>
                            )}
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-slate-100">
                          {display || (username ? `@${username}` : m.discordId)}
                        </div>
                        {showBoth && (
                          <div className="truncate text-[11px] text-slate-400">
                            @{username}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
