import FormationBuilder from "@/components/formation/FormationBuilder";
import { createDemoBuilderPayload } from "@/lib/demoMockData";

export const dynamic = "force-dynamic";

export default function DemoFormationPage() {
  const demoPayload = createDemoBuilderPayload();

  return (
    <FormationBuilder
      eventId={demoPayload.event.id}
      demoData={demoPayload}
      isDemoMode
    />
  );
}
