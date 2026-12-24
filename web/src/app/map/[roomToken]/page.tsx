import TacticalMapCanvas from "@/components/tactical-map/TacticalMapCanvas";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { loadTacticalMap } from "@/lib/tacticalMapServer";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** Phòng chỉ-xem: không cần đăng nhập, quyền vào là chính link (token ngẫu nhiên, có hạn). */
export default async function MapRoomPage({ params }: { params: Promise<{ roomToken: string }> }) {
  const { roomToken } = await params;
  const { data: room } = await getSupabaseAdmin()
    .from("tactical_maps")
    .select("event_id, room_enabled, room_expires_at")
    .eq("room_token", roomToken)
    .maybeSingle();

  if (!room?.room_enabled || Date.parse(room.room_expires_at) <= Date.now()) {
    return <p className="p-8 text-center text-sm text-gray-300">Phòng xem đã đóng hoặc link hết hạn.</p>;
  }
  const map = await loadTacticalMap(room.event_id as string);

  return (
    <main>
      <TacticalMapCanvas
        role="viewer"
        units={map.units}
        initialViewMode={map.viewMode}
        initialTokens={map.tokens}
        initialRoomToken={roomToken}
      />
    </main>
  );
}
