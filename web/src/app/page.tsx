import DashboardHome from "@/components/DashboardHome";
import { getSessionFromCookies } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ auth_error?: string }>;
}) {
  const [session, sp] = await Promise.all([
    getSessionFromCookies(),
    searchParams,
  ]);

  return (
    <DashboardHome
      initialUser={session}
      authError={typeof sp.auth_error === "string" ? sp.auth_error : null}
    />
  );
}
