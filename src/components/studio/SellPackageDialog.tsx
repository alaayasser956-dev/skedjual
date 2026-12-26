import { useEffect, useState } from "react";
import { addDays, format } from "date-fns";
import { Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { formatMoney } from "@/lib/currency";
import { packageSessionsLabel, studioErrorMessage, type StudioPackage } from "@/lib/studio";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { bizDate } from "@/lib/business-clock";

/** Sells one of the studio's packages to a client. `suggestedId` preselects what they had before. */
export function SellPackageDialog({ client, suggestedId, onClose, onSold }: {
  client: { id: string; name: string } | null;
  suggestedId?: string | null | undefined;
  onClose: () => void;
  onSold: () => void;
}) {
  const { businessId, profile } = useAuth();
  const currency = profile?.currency ?? "USD";
  const [packages, setPackages] = useState<StudioPackage[] | null>(null);
  const [pick, setPick] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!client?.id || !businessId) return;
    setPackages(null); setPick("");
    void supabase.from("studio_packages").select("id, name, description, sessions_count, validity_days, price_cents, is_active, sort_order")
      .eq("user_id", businessId).eq("is_active", true).order("sort_order").order("name")
      .then(({ data }) => {
        const list = (data ?? []) as StudioPackage[];
        setPackages(list);
        setPick(list.find((p) => p.id === suggestedId)?.id ?? (list.length === 1 ? list[0].id : ""));
      });
  }, [client?.id, businessId, suggestedId]);

  const sell = async () => {
    if (!client || !pick) return;
    setSaving(true);
    const { error } = await supabase.rpc("studio_assign_package", { p_client_id: client.id, p_package_id: pick });
    setSaving(false);
    if (error) return toast.error(studioErrorMessage(error));
    toast.success(`${packages?.find((p) => p.id === pick)?.name ?? "Package"} added for ${client.name}`);
    onSold();
    onClose();
  };

  return (
    <Dialog open={!!client} onOpenChange={(v) => { if (!v && !saving) onClose(); }}>
      <DialogContent className="glass-strong max-h-[90dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Sell a package to {client?.name}</DialogTitle>
          <DialogDescription>It starts today. Take the payment the way you usually do.</DialogDescription>
        </DialogHeader>
        {!packages ? <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        : packages.length === 0 ? (
          <div className="py-4 text-sm text-muted-foreground">
            <p>You have no packages to sell yet.</p>
            <Button asChild variant="outline" className="mt-3 rounded-xl"><Link to="/dashboard/studio/packages">Create a package</Link></Button>
          </div>
        ) : (
          <fieldset className="space-y-2">
            <legend className="sr-only">Package</legend>
            {packages.map((p) => (
              <label key={p.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${pick === p.id ? "border-primary bg-secondary/60" : "border-border hover:bg-secondary/40"}`}>
                <input type="radio" name="sell-package" value={p.id} checked={pick === p.id} onChange={() => setPick(p.id)} className="h-4 w-4 shrink-0 accent-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{p.name}</span>
                  <span className="block text-xs text-muted-foreground">{packageSessionsLabel(p)}{p.validity_days ? `, until ${format(addDays(bizDate(), p.validity_days), "MMM d")}` : ", no end date"}</span>
                </span>
                <span className="shrink-0 text-sm font-semibold">{formatMoney(p.price_cents, currency)}</span>
              </label>
            ))}
          </fieldset>
        )}
        {!!packages?.length && (
          <DialogFooter>
            <Button type="button" variant="ghost" className="rounded-xl" onClick={onClose}>Cancel</Button>
            <Button disabled={!pick || saving} onClick={() => void sell()} className="rounded-xl">{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Sell package</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
