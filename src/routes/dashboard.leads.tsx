import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type KeyboardEvent } from "react";
import { ArrowDown, ArrowUp, Inbox, Loader2, Mail, Phone, Plus, Trash2, X } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  LEAD_QUESTION_TYPE_LABELS, MAX_LEAD_QUESTIONS, MAX_LEAD_RECIPIENTS, cleanRecipientEmails, newQuestionId, parseLeadQuestions, parsePageMode,
  type LeadPageMode, type LeadQuestion, type LeadQuestionType,
} from "@/lib/lead-form";

export const Route = createFileRoute("/dashboard/leads")({
  head: () => ({ meta: [
    { title: "Lead form — Skedjual" },
    { name: "description", content: "Collect sales leads and reserve meetings from your booking page." },
    { property: "og:title", content: "Lead form — Skedjual" },
    { property: "og:description", content: "Collect sales leads and reserve meetings from your booking page." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: LeadsPage,
});

interface FormSettings {
  page_mode: LeadPageMode;
  title: string;
  intro: string;
  submit_label: string;
  success_message: string;
  ask_phone: boolean;
  ask_meeting_time: boolean;
  questions: LeadQuestion[];
  notify_emails: string[];
}

interface LeadRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  answers: { question: string; answer: string }[];
  preferred_at: string | null;
  booking_id: string | null;
  status: "new" | "contacted" | "closed";
  created_at: string;
}

const DEFAULTS: FormSettings = {
  page_mode: "both",
  title: "Talk to our team",
  intro: "",
  submit_label: "Send request",
  success_message: "Thanks! Our team will contact you shortly.",
  ask_phone: true,
  ask_meeting_time: false,
  questions: [],
  notify_emails: [],
};

const STATUS_LABEL: Record<LeadRow["status"], string> = { new: "New", contacted: "Contacted", closed: "Closed" };

function LeadsPage() {
  const { profile, businessId, membership, loading } = useAuth();
  const allowed = profile?.lead_form_enabled === true && (!membership || membership.access === "full");

  if (loading || !profile) {
    return <div className="flex justify-center py-20"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  }
  if (!allowed || !businessId) {
    return (
      <div className="glass rounded-2xl p-10 text-center max-w-lg mx-auto mt-10">
        <div className="mx-auto h-12 w-12 rounded-full bg-secondary flex items-center justify-center mb-4"><Inbox className="h-6 w-6" /></div>
        <h1 className="text-xl font-semibold">The lead form isn't enabled</h1>
        <p className="text-sm text-muted-foreground mt-2">Contact Skedjual to turn on the lead form for this business.</p>
      </div>
    );
  }
  return (
    <div>
      <div className="mb-6 md:mb-8">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">Lead form</h1>
        <p className="text-sm text-muted-foreground mt-1">Collect sales leads and meeting requests from your booking page.</p>
      </div>
      <Tabs defaultValue="leads">
        <TabsList className="bg-secondary/60 mb-4">
          <TabsTrigger value="leads">Leads</TabsTrigger>
          <TabsTrigger value="setup">Form setup</TabsTrigger>
        </TabsList>
        <TabsContent value="leads"><LeadsList businessId={businessId} /></TabsContent>
        <TabsContent value="setup"><FormSetup businessId={businessId} /></TabsContent>
      </Tabs>
    </div>
  );
}

/* ---------------- Leads list ---------------- */

const PAGE = 50;

function LeadsList({ businessId }: { businessId: string }) {
  const [rows, setRows] = useState<LeadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [status, setStatus] = useState<"all" | LeadRow["status"]>("all");

  const load = async (offset = 0) => {
    setLoading(true);
    let q = supabase
      .from("lead_submissions")
      .select("id, name, email, phone, answers, preferred_at, booking_id, status, created_at")
      .eq("owner_id", businessId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + PAGE - 1);
    if (status !== "all") q = q.eq("status", status);
    const { data, error } = await q;
    setLoading(false);
    if (error) { toast.error("Couldn't load leads."); return; }
    const list = (data ?? []) as unknown as LeadRow[];
    setRows((prev) => (offset === 0 ? list : [...prev, ...list]));
    setHasMore(list.length === PAGE);
  };

  useEffect(() => { void load(0); }, [businessId, status]);

  const setLeadStatus = async (row: LeadRow, next: LeadRow["status"]) => {
    const { error } = await supabase.from("lead_submissions").update({ status: next }).eq("id", row.id);
    if (error) return toast.error("Couldn't update the lead.");
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: next } : r)));
  };

  const remove = async (row: LeadRow) => {
    if (!window.confirm(`Delete the lead from ${row.name}?`)) return;
    const { error } = await supabase.from("lead_submissions").delete().eq("id", row.id);
    if (error) return toast.error("Couldn't delete the lead.");
    setRows((prev) => prev.filter((r) => r.id !== row.id));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Label className="text-sm">Show</Label>
        <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
          <SelectTrigger className="rounded-xl w-[180px]" aria-label="Filter leads by status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All leads</SelectItem>
            <SelectItem value="new">New</SelectItem>
            <SelectItem value="contacted">Contacted</SelectItem>
            <SelectItem value="closed">Closed</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {loading && rows.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center text-sm text-muted-foreground">Loading…</div>
      ) : rows.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center text-sm text-muted-foreground">No leads yet. Requests from your booking page will appear here.</div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-3">
          {rows.map((r) => (
            <article key={r.id} className="glass-strong rounded-2xl p-4 md:p-5 min-w-0">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-start">
                <div className="min-w-0">
                  <p className="font-semibold truncate">{r.name}</p>
                  <p className="text-xs text-muted-foreground">{format(new Date(r.created_at), "MMM d, yyyy · h:mm a")}</p>
                </div>
                <Select value={r.status} onValueChange={(v) => setLeadStatus(r, v as LeadRow["status"])}>
                  <SelectTrigger className="rounded-xl h-8 w-[130px] text-xs" aria-label={`Status for ${r.name}`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(STATUS_LABEL) as LeadRow["status"][]).map((k) => <SelectItem key={k} value={k}>{STATUS_LABEL[k]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="mt-3 space-y-1 text-sm">
                <a href={`mailto:${r.email}`} className="flex items-center gap-2 text-primary hover:underline break-all"><Mail className="h-3.5 w-3.5 shrink-0" />{r.email}</a>
                {r.phone && <a href={`tel:${r.phone}`} className="flex items-center gap-2 hover:underline"><Phone className="h-3.5 w-3.5 shrink-0" />{r.phone}</a>}
                {r.preferred_at && <p><span className="text-muted-foreground">{r.booking_id ? "Reserved meeting:" : "Preferred meeting:"}</span> {format(new Date(r.preferred_at), "EEE, MMM d · h:mm a")}</p>}
              </div>
              {Array.isArray(r.answers) && r.answers.length > 0 && (
                <dl className="mt-3 pt-3 border-t border-border space-y-2 text-sm">
                  {r.answers.map((a, i) => (
                    <div key={i}>
                      <dt className="text-xs text-muted-foreground">{a.question}</dt>
                      <dd className="whitespace-pre-wrap break-words">{a.answer}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <div className="mt-3 flex justify-end">
                <Button size="sm" variant="ghost" onClick={() => remove(r)} className="text-destructive hover:text-destructive rounded-lg">
                  <Trash2 className="h-4 w-4 mr-1" /> Delete
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
      {hasMore && (
        <div className="flex justify-center">
          <Button variant="outline" disabled={loading} onClick={() => load(rows.length)} className="rounded-xl">{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Load more"}</Button>
        </div>
      )}
    </div>
  );
}

/* ---------------- Form setup ---------------- */

function FormSetup({ businessId }: { businessId: string }) {
  const [form, setForm] = useState<FormSettings>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [emailDraft, setEmailDraft] = useState("");

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("lead_forms")
        .select("page_mode, title, intro, submit_label, success_message, ask_phone, ask_meeting_time, questions, notify_emails")
        .eq("owner_id", businessId)
        .maybeSingle();
      if (data) {
        const d = data as unknown as Record<string, unknown>;
        setForm({
          page_mode: parsePageMode(d.page_mode),
          title: String(d.title ?? DEFAULTS.title),
          intro: String(d.intro ?? ""),
          submit_label: String(d.submit_label ?? DEFAULTS.submit_label),
          success_message: String(d.success_message ?? DEFAULTS.success_message),
          ask_phone: d.ask_phone !== false,
          ask_meeting_time: d.ask_meeting_time === true,
          questions: parseLeadQuestions(d.questions),
          notify_emails: Array.isArray(d.notify_emails) ? (d.notify_emails as string[]) : [],
        });
      }
      setLoaded(true);
    })();
  }, [businessId]);

  const set = <K extends keyof FormSettings>(key: K, value: FormSettings[K]) => setForm((f) => ({ ...f, [key]: value }));
  const updateQ = (id: string, patch: Partial<LeadQuestion>) =>
    set("questions", form.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  const moveQ = (index: number, dir: -1 | 1) => {
    const next = [...form.questions];
    const target = index + dir;
    const a = next[index];
    const b = next[target];
    if (!a || !b) return;
    next[index] = b;
    next[target] = a;
    set("questions", next);
  };
  const addQ = (type: LeadQuestionType) => {
    if (form.questions.length >= MAX_LEAD_QUESTIONS) return toast.error(`You can add up to ${MAX_LEAD_QUESTIONS} questions.`);
    set("questions", [...form.questions, { id: newQuestionId(), label: "", type, required: false, options: type === "select" ? ["Option 1", "Option 2"] : [] }]);
  };

  const addEmail = () => {
    const { emails, invalid } = cleanRecipientEmails([...form.notify_emails, ...emailDraft.split(/[,\s;]+/)]);
    if (invalid.length) return toast.error(`"${invalid[0]}" isn't a valid email.`);
    if (emails.length >= MAX_LEAD_RECIPIENTS && form.notify_emails.length + emailDraft.split(/[,\s;]+/).filter(Boolean).length > MAX_LEAD_RECIPIENTS) {
      toast.message(`Up to ${MAX_LEAD_RECIPIENTS} emails can receive requests.`);
    }
    set("notify_emails", emails);
    setEmailDraft("");
  };
  const onEmailKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); if (emailDraft.trim()) addEmail(); }
  };

  const save = async () => {
    for (const [i, q] of form.questions.entries()) {
      if (!q.label.trim()) return toast.error(`Question ${i + 1} needs a label.`);
      if (q.type === "select" && q.options.filter((o) => o.trim()).length === 0) return toast.error(`"${q.label}" needs at least one option.`);
    }
    if (!form.title.trim()) return toast.error("Add a form title.");
    let emails = form.notify_emails;
    if (emailDraft.trim()) {
      const cleaned = cleanRecipientEmails([...form.notify_emails, ...emailDraft.split(/[,\s;]+/)]);
      if (cleaned.invalid.length) return toast.error(`"${cleaned.invalid[0]}" isn't a valid email.`);
      emails = cleaned.emails;
      set("notify_emails", emails);
      setEmailDraft("");
    }
    setSaving(true);
    const questions = form.questions.map((q) => ({
      id: q.id,
      label: q.label.trim().slice(0, 200),
      type: q.type,
      required: q.required,
      options: q.type === "select" ? Array.from(new Set(q.options.map((o) => o.trim()).filter(Boolean))).slice(0, 50) : [],
    }));
    const { error } = await supabase.from("lead_forms").upsert({
      owner_id: businessId,
      page_mode: form.page_mode,
      title: form.title.trim().slice(0, 120),
      intro: form.intro.trim().slice(0, 1000),
      submit_label: (form.submit_label.trim() || "Send request").slice(0, 40),
      success_message: form.success_message.trim().slice(0, 500),
      ask_phone: form.ask_phone,
      ask_meeting_time: form.ask_meeting_time,
      questions,
      notify_emails: emails,
      updated_at: new Date().toISOString(),
    }, { onConflict: "owner_id" });
    setSaving(false);
    if (error) return toast.error("Couldn't save the lead form.");
    toast.success("Lead form saved");
  };

  if (!loaded) return <div className="glass rounded-2xl p-12 text-center text-sm text-muted-foreground">Loading…</div>;

  return (
    <div className="grid xl:grid-cols-12 gap-4">
      <section className="glass rounded-2xl p-5 xl:col-span-7 min-w-0 space-y-5">
        <div>
          <h2 className="font-semibold">Questions</h2>
          <p className="text-sm text-muted-foreground">Name and email are always asked. Add your own questions below.</p>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <ToggleRow label="Ask for a phone number" checked={form.ask_phone} onChange={(v) => set("ask_phone", v)} />
          <ToggleRow label="Let customers reserve a meeting time" checked={form.ask_meeting_time} onChange={(v) => set("ask_meeting_time", v)} />
        </div>

        {form.ask_meeting_time && <p className="text-xs text-muted-foreground">Customers choose from your scheduled services and their available times. Sending the form reserves a booking and saves the lead together.</p>}
        {form.questions.length === 0 && (
          <p className="text-sm text-muted-foreground rounded-xl border border-dashed border-border p-6 text-center">No custom questions yet.</p>
        )}
        <ol className="space-y-3">
          {form.questions.map((q, i) => (
            <li key={q.id} className="rounded-xl border border-border bg-background/40 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_170px] gap-3">
                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor={`q-${q.id}`}>Question {i + 1}</Label>
                  <Input id={`q-${q.id}`} value={q.label} maxLength={200} placeholder="e.g. Company name" onChange={(e) => updateQ(q.id, { label: e.target.value })} className="rounded-xl" />
                </div>
                <div className="space-y-1.5">
                  <Label>Answer type</Label>
                  <Select value={q.type} onValueChange={(v) => updateQ(q.id, { type: v as LeadQuestionType, options: v === "select" && q.options.length === 0 ? ["Option 1", "Option 2"] : q.options })}>
                    <SelectTrigger className="rounded-xl" aria-label={`Answer type for question ${i + 1}`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {(Object.keys(LEAD_QUESTION_TYPE_LABELS) as LeadQuestionType[]).map((t) => <SelectItem key={t} value={t}>{LEAD_QUESTION_TYPE_LABELS[t]}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {q.type === "select" && (
                <div className="space-y-1.5">
                  <Label htmlFor={`opts-${q.id}`}>Dropdown options <span className="text-muted-foreground font-normal">(one per line)</span></Label>
                  <Textarea id={`opts-${q.id}`} rows={3} value={q.options.join("\n")} onChange={(e) => updateQ(q.id, { options: e.target.value.split("\n") })} className="rounded-xl" />
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-sm">
                  <Switch checked={q.required} onCheckedChange={(v) => updateQ(q.id, { required: v })} aria-label={`Question ${i + 1} required`} /> Required
                </label>
                <div className="flex items-center gap-1">
                  <Button type="button" size="icon" variant="ghost" disabled={i === 0} onClick={() => moveQ(i, -1)} aria-label={`Move question ${i + 1} up`}><ArrowUp className="h-4 w-4" /></Button>
                  <Button type="button" size="icon" variant="ghost" disabled={i === form.questions.length - 1} onClick={() => moveQ(i, 1)} aria-label={`Move question ${i + 1} down`}><ArrowDown className="h-4 w-4" /></Button>
                  <Button type="button" size="icon" variant="ghost" onClick={() => set("questions", form.questions.filter((x) => x.id !== q.id))} aria-label={`Remove question ${i + 1}`} className="text-destructive hover:text-destructive"><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => addQ("text")} className="rounded-xl"><Plus className="h-4 w-4 mr-1" /> Text question</Button>
          <Button type="button" variant="outline" onClick={() => addQ("textarea")} className="rounded-xl"><Plus className="h-4 w-4 mr-1" /> Long text question</Button>
          <Button type="button" variant="outline" onClick={() => addQ("select")} className="rounded-xl"><Plus className="h-4 w-4 mr-1" /> Dropdown question</Button>
        </div>
      </section>

      <div className="xl:col-span-5 space-y-4 min-w-0">
        <section className="glass rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="font-semibold">Who receives requests</h2>
            <p className="text-sm text-muted-foreground">Each new request is emailed to these addresses (up to {MAX_LEAD_RECIPIENTS}).</p>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <Input type="email" aria-label="Add a recipient email" placeholder="sales@yourcompany.com" value={emailDraft} onChange={(e) => setEmailDraft(e.target.value)} onKeyDown={onEmailKey} className="rounded-xl" />
            <Button type="button" variant="outline" onClick={addEmail} disabled={!emailDraft.trim()} className="rounded-xl">Add</Button>
          </div>
          {form.notify_emails.length === 0 ? (
            <p className="text-xs text-warning">No one is set to receive requests yet — leads will still appear in the Leads tab.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {form.notify_emails.map((e) => (
                <li key={e} className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1 text-sm max-w-full">
                  <span className="truncate">{e}</span>
                  <button type="button" onClick={() => set("notify_emails", form.notify_emails.filter((x) => x !== e))} aria-label={`Remove ${e}`} className="shrink-0 rounded-full hover:bg-background/60 p-0.5"><X className="h-3.5 w-3.5" /></button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="glass rounded-2xl p-5 space-y-4">
          <h2 className="font-semibold">Booking page</h2>
          <div className="space-y-1.5">
            <Label>What your booking page shows</Label>
            <Select value={form.page_mode} onValueChange={(v) => set("page_mode", v as LeadPageMode)}>
              <SelectTrigger className="rounded-xl" aria-label="What your booking page shows"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="lead">Lead form only</SelectItem>
                <SelectItem value="both">Bookings and lead form</SelectItem>
                <SelectItem value="booking">Bookings only (hide the lead form)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lf-title">Form title</Label>
            <Input id="lf-title" maxLength={120} value={form.title} onChange={(e) => set("title", e.target.value)} className="rounded-xl" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lf-intro">Intro text <span className="text-muted-foreground font-normal">(optional)</span></Label>
            <Textarea id="lf-intro" rows={3} maxLength={1000} value={form.intro} onChange={(e) => set("intro", e.target.value)} className="rounded-xl" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lf-submit">Button text</Label>
            <Input id="lf-submit" maxLength={40} value={form.submit_label} onChange={(e) => set("submit_label", e.target.value)} className="rounded-xl" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lf-success">Message after sending</Label>
            <Textarea id="lf-success" rows={2} maxLength={500} value={form.success_message} onChange={(e) => set("success_message", e.target.value)} className="rounded-xl" />
          </div>
        </section>
      </div>

      <div className="xl:col-span-12 sticky bottom-3 z-10 glass-strong rounded-2xl p-3 flex justify-end">
        <Button onClick={save} disabled={saving} className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90 min-w-32">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save lead form"}
        </Button>
      </div>
    </div>
  );
}

function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5 text-sm">
      <span>{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}
