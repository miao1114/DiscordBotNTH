import { redirect } from "next/navigation";
import FormationBuilder from "@/components/formation/FormationBuilder";
import { getSessionFromCookies } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function EventFormationPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  const session = await getSessionFromCookies();

  if (!session) {
    redirect(`/api/auth/login?next=${encodeURIComponent(`/events/${eventId}`)}`);
  }

  return <FormationBuilder eventId={eventId} />;
}
