import { Flag, Shield, Swords, Undo2, X } from "lucide-react";
import { PINGS, PingType } from "@/lib/tacticalMap";

export const PING_ICONS = { ATTACK: Swords, RETREAT: Undo2, DEFEND: Shield, MOVE: Flag };
const OFFSETS: Record<PingType, [number, number]> = {
  ATTACK: [0, -56],
  RETREAT: [0, 56],
  DEFEND: [-56, 0],
  MOVE: [56, 0],
};

export default function PingWheel({ x, y, active }: { x: number; y: number; active: PingType | null }) {
  return (
    <div className="pointer-events-none absolute z-30" style={{ left: `${x * 100}%`, top: `${y * 100}%` }}>
      <div className="absolute -left-20 -top-20 h-40 w-40 rounded-full border border-white/20 bg-black/55" />
      <X className="absolute -left-2 -top-2 h-4 w-4 text-gray-400" />
      {(Object.keys(PINGS) as PingType[]).map((type) => {
        const Icon = PING_ICONS[type];
        return (
          <span
            key={type}
            title={PINGS[type].label}
            className={`absolute -ml-5 -mt-5 flex h-10 w-10 items-center justify-center rounded-full border-2 ${
              active === type ? "scale-125" : "opacity-70"
            }`}
            style={{
              left: OFFSETS[type][0],
              top: OFFSETS[type][1],
              borderColor: PINGS[type].color,
              background: active === type ? PINGS[type].color : "#111827",
            }}
          >
            <Icon className="h-5 w-5 text-white" />
          </span>
        );
      })}
    </div>
  );
}
