import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { PeopleManager } from "@/components/people/PeopleManager";
import { StudioGate, StudioHeader } from "@/components/studio/StudioGate";
import { StudioPay } from "@/components/studio/StudioPay";

export const Route = createFileRoute("/dashboard/studio/team")({
  head: () => ({ meta: [{ title: "Team | SKEDJUAL" }] }),
  component: () => <StudioGate staffOnly><TeamPage /></StudioGate>,
});

function TeamPage() {
  const { profile } = useAuth();
  const payOn = profile?.features?.studio_commission_enabled !== false;
  // A new person or pay rate changes the pay list below.
  const [version, setVersion] = useState(0);
  return (
    <div className="mx-auto w-full max-w-4xl">
      <StudioHeader title="Team" subtitle={payOn ? "Who teaches, who signs in, and what they earn." : "Who teaches and who signs in."} />
      <div className="space-y-4">
        <PeopleManager onChanged={() => setVersion((v) => v + 1)} />
        {payOn && <StudioPay version={version} />}
      </div>
    </div>
  );
}
