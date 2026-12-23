import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { callServer } from "@/lib/call-server";
import { exitDemoMode } from "@/lib/demo/demo-mode";
import { teamAcceptInvite, teamReadInvite } from "@/lib/team.functions";
import { ShaderBackground } from "@/components/ShaderBackground";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/join")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { t?: string } => (typeof search.t === "string" ? { t: search.t } : {}),
  head: () => ({
    meta: [
      { title: "Join your team — Skedjual" },
      { name: "robots", content: "noindex" },
      // The address holds a secret, so it is never passed on to other sites.
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: JoinPage,
});

type Invite = Awaited<ReturnType<typeof teamReadInvite>>;

function JoinPage() {
  const { t: token = "" } = Route.useSearch();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [failed, setFailed] = useState(false);
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    exitDemoMode();
    if (token.length < 32) return setInvite({ valid: false });
    callServer(teamReadInvite({ data: { token } })).then(setInvite, () => setFailed(true));
  }, [token]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return toast.error("Use at least 8 characters");
    setSaving(true);
    try {
      const res = await callServer(teamAcceptInvite({ data: { token, password } }));
      if (!res.ok) {
        setSaving(false);
        return toast.error(res.reason);
      }
      const { error } = await supabase.auth.signInWithPassword({ email: res.email, password });
      if (error) {
        toast.success("Password saved. Please log in.");
        return navigate({ to: "/login" });
      }
      toast.success("You're in");
      navigate({ to: "/dashboard", replace: true });
    } catch (err) {
      setSaving(false);
      toast.error(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4">
      <ShaderBackground />
      <div className="relative w-full max-w-md">
        <Link to="/" className="mb-8 flex items-center justify-center">
          <span className="text-2xl font-black uppercase leading-none tracking-[0.08em]" style={{ fontFamily: '"Big Shoulders Display", "Anton", "Arial Narrow", sans-serif' }}>SKEDJUAL</span>
        </Link>
        <div className="glass-strong rounded-2xl p-8 shadow-elegant">
          {failed ? (
            <Message title="We couldn't check this link" text="Check your connection, then try again." action={<Button className="w-full rounded-xl" onClick={() => window.location.reload()}>Try again</Button>} />
          ) : !invite ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Checking your link…</p>
          ) : !invite.valid ? (
            <Message title="This link no longer works" text="It has expired, was already used, or was replaced by a newer one. Ask the business owner for a new link."
              action={<Button asChild variant="outline" className="w-full rounded-xl"><Link to="/login">Go to log in</Link></Button>} />
          ) : (
            <>
              <h1 className="text-2xl font-semibold tracking-tight">{invite.joined ? "Choose a new password" : `Join ${invite.businessName}`}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{invite.joined ? `For your ${invite.businessName} login.` : "Choose a password to get started."}</p>
              <form onSubmit={submit} className="mt-6 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="j-email">Email</Label>
                  <Input id="j-email" type="email" autoComplete="username" readOnly value={invite.email} className="rounded-xl text-muted-foreground" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="j-pw">Password</Label>
                  <Input id="j-pw" type="password" autoComplete="new-password" autoFocus required minLength={8} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-xl" />
                  <p className="text-xs text-muted-foreground">At least 8 characters.</p>
                </div>
                <Button type="submit" disabled={saving} className="h-11 w-full rounded-xl">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : invite.joined ? "Save and log in" : "Join"}</Button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Message({ title, text, action }: { title: string; text: string; action: React.ReactNode }) {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mb-6 mt-2 text-sm text-muted-foreground">{text}</p>
      {action}
    </>
  );
}
