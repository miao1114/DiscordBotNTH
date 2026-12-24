"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Loader2,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { SECT_LIST, SECTS, SectCode } from "@shared/constants";
import { EventSignupDto } from "./types";

interface GuildMemberCandidate {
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

export interface ManualAddTargetSlot {
  divisionIndex: number;
  teamIndex: number;
  slotIndex: number;
  teamName?: string;
}

interface ManualAddModalProps {
  isOpen: boolean;
  eventId: string;
  eventType: "BANG_CHIEN" | "SCRIM";
  targetSlot: ManualAddTargetSlot | null;
  existingJoinDiscordIds: ReadonlySet<string>;
  isDemoMode?: boolean;
  onClose: () => void;
  onAdded: (signup: EventSignupDto, targetSlot: ManualAddTargetSlot | null) => void;
}

const DEMO_CANDIDATES: GuildMemberCandidate[] = [
  {
    discordId: "990001",
    username: "minh_anh",
    globalName: "Minh Anh",
    nick: "Minh Anh (TV)",
    displayName: "Minh Anh (TV)",
    avatarUrl: null,
    ingameName: "Minh Anh",
    sectCode: "TO_VAN",
    hasProfile: true,
    wasDeclined: false,
  },
  {
    discordId: "990002",
    username: "hoang_nam",
    globalName: "Hoàng Nam",
    nick: null,
    displayName: "Hoàng Nam",
    avatarUrl: null,
    ingameName: "Hoàng Nam",
    sectCode: "THIET_Y",
    hasProfile: true,
    wasDeclined: true,
  },
  {
    discordId: "990003",
    username: "khanh_linh",
    globalName: "Khánh Linh",
    nick: null,
    displayName: "Khánh Linh",
    avatarUrl: null,
    ingameName: null,
    sectCode: null,
    hasProfile: false,
    wasDeclined: false,
  },
];

export default function ManualAddModal({
  isOpen,
  eventId,
  eventType,
  targetSlot,
  existingJoinDiscordIds,
  isDemoMode = false,
  onClose,
  onAdded,
}: ManualAddModalProps) {
  const [tab, setTab] = useState<"MEMBER" | "MANUAL_TEXT">("MEMBER");

  // Tab 1: MEMBER
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [membersWarning, setMembersWarning] = useState<string | null>(null);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [members, setMembers] = useState<GuildMemberCandidate[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [memberIngameName, setMemberIngameName] = useState("");
  const [memberSectCode, setMemberSectCode] = useState<SectCode>("CUU_LINH");

  // Tab 2: MANUAL_TEXT
  const [manualName, setManualName] = useState("");
  const [manualSect, setManualSect] = useState<SectCode>("CUU_LINH");
  const [manualIsGuest, setManualIsGuest] = useState(eventType === "SCRIM");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTab("MEMBER");
    setSearchQuery("");
    setSelectedMemberId(null);
    setMemberIngameName("");
    setMemberSectCode("CUU_LINH");
    setManualName("");
    setManualSect("CUU_LINH");
    setManualIsGuest(eventType === "SCRIM");
    setSubmitError(null);
    setMembersError(null);
    setMembersWarning(null);

    if (isDemoMode) {
      setMembers(
        DEMO_CANDIDATES.filter((m) => !existingJoinDiscordIds.has(m.discordId))
      );
      setMembersWarning("Chế độ Demo: đang hiển thị danh sách thành viên mẫu.");
      return;
    }

    let cancelled = false;
    setLoadingMembers(true);

    fetch(`/api/events/${encodeURIComponent(eventId)}/guild-members`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const json = (await res.json()) as {
          members?: GuildMemberCandidate[];
          warning?: string | null;
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setMembersError(json.error ?? "Không thể tải danh sách thành viên bang.");
          setMembers([]);
          return;
        }
        setMembers(json.members ?? []);
        setMembersWarning(json.warning ?? null);
      })
      .catch(() => {
        if (!cancelled) {
          setMembersError("Lỗi kết nối khi tải danh sách thành viên bang.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMembers(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, eventId, eventType, isDemoMode, existingJoinDiscordIds]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (existingJoinDiscordIds.has(m.discordId)) return false;
      if (!q) return true;
      return (
        (m.ingameName ?? "").toLowerCase().includes(q) ||
        m.displayName.toLowerCase().includes(q) ||
        (m.nick ?? "").toLowerCase().includes(q) ||
        (m.globalName ?? "").toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q)
      );
    });
  }, [members, searchQuery, existingJoinDiscordIds]);

  const selectedMember = useMemo(
    () => members.find((m) => m.discordId === selectedMemberId) ?? null,
    [members, selectedMemberId]
  );

  if (!isOpen) return null;

  function handleSelectMember(m: GuildMemberCandidate) {
    setSelectedMemberId(m.discordId);
    setMemberIngameName(m.ingameName ?? m.displayName);
    setMemberSectCode(m.sectCode ?? "CUU_LINH");
    setSubmitError(null);
  }

  async function handleSubmitMember() {
    if (!selectedMember) {
      setSubmitError("Vui lòng chọn một thành viên trong danh sách.");
      return;
    }
    const cleanName = memberIngameName.trim();
    if (!cleanName) {
      setSubmitError("Vui lòng nhập Tên In-game.");
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    if (isDemoMode) {
      const mockSignup: EventSignupDto = {
        id: `demo-manual-${Date.now()}`,
        discord_id: selectedMember.discordId,
        discord_username: selectedMember.username,
        discord_display_name: selectedMember.displayName,
        ingame_name: cleanName,
        sect_code: memberSectCode,
        status: "JOIN",
        is_guest: false,
        is_manual_add: true,
        note: "Leader thêm tay",
        signed_at: new Date().toISOString(),
      };
      setSubmitting(false);
      onAdded(mockSignup, targetSlot);
      onClose();
      return;
    }

    try {
      const res = await fetch(
        `/api/events/${encodeURIComponent(eventId)}/manual-signup`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "MEMBER",
            discord_id: selectedMember.discordId,
            ingame_name: cleanName,
            sect_code: memberSectCode,
            is_guest: false,
          }),
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        signup?: EventSignupDto;
        error?: string;
      };
      if (!res.ok || !json.signup) {
        setSubmitError(json.error ?? "Không thể thêm thành viên.");
        return;
      }
      onAdded(
        {
          ...json.signup,
          discord_username: selectedMember.username,
          discord_display_name: selectedMember.displayName,
        },
        targetSlot
      );
      onClose();
    } catch {
      setSubmitError("Lỗi kết nối khi thêm thành viên.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitManualText() {
    const cleanName = manualName.trim();
    if (!cleanName) {
      setSubmitError("Vui lòng nhập Tên In-game.");
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    if (isDemoMode) {
      const mockSignup: EventSignupDto = {
        id: `demo-manual-text-${Date.now()}`,
        discord_id: `manual:${crypto.randomUUID()}`,
        ingame_name: cleanName,
        sect_code: manualSect,
        status: "JOIN",
        is_guest: manualIsGuest,
        is_manual_add: true,
        note: "Leader thêm tay",
        signed_at: new Date().toISOString(),
      };
      setSubmitting(false);
      onAdded(mockSignup, targetSlot);
      onClose();
      return;
    }

    try {
      const res = await fetch(
        `/api/events/${encodeURIComponent(eventId)}/manual-signup`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "MANUAL_TEXT",
            ingame_name: cleanName,
            sect_code: manualSect,
            is_guest: manualIsGuest,
          }),
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        signup?: EventSignupDto;
        error?: string;
      };
      if (!res.ok || !json.signup) {
        setSubmitError(json.error ?? "Không thể thêm người nhập chay.");
        return;
      }
      onAdded(json.signup, targetSlot);
      onClose();
    } catch {
      setSubmitError("Lỗi kết nối khi thêm người nhập chay.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-modal-in flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#121622] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-800 px-4 py-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-white sm:text-base">
              <UserPlus className="h-4 w-4 text-indigo-400" />
              Thêm người thủ công
            </h2>
            <p className="mt-0.5 text-[11px] text-gray-400">
              {targetSlot
                ? `Sẽ xếp thẳng vào ${targetSlot.teamName ?? `Team ${targetSlot.teamIndex}`} • Ô #${targetSlot.slotIndex}`
                : "Người được thêm sẽ xuất hiện ngay trong Pool chưa xếp."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-800 hover:text-white"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 2 Tabs */}
        <div className="grid grid-cols-2 gap-1 border-b border-gray-800 bg-[#0d1018] p-1.5">
          <button
            type="button"
            onClick={() => {
              setTab("MEMBER");
              setSubmitError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
              tab === "MEMBER"
                ? "bg-indigo-600 text-white shadow"
                : "text-gray-400 hover:bg-white/5 hover:text-gray-200"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Thành viên Bang
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("MANUAL_TEXT");
              setSubmitError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
              tab === "MANUAL_TEXT"
                ? "bg-indigo-600 text-white shadow"
                : "text-gray-400 hover:bg-white/5 hover:text-gray-200"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Nhập chay (Khách ngoài)
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {tab === "MEMBER" ? (
            <>
              {membersWarning && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>{membersWarning}</span>
                </div>
              )}

              {membersError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                  {membersError}
                </div>
              )}

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-gray-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm Tên In-game / Nickname / Username Discord..."
                  className="w-full rounded-lg border border-gray-800 bg-gray-950 py-2 pl-8 pr-3 text-xs text-white outline-none focus:border-indigo-500"
                />
              </div>

              <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-gray-800 bg-[#0d1018] p-2">
                {loadingMembers ? (
                  <div className="flex items-center justify-center gap-2 py-6 text-xs text-gray-400">
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                    Đang tải thành viên Bang Chúng...
                  </div>
                ) : filteredMembers.length === 0 ? (
                  <div className="py-6 text-center text-xs text-gray-500">
                    Không tìm thấy thành viên nào phù hợp chưa báo danh.
                  </div>
                ) : (
                  filteredMembers.map((m) => {
                    const active = selectedMemberId === m.discordId;
                    const sect = m.sectCode ? SECTS[m.sectCode] : null;
                    return (
                      <button
                        key={m.discordId}
                        type="button"
                        onClick={() => handleSelectMember(m)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                          active
                            ? "border-indigo-400 bg-indigo-500/20 text-white"
                            : "border-white/[0.06] bg-[#141926] text-gray-200 hover:border-gray-600 hover:bg-[#1a2030]"
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          {sect ? (
                            <img
                              src={`/icons/${sect.iconFile}`}
                              alt={sect.name}
                              className="h-5 w-5 shrink-0 object-contain"
                            />
                          ) : (
                            <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gray-800 text-[10px] font-bold text-gray-400">
                              ?
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-semibold">
                              {m.ingameName ?? m.displayName}
                            </div>
                            <div className="truncate text-[10px] text-gray-400">
                              @{m.username}
                              {m.displayName !== m.ingameName && ` • ${m.displayName}`}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {m.wasDeclined && (
                            <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
                              Đã báo vắng
                            </span>
                          )}
                          {!m.hasProfile && (
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                              Chưa /hoso
                            </span>
                          )}
                          {active && <Check className="h-3.5 w-3.5 text-indigo-300" />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {selectedMember && (
                <div className="space-y-2.5 rounded-xl border border-indigo-500/30 bg-indigo-950/15 p-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-gray-300">
                      Tên In-game (trận này)
                    </label>
                    <input
                      type="text"
                      value={memberIngameName}
                      onChange={(e) => setMemberIngameName(e.target.value)}
                      maxLength={60}
                      className="w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-1.5 text-xs text-white outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-gray-300">
                      Môn phái trận này (có thể đổi tạm nếu mượn acc)
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {SECT_LIST.map((sect) => {
                        const active = memberSectCode === sect.code;
                        return (
                          <button
                            key={sect.code}
                            type="button"
                            onClick={() => setMemberSectCode(sect.code)}
                            className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] transition-colors ${
                              active
                                ? "border-indigo-400 bg-indigo-500/25 font-semibold text-white"
                                : "border-gray-800 bg-gray-950 text-gray-400 hover:border-gray-600 hover:text-gray-200"
                            }`}
                          >
                            <img
                              src={`/icons/${sect.iconFile}`}
                              alt={sect.shortName}
                              className="h-4 w-4 shrink-0 object-contain"
                            />
                            <span className="truncate">{sect.shortName}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-300">
                  Tên In-game
                </label>
                <input
                  type="text"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  maxLength={60}
                  placeholder="VD: Khách Ngoại Bang..."
                  className="w-full rounded-lg border border-gray-800 bg-gray-950 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-gray-300">
                  Chọn Môn phái
                </label>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {SECT_LIST.map((sect) => {
                    const active = manualSect === sect.code;
                    return (
                      <button
                        key={sect.code}
                        type="button"
                        onClick={() => setManualSect(sect.code)}
                        className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                          active
                            ? "border-indigo-400 bg-indigo-500/25 font-semibold text-white ring-1 ring-indigo-500/40"
                            : "border-gray-800 bg-gray-950 text-gray-300 hover:border-gray-600"
                        }`}
                      >
                        <img
                          src={`/icons/${sect.iconFile}`}
                          alt={sect.name}
                          className="h-5 w-5 shrink-0 object-contain"
                        />
                        <span className="truncate">{sect.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-gray-800 bg-[#0d1018] px-3 py-2.5 text-xs text-gray-200">
                <input
                  type="checkbox"
                  checked={manualIsGuest}
                  onChange={(e) => setManualIsGuest(e.target.checked)}
                  className="rounded border-gray-700 bg-gray-950 text-cyan-500"
                />
                <span>
                  Gắn nhãn <strong className="text-cyan-300">[Scrim]</strong> (khách ngoài)
                </span>
              </label>
            </div>
          )}

          {submitError && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
              {submitError}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="space-y-2 border-t border-gray-800 bg-[#0d1018] px-4 py-3">
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-gray-700 px-3.5 py-2 text-xs font-medium text-gray-300 hover:bg-gray-800 hover:text-white"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={submitting || (tab === "MEMBER" && !selectedMember)}
              onClick={() =>
                void (tab === "MEMBER" ? handleSubmitMember() : handleSubmitManualText())
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <UserPlus className="h-3.5 w-3.5" />
              )}
              {targetSlot ? "Thêm & Xếp vào ô" : "Xác nhận thêm"}
            </button>
          </div>

          <p className="text-center text-[11px] text-amber-300/90">
            {tab === "MEMBER"
              ? "Thành viên Bang Chúng được thêm tay sẽ bị phạt điểm: +150 pts (Bang Chiến) / +50 pts (Scrim)"
              : "Người nhập chay sẽ KHÔNG được cộng điểm Rank Bang Hội và không lưu lịch sử"}
          </p>
        </div>
      </div>
    </div>
  );
}
