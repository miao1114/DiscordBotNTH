import Link from "next/link";
import { redirect } from "next/navigation";
import TacticalMapCanvas from "@/components/tactical-map/TacticalMapCanvas";
import { requireEventLeader } from "@/lib/eventAccess";
import { getSessionFromCookies } from "@/lib/session";
import { loadTacticalMap } from "@/lib/tacticalMapServer";

export const dynamic = "force-dynamic";

export default async function TacticalMapPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  if (!(await getSessionFromCookies())) {
    redirect(`/api/auth/login?next=${encodeURIComponent(`/events/${eventId}/map`)}`);
  }
  const access = await requireEventLeader(eventId);
  if (!access.ok) {
    return <p className="p-8 text-center text-sm text-rose-300">Bạn không mở được bản đồ của trận này.</p>;
  }
  const map = await loadTacticalMap(eventId);

  return (
    <main>
      <div className="mx-auto max-w-6xl px-2 pt-3 text-sm">
        <Link href={`/events/${eventId}`} className="text-indigo-300 underline">
          Về đội hình
        </Link>
        <b className="ml-3 text-white">{access.event.title}</b>
      </div>
      <TacticalMapCanvas
        role="leader"
        eventId={eventId}
        units={map.units}
        initialViewMode={map.viewMode}
        initialTokens={map.tokens}
        initialRoomToken={map.roomToken}
      />
    </main>
  );
}
