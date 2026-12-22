"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, Check, Plus, Trash2, Users, X } from "lucide-react";
import { SECTS, SectCode } from "@shared/constants";
import { isDpsSectCode } from "@shared/divisionConfig";
import ConfirmModal from "@/components/ConfirmModal";
import { MemberProfileDto, StaticGroupDto } from "./types";

interface StaticGroupsModalProps {
  isOpen: boolean;
  guildId: string;
  profiles: MemberProfileDto[];
  staticGroups: StaticGroupDto[];
  isDemoMode?: boolean;
  onClose: () => void;
  onGroupsChanged: (groups: StaticGroupDto[]) => void;
}

export default function StaticGroupsModal({
  isOpen,
  guildId,
  profiles,
  staticGroups,
  isDemoMode = false,
  onClose,
  onGroupsChanged,
}: StaticGroupsModalProps) {
  const [groupName, setGroupName] = useState<string>("");
  const [preferredRole, setPreferredRole] = useState<string>("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState<string>("");
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingDeleteGroup, setPendingDeleteGroup] = useState<StaticGroupDto | null>(null);

  const profileById = useMemo(() => {
    const map = new Map<string, MemberProfileDto>();
    for (const p of profiles) {
      map.set(p.discord_id, p);
    }
    return map;
  }, [profiles]);

  const duplicateDpsWarnings = useMemo(() => {
    const bySect = new Map<SectCode, string[]>();
    for (const id of selectedIds) {
      const p = profileById.get(id);
      if (!p || !isDpsSectCode(p.sect_code)) continue;
      const arr = bySect.get(p.sect_code) ?? [];
      arr.push(p.ingame_name);
      bySect.set(p.sect_code, arr);
    }
    const list: string[] = [];
    for (const [sect, names] of bySect.entries()) {
      if (names.length >= 2) {
        list.push(
          `Trùng ${names.length} ${SECTS[sect].name} (${names.join(", ")}) — Auto-Solver sẽ tự tách cứng sang team khác.`
        );
      }
    }
    return list;
  }, [selectedIds, profileById]);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles
      .filter((p) => !q || p.ingame_name.toLowerCase().includes(q))
      .slice(0, 80);
  }, [profiles, search]);

  if (!isOpen) return null;

  function toggleMember(discordId: string) {
    setSelectedIds((prev) => {
      if (prev.includes(discordId)) {
        return prev.filter((id) => id !== discordId);
      }
      if (prev.length >= 6) return prev;
      return [...prev, discordId];
    });
  }

  async function handleCreateGroup() {
    const cleanName = groupName.trim();
    if (!cleanName) {
      setErrorMsg("Vui lòng nhập tên nhóm cố định.");
      return;
    }
    if (selectedIds.length < 2 || selectedIds.length > 6) {
      setErrorMsg("Nhóm cố định phải chọn từ 2 đến 6 thành viên.");
      return;
    }

    if (isDemoMode) {
      const newGroup: StaticGroupDto = {
        id: `demo-sg-${Date.now()}`,
        guild_id: guildId,
        group_name: cleanName,
        preferred_role: preferredRole || null,
        is_active: true,
        member_discord_ids: selectedIds,
      };
      onGroupsChanged([newGroup, ...staticGroups]);
      setGroupName("");
      setPreferredRole("");
      setSelectedIds([]);
      setErrorMsg(null);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/static-groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guildId,
          groupName: cleanName,
          preferredRole: preferredRole || null,
          memberDiscordIds: selectedIds,
        }),
      });
      const json = (await res.json()) as {
        staticGroup?: StaticGroupDto;
        error?: string;
      };
      if (!res.ok || !json.staticGroup) {
        setErrorMsg(json.error ?? "Không thể tạo nhóm cố định.");
        return;
      }
      onGroupsChanged([json.staticGroup, ...staticGroups]);
      setGroupName("");
      setPreferredRole("");
      setSelectedIds([]);
    } catch {
      setErrorMsg("Lỗi kết nối khi tạo nhóm cố định.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteGroup(groupId: string) {
    if (isDemoMode) {
      onGroupsChanged(staticGroups.filter((g) => g.id !== groupId));
      return;
    }
    const res = await fetch(`/api/static-groups/${encodeURIComponent(groupId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      onGroupsChanged(staticGroups.filter((g) => g.id !== groupId));
    }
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
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-indigo-400" />
            <div>
              <h2 className="text-base font-bold text-white">Quản lý Nhóm cố định (Static Groups)</h2>
              <p className="text-xs text-gray-400">
                Chọn 2–6 thành viên hay đi chung. Auto-Solver sẽ ưu tiên giữ chung team nếu khác phái DPS.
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

        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {/* Form tạo nhóm mới */}
          <div className="space-y-3 rounded-xl border border-gray-800 bg-gray-900/60 p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-gray-400">
              Tạo nhóm cố định mới ({selectedIds.length}/6 thành viên)
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Tên nhóm (VD: Tổ đội Def Mid)"
                className="rounded-lg border border-gray-700 bg-gray-950 px-3 py-1.5 text-xs text-white outline-none focus:border-indigo-500"
              />
              <select
                value={preferredRole}
                onChange={(e) => setPreferredRole(e.target.value)}
                className="rounded-lg border border-gray-700 bg-gray-950 px-3 py-1.5 text-xs text-white"
              >
                <option value="">Đoàn ưu tiên (tùy chọn)</option>
                <option value="DEF_TOP">Đoàn Def Top</option>
                <option value="DEF_MID">Đoàn Def Mid</option>
                <option value="DEF_BOT">Đoàn Def Bot</option>
                <option value="TRU">Đoàn Trụ</option>
                <option value="FLEX">Đoàn Flex</option>
              </select>
            </div>

            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên thành viên trong hồ sơ..."
              className="w-full rounded-lg border border-gray-800 bg-gray-950 px-3 py-1.5 text-xs text-white outline-none focus:border-indigo-500"
            />

            <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto sm:grid-cols-3">
              {filteredProfiles.map((p) => {
                const selected = selectedIds.includes(p.discord_id);
                const sect = SECTS[p.sect_code];
                return (
                  <button
                    key={p.discord_id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleMember(p.discord_id)}
                    className={`flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-all duration-150 ${
                      selected
                        ? "border-indigo-400 bg-indigo-500/20 font-semibold text-white ring-2 ring-indigo-500/30"
                        : "border-slate-700/70 bg-slate-900/70 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <img
                        src={`/icons/${sect.iconFile}`}
                        alt={sect.shortName}
                        className="h-4 w-4 shrink-0 object-contain"
                      />
                      <span className="truncate">{p.ingame_name}</span>
                    </span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0 text-indigo-300" />}
                  </button>
                );
              })}
            </div>

            {duplicateDpsWarnings.length > 0 && (
              <div className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-950/30 p-2.5 text-xs text-amber-200">
                {duplicateDpsWarnings.map((w, idx) => (
                  <div key={idx} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {errorMsg && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-2 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleCreateGroup()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Lưu nhóm cố định
            </button>
          </div>

          {/* Danh sách nhóm hiện có */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-gray-400">
              Danh sách nhóm hiện có ({staticGroups.length})
            </div>

            {staticGroups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-800 p-4 text-center text-xs text-gray-500">
                Chưa có nhóm cố định nào.
              </div>
            ) : (
              staticGroups.map((g) => (
                <div
                  key={g.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-800 bg-gray-900/40 p-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-white">{g.group_name}</span>
                      {g.preferred_role && (
                        <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] text-indigo-300">
                          {g.preferred_role}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {g.member_discord_ids.map((id) => {
                        const prof = profileById.get(id);
                        const sect = prof ? SECTS[prof.sect_code] : null;
                        return (
                          <span
                            key={id}
                            className="inline-flex items-center gap-1 rounded bg-gray-950 px-2 py-0.5 text-[11px] text-gray-200"
                          >
                            {sect && (
                              <img
                                src={`/icons/${sect.iconFile}`}
                                alt={sect.shortName}
                                className="h-3.5 w-3.5 object-contain"
                              />
                            )}
                            {prof?.ingame_name ?? id}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setPendingDeleteGroup(g)}
                    className="rounded-lg border border-rose-500/30 p-1.5 text-rose-400 transition-colors hover:bg-rose-500/20"
                    title="Xóa nhóm"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-gray-800 bg-[#10131d] px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-700 px-4 py-2 text-xs font-medium text-gray-300 hover:bg-gray-800"
          >
            Đóng
          </button>
        </div>
      </div>

      <ConfirmModal
        isOpen={Boolean(pendingDeleteGroup)}
        title="Xóa nhóm cố định?"
        description={
          pendingDeleteGroup
            ? `Nhóm "${pendingDeleteGroup.group_name}" sẽ bị xóa khỏi danh sách của bang.`
            : ""
        }
        variant="danger"
        confirmLabel="Xác nhận xóa"
        onCancel={() => setPendingDeleteGroup(null)}
        onConfirm={() => {
          const target = pendingDeleteGroup;
          setPendingDeleteGroup(null);
          if (target) {
            void handleDeleteGroup(target.id);
          }
        }}
      />
    </div>
  );
}
