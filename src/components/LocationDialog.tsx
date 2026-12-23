import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import type { BusinessLocation } from "@/lib/services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Adds or edits one location. Mount it fresh for each opening. */
export function LocationDialog({ editing, bizId, onClose, onSaved }: { editing: BusinessLocation | null; bizId: string; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(editing?.name ?? "");
  const [address, setAddress] = useState(editing?.address ?? "");
  const [maps, setMaps] = useState(editing?.maps_url ?? "");
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return void toast.error("Give the location a name");
    const payload = { user_id: bizId, name: name.trim(), address: address.trim() || null, maps_url: maps.trim() || null };
    setSaving(true);
    const { error } = editing
      ? await supabase.from("locations").update(payload).eq("id", editing.id)
      : await supabase.from("locations").insert(payload);
    setSaving(false);
    if (error) return void toast.error(error.message);
    toast.success(editing ? "Location updated" : "Location added");
    onClose();
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent aria-describedby={undefined} className="glass-strong">
        <DialogHeader><DialogTitle>{editing ? "Edit location" : "New location"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="lname">Name</Label>
            <Input id="lname" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Downtown branch" className="rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="laddr">Address</Label>
            <Input id="laddr" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="123 Main St, Suite 4, City" className="rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lmaps">Google Maps link</Label>
            <Input id="lmaps" type="url" value={maps} onChange={(e) => setMaps(e.target.value)} placeholder="https://maps.google.com/?q=..." className="rounded-xl" />
            <p className="text-xs text-muted-foreground">In Google Maps, find this branch, tap Share, then Copy link. We send it with booking confirmations.</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving} className="rounded-xl">{editing ? "Save" : "Create"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
