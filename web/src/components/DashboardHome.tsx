"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Calendar,
  CheckCircle2,
  Clock,
  FlaskConical,
  History,
  LogIn,
  LogOut,
  ShieldAlert,
  Swords,
  Trash2,
  Users,
} from "lucide-react";
import { SECT_LIST, TEAM_RULES } from "@shared/constants";
import ConfirmModal from "@/components/ConfirmModal";
import MatchResultModal from "@/components/MatchResultModal";
import { MatchResultDto, winStats } from "@/lib/matchResult";
import ToastContainer, { useToast } from "@/components/ToastContainer";
import type { DiscordSessionUser } from "@/lib/session";

interface GuildItem {
  guild_id: string;
  guild_name: string;
  hasAnnounceChannel: boolean;
  hasBcRole: boolean;
  hasLeaderRole: boolean;
}

interface EventListItem {
  id: string;
  guild_id: string;
  event_type: "BANG_CHIEN" | "SCRIM";
  title: string;
  start_time: string;
  lock_time: string;
  status: "OPEN" | "LOCKED" | "PUBLISHED" | "ARCHIVED";
  max_participants: number;
  counts: {
    totalJoin: number;
    tv: number;
    ty: number;
    dps: number;
  };
  hasFormationDraft: boolean;
  isFinalized: boolean;
  hasAnnounced: boolean;
  announcedAt: string | null;
  matchResult?: MatchResultDto | null;
}

function formatVnDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

function getDiscordAvatarUrl(user: DiscordSessionUser): string | null {
  if (!user.avatar) return null;
  return `https://cdn.discordapp.com/avatars/${user.discordId}/${user.avatar}.png?size=64`;
}

export default function DashboardHome({
  initialUser,
  authError,
}: {
  initialUser: DiscordSessionUser | null;
  authError: string | null;
}) {
  const [user, setUser] = useState<DiscordSessionUser | null>(initialUser);
  const [guilds, setGuilds] = useState<GuildItem[]>([]);
  const [selectedGuildId, setSelectedGuildId] = useState<string>("");
  const [events, setEvents] = useState<EventListItem[]>([]);
  const [loadingGuilds, setLoadingGuilds] = useState<boolean>(Boolean(initialUser));
  const [loadingEvents, setLoadingEvents] = useState<boolean>(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"active" | "history">("active");
  const [historyVisibleCount, setHistoryVisibleCount] = useState<number>(10);
  const [typeFilter, setTypeFilter] = useState<"ALL" | EventListItem["event_type"]>("ALL");
  const [resultEvent, setResultEvent] = useState<EventListItem | null>(null);
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const loadedGuildRef = useRef("");
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    type: "delete" | "archive";
    event: EventListItem;
  } | null>(null);
  const { toasts, showToast, dismissToast } = useToast();

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setLoadingGuilds(true);
    setConfigError(null);

    fetch("/api/guilds", { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json()) as {
          guilds?: GuildItem[];
          error?: string;
          code?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setConfigError(data.error ?? "Không thể tải danh sách Bang.");
          setGuilds([]);
          return;
        }
        const list = data.guilds ?? [];
        setGuilds(list);
        if (list.length > 0) {
          setSelectedGuildId((prev) =>
            prev && list.some((g) => g.guild_id === prev) ? prev : list[0].guild_id
          );
        }
      })
      .catch(() => {
        if (!cancelled) setConfigError("Lỗi kết nối khi tải danh sách Bang.");
      })
      .finally(() => {
        if (!cancelled) setLoadingGuilds(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (!user || !selectedGuildId) {
      setEvents([]);
      return;
    }
    let cancelled = false;
    // Tải lại sau khi lưu kết quả thì giữ nguyên danh sách đang xem, chỉ đổi Bang mới hiện loading
    if (loadedGuildRef.current !== selectedGuildId) {
      loadedGuildRef.current = selectedGuildId;
      setLoadingEvents(true);
      setHistoryVisibleCount(10);
    }
    setEventsError(null);

    fetch(`/api/events?guildId=${encodeURIComponent(selectedGuildId)}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const data = (await res.json()) as {
          events?: EventListItem[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setEventsError(data.error ?? "Không thể tải danh sách sự kiện.");
          setEvents([]);
          return;
        }
        setEvents(data.events ?? []);
      })
      .catch(() => {
        if (!cancelled) setEventsError("Lỗi kết nối khi tải danh sách sự kiện.");
      })
      .finally(() => {
        if (!cancelled) setLoadingEvents(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user, selectedGuildId, reloadKey]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setGuilds([]);
    setEvents([]);
  }

  async function handleDeleteEvent(ev: EventListItem) {
    setBusyEventId(ev.id);
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(ev.id)}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(data.error ?? "Không thể xóa sự kiện.", "error");
        return;
      }
      setEvents((prev) => prev.filter((item) => item.id !== ev.id));
      showToast(`Đã xóa trận "${ev.title}".`, "success");
    } catch {
      showToast("Lỗi kết nối khi xóa sự kiện.", "error");
    } finally {
      setBusyEventId(null);
    }
  }

  async function handleArchiveEvent(ev: EventListItem, action: "archive" | "unarchive") {
    setBusyEventId(ev.id);
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(ev.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        status?: EventListItem["status"];
        error?: string;
      };
      if (!res.ok || !data.status) {
        showToast(data.error ?? "Không thể cập nhật trạng thái sự kiện.", "error");
        return;
      }
      const nextStatus = data.status;
      setEvents((prev) =>
        prev.map((item) => (item.id === ev.id ? { ...item, status: nextStatus } : item))
      );
      showToast(
        action === "archive"
          ? `Đã lưu trữ trận "${ev.title}" (giữ nguyên lịch sử & điểm).`
          : `Đã khôi phục trận "${ev.title}" về mục Đang hoạt động.`,
        "success"
      );
    } catch {
      showToast("Lỗi kết nối khi cập nhật sự kiện.", "error");
    } finally {
      setBusyEventId(null);
    }
  }

  const activeGuild = guilds.find((g) => g.guild_id === selectedGuildId) ?? null;
  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const isEventInHistory = (ev: EventListItem): boolean => {
    if (ev.status === "ARCHIVED") return true;
    if (ev.status === "PUBLISHED") {
      const startMs = Date.parse(ev.start_time);
      return !Number.isNaN(startMs) && startMs < sevenDaysAgoMs;
    }
    return false;
  };
  const activeEvents = events.filter((ev) => !isEventInHistory(ev));
  const historyEvents = events.filter((ev) => isEventInHistory(ev));
  const filteredHistory = historyEvents.filter(
    (ev) => typeFilter === "ALL" || ev.event_type === typeFilter
  );
  const stats = winStats(events.filter((ev) => typeFilter === "ALL" || ev.event_type === typeFilter));
  const displayedEvents =
    activeTab === "active"
      ? activeEvents
      : filteredHistory.slice(0, historyVisibleCount);
  const hasMoreHistory =
    activeTab === "history" && filteredHistory.length > historyVisibleCount;

  if (!user) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10">
        <header className="mb-8 flex flex-col gap-4 border-b border-gray-800 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 px-3 py-1 text-xs font-medium text-indigo-300">
              <Swords className="h-3.5 w-3.5" />
              Nghịch Thủy Hàn • Bang Chiến & Scrim
            </span>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              NTH Bang Chiến — Leader Dashboard
            </h1>
            <p className="mt-2 text-sm text-gray-400">
              Quản lý Chiến thuật Đoàn, xếp đội hình kéo thả (PC) & Tap-to-Swap (Mobile),
              xuất ảnh PNG có cột Dự bị và gửi thẳng về Discord.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/demo"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-4 py-3 text-sm font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
            >
              <FlaskConical className="h-4 w-4" />
              Xem thử Demo (65 người)
            </Link>
            <a
              href="/api/auth/login"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#5865F2] px-5 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-[#4752c4]"
            >
              <LogIn className="h-4 w-4" />
              Đăng nhập bằng Discord
            </a>
          </div>
        </header>

        {authError && (
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            <div>
              <div className="font-semibold">Đăng nhập thất bại</div>
              <div className="mt-0.5 text-rose-200/90">{authError}</div>
            </div>
          </div>
        )}

        <section className="rounded-xl border border-gray-800 bg-gray-900/60 p-5">
          <h2 className="mb-4 text-base font-semibold text-white sm:text-lg">
            8 Môn Phái & Luật Cứng Đội Hình
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {SECT_LIST.map((sect) => (
              <div
                key={sect.code}
                className="flex items-center gap-3 rounded-lg border border-gray-800 bg-gray-950/70 p-3"
                style={{ borderLeftColor: sect.colorHex, borderLeftWidth: 4 }}
              >
                <img
                  src={`/icons/${sect.iconFile}`}
                  alt={sect.name}
                  className="h-9 w-9 shrink-0 object-contain"
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-white">{sect.name}</div>
                  <div className="text-xs text-gray-400">
                    {sect.role}
                    {sect.maxPerTeam ? ` • Max ${sect.maxPerTeam}` : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <ul className="mt-5 space-y-1.5 text-xs text-gray-400 sm:text-sm">
            <li>
              • Quy mô chuẩn: {TEAM_RULES.DEFAULT_MAX_PARTICIPANTS} suất chính ({TEAM_RULES.DEFAULT_TEAMS_COUNT} Team × {TEAM_RULES.TEAM_SIZE} người), phần dư tự động tách sang cột Dự bị.
            </li>
            <li>
              • Mỗi Team bắt buộc đúng {TEAM_RULES.REQUIRED_TO_VAN_PER_TEAM} Tố Vấn (1 Lưu Phong + 1 Trường Ca / Điệp Vũ).
            </li>
            <li>
              • Mỗi Đoàn cùng vai trò tối thiểu {TEAM_RULES.MIN_THIET_Y_PER_DIVISION} Thiết Y; tối đa {TEAM_RULES.MAX_TOAI_MONG_PER_TEAM} Toái Mộng và {TEAM_RULES.MAX_LONG_NGAM_PER_TEAM} Long Ngâm trong 1 team.
            </li>
          </ul>
        </section>
      </main>
    );
  }

  const avatarUrl = getDiscordAvatarUrl(user);

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-gray-800 pb-5">
        <div>
          <h1 className="text-xl font-bold text-white sm:text-2xl">
            NTH Bang Chiến — Leader Dashboard
          </h1>
          <p className="mt-1 text-xs text-gray-400 sm:text-sm">
            Chọn trận Bang Chiến hoặc Scrim để thiết lập Chiến thuật Đoàn & xếp đội hình.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/demo"
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Demo 65 người
          </Link>
          <div className="flex items-center gap-2.5 rounded-xl border border-gray-800 bg-gray-900/80 px-3 py-2">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={user.username}
                className="h-7 w-7 rounded-full object-cover"
              />
            ) : (
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                {(user.globalName || user.username).slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="text-xs">
              <div className="font-semibold text-white">
                {user.globalName || user.username}
              </div>
              <div className="text-gray-400">@{user.username}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-700 bg-gray-900 px-3 py-2 text-xs font-medium text-gray-300 transition hover:border-gray-600 hover:bg-gray-800 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Đăng xuất
          </button>
        </div>
      </header>

      {configError && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
          <div>
            <div className="font-semibold">Lỗi cấu hình hệ thống</div>
            <div className="mt-1 text-rose-200/90">{configError}</div>
          </div>
        </div>
      )}

      {!loadingGuilds && !configError && guilds.length === 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-6 text-amber-100">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-amber-400" />
            <div>
              <h2 className="text-base font-semibold">
                Tài khoản chưa có quyền Leader ở Bang nào được whitelist
              </h2>
              <p className="mt-2 text-sm text-amber-200/90">
                Bạn cần là chủ server, có quyền <code className="rounded bg-black/40 px-1.5 py-0.5">Administrator</code> / <code className="rounded bg-black/40 px-1.5 py-0.5">ManageGuild</code>, hoặc được cấp Role Leader trên Discord.
              </p>
              <p className="mt-2 text-xs text-amber-300/80">
                Nếu server đã whitelist nhưng bạn chưa vào được, hãy nhờ quản trị viên chạy lệnh{" "}
                <code className="rounded bg-black/40 px-1.5 py-0.5">/setup-bang role_leader:...</code>{" "}
                trên Discord.
              </p>
            </div>
          </div>
        </div>
      )}

      {guilds.length > 0 && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-800 bg-gray-900/60 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="guild-select" className="text-xs font-medium text-gray-400 sm:text-sm">
                Bang đang quản lý:
              </label>
              <select
                id="guild-select"
                value={selectedGuildId}
                onChange={(e) => setSelectedGuildId(e.target.value)}
                className="rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm font-medium text-white outline-none focus:border-indigo-500"
              >
                {guilds.map((g) => (
                  <option key={g.guild_id} value={g.guild_id}>
                    {g.guild_name}
                  </option>
                ))}
              </select>
            </div>

            {activeGuild && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {!activeGuild.hasAnnounceChannel && (
                  <span className="rounded-full border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 text-amber-300">
                    ⚠️ Chưa cài kênh công bố (/setup-bang kenh_thong_bao)
                  </span>
                )}
                {!activeGuild.hasBcRole && (
                  <span className="rounded-full border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 text-amber-300">
                    ⚠️ Chưa cài role Bang Chiến (/setup-bang role_bang_chien)
                  </span>
                )}
                {activeGuild.hasAnnounceChannel && activeGuild.hasBcRole && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-1 text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Đã sẵn sàng gửi ảnh về Discord
                  </span>
                )}
              </div>
            )}
          </div>

          {eventsError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200">
              {eventsError}
            </div>
          )}

          {loadingEvents ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="h-36 animate-pulse rounded-xl border border-gray-800 bg-gray-900/50"
                />
              ))}
            </div>
          ) : events.length === 0 ? (
            <div className="rounded-xl border border-gray-800 bg-gray-900/40 p-8 text-center text-sm text-gray-400">
              Chưa có sự kiện Bang Chiến / Scrim nào cho Bang này. Hãy tạo bằng{" "}
              <code className="rounded bg-gray-800 px-1.5 py-0.5 text-gray-200">/mo-bang-chien</code>{" "}
              hoặc{" "}
              <code className="rounded bg-gray-800 px-1.5 py-0.5 text-gray-200">/tao-scrim</code>{" "}
              trên Discord.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 border-b border-gray-800 pb-3">
                <button
                  type="button"
                  onClick={() => setActiveTab("active")}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                    activeTab === "active"
                      ? "border-indigo-500/50 bg-indigo-500/20 text-indigo-200"
                      : "border-gray-800 bg-gray-900/60 text-gray-400 hover:border-gray-700 hover:text-gray-200"
                  }`}
                >
                  <Swords className="h-3.5 w-3.5" />
                  Đang hoạt động
                  <span className="ml-0.5 rounded-full bg-black/30 px-1.5 py-0.5 text-[11px]">
                    {activeEvents.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("history")}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                    activeTab === "history"
                      ? "border-indigo-500/50 bg-indigo-500/20 text-indigo-200"
                      : "border-gray-800 bg-gray-900/60 text-gray-400 hover:border-gray-700 hover:text-gray-200"
                  }`}
                >
                  <History className="h-3.5 w-3.5" />
                  Lịch sử
                  <span className="ml-0.5 rounded-full bg-black/30 px-1.5 py-0.5 text-[11px]">
                    {historyEvents.length}
                  </span>
                </button>
                {activeTab === "history" && (
                  <span className="text-[11px] text-gray-500 sm:ml-auto">
                    Trận đã công bố quá 7 ngày tự động chuyển vào đây • Giữ nguyên điểm & lịch sử
                  </span>
                )}
              </div>

              {activeTab === "history" && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-800 bg-gray-900/70 p-4">
                  <div>
                    <div className="text-2xl font-bold text-white">
                      {stats.rate === null ? "—" : `${stats.rate}%`}
                    </div>
                    <div className="text-xs text-gray-400">
                      Tỉ lệ thắng • {stats.wins} thắng / {stats.losses} thua ({stats.total} trận đã nhập)
                    </div>
                  </div>
                  <div className="ml-auto flex gap-1">
                    {(["ALL", "BANG_CHIEN", "SCRIM"] as const).map((value) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={typeFilter === value}
                        onClick={() => setTypeFilter(value)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                          typeFilter === value
                            ? "border-indigo-500/50 bg-indigo-500/20 text-indigo-200"
                            : "border-gray-800 text-gray-400"
                        }`}
                      >
                        {value === "ALL" ? "Tất cả" : value === "BANG_CHIEN" ? "Bang Chiến" : "Scrim"}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {displayedEvents.length === 0 ? (
                <div className="rounded-xl border border-gray-800 bg-gray-900/40 p-8 text-center text-sm text-gray-400">
                  {activeTab === "active"
                    ? "Hiện không có trận nào đang hoạt động."
                    : "Chưa có trận nào trong mục Lịch sử."}
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {displayedEvents.map((ev) => {
                    const isBc = ev.event_type === "BANG_CHIEN";
                    const isBusy = busyEventId === ev.id;
                    const canDelete =
                      !ev.hasAnnounced &&
                      (ev.status === "OPEN" || ev.status === "LOCKED");
                    const canArchive = ev.status === "PUBLISHED";
                    const canUnarchive = ev.status === "ARCHIVED";

                    const statusMap: Record<
                      EventListItem["status"],
                      { label: string; cls: string }
                    > = {
                      OPEN: {
                        label: "Đang mở",
                        cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
                      },
                      LOCKED: {
                        label: "Đã chốt sổ",
                        cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
                      },
                      PUBLISHED: {
                        label: "Đã công bố",
                        cls: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
                      },
                      ARCHIVED: {
                        label: "Lưu trữ",
                        cls: "bg-gray-500/15 text-gray-300 border-gray-500/30",
                      },
                    };
                    const st = statusMap[ev.status];

                    return (
                      <div
                        key={ev.id}
                        className="flex flex-col justify-between rounded-xl border border-gray-800 bg-gray-900/70 p-4 transition hover:border-gray-700"
                      >
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                                isBc
                                  ? "bg-rose-500/20 text-rose-300"
                                  : "bg-amber-500/20 text-amber-300"
                              }`}
                            >
                              {isBc ? "🏯 Bang Chiến" : "⚔️ Scrim"}
                            </span>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${st.cls}`}
                              >
                                {st.label}
                              </span>
                              {ev.hasAnnounced ? (
                                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                                  Đã gửi Discord
                                </span>
                              ) : ev.hasFormationDraft ? (
                                <span className="rounded-full border border-sky-500/30 bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                                  Đã lưu chưa gửi
                                </span>
                              ) : null}
                            </div>
                          </div>

                          <h3 className="mt-2.5 text-base font-bold text-white">{ev.title}</h3>

                          <div className="mt-2 space-y-1 text-xs text-gray-400">
                            <div className="flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5 text-gray-500" />
                              Giờ đánh:{" "}
                              <span className="text-gray-200">
                                {formatVnDateTime(ev.start_time)}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Clock className="h-3.5 w-3.5 text-gray-500" />
                              Chốt sổ:{" "}
                              <span className="text-gray-300">
                                {formatVnDateTime(ev.lock_time)}
                              </span>
                            </div>
                          </div>

                          {ev.matchResult && (
                            <div className="mt-3 flex items-center gap-2 text-xs">
                              <span
                                className={`rounded-md px-2 py-0.5 font-bold ${
                                  ev.matchResult.result === "WIN"
                                    ? "bg-emerald-500/20 text-emerald-300"
                                    : "bg-rose-500/20 text-rose-300"
                                }`}
                              >
                                {ev.matchResult.result === "WIN" ? "Thắng" : "Thua"}
                              </span>
                              {ev.matchResult.opponentName && (
                                <span className="text-gray-300">vs {ev.matchResult.opponentName}</span>
                              )}
                              {ev.matchResult.screenshotUrl && (
                                <button
                                  type="button"
                                  className="ml-auto"
                                  aria-label="Phóng to ảnh kết quả"
                                  onClick={() => setZoomUrl(ev.matchResult!.screenshotUrl)}
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={ev.matchResult.screenshotUrl}
                                    alt="Ảnh kết quả"
                                    loading="lazy"
                                    className="h-10 w-16 rounded object-cover"
                                  />
                                </button>
                              )}
                            </div>
                          )}
                          {ev.matchResult?.notes && (
                            <p className="mt-1 whitespace-pre-wrap text-xs text-gray-400">{ev.matchResult.notes}</p>
                          )}
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-800/80 pt-3">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="inline-flex items-center gap-1 font-semibold text-white">
                              <Users className="h-3.5 w-3.5 text-indigo-400" />
                              {ev.counts.totalJoin}/{ev.max_participants}
                            </span>
                            <span className="text-gray-500">•</span>
                            <span className="text-pink-300">TV {ev.counts.tv}</span>
                            <span className="text-amber-300">TY {ev.counts.ty}</span>
                            <span className="text-sky-300">DPS {ev.counts.dps}</span>
                          </div>

                          <div className="flex items-center gap-2">
                            {canDelete && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmAction({ type: "delete", event: ev })}
                                title="Xóa trận nháp / test"
                                aria-label={`Xóa trận ${ev.title}`}
                                className="inline-flex items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-rose-300 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canArchive && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmAction({ type: "archive", event: ev })}
                                title="Lưu trữ vào tab Lịch sử"
                                aria-label={`Lưu trữ trận ${ev.title}`}
                                className="inline-flex items-center justify-center rounded-lg border border-gray-700 bg-gray-800/80 p-2 text-gray-300 transition hover:border-gray-600 hover:bg-gray-700 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <Archive className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canUnarchive && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleArchiveEvent(ev, "unarchive")}
                                title="Khôi phục về Đang hoạt động"
                                aria-label={`Khôi phục trận ${ev.title}`}
                                className="inline-flex items-center justify-center rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-2 text-indigo-300 transition hover:bg-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <ArchiveRestore className="h-3.5 w-3.5" />
                              </button>
                            )}

                            {ev.hasAnnounced && (ev.status === "PUBLISHED" || ev.status === "ARCHIVED") && (
                              <button
                                type="button"
                                onClick={() => setResultEvent(ev)}
                                className="rounded-lg border border-gray-700 px-2.5 py-2 text-xs font-semibold text-gray-200 hover:bg-gray-800"
                              >
                                {ev.matchResult ? "Sửa kết quả" : "Nhập kết quả"}
                              </button>
                            )}

                            <Link
                              href={`/events/${ev.id}`}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
                            >
                              {ev.status === "ARCHIVED" ? "Xem đội hình" : "Xếp đội hình"}
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {hasMoreHistory && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setHistoryVisibleCount((prev) => prev + 10)}
                    className="rounded-lg border border-gray-700 bg-gray-900 px-4 py-2 text-xs font-semibold text-gray-300 transition hover:border-gray-600 hover:bg-gray-800 hover:text-white"
                  >
                    Xem thêm ({filteredHistory.length - historyVisibleCount} trận cũ)
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <ConfirmModal
        isOpen={confirmAction !== null}
        title={
          confirmAction?.type === "delete"
            ? "Xóa trận nháp / test?"
            : "Lưu trữ trận đấu?"
        }
        description={
          confirmAction?.type === "delete"
            ? `Bạn có chắc muốn xóa vĩnh viễn trận "${confirmAction.event.title}" cùng toàn bộ danh sách báo danh & đội hình nháp của trận này? Không thể hoàn tác.`
            : confirmAction
              ? `Chuyển trận "${confirmAction.event.title}" sang tab Lịch sử để gọn màn hình chính. Toàn bộ số trận /pnth, điểm Rank và điểm ăn ý vẫn được giữ nguyên 100%.`
              : ""
        }
        variant={confirmAction?.type === "delete" ? "danger" : "info"}
        confirmLabel={confirmAction?.type === "delete" ? "Xóa vĩnh viễn" : "Lưu trữ"}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          if (!confirmAction) return;
          const target = confirmAction;
          setConfirmAction(null);
          if (target.type === "delete") {
            void handleDeleteEvent(target.event);
          } else {
            void handleArchiveEvent(target.event, "archive");
          }
        }}
      />

      {resultEvent && (
        <MatchResultModal
          eventId={resultEvent.id}
          title={resultEvent.title}
          current={resultEvent.matchResult ?? null}
          onClose={() => setResultEvent(null)}
          onSaved={() => {
            setResultEvent(null);
            setReloadKey((k) => k + 1);
            showToast("Đã cập nhật kết quả trận.", "success");
          }}
        />
      )}
      {zoomUrl && (
        <button
          type="button"
          aria-label="Đóng ảnh"
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setZoomUrl(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoomUrl} alt="Ảnh kết quả" className="max-h-full max-w-full" />
        </button>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </main>
  );
}
