import { useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isDemoBookingPage } from "@/lib/demo/demo-mode";
import { validateLeadAnswers, validateLeadContact, type PublicLeadForm } from "@/lib/lead-form";
import { LeadMeetingPicker, type MeetingSelection, type MeetingService } from "./LeadMeetingPicker";

/** One-question-at-a-time sales form, with booking-backed meeting reservations. */
export function LeadForm({ businessId, form, services, locations, capacity, interval }: {
  businessId: string; form: PublicLeadForm; services: MeetingService[];
  locations: { id: string; name: string }[]; capacity: number; interval: number;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [meeting, setMeeting] = useState<MeetingSelection | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [requestId, setRequestId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const reduced = useReducedMotion();
  const contactSteps = ["name", "email", ...(form.ask_phone ? ["phone"] : [])];
  const steps = [...contactSteps, ...form.questions.map((q) => q.id), ...(form.ask_meeting_time ? ["meeting"] : []), "review"];
  const current = steps[step];
  const q = form.questions.find((q) => q.id === current && step >= contactSteps.length);
  const review = current === "review";
  const move = (next: number) => { setDirection(next > step ? 1 : -1); setError(null); setStep(next); };
  const setAnswer = (id: string, value: string) => { setError(null); setAnswers((prev) => ({ ...prev, [id]: value })); };
  const currentError = () => {
    const contact = validateLeadContact(name, email, phone, form.ask_phone);
    if (current === "name") return contact.name;
    if (current === "email") return contact.email;
    if (current === "phone") return contact.phone;
    if (q) { const checked = validateLeadAnswers([q], answers); return checked.ok ? undefined : checked.error; }
    return undefined;
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!review) { const err = currentError(); if (err) { setError(err); return; } move(step + 1); return; }
    const contact = validateLeadContact(name, email, phone, form.ask_phone);
    for (const [index, key] of contactSteps.entries()) {
      const err = contact[key as keyof typeof contact];
      if (err) { move(index); setError(err); return; }
    }
    const checked = validateLeadAnswers(form.questions, answers);
    if (!checked.ok) { setError(checked.error); return; }
    setError(null);
    if (isDemoBookingPage()) { setDone(true); return; }
    setSubmitting(true);
    const id = requestId || crypto.randomUUID(); setRequestId(id);
    try {
      const res = await fetch("/api/public/leads", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: id, businessId, name, email, phone, answers, ...(meeting ? { preferredAt: meeting.startsAt, preferredLabel: meeting.label, meetingServiceId: meeting.serviceId, meetingStaffId: meeting.staffId, meetingOffset: meeting.offset } : {}) }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) { setError(json.error ?? "We couldn't send your request. Please try again."); return; }
      setDone(true);
    } catch { setError("We couldn't send your request. Please check your connection and try again."); }
    finally { setSubmitting(false); }
  };
  if (done) return <div className="glass-strong rounded-2xl p-8 text-center">
    <CheckCircle2 className="h-12 w-12 text-success mx-auto mb-4" />
    <h2 className="text-2xl font-semibold">{meeting ? "Meeting reserved" : "Request sent"}</h2>
    {meeting && <p className="mt-3 text-sm font-medium">{meeting.label}</p>}
    <p className="text-muted-foreground mt-2 whitespace-pre-line">{form.success_message || "Thanks! Our team will contact you shortly."}</p>
  </div>;

  return <form onSubmit={submit} noValidate className="glass-strong rounded-2xl p-5 sm:p-7 space-y-6 overflow-hidden" aria-label={form.title}>
    <div><h2 className="text-xl font-semibold">{form.title}</h2>{form.intro && <p className="text-sm text-muted-foreground mt-1 whitespace-pre-line">{form.intro}</p>}</div>
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground" aria-live="polite">{review ? "Review your answers" : `Question ${step + 1} of ${steps.length - 1}`}</p>
      <div className="h-1.5 rounded-full bg-secondary overflow-hidden" role="progressbar" aria-label="Lead form progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((step + 1) / steps.length * 100)}>
        <motion.div className="h-full bg-primary rounded-full" animate={{ width: `${(step + 1) / steps.length * 100}%` }} transition={{ duration: reduced ? 0 : 0.25 }} />
      </div>
    </div>
    <AnimatePresence mode="wait" initial={false} custom={direction}>
      <motion.div key={step} custom={direction} variants={{ enter: (d: number) => ({ opacity: reduced ? 1 : 0, x: reduced ? 0 : d * 28 }), center: { opacity: 1, x: 0 }, exit: (d: number) => ({ opacity: reduced ? 1 : 0, x: reduced ? 0 : -d * 20 }) }} initial="enter" animate="center" exit="exit" transition={{ duration: reduced ? 0 : 0.2 }} className="min-h-40 space-y-4" onAnimationComplete={(phase) => { if (phase === "center") document.getElementById(`lead-step-${step}`)?.focus({ preventScroll: true }); }}>
        <h3 id={`lead-step-${step}`} tabIndex={-1} className="text-lg font-semibold outline-none">{current === "name" ? "What’s your full name?" : current === "email" ? "What’s your email address?" : current === "phone" ? "What’s your phone number?" : current === "meeting" ? "When would you like to meet?" : review ? "Ready to send?" : q?.label}</h3>
        {current === "name" && <div className="space-y-2"><Label htmlFor="lead-name">Full name</Label><Input id="lead-name" maxLength={200} value={name} onChange={(e) => { setName(e.target.value); setError(null); }} className="rounded-xl" autoComplete="name" aria-required="true" /></div>}
        {current === "email" && <div className="space-y-2"><Label htmlFor="lead-email">Email</Label><Input id="lead-email" type="email" maxLength={320} value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} className="rounded-xl" autoComplete="email" aria-required="true" /></div>}
        {current === "phone" && <div className="space-y-2"><Label htmlFor="lead-phone">Phone</Label><Input id="lead-phone" type="tel" maxLength={40} value={phone} onChange={(e) => { setPhone(e.target.value); setError(null); }} placeholder="+20 100 000 0000" className="rounded-xl" autoComplete="tel" aria-required="true" /></div>}
        {q && <div className="space-y-2">
          <Label htmlFor={`lead-${q.id}`}>{q.label}{!q.required && <span className="text-muted-foreground font-normal"> (optional)</span>}</Label>
          {q.type === "select" ? <Select value={answers[q.id] ?? ""} onValueChange={(v) => setAnswer(q.id, v)}><SelectTrigger id={`lead-${q.id}`} className="rounded-xl" aria-label={q.label} aria-required={q.required}><SelectValue placeholder="Choose an option" /></SelectTrigger><SelectContent>{q.options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent></Select> : q.type === "textarea" ? <Textarea id={`lead-${q.id}`} aria-required={q.required} maxLength={2000} rows={4} value={answers[q.id] ?? ""} onChange={(e) => setAnswer(q.id, e.target.value)} className="rounded-xl" /> : <Input id={`lead-${q.id}`} aria-required={q.required} maxLength={500} value={answers[q.id] ?? ""} onChange={(e) => setAnswer(q.id, e.target.value)} className="rounded-xl" />}
        </div>}
        {current === "meeting" && <><p className="text-sm text-muted-foreground">Optional — choose an available date and time or continue without a meeting.</p><LeadMeetingPicker businessId={businessId} services={services} locations={locations} capacity={capacity} interval={interval} value={meeting} onChange={setMeeting} /></>}
        {review && <dl className="space-y-3 text-sm">
          {[{ question: "Full name", answer: name }, { question: "Email", answer: email }, ...(form.ask_phone ? [{ question: "Phone", answer: phone }] : []), ...form.questions.map((q) => ({ question: q.label, answer: answers[q.id] || "Not answered" })), ...(form.ask_meeting_time ? [{ question: "Meeting", answer: meeting?.label || "No meeting selected" }] : [])].map((item, i) => <div key={i} className="border-b border-border/50 pb-3"><dt className="text-muted-foreground">{item.question}</dt><dd className="mt-1 break-words whitespace-pre-line font-medium">{item.answer}</dd></div>)}
        </dl>}
      </motion.div>
    </AnimatePresence>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex gap-3">
      {step > 0 && <Button variant="outline" type="button" disabled={submitting} onClick={() => move(step - 1)} className="rounded-xl"><ArrowLeft className="h-4 w-4" />Back</Button>}
      <Button type="submit" disabled={submitting} className="flex-1 h-11 rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90">{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : review ? form.submit_label || "Send request" : <>Continue<ArrowRight className="h-4 w-4" /></>}</Button>
    </div>
  </form>;
}
