import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { exitDemoMode } from "@/lib/demo/demo-mode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShaderBackground } from "@/components/ShaderBackground";
import { toast } from "sonner";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Log in — Skedjual" },
      { name: "description", content: "Log in to your Skedjual account." },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    exitDemoMode();
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: "/dashboard" });
    });
  }, [navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const { data: signInData, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setLoading(false);
      toast.error(error.message);
      return;
    }
    // Check approval & active status
    const uid = signInData.user?.id;
    if (uid) {
      const { data: prof } = await supabase
        .from("profiles")
        .select("approval_status, is_active")
        .eq("id", uid)
        .maybeSingle();
      if (prof && (prof.approval_status !== "approved" || !prof.is_active)) {
        await supabase.auth.signOut();
        setLoading(false);
        if (prof.approval_status === "pending") {
          toast.error("Your account is pending admin approval.");
        } else if (prof.approval_status === "rejected") {
          toast.error("Your access request was rejected.");
        } else {
          toast.error("Your account has been deactivated. Contact the admin.");
        }
        return;
      }
    }
    setLoading(false);
    toast.success("Welcome back!");
    navigate({ to: "/dashboard" });
  };


  return (
    <div className="relative min-h-screen flex items-center justify-center px-4">
      <ShaderBackground />
      <div className="relative w-full max-w-md">
        <Link to="/" className="flex items-center justify-center mb-8">
          <span
            className="text-4xl sm:text-5xl leading-none tracking-[0.08em] font-black uppercase"
            style={{ fontFamily: '"Big Shoulders Display", "Anton", "Arial Narrow", sans-serif' }}
          >
            SKEDJUAL
          </span>
        </Link>

        <div className="glass-strong rounded-2xl p-8 shadow-elegant">
          <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
          <p className="mt-1 text-sm text-muted-foreground">Log in to manage your bookings.</p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl" />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="password">Password</Label>
                <Link to="/forgot-password" className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">Forgot password?</Link>
              </div>
              <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-xl" />
            </div>
            <Button type="submit" disabled={loading} className="w-full rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90 shadow-glow h-11">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Log in"}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Don't have an account? <Link to="/signup" className="text-foreground underline-offset-4 hover:underline">Request access</Link>
          </p>

        </div>
      </div>
    </div>
  );
}
