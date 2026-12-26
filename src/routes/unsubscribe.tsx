import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/unsubscribe")({
  head: () => ({ meta: [{ title: "Email preferences" }, { name: "robots", content: "noindex" }, { name: "referrer", content: "no-referrer" }] }),
  component: UnsubscribePage,
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === "string" ? search.token : "",
  }),
});

type State = "loading" | "ready" | "already" | "invalid" | "submitting" | "done" | "error";
const ENDPOINT = "/api/public/unsubscribe";

async function ask(request: Promise<Response>): Promise<State> {
  try {
    const { status } = (await (await request).json()) as { status?: State };
    return status ?? "error";
  } catch {
    return "error";
  }
}

function UnsubscribePage() {
  const { token } = Route.useSearch();
  const [state, setState] = useState<State>("loading");

  useEffect(() => {
    if (!token) return setState("invalid");
    void ask(fetch(`${ENDPOINT}?token=${encodeURIComponent(token)}`)).then(setState);
  }, [token]);

  const confirm = async () => {
    setState("submitting");
    setState(await ask(fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })));
  };

  return (
    <main className="min-h-screen flex items-center justify-center px-4 bg-background">
      <div className="max-w-md w-full bg-card border rounded-lg p-8 text-center space-y-4">
        <h1 className="text-2xl font-semibold">Email preferences</h1>
        {state === "loading" && <p className="text-muted-foreground">Checking your link…</p>}
        {state === "ready" && (
          <>
            <p className="text-muted-foreground">
              Stop review requests and other optional emails? Emails about your bookings will still arrive.
            </p>
            <Button onClick={confirm} className="w-full">Confirm unsubscribe</Button>
          </>
        )}
        {state === "submitting" && <p className="text-muted-foreground">Processing…</p>}
        {state === "done" && (
          <p className="text-foreground">You're unsubscribed. Emails about your bookings will still arrive.</p>
        )}
        {state === "already" && (
          <p className="text-muted-foreground">This address is already unsubscribed.</p>
        )}
        {state === "invalid" && (
          <p className="text-destructive">This link doesn't work. Open the link from the latest email you got.</p>
        )}
        {state === "error" && (
          <p className="text-destructive">Something went wrong. Please try again later.</p>
        )}
      </div>
    </main>
  );
}
