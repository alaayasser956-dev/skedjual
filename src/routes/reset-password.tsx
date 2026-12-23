import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { callServer } from "@/lib/call-server";
import { teamMarkJoined } from "@/lib/team.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShaderBackground } from "@/components/ShaderBackground";
import { toast } from "sonner";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Set new password — Skedjual" },
      { name: "description", content: "Choose a new password for your Skedjual account." },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const readyRef = useRef(false);

  useEffect(() => {
    // Supabase parses the recovery tokens from the URL hash automatically.
    // We just need to wait for a session to be established before allowing updates.
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        readyRef.current = true;
        setReady(true);
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session)) {
        readyRef.current = true;
        setReady(true);
        setLinkError(null);
      }
    });
    // An expired or already-used link comes back with an error instead of a session
    // (e.g. #error=access_denied&error_code=otp_expired). Without this the page would
    // say "Verifying..." forever.
    const params = new URLSearchParams(window.location.hash.slice(1) || window.location.search);
    const urlError = params.get("error_description") || params.get("error");
    const hasToken = params.has("access_token") || params.has("code") || params.has("token_hash");
    if (urlError) {
      setLinkError(urlError.replace(/\+/g, " "));
    }
    const timer = window.setTimeout(() => {
      if (!readyRef.current) {
        setLinkError((e) => e ?? (hasToken ? "We couldn't verify this reset link." : "This reset link is missing or incomplete."));
      }
    }, hasToken ? 8000 : 2500);
    return () => {
      window.clearTimeout(timer);
      sub.subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return toast.error("Use at least 8 characters");
    if (password !== confirm) return toast.error("Passwords don't match.");
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setLoading(false);
      return toast.error(error.message);
    }
    // Only tidies up an unused team invitation, so a failure must not block the new password.
    await callServer(teamMarkJoined()).catch(() => {});
    setLoading(false);
    toast.success("Password updated. Please log in.");
    await supabase.auth.signOut();
    navigate({ to: "/login" });
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center px-4">
      <ShaderBackground />
      <div className="relative w-full max-w-md">
        <Link to="/" className="flex items-center justify-center mb-8">
          <span className="text-2xl leading-none tracking-[0.08em] font-black uppercase" style={{ fontFamily: '"Big Shoulders Display", "Anton", "Arial Narrow", sans-serif' }}>
            SKEDJUAL
          </span>
        </Link>

        <div className="glass-strong rounded-2xl p-8 shadow-elegant">
          <h1 className="text-2xl font-semibold tracking-tight">Set a new password</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {ready ? "Choose a strong password you'll remember." : linkError ? "This link is invalid or has expired." : "Verifying your reset link..."}
          </p>
          {!ready && linkError && (
            <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
              <p className="text-destructive">{linkError}</p>
              <p className="mt-1 text-muted-foreground">
                Reset links work once and expire after a while.{" "}
                <Link to="/forgot-password" className="font-medium text-foreground underline underline-offset-2">
                  Send a new link
                </Link>
              </p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="pw">New password</Label>
              <Input id="pw" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pw2">Confirm password</Label>
              <Input id="pw2" type="password" required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} className="rounded-xl" />
            </div>
            <Button type="submit" disabled={loading || !ready} className="w-full rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90 shadow-glow h-11">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Update password"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
