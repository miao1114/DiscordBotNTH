/** Kiểu dữ liệu & logic thuần của bản đồ chiến thuật (dùng chung client, server, test). */
export type ViewMode = "DIVISION" | "TEAM";
export type PingType = "ATTACK" | "RETREAT" | "DEFEND" | "MOVE";
export type Point = { x: number; y: number }; // tỉ lệ 0..1 theo ảnh bản đồ
export type Token = Point & { id: string };
export interface Unit {
  id: string;
  label: string;
  color: string;
  home: Point;
  members: Array<{ name: string; lead: boolean }>;
}
export type Units = Record<ViewMode, Unit[]>;
export type MapEvent =
  | ({ type: "token_move" } & Token)
  | { type: "tokens"; viewMode: ViewMode; tokens: Token[] }
  | ({ type: "ping"; ping: PingType } & Point)
  | { type: "arrow_draw"; from: Point; to: Point }
  | { type: "arrow_clear" };

export const PINGS: Record<PingType, { label: string; color: string }> = {
  ATTACK: { label: "Tấn công", color: "#ef4444" },
  RETREAT: { label: "Rút lui", color: "#f59e0b" },
  DEFEND: { label: "Phòng thủ", color: "#3b82f6" },
  MOVE: { label: "Di chuyển", color: "#22c55e" },
};

/** Hướng kéo trên vòng ping; trong deadzone trả null (hủy). Trục y màn hình hướng xuống. */
export function pingFromDrag(dx: number, dy: number, deadzone = 30): PingType | null {
  if (Math.hypot(dx, dy) < deadzone) return null;
  if (Math.abs(dy) >= Math.abs(dx)) return dy < 0 ? "ATTACK" : "RETREAT";
  return dx < 0 ? "DEFEND" : "MOVE";
}

export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

const isPoint = (p: unknown): boolean => {
  const { x, y } = (p ?? {}) as Point;
  return [x, y].every((n) => typeof n === "number" && n >= 0 && n <= 1);
};
const isId = (id: unknown): id is string => typeof id === "string" && id.length > 0 && id.length <= 64;
const isViewMode = (m: unknown): m is ViewMode => m === "DIVISION" || m === "TEAM";

export function parseTokens(raw: unknown): Token[] | null {
  if (!Array.isArray(raw) || raw.length > 60) return null;
  if (!raw.every((t) => isPoint(t) && isId((t as Token).id))) return null;
  return (raw as Token[]).map(({ id, x, y }) => ({ id, x, y }));
}

/** Kiểm tra sự kiện Leader gửi lên trước khi phát cho người xem. */
export function parseMapEvent(raw: unknown): MapEvent | null {
  const e = (raw ?? {}) as Record<string, unknown>;
  const pt = (p: unknown) => ({ x: (p as Point).x, y: (p as Point).y });
  if (e.type === "arrow_clear") return { type: "arrow_clear" };
  if (e.type === "token_move" && isPoint(e) && isId(e.id)) {
    return { type: "token_move", id: e.id, ...pt(e) };
  }
  if (e.type === "ping" && isPoint(e) && typeof e.ping === "string" && Object.hasOwn(PINGS, e.ping)) {
    return { type: "ping", ping: e.ping as PingType, ...pt(e) };
  }
  if (e.type === "arrow_draw" && isPoint(e.from) && isPoint(e.to)) {
    return { type: "arrow_draw", from: pt(e.from), to: pt(e.to) };
  }
  const tokens = e.type === "tokens" ? parseTokens(e.tokens) : null;
  if (tokens && isViewMode(e.viewMode)) return { type: "tokens", viewMode: e.viewMode, tokens };
  return null;
}

const COLORS = ["#ef4444", "#f59e0b", "#a855f7", "#14b8a6", "#ec4899", "#84cc16", "#f97316"];
// Vị trí mặc định ở nửa trái bản đồ (phe đỏ); Leader kéo lại tùy ý
const HOMES: Record<string, Point> = {
  DEF_TOP: { x: 0.26, y: 0.2 },
  DEF_MID: { x: 0.31, y: 0.53 },
  DEF_BOT: { x: 0.26, y: 0.82 },
  TRU: { x: 0.1, y: 0.35 },
  FLEX: { x: 0.18, y: 0.65 },
};

export function buildUnits(
  layout: ReadonlyArray<{
    divisionKey: string;
    name: string;
    teams: ReadonlyArray<{ teamIndex: number }>;
  }>,
  slots: ReadonlyArray<{ team_index: number; ingame_name: string | null; is_team_lead: boolean }>
): Units {
  const units: Units = { DIVISION: [], TEAM: [] };
  layout.forEach((div, i) => {
    const color = COLORS[i % COLORS.length];
    const home = HOMES[div.divisionKey] ?? { x: clamp01(0.42 + (i % 3) * 0.08), y: 0.95 };
    const all: Unit["members"] = [];
    div.teams.forEach((team, j) => {
      const members = slots
        .filter((s) => s.team_index === team.teamIndex && s.ingame_name)
        .map((s) => ({ name: s.ingame_name!, lead: s.is_team_lead }));
      all.push(...members);
      units.TEAM.push({
        id: `T${team.teamIndex}`,
        label: `T${team.teamIndex}`,
        color,
        home: { x: clamp01(home.x + (j - (div.teams.length - 1) / 2) * 0.05), y: home.y },
        members,
      });
    });
    if (div.teams.length > 0) {
      units.DIVISION.push({
        id: div.divisionKey,
        label: div.name.replace(/^Đoàn\s+/i, ""),
        color,
        home,
        members: all,
      });
    }
  });
  return units;
}
