import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/data-client";
import { fetchAllRows } from "@/lib/fetch-all";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ClientLite { id: string; name: string; email: string | null; phone: string | null; client_code: string | null }
/** Who the booking is already for, when changing one. */
export interface Contact { name: string; email: string; phone: string }

const digits = (v: string | null) => (v ?? "").replace(/\D/g, "");

/** The client part of a booking form: an existing client, or a new one typed in. */
export function useClientPicker(bizId: string, initial?: Contact) {
  const [clients, setClients] = useState<ClientLite[]>([]);
  const [client, setClient] = useState<ClientLite | null>(null);
  const [name, setName] = useState(initial?.name ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");

  useEffect(() => {
    if (!bizId) return;
    void fetchAllRows((from, to) =>
      supabase.from("imported_clients").select("id, name, email, phone, client_code").eq("user_id", bizId)
        .order("client_seq", { ascending: true }).order("id").range(from, to),
    ).then(({ data }) => setClients(data as ClientLite[]));
  }, [bizId]);

  const matches = useMemo(() => {
    const q = name.trim().toLowerCase();
    if (client || q.length < 2 || name === initial?.name) return [];
    const d = digits(q);
    return clients
      .filter((c) => [c.name, c.email, c.client_code].some((v) => v?.toLowerCase().includes(q)) || (d.length >= 3 && digits(c.phone).includes(d)))
      .slice(0, 5);
  }, [clients, client, name, initial?.name]);

  /**
   * The client record this booking belongs to. With an email the database finds or
   * creates it; without one it is done here, because a blank email cannot identify anyone.
   */
  const findClient = async (): Promise<{ id: string | null; error?: string }> => {
    if (client) return { id: client.id };
    if (email.trim()) return { id: null };
    const d = digits(phone);
    const byPhone = d.length >= 7;
    if (byPhone) {
      // Looks through every client of the business, including ones this account can't open, so nobody is added twice.
      const { data: match, error: matchError } = await supabase.rpc("find_client_by_phone", { p_owner: bizId, p_phone: phone });
      if (matchError) return { id: null, error: matchError.message };
      if (match) return { id: match };
    } else {
      const { data: found, error: findError } = await supabase.from("imported_clients").select("id").eq("user_id", bizId)
        .eq("name_key", name.trim().toLowerCase()).order("created_at").limit(1);
      if (findError) return { id: null, error: findError.message };
      if (found?.[0]) return { id: found[0].id };
    }
    const { data: added, error } = await supabase.from("imported_clients")
      .insert({ user_id: bizId, name: name.trim(), email: null, phone: phone.trim() || null }).select("id").single();
    return error ? { id: null, error: error.message } : { id: added.id };
  };

  const contact = {
    name: client?.name ?? name.trim(),
    email: (client ? client.email ?? "" : email).trim(),
    phone: (client ? client.phone ?? "" : phone).trim(),
  };
  return { client, setClient, name, setName, phone, setPhone, email, setEmail, matches, findClient, contact, ready: !!client || !!name.trim() };
}

export function ClientPicker({ picker }: { picker: ReturnType<typeof useClientPicker> }) {
  const { client, setClient, name, setName, phone, setPhone, email, setEmail, matches } = picker;
  return client ? (
    <div className="space-y-2">
      <p className="text-sm font-medium">Client</p>
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-border p-3 pl-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{client.name}</p>
          <p className="truncate text-xs text-muted-foreground">{[client.phone, client.email].filter(Boolean).join(" · ") || client.client_code}</p>
        </div>
        <Button type="button" size="sm" variant="ghost" className="rounded-lg" onClick={() => { setClient(null); setName(""); }}>Change</Button>
      </div>
    </div>
  ) : (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="bk-name">Client</Label>
        <Input id="bk-name" autoFocus required maxLength={200} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} placeholder="Type a name or phone number" className="rounded-xl" />
        {matches.length > 0 && (
          <div className="overflow-hidden rounded-2xl border border-border">
            <p className="px-4 pb-1 pt-2.5 text-xs text-muted-foreground">Your clients</p>
            {matches.map((c) => (
              <button key={c.id} type="button" onClick={() => setClient(c)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-secondary">
                <span className="truncate font-medium">{c.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{c.phone || c.client_code}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Input type="tel" aria-label="Phone (optional)" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone (optional)" className="rounded-xl" />
        <Input type="email" aria-label="Email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email (optional)" className="rounded-xl" />
      </div>
    </div>
  );
}
