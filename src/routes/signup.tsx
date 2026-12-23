import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { sharePreview } from "@/lib/share-preview";
import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { exitDemoMode } from "@/lib/demo/demo-mode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShaderBackground } from "@/components/ShaderBackground";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { requestAccess } from "@/lib/access-request.functions";

export const Route = createFileRoute("/signup")({
  head: () => ({
    meta: [
      { title: "Request access — Skedjual" },
      { name: "description", content: "Request access to Skedjual. New accounts require admin approval." },
      { property: "og:title", content: "Request access — Skedjual" },
      { property: "og:description", content: "Request your Skedjual business account for bookings, clients, and team management." },
      { property: "og:type", content: "website" },
      ...sharePreview,
    ],
  }),
  component: RequestAccessPage,
});

function RequestAccessPage() {
  const navigate = useNavigate();
  const submitAccessRequest = useServerFn(requestAccess);
  const [businessName, setBusinessName] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    exitDemoMode();
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: "/dashboard" });
    });
  }, [navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const result = await submitAccessRequest({ data: { businessName, fullName, email, password } });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setPassword("");
      setSubmitted(true);
      if (!result.notified) toast.warning("Request received. The notification email is delayed; your account is still pending review.");
    } catch {
      toast.error("We couldn't complete your request. Please try again.");
    } finally {
      setLoading(false);
    }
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
          {submitted ? (
            <div className="text-center">
              <div className="mx-auto h-12 w-12 rounded-full bg-success/15 flex items-center justify-center mb-4">
                <CheckCircle2 className="h-6 w-6 text-success" />
              </div>
              <h1 className="text-2xl font-semibold tracking-tight">Request received</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Your access request is pending admin approval. You'll be able to sign in once it's approved.
              </p>
              <Button asChild className="mt-6 w-full rounded-xl">
                <Link to="/">Back to home</Link>
              </Button>
            </div>
          ) : (
            <>
              <h1 className="text-2xl font-semibold tracking-tight">Request access</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                New accounts require admin approval. Fill in your details and we'll review your request.
              </p>

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="biz">Business name</Label>
                  <Input id="biz" required value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Acme Salon" className="rounded-xl" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="fn">Your name</Label>
                  <Input id="fn" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Jane Doe" className="rounded-xl" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Work email</Label>
                  <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@business.com" className="rounded-xl" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input id="password" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" className="rounded-xl" />
                </div>
                <Button type="submit" disabled={loading} className="w-full rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90 shadow-glow h-11">
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Submit request"}
                </Button>
              </form>

              <p className="mt-6 text-center text-sm text-muted-foreground">
                Already approved? <Link to="/login" className="text-foreground underline-offset-4 hover:underline">Sign in</Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
