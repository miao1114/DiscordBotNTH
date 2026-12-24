"use client";

import { createDefaultBangChienLayout } from "@shared/divisionConfig";
import TacticalMapCanvas from "@/components/tactical-map/TacticalMapCanvas";
import { buildUnits } from "@/lib/tacticalMap";

// Tập thao tác bản đồ, không cần đăng nhập, không lưu gì
const units = buildUnits(
  createDefaultBangChienLayout(),
  Array.from({ length: 60 }, (_, i) => ({
    team_index: Math.floor(i / 6) + 1,
    ingame_name: `Người chơi ${i + 1}`,
    is_team_lead: i % 6 === 0,
  }))
);

export default function MapDemoPage() {
  return (
    <main>
      <TacticalMapCanvas role="demo" units={units} />
    </main>
  );
}
