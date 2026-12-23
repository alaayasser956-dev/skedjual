import { useState, type FormEvent } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { supabase } from "@/lib/data-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export function ChangePassword() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return toast.error("Use at least 8 characters");
    if (password !== confirm) return toast.error("The two passwords do not match");
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) return toast.error(error.message);
    setPassword(""); setConfirm("");
    toast.success("Password changed");
  };

  return (
    <section className="glass-strong rounded-2xl p-6">
      <h2 className="font-semibold flex items-center gap-2"><KeyRound className="h-4 w-4" /> Change your password</h2>
      <p className="text-xs text-muted-foreground mt-1 mb-5">Updates the password you use to sign in.</p>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="newpw">New password</Label>
            <Input id="newpw" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="confpw">Confirm password</Label>
            <Input id="confpw" type="password" autoComplete="new-password" minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} className="rounded-xl" />
          </div>
        </div>
        <div className="flex justify-end">
          <Button type="submit" disabled={saving} variant="outline" className="rounded-xl">
            {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null} Update password
          </Button>
        </div>
      </form>
    </section>
  );
}
