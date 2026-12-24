"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowser } from "@/lib/supabaseBrowser";
import {
  clamp01,
  MapEvent,
  pingFromDrag,
  PINGS,
  PingType,
  Point,
  Token,
  Units,
  ViewMode,
} from "@/lib/tacticalMap";
import PingWheel, { PING_ICONS } from "./PingWheel";
import { playPing, unlockAudio } from "./pingAudio";

const HOLD_MS = 300;
const PING_MS = 3000;
const PING_COOLDOWN_MS = 400;
const HIDDEN_DISCONNECT_MS = 5 * 60_000;

type Gesture =
  | { kind: "token"; id: string; moved: boolean; start: Point }
  | { kind: "hold"; at: Point; start: Point; timer: number }
  | { kind: "wheel"; at: Point; start: Point }
  | { kind: "arrow"; at: Point }
  | null;

export default function TacticalMapCanvas({
  role,
  eventId,
  units,
  initialViewMode = "DIVISION",
  initialTokens = [],
  initialRoomToken = null,
}: {
  role: "leader" | "viewer" | "demo";
  eventId?: string;
  units: Units;
  initialViewMode?: ViewMode;
  initialTokens?: Token[];
  initialRoomToken?: string | null;
}) {
  const editable = role !== "viewer";
  const router = useRouter();
  const mapRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture>(null);
  const lastPing = useRef(0);
  const nextKey = useRef(0);

  const [viewMode, setViewMode] = useState(initialViewMode);
  const [tokens, setTokens] = useState(initialTokens);
  const [roomToken, setRoomToken] = useState(initialRoomToken);
  const [pings, setPings] = useState<Array<Point & { key: number; ping: PingType }>>([]);
  const [arrows, setArrows] = useState<Array<{ key: number; from: Point; to: Point }>>([]);
  const [draft, setDraft] = useState<{ from: Point; to: Point } | null>(null);
  const [wheel, setWheel] = useState<{ at: Point; active: PingType | null } | null>(null);
  const [quickPing, setQuickPing] = useState<PingType | null>(null);
  const [arrowMode, setArrowMode] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [status, setStatus] = useState("");

  // Người xem: router.refresh() trả snapshot mới từ server
  useEffect(() => {
    if (role !== "viewer") return;
    setViewMode(initialViewMode);
    setTokens(initialTokens);
  }, [role, initialViewMode, initialTokens]);

  const apply = useCallback((event: MapEvent) => {
    if (event.type === "tokens") {
      setViewMode(event.viewMode);
      setTokens(event.tokens);
    } else if (event.type === "token_move") {
      const { id, x, y } = event;
      setTokens((all) => [...all.filter((t) => t.id !== id), { id, x, y }]);
    } else if (event.type === "ping") {
      const key = nextKey.current++;
      setPings((all) => [...all, { key, ping: event.ping, x: event.x, y: event.y }]);
      window.setTimeout(() => setPings((all) => all.filter((p) => p.key !== key)), PING_MS);
      playPing(event.ping);
    } else if (event.type === "arrow_draw") {
      setArrows((all) => [...all, { key: nextKey.current++, from: event.from, to: event.to }]);
    } else {
      setArrows([]);
    }
  }, []);

  // Người xem chỉ lắng nghe; ngắt khi tab ẩn lâu để giữ dưới trần 200 kết nối
  useEffect(() => {
    if (role !== "viewer" || !initialRoomToken) return;
    const supabase = getSupabaseBrowser();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let timer = 0;
    const connect = () => {
      channel ??= supabase
        .channel(`map:${initialRoomToken}`, { config: { private: true } })
        .on("broadcast", { event: "map" }, ({ payload }) => apply(payload as MapEvent))
        .subscribe((state) => {
          setStatus(state === "SUBSCRIBED" ? "Đang xem trực tiếp" : "Mất kết nối, đang thử lại...");
          if (state === "SUBSCRIBED") router.refresh();
        });
    };
    const onVisibility = () => {
      window.clearTimeout(timer);
      if (!document.hidden) return connect();
      timer = window.setTimeout(() => {
        if (channel) void supabase.removeChannel(channel);
        channel = null;
      }, HIDDEN_DISCONNECT_MS);
    };
    connect();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [role, initialRoomToken, apply, router]);

  async function request(path: string, method: string, body: unknown) {
    const res = await fetch(`/api/events/${encodeURIComponent(eventId!)}/${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { error?: string; roomToken?: string | null } | null;
    if (!res?.ok) {
      setStatus(data?.error ?? "Lỗi kết nối.");
      return null;
    }
    return data;
  }

  /** Áp dụng tại chỗ, rồi phát cho người xem nếu phòng đang mở. */
  function send(event: MapEvent) {
    apply(event);
    if (roomToken) void request("map", "POST", event);
  }

  const save = (mode: ViewMode, list: Token[]) =>
    request("map", "PUT", { viewMode: mode, tokens: list });

  /** Đổi quân cờ: người vào phòng muộn lấy snapshot từ DB nên lưu luôn khi phòng mở. */
  function changeTokens(event: Extract<MapEvent, { type: "token_move" | "tokens" }>) {
    send(event);
    if (!roomToken) return;
    if (event.type === "tokens") return void save(event.viewMode, event.tokens);
    const { id, x, y } = event;
    void save(viewMode, [...tokens.filter((t) => t.id !== id), { id, x, y }]);
  }

  function ping(type: PingType, at: Point) {
    if (Date.now() - lastPing.current < PING_COOLDOWN_MS) return;
    lastPing.current = Date.now();
    send({ type: "ping", ping: type, ...at });
  }

  function pointOf(e: React.PointerEvent): Point {
    const box = mapRef.current!.getBoundingClientRect();
    return {
      x: clamp01((e.clientX - box.left) / box.width),
      y: clamp01((e.clientY - box.top) / box.height),
    };
  }

  function reset() {
    if (gesture.current?.kind === "hold") window.clearTimeout(gesture.current.timer);
    gesture.current = null;
    setWheel(null);
    setDraft(null);
    setDragging(false);
  }

  function onPointerDown(e: React.PointerEvent) {
    unlockAudio();
    if (!editable || !e.isPrimary || gesture.current) return;
    const at = pointOf(e);
    const start = { x: e.clientX, y: e.clientY };
    const tokenId = (e.target as HTMLElement).closest<HTMLElement>("[data-token]")?.dataset.token;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (tokenId && e.button === 0 && !e.altKey && !quickPing) {
      gesture.current = { kind: "token", id: tokenId, moved: false, start };
      return;
    }
    setOpenId(null);
    if (quickPing) {
      ping(quickPing, at);
      setQuickPing(null);
    } else if (arrowMode || e.shiftKey) {
      gesture.current = { kind: "arrow", at };
    } else if (e.altKey || e.button === 2) {
      gesture.current = { kind: "wheel", at, start };
      setWheel({ at, active: null });
    } else {
      const timer = window.setTimeout(() => {
        gesture.current = { kind: "wheel", at, start };
        setWheel({ at, active: null });
      }, HOLD_MS);
      gesture.current = { kind: "hold", at, start, timer };
    }
  }

  function onPointerMove(e: React.PointerEvent) {
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "arrow") return setDraft({ from: g.at, to: pointOf(e) });
    const dx = e.clientX - g.start.x;
    const dy = e.clientY - g.start.y;
    if (g.kind === "wheel") return setWheel({ at: g.at, active: pingFromDrag(dx, dy) });
    if (Math.hypot(dx, dy) < 8) return;
    if (g.kind === "hold") return reset();
    g.moved = true;
    setDragging(true);
    apply({ type: "token_move", id: g.id, ...pointOf(e) });
  }

  function onPointerUp(e: React.PointerEvent) {
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "token") {
      // Chỉ gửi một sự kiện khi thả tay
      if (g.moved) changeTokens({ type: "token_move", id: g.id, ...pointOf(e) });
      else setOpenId((id) => (id === g.id ? null : g.id));
    } else if (g.kind === "wheel") {
      const type = pingFromDrag(e.clientX - g.start.x, e.clientY - g.start.y);
      if (type) ping(type, g.at);
    } else if (g.kind === "arrow") {
      const to = pointOf(e);
      if (Math.hypot(to.x - g.at.x, to.y - g.at.y) > 0.03) send({ type: "arrow_draw", from: g.at, to });
    }
    reset();
  }

  async function toggleRoom() {
    if (!roomToken) await save(viewMode, tokens);
    const data = await request("map-room", "POST", { action: roomToken ? "close" : "open" });
    if (!data) return;
    setRoomToken(data.roomToken ?? null);
    setStatus(data.roomToken ? "Đã mở phòng xem (hết hạn sau 12 giờ)." : "Đã đóng phòng xem.");
  }

  async function copyLink() {
    const link = `${window.location.origin}/map/${roomToken}`;
    await navigator.clipboard.writeText(link).then(
      () => setStatus("Đã chép link phòng xem."),
      () => setStatus(link)
    );
  }

  const positionOf = (id: string, home: Point) => tokens.find((t) => t.id === id) ?? home;
  const button = (on = false) =>
    `rounded-lg border px-3 py-2 text-xs font-semibold ${
      on ? "border-indigo-400 bg-indigo-500/25 text-indigo-100" : "border-gray-700 bg-gray-900 text-gray-300"
    }`;

  return (
    <div className="mx-auto max-w-6xl space-y-2 p-2">
      <div className="flex flex-wrap items-center gap-2">
        {editable &&
          (["DIVISION", "TEAM"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={viewMode === mode}
              className={button(viewMode === mode)}
              onClick={() => changeTokens({ type: "tokens", viewMode: mode, tokens })}
            >
              {mode === "DIVISION" ? "Theo Đoàn" : "Theo PT"}
            </button>
          ))}
        {editable && (
          <>
            <button type="button" aria-pressed={arrowMode} className={button(arrowMode)} onClick={() => setArrowMode((v) => !v)}>
              Mũi tên
            </button>
            <button type="button" className={button()} onClick={() => send({ type: "arrow_clear" })}>
              Xóa nét vẽ
            </button>
            <button type="button" className={button()} onClick={() => changeTokens({ type: "tokens", viewMode, tokens: [] })}>
              Vị trí mặc định
            </button>
          </>
        )}
        {role === "leader" && (
          <>
            <button type="button" className={button()} onClick={() => void save(viewMode, tokens).then((ok) => ok && setStatus("Đã lưu vị trí."))}>
              Lưu vị trí
            </button>
            <button type="button" className={button(Boolean(roomToken))} onClick={() => void toggleRoom()}>
              {roomToken ? "Đóng phòng xem" : "Tạo link phòng xem trực tiếp"}
            </button>
            {roomToken && (
              <button type="button" className={button()} onClick={() => void copyLink()}>
                Chép link
              </button>
            )}
          </>
        )}
        <button
          type="button"
          className={`${button(soundOn)} ml-auto`}
          onClick={() => {
            unlockAudio();
            setSoundOn(true);
          }}
        >
          {soundOn ? "Đã bật âm thanh" : "Bật âm thanh ping"}
        </button>
      </div>
      <p role="status" className="min-h-4 break-all text-xs text-gray-400">{status}</p>

      <div
        ref={mapRef}
        className="relative aspect-[1344/767] w-full touch-none select-none overflow-hidden rounded-xl border border-gray-800"
        style={{ WebkitTouchCallout: "none" }}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={reset}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/maps/bang-chien-vng.webp" alt="Bản đồ Bang Chiến" draggable={false} className="pointer-events-none h-full w-full" />

        <svg viewBox="0 0 1344 767" className="pointer-events-none absolute inset-0 h-full w-full">
          <defs>
            <marker id="arrow-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto">
              <path d="M0 0L10 5L0 10z" fill="#fff" />
            </marker>
          </defs>
          {[...arrows, ...(draft ? [{ key: -1, ...draft }] : [])].map((a) => (
            <line
              key={a.key}
              x1={a.from.x * 1344}
              y1={a.from.y * 767}
              x2={a.to.x * 1344}
              y2={a.to.y * 767}
              stroke="#fff"
              strokeWidth="6"
              strokeDasharray="18 10"
              markerEnd="url(#arrow-head)"
            >
              <animate attributeName="stroke-dashoffset" from="56" to="0" dur="1s" repeatCount="indefinite" />
            </line>
          ))}
        </svg>

        {units[viewMode].map((unit) => {
          const at = positionOf(unit.id, unit.home);
          return (
            <div
              key={unit.id}
              className={`absolute -translate-x-1/2 -translate-y-1/2 ${openId === unit.id ? "z-20" : "z-10"}`}
              style={{
                left: `${at.x * 100}%`,
                top: `${at.y * 100}%`,
                transition: dragging ? "none" : "left .25s, top .25s",
              }}
            >
              <button
                type="button"
                data-token={unit.id}
                aria-label={`${unit.label}, ${unit.members.length} người`}
                className="peer whitespace-nowrap rounded-full border-2 border-white px-1.5 py-0.5 text-[10px] font-bold text-white shadow-lg sm:px-2.5 sm:py-1 sm:text-xs"
                style={{ background: unit.color }}
                onClick={() => !editable && setOpenId((id) => (id === unit.id ? null : unit.id))}
                onKeyDown={(e) => {
                  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
                  if (!editable || !step) return;
                  e.preventDefault();
                  changeTokens({ type: "token_move", id: unit.id, x: clamp01(at.x + step[0] * 0.02), y: clamp01(at.y + step[1] * 0.02) });
                }}
              >
                {unit.label}
              </button>
              <div
                className={`pointer-events-none absolute left-1/2 z-20 w-max -translate-x-1/2 rounded-lg bg-black/90 p-2 text-[11px] text-gray-100 ${
                  at.y > 0.5 ? "bottom-full mb-1" : "top-full mt-1"
                } ${openId === unit.id ? "block" : "hidden peer-hover:block"}`}
              >
                {unit.members.length === 0
                  ? "Chưa có người"
                  : unit.members.map((m, i) => (
                      <div key={i}>
                        {m.name}
                        {m.lead && <b className="text-amber-300"> (Lead)</b>}
                      </div>
                    ))}
              </div>
            </div>
          );
        })}

        {pings.map((p) => {
          const Icon = PING_ICONS[p.ping];
          return (
            <div key={p.key} className="pointer-events-none absolute z-20 -ml-5 -mt-5 h-10 w-10" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>
              <span className="absolute inset-0 animate-ping rounded-full" style={{ background: PINGS[p.ping].color }} />
              <span className="relative flex h-10 w-10 items-center justify-center rounded-full border-2 border-white" style={{ background: PINGS[p.ping].color }}>
                <Icon className="h-5 w-5 text-white" />
              </span>
            </div>
          );
        })}

        {wheel && <PingWheel x={wheel.at.x} y={wheel.at.y} active={wheel.active} />}
      </div>

      {editable && (
        <>
          <div className="grid grid-cols-4 gap-2">
            {(Object.keys(PINGS) as PingType[]).map((type) => (
              <button
                key={type}
                type="button"
                aria-pressed={quickPing === type}
                className={button(quickPing === type)}
                style={{ borderColor: PINGS[type].color }}
                onClick={() => setQuickPing((v) => (v === type ? null : type))}
              >
                {PINGS[type].label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-gray-500">
            Nhấn giữ bản đồ rồi kéo để ping (hoặc Alt/chuột phải). Shift + kéo để vẽ mũi tên. Thả giữa vòng để hủy.
          </p>
        </>
      )}
    </div>
  );
}
