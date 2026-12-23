import { createFileRoute } from "@tanstack/react-router";
import { sharePreview } from "@/lib/share-preview";
import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { enterDemoMode } from "@/lib/demo/demo-mode";
import { resetDemoDb } from "@/lib/demo/mock-supabase";

export const Route = createFileRoute("/demo")({
  head: () => ({
    meta: [
      { title: "Live demo — Skedjual" },
      { name: "description", content: "Explore the real Skedjual dashboard with a sample business. No account needed." },
      { property: "og:title", content: "Try the Skedjual live demo" },
      { property: "og:description", content: "The full dashboard with a sample business — bookings, clients, services and settings. No account needed." },
      { property: "og:type", content: "website" },
      ...sharePreview,
    ],
  }),
  component: DemoEntry,
});

function DemoEntry() {
  useEffect(() => {
    // Start from fresh fictional data, then open the real dashboard against it (full load so sign-in state starts clean).
    resetDemoDb();
    enterDemoMode();
    window.location.replace("/dashboard");
  }, []);
  return (
    <div className="min-h-screen flex items-center justify-center gap-3 text-sm text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" /> Opening the live demo…
    </div>
  );
}
