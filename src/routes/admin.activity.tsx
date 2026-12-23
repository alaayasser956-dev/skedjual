import { createFileRoute } from "@tanstack/react-router";
import { ActivityList } from "@/components/admin/ActivityList";
import { PageHeader } from "@/components/admin/AdminUi";

export const Route = createFileRoute("/admin/activity")({
  component: ActivityPage,
});

function ActivityPage() {
  return (
    <div>
      <PageHeader title="Activity" sub="Who opened, changed or deleted an account." />
      <div className="rounded-2xl border border-border bg-card px-4 py-1 sm:px-5"><ActivityList /></div>
    </div>
  );
}
