import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ShaderBackground } from "@/components/ShaderBackground";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/confirm")({
  validateSearch: (s: Record<string, unknown>) => ({ token: (s.token as string) || "" }),
  component: ConfirmPage,
});

function ConfirmPage() {
  const { token } = useSearch({ from: "/confirm" });
  const [state, setState] = useState<"loading" | "ok" | "err">("loading");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!token) { setState("err"); setMsg("Missing confirmation token."); return; }
    (async () => {
      // Find booking by token (read with anon-permitted RPC — for simplicity we use update directly)
      const { data, error } = await supabase
        .from("bookings")
        .update({ reminder_confirmed_at: new Date().toISOString() })
        .eq("confirmation_token", token)
        .select("customer_name, starts_at")
        .maybeSingle();
      if (error || !data) {
        setState("err");
        setMsg("We couldn't find that booking. The link may have expired.");
      } else {
        setState("ok");
        setMsg(`Thanks ${data.customer_name}! Your appointment is confirmed.`);
      }
    })();
  }, [token]);

  return (
    <div className="relative min-h-screen flex items-center justify-center px-4">
      <ShaderBackground />
      <div className="relative glass-strong rounded-2xl p-10 max-w-md w-full text-center">
        {state === "loading" && <Loader2 className="h-10 w-10 animate-spin text-muted-foreground mx-auto" />}
        {state === "ok" && (
          <>
            <CheckCircle2 className="h-12 w-12 text-success mx-auto mb-4" />
            <h1 className="text-2xl font-semibold">Confirmed!</h1>
            <p className="text-muted-foreground mt-2">{msg}</p>
          </>
        )}
        {state === "err" && (
          <>
            <XCircle className="h-12 w-12 text-destructive mx-auto mb-4" />
            <h1 className="text-2xl font-semibold">Couldn't confirm</h1>
            <p className="text-muted-foreground mt-2">{msg}</p>
          </>
        )}
        <Button asChild className="mt-6 rounded-xl"><a href="/">Back to home</a></Button>
      </div>
    </div>
  );
}
