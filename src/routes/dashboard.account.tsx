import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { roleOf, TEAM_ROLES } from "@/lib/team-access";
import { ChangePassword } from "@/components/ChangePassword";

export const Route = createFileRoute("/dashboard/account")({
  head: () => ({ meta: [{ title: "Your account — Skedjual" }] }),
  component: AccountPage,
});

/** The signed-in person's own login. Everyone can open it, whatever else they can see. */
function AccountPage() {
  const { user, profile, membership, instructor } = useAuth();
  const role = instructor ? "Instructor" : membership ? TEAM_ROLES.find((r) => r.id === roleOf(membership))?.label : "Owner";
  const rows = [
    ["Name", membership ? membership.full_name : instructor ? instructor.name : profile?.full_name],
    ["Email", user?.email],
    ["Business", profile?.business_name],
    ["Role", role === "Custom" ? "Team member" : role],
  ].filter((r): r is [string, string] => !!r[1]);
  return (
    <div className="mx-auto w-full max-w-2xl pb-10">
      <h1 className="mb-7 text-2xl font-semibold tracking-tight md:mb-9 md:text-3xl xl:text-4xl">Your account</h1>
      <section className="glass-strong mb-6 rounded-2xl px-6 py-3">
        <dl className="divide-y divide-border">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 py-3 text-sm">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words text-right font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <ChangePassword />
    </div>
  );
}
