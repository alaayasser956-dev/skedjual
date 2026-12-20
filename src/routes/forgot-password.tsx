import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShaderBackground } from "@/components/ShaderBackground";
import { toast } from "sonner";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({
    meta: [
      { title: "Reset password — Skedjual" },
      { name: "description", content: "Reset your Skedjual account password." },
    ],
  }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    // Always send users back to the production site to reset, not the lovable preview host.
    const host = window.location.hostname;
    const isPreview = host.includes("lovable.app") || host.includes("lovableproject.com") || host === "localhost";
    const origin = isPreview ? "https://skedjual.com" : window.location.origin;
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/reset-password`,
    });
    setLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setSent(true);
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
          {sent ? (
            <div className="text-center">
              <div className="mx-auto h-12 w-12 rounded-full bg-success/15 flex items-center justify-center mb-4">
                <CheckCircle2 className="h-6 w-6 text-success" />
              </div>
              <h1 className="text-2xl font-semibold tracking-tight">Check your email</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                If an account exists for <span className="text-foreground">{email}</span>, we sent a password reset link. Open it to set a new password.
              </p>
              <Button asChild className="mt-6 w-full rounded-xl">
                <Link to="/login">Back to log in</Link>
              </Button>
            </div>
          ) : (
            <>
              <h1 className="text-2xl font-semibold tracking-tight">Forgot your password?</h1>
              <p className="mt-1 text-sm text-muted-foreground">Enter your email and we'll send a reset link.</p>

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl" />
                </div>
                <Button type="submit" disabled={loading} className="w-full rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90 shadow-glow h-11">
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send reset link"}
                </Button>
              </form>

              <p className="mt-6 text-center text-sm text-muted-foreground">
                Remembered it? <Link to="/login" className="text-foreground underline-offset-4 hover:underline">Back to log in</Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
