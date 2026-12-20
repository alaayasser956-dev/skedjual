import type { ReactNode } from "react";
import { Dumbbell, Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";

/** Shows Studios pages only to businesses the platform admin enabled; the database enforces the same rule. */
export function StudioGate({ children, staffOnly = false }: { children: ReactNode; staffOnly?: boolean }) {
  const { loading, profile, isStudio, instructor } = useAuth();
  if (loading || !profile) {
    return <div className="flex justify-center py-20"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  }
  if (!isStudio || (staffOnly && instructor)) {
    return (
      <div className="glass rounded-2xl p-10 text-center max-w-lg mx-auto mt-10">
        <div className="mx-auto h-12 w-12 rounded-full bg-secondary flex items-center justify-center mb-4"><Dumbbell className="h-6 w-6" /></div>
        <h1 className="text-xl font-semibold">{isStudio ? "Not available for instructor accounts" : "Skedjual Studios isn't enabled"}</h1>
        <p className="text-sm text-muted-foreground mt-2">
          {isStudio ? "Ask the studio owner if you need this." : "Classes, packages and attendance are part of Skedjual Studios. Contact Skedjual to turn it on for this business."}
        </p>
      </div>
    );
  }
  return <>{children}</>;
}

export function StudioHeader({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-start gap-4 mb-6 md:mb-8">
      <div className="min-w-0">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>
      </div>
      {children && <div className="flex items-center sm:justify-end gap-2 flex-wrap">{children}</div>}
    </div>
  );
}
