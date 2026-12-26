import { useState } from "react";
import { QueryClient, useQuery } from "@tanstack/react-query";
import { addDays, format, startOfDay } from "date-fns";
import { CalendarIcon, Loader2 } from "lucide-react";
import { publicSupabase as supabase } from "@/lib/data-client";
import { DEFAULT_WORKING_HOURS, generateDaySlots, type WorkingHours } from "@/lib/availability";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";

export interface MeetingService {
  id: string; name: string; duration_minutes: number; has_schedule?: boolean; has_time?: boolean;
  working_hours: WorkingHours; slot_capacity: number | null; slot_interval_minutes: number | null;
  location_id?: string | null;
  staff_members?: { id: string; name: string; is_active?: boolean; has_own_schedule?: boolean; working_hours?: WorkingHours | null }[] | null;
}
export interface MeetingSelection { serviceId: string; staffId: string | null; startsAt: string; offset: number; label: string }

export function LeadMeetingPicker({ businessId, services, locations, capacity, interval, value, onChange }: {
  businessId: string; services: MeetingService[]; locations: { id: string; name: string }[];
  capacity: number; interval: number; value: MeetingSelection | null; onChange: (value: MeetingSelection | null) => void;
}) {
  const [queryClient] = useState(() => new QueryClient());
  const eligible = services.filter((s) => s.has_schedule !== false && s.has_time !== false);
  const [serviceId, setServiceId] = useState(value?.serviceId ?? (eligible.length === 1 ? eligible[0]?.id ?? "" : ""));
  const [staffId, setStaffId] = useState(value?.staffId ?? "");
  const [date, setDate] = useState<Date>(value ? startOfDay(new Date(value.startsAt)) : startOfDay(new Date()));
  const [calendarOpen, setCalendarOpen] = useState(false);
  const service = eligible.find((s) => s.id === serviceId);
  const staff = (service?.staff_members ?? []).filter((s) => s.is_active !== false);
  const provider = staff.find((s) => s.id === staffId);
  const hours = (provider?.has_own_schedule && provider.working_hours) || service?.working_hours || DEFAULT_WORKING_HOURS;
  const ready = !!service && (staff.length === 0 || !!provider);
  const dayKey = format(date, "yyyy-MM-dd");
  const counts = useQuery({
    queryKey: ["lead-meeting-slots", businessId, dayKey, serviceId, staffId],
    enabled: ready,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_slot_counts", { p_business_id: businessId, p_from: date.toISOString(), p_to: addDays(date, 1).toISOString() });
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((r: { starts_at: string; taken_count: number }) => [new Date(r.starts_at).getTime(), Number(r.taken_count)]));
    },
  }, queryClient);
  // The database's check for form meetings refuses days that close at midnight, so none are offered.
  const closesAtMidnight = hours[date.getDay().toString()]?.close === "00:00";
  const slots = service && ready && !closesAtMidnight ? generateDaySlots(date, hours, Math.max(1, service.slot_interval_minutes ?? interval), service.duration_minutes) : [];
  const serviceLabel = (s: MeetingService) => [s.name, locations.find((l) => l.id === s.location_id)?.name].filter(Boolean).join(" · ");
  return <div className="space-y-5">
    <div className="space-y-2">
      <Label htmlFor="lead-meeting-service">Meeting service</Label>
      <Select value={serviceId} onValueChange={(id) => { setServiceId(id); setStaffId(""); onChange(null); }}>
        <SelectTrigger id="lead-meeting-service"><SelectValue placeholder="Choose a service" /></SelectTrigger>
        <SelectContent>{eligible.map((s) => <SelectItem key={s.id} value={s.id}>{serviceLabel(s)}</SelectItem>)}</SelectContent>
      </Select>
      {eligible.length === 0 && <p className="text-sm text-muted-foreground">No scheduled meeting services are available. You can still send your details.</p>}
    </div>
    {staff.length > 0 && <div className="space-y-2">
      <Label htmlFor="lead-meeting-provider">Meeting provider</Label>
      <Select value={staffId} onValueChange={(id) => { setStaffId(id); onChange(null); }}>
        <SelectTrigger id="lead-meeting-provider"><SelectValue placeholder="Choose a provider" /></SelectTrigger>
        <SelectContent>{staff.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
      </Select>
    </div>}
    {ready && <>
      <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
        <PopoverTrigger asChild><Button variant="outline" className="w-full justify-start rounded-xl"><CalendarIcon className="mr-2 h-4 w-4" />{format(date, "EEEE, MMMM d")}</Button></PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar mode="single" selected={date} onSelect={(d) => { if (d) { setDate(startOfDay(d)); onChange(null); setCalendarOpen(false); } }} disabled={(d) => d < startOfDay(new Date()) || d > addDays(startOfDay(new Date()), 13) || !hours[d.getDay().toString()]?.enabled} className="p-3 pointer-events-auto" />
        </PopoverContent>
      </Popover>
      <p className="text-xs text-muted-foreground">Times shown in your local timezone. Your chosen time is reserved when you send the form.</p>
      {counts.isFetching ? <div role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Checking available times…</div> : counts.isError ? <div role="alert" className="text-sm text-destructive">Couldn’t load available times. <Button variant="link" type="button" onClick={() => void counts.refetch()}>Try again</Button></div> : <div className="grid grid-cols-3 sm:grid-cols-4 gap-2" aria-label="Available meeting times">
        {slots.map((slot) => { const full = (counts.data?.[slot.getTime()] ?? 0) >= (service?.slot_capacity ?? capacity); const selected = value?.startsAt === slot.toISOString(); return <Button key={slot.toISOString()} type="button" variant={selected ? "default" : "outline"} aria-pressed={selected} disabled={full} title={full ? "Fully booked" : undefined} className="rounded-xl" onClick={() => onChange({ serviceId, staffId: provider?.id ?? null, startsAt: slot.toISOString(), offset: slot.getTimezoneOffset(), label: `${service?.name}${provider ? ` · ${provider.name}` : ""} · ${format(slot, "EEE, MMM d, yyyy · h:mm a")}` })}>{format(slot, "h:mm a")}</Button>; })}
      </div>}
      {!counts.isFetching && !counts.isError && slots.length === 0 && <p className="text-sm text-muted-foreground">No times available on this day. Pick another date.</p>}
      {value && <p className="text-sm font-medium" role="status">Selected: {value.label}</p>}
      {(serviceId || value) && <Button variant="ghost" type="button" onClick={() => { setServiceId(""); setStaffId(""); onChange(null); }}>Clear meeting selection</Button>}
    </>}
  </div>;
}
