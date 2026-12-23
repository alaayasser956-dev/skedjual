import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { StudioGate } from "@/components/studio/StudioGate";
import { StudioToday } from "@/components/studio/StudioToday";

export const Route = createFileRoute("/dashboard/studio/")({
  head: () => ({ meta: [{ title: "Today | SKEDJUAL" }] }),
  component: () => <StudioGate><InstructorToday /></StudioGate>,
});

/** Instructors start here. The studio's own team has the same page as Today. */
function InstructorToday() {
  const { instructor } = useAuth();
  return instructor ? <StudioToday /> : <Navigate to="/dashboard" replace />;
}
