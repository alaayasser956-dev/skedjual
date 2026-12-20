import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Pencil, Plus, Trash2, ChevronDown, ChevronRight, MapPin, ExternalLink, Check, Users, GripVertical } from "lucide-react";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { formatMoney, currencySymbol } from "@/lib/currency";
import { DAY_LABELS, DEFAULT_WORKING_HOURS, type WorkingHours } from "@/lib/availability";
import { fetchEmployees, toStaffSnapshot, type Employee } from "@/lib/employees";

export const Route = createFileRoute("/dashboard/services")({
  component: ServicesPage,
});

interface StaffMember {
  id: string;
  name: string;
  email?: string | null;
  image_url?: string | null;
  has_own_schedule?: boolean;
  working_hours?: WorkingHours | null;
  is_active?: boolean;
}

interface BusinessLocation {
  id: string;
  name: string;
  address: string | null;
  maps_url: string | null;
}

interface ServiceCategory {
  id: string;
  name: string;
  description: string | null;
  location_ids: string[];
  sort_order: number;
  location_sort?: Record<string, number> | null;
}

interface Service {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  has_duration: boolean;
  has_schedule?: boolean;
  has_time?: boolean;
  price_cents: number;
  is_active: boolean;
  slot_interval_minutes: number | null;
  slot_capacity: number | null;
  staff_members?: StaffMember[] | null;
  location_id: string | null;
  category_id: string | null;
  working_hours: WorkingHours;
}

function ServicesPage() {
  const { user, profile, businessId } = useAuth();
  const bizId = businessId ?? user?.id ?? "";
  const multiLocation = profile?.features?.multi_location_enabled !== false;
  const currency = profile?.currency ?? "USD";
  const [services, setServices] = useState<Service[]>([]);
  const [locations, setLocations] = useState<BusinessLocation[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [loading, setLoading] = useState(true);

  // Service dialog
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [duration, setDuration] = useState<string>("30");
  const [hasDuration, setHasDuration] = useState(true);
  const [hasSchedule, setHasSchedule] = useState(true);
  const [hasTime, setHasTime] = useState(true);
  const [price, setPrice] = useState<string>("0");
  const [slotInterval, setSlotInterval] = useState<string>("30");
  const [slotCapacity, setSlotCapacity] = useState<string>("1");
  const [locationId, setLocationId] = useState<string>("");
  const [copyLocIds, setCopyLocIds] = useState<string[]>([]);
  const [categoryId, setCategoryId] = useState<string>("");
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [serviceHours, setServiceHours] = useState<WorkingHours>(DEFAULT_WORKING_HOURS);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [openCats, setOpenCats] = useState<Record<string, boolean>>({});
  const toggleCat = (key: string) => setOpenCats((o) => ({ ...o, [key]: !o[key] }));

  // Location dialog
  const [locOpen, setLocOpen] = useState(false);
  const [editingLoc, setEditingLoc] = useState<BusinessLocation | null>(null);
  const [locName, setLocName] = useState("");
  const [locAddress, setLocAddress] = useState("");
  const [locMaps, setLocMaps] = useState("");

  // Category dialog
  const [catOpen, setCatOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<ServiceCategory | null>(null);
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [catLocIds, setCatLocIds] = useState<string[]>([]);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    const [{ data: svc }, { data: locs }, { data: cats }, emps] = await Promise.all([
      supabase.from("services").select("*").eq("user_id", bizId).order("created_at", { ascending: true }),
      supabase.from("locations").select("id, name, address, maps_url").eq("user_id", bizId).order("created_at", { ascending: true }),
      supabase.from("service_categories").select("id, name, description, location_ids, sort_order, location_sort").eq("user_id", bizId).order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
      fetchEmployees(bizId),
    ]);
    setEmployees(emps);
    setServices(((svc ?? []) as unknown as Service[]).map((s) => ({
      ...s,
      staff_members: Array.isArray(s.staff_members) ? s.staff_members : [],
    })));
    setLocations((locs ?? []) as unknown as BusinessLocation[]);
    setCategories(((cats ?? []) as unknown as ServiceCategory[]).map((c) => ({ ...c, location_ids: c.location_ids ?? [] })));
    setLoading(false);
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [bizId]);

  /* ---------------- categories ---------------- */

  /** A category shows at a location when it is assigned there, or assigned nowhere. */
  const categoriesForLocation = (locId: string | null) =>
    categories
      .filter((c) => (c.location_ids?.length ?? 0) === 0 || (locId ? c.location_ids.includes(locId) : false))
      .map((c, index) => ({ c, index }))
      .sort((a, b) => {
        const av = locId ? a.c.location_sort?.[locId] : undefined;
        const bv = locId ? b.c.location_sort?.[locId] : undefined;
        return (av ?? 100000 + a.index) - (bv ?? 100000 + b.index);
      })
      .map(({ c }) => c);

  /* drag to reorder categories within one location */
  const [dragCat, setDragCat] = useState<{ locId: string; catId: string } | null>(null);
  const reorderCategories = async (locId: string, fromId: string, toId: string) => {
    if (fromId === toId) return;
    const list = categoriesForLocation(locId).map((c) => c.id);
    const from = list.indexOf(fromId);
    const to = list.indexOf(toId);
    if (from < 0 || to < 0) return;
    list.splice(to, 0, list.splice(from, 1)[0]);
    const updated = categories.map((c) => {
      const i = list.indexOf(c.id);
      return i < 0 ? c : { ...c, location_sort: { ...(c.location_sort ?? {}), [locId]: i } };
    });
    setCategories(updated);
    const results = await Promise.all(
      updated
        .filter((c) => list.includes(c.id))
        .map((c) => supabase.from("service_categories").update({ location_sort: c.location_sort ?? {} }).eq("id", c.id)),
    );
    if (results.some((r) => r.error)) {
      toast.error("Couldn't save the new order");
      load();
    }
  };

  const openNewCategory = (presetLocationId?: string) => {
    setEditingCat(null);
    setCatName("");
    setCatDesc("");
    setCatLocIds(presetLocationId ? [presetLocationId] : []);
    setCatOpen(true);
  };

  const openEditCategory = (c: ServiceCategory) => {
    setEditingCat(c);
    setCatName(c.name);
    setCatDesc(c.description ?? "");
    setCatLocIds(c.location_ids ?? []);
    setCatOpen(true);
  };

  const submitCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return toast.error("Give the category a name");
    const payload = {
      user_id: bizId,
      name: catName.trim(),
      description: catDesc.trim() || null,
      location_ids: catLocIds,
    };
    if (editingCat) {
      const { error } = await supabase.from("service_categories").update(payload).eq("id", editingCat.id);
      if (error) return toast.error(error.message);
      toast.success("Category updated");
    } else {
      const { error } = await supabase.from("service_categories").insert(payload);
      if (error) return toast.error(error.message);
      toast.success("Category added");
    }
    setCatOpen(false);
    load();
  };

  const removeCategory = async (c: ServiceCategory, locId?: string) => {
    if (!confirm(`Delete "${c.name}" from this location? Its services here stay, but move out of the category. Other locations are not affected.`)) return;
    const currentLocs = (c.location_ids?.length ?? 0) === 0 ? locations.map((l) => l.id) : c.location_ids;
    const remaining = locId ? currentLocs.filter((id) => id !== locId) : [];
    if (locId && remaining.length > 0) {
      const sort = { ...(c.location_sort ?? {}) };
      delete sort[locId];
      const { error } = await supabase.from("service_categories").update({ location_ids: remaining, location_sort: sort }).eq("id", c.id);
      if (error) return toast.error(error.message);
      const { error: svcErr } = await supabase.from("services").update({ category_id: null }).eq("category_id", c.id).eq("location_id", locId);
      if (svcErr) return toast.error(svcErr.message);
    } else {
      const { error } = await supabase.from("service_categories").delete().eq("id", c.id);
      if (error) return toast.error(error.message);
    }
    toast.success("Category deleted");
    load();
  };

  /* -------- assign employees to a whole category -------- */
  const [teamCat, setTeamCat] = useState<ServiceCategory | null>(null);
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [teamSaving, setTeamSaving] = useState(false);

  const openCategoryTeam = (c: ServiceCategory) => {
    const catSvcs = services.filter((s) => s.category_id === c.id);
    // Pre-tick employees who already provide every service in the category
    setTeamIds(
      catSvcs.length === 0
        ? []
        : employees
            .filter((e) => catSvcs.every((s) => (s.staff_members ?? []).some((m) => m.id === e.id)))
            .map((e) => e.id),
    );
    setTeamCat(c);
  };

  const saveCategoryTeam = async () => {
    if (!teamCat) return;
    const catSvcs = services.filter((s) => s.category_id === teamCat.id);
    if (catSvcs.length === 0) return toast.error("Add services to this category first");
    const initial = employees
      .filter((e) => catSvcs.every((s) => (s.staff_members ?? []).some((m) => m.id === e.id)))
      .map((e) => e.id);
    const added = teamIds.filter((id) => !initial.includes(id));
    const removed = initial.filter((id) => !teamIds.includes(id));
    setTeamSaving(true);
    for (const s of catSvcs) {
      let arr = ((s.staff_members ?? []) as StaffMember[]).filter((m) => !removed.includes(m.id));
      for (const id of added) {
        const emp = employees.find((e) => e.id === id);
        if (emp && !arr.some((m) => m.id === id)) arr = [...arr, toStaffSnapshot(emp) as StaffMember];
      }
      const { error } = await supabase.from("services").update({ staff_members: JSON.parse(JSON.stringify(arr)) }).eq("id", s.id);
      if (error) { setTeamSaving(false); return toast.error(error.message); }
    }
    setTeamSaving(false);
    toast.success(`Employees updated for ${catSvcs.length} service${catSvcs.length === 1 ? "" : "s"}`);
    setTeamCat(null);
    load();
  };


  /* ---------------- locations ---------------- */

  const openNewLocation = () => {
    setEditingLoc(null);
    setLocName(""); setLocAddress(""); setLocMaps("");
    setLocOpen(true);
  };

  const openEditLocation = (l: BusinessLocation) => {
    setEditingLoc(l);
    setLocName(l.name);
    setLocAddress(l.address ?? "");
    setLocMaps(l.maps_url ?? "");
    setLocOpen(true);
  };

  const submitLocation = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const payload = {
      user_id: bizId,
      name: locName.trim(),
      address: locAddress.trim() || null,
      maps_url: locMaps.trim() || null,
    };
    if (!payload.name) return toast.error("Give the location a name");
    if (!editingLoc && !multiLocation && locations.length >= 1) {
      return toast.error("Multiple locations are not enabled for this account");
    }
    if (editingLoc) {
      const { error } = await supabase.from("locations").update(payload).eq("id", editingLoc.id);
      if (error) return toast.error(error.message);
      toast.success("Location updated");
    } else {
      const { error } = await supabase.from("locations").insert(payload);
      if (error) return toast.error(error.message);
      toast.success("Location added");
    }
    setLocOpen(false);
    load();
  };

  const removeLocation = async (l: BusinessLocation) => {
    const count = services.filter((s) => s.location_id === l.id).length;
    if (!confirm(count > 0
      ? `Delete "${l.name}"? Its ${count} service(s) will become unassigned.`
      : `Delete "${l.name}"?`)) return;
    const { error } = await supabase.from("locations").delete().eq("id", l.id);
    if (error) return toast.error(error.message);
    toast.success("Location deleted");
    load();
  };

  /* ---------------- services ---------------- */

  const openNew = (presetLocationId?: string, presetCategoryId?: string) => {
    setEditing(null);
    setName(""); setDescription(""); setDuration("30"); setHasDuration(true); setHasSchedule(true); setHasTime(true); setPrice("0");
    setSlotInterval("30"); setSlotCapacity("1");
    setLocationId(presetLocationId ?? locations[0]?.id ?? "");
    setCopyLocIds([]);
    setCategoryId(presetCategoryId ?? "");
    setStaff([]);
    setServiceHours(structuredClone(DEFAULT_WORKING_HOURS));
    setOpen(true);
  };

  const openEdit = (s: Service) => {
    setEditing(s);
    setName(s.name);
    setDescription(s.description ?? "");
    setDuration(String(s.duration_minutes));
    setHasDuration(s.has_duration !== false);
    setHasSchedule(s.has_schedule !== false);
    setHasTime(s.has_time !== false);
    setPrice(String(s.price_cents / 100));
    setSlotInterval(String(s.slot_interval_minutes ?? 30));
    setSlotCapacity((s.slot_capacity ?? 1) >= 1000000 ? "unlimited" : String(s.slot_capacity ?? 1));
    setLocationId(s.location_id ?? "");
    setCopyLocIds([]);
    setCategoryId(s.category_id ?? "");
    setStaff(
      ((s.staff_members ?? []) as StaffMember[])
        .map((m) => employees.find((e) => e.id === m.id))
        .filter((e): e is Employee => !!e)
        .map(toStaffSnapshot),
    );
    setServiceHours(s.working_hours ?? structuredClone(DEFAULT_WORKING_HOURS));
    setOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const payload = {
      user_id: bizId,
      name,
      description: description || null,
      duration_minutes: hasDuration
        ? Math.max(5, Math.min(480, parseInt(duration) || 30))
        : Math.max(5, Math.min(480, parseInt(slotInterval) || 30)),
      has_duration: hasDuration,
      has_schedule: hasSchedule,
      has_time: hasTime,
      price_cents: Math.round((parseFloat(price) || 0) * 100),
      slot_interval_minutes: Math.max(5, Math.min(480, parseInt(slotInterval) || 30)),
      slot_capacity: slotCapacity === "unlimited" ? 1000000 : Math.max(1, Math.min(100, parseInt(slotCapacity) || 1)),
      staff_members: JSON.parse(JSON.stringify(staff)),
      working_hours: JSON.parse(JSON.stringify(serviceHours)),
      location_id: locationId || null,
      category_id: categoryId || null,
    };

    if (editing) {
      const { error } = await supabase.from("services").update(payload).eq("id", editing.id);
      if (error) return toast.error(error.message);
      toast.success("Service updated");
    } else {
      const { error } = await supabase.from("services").insert(payload);
      if (error) return toast.error(error.message);
      toast.success("Service added");
    }

    // Copy the service to any extra locations ticked in the form. Each copy is
    // independent: later edits to one location's copy don't affect the others.
    const extraLocIds = copyLocIds.filter((id) => id && id !== (locationId || ""));
    if (extraLocIds.length > 0) {
      const copies = extraLocIds.map((locId) => {
        // Keep the category only when it is available at the other location.
        const cat = categories.find((c) => c.id === categoryId);
        const catOk = cat && ((cat.location_ids?.length ?? 0) === 0 || cat.location_ids.includes(locId));
        return { ...payload, location_id: locId, category_id: catOk ? categoryId || null : null };
      });
      const { error } = await supabase.from("services").insert(copies);
      if (error) {
        toast.error(`Saved, but copying to other locations failed: ${error.message}`);
      } else {
        toast.success(`Also added to ${extraLocIds.length} other location${extraLocIds.length === 1 ? "" : "s"}`);
      }
    }
    setOpen(false);
    load();
  };

  const setActive = async (s: Service, isActive: boolean) => {
    const { error } = await supabase.from("services").update({ is_active: isActive }).eq("id", s.id);
    if (error) return toast.error(error.message);
    load();
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this service? Bookings will keep their record.")) return;
    const { error } = await supabase.from("services").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Service deleted");
    load();
  };


  const updateServiceDay = (dayKey: string, patch: Partial<WorkingHours[string]>) => {
    setServiceHours((hours) => ({
      ...hours,
      [dayKey]: { ...(hours[dayKey] ?? DEFAULT_WORKING_HOURS[dayKey]), ...patch },
    }));
  };

  /* ---------------- render ---------------- */

  const serviceCard = (s: Service) => (
    <div key={s.id} className={`glass-strong rounded-2xl p-5 h-full ${!s.is_active ? "opacity-60" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold truncate">{s.name}</h3>
          {s.description && <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{s.description}</p>}
        </div>
        <div className="flex gap-1 shrink-0">
          <Button variant="ghost" size="icon" onClick={() => openEdit(s)} className="h-8 w-8"><Pencil className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" onClick={() => remove(s.id)} className="h-8 w-8 text-destructive"><Trash2 className="h-4 w-4" /></Button>
        </div>
      </div>
      {(s.staff_members?.length ?? 0) > 0 && (
        <div className="mt-3 flex items-center gap-2">
          <div className="flex -space-x-2">
            {(s.staff_members ?? []).slice(0, 5).map((m) =>
              m.image_url ? (
                <img key={m.id} src={m.image_url} alt={m.name} title={m.name} className="h-7 w-7 rounded-full object-cover ring-2 ring-background" />
              ) : (
                <div key={m.id} title={m.name} className="h-7 w-7 rounded-full bg-gradient-primary flex items-center justify-center text-[10px] font-semibold text-primary-foreground ring-2 ring-background">
                  {m.name.charAt(0).toUpperCase()}
                </div>
              )
            )}
          </div>
          <span className="text-xs text-muted-foreground">{(s.staff_members ?? []).length} employee{(s.staff_members ?? []).length === 1 ? "" : "s"}</span>
        </div>
      )}
      <div className="flex items-center justify-between mt-4 pt-4 border-t border-border">
        <p className="text-sm">
          {s.has_duration !== false && <span className="text-muted-foreground">{s.duration_minutes} min</span>}
          {s.price_cents > 0 && <span className="ml-2 font-medium">{formatMoney(s.price_cents, currency)}</span>}
        </p>
        <label className="flex items-center gap-2 text-xs font-medium">
          <span className={s.is_active ? "text-success" : "text-muted-foreground"}>{s.is_active ? "Active" : "Inactive"}</span>
          <Switch checked={s.is_active} onCheckedChange={(checked) => void setActive(s, checked)} aria-label={`${s.is_active ? "Deactivate" : "Activate"} ${s.name}`} />
        </label>
      </div>
    </div>
  );

  const unassigned = services.filter((s) => !s.location_id || !locations.some((l) => l.id === s.location_id));

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-start gap-4 mb-7 md:mb-10">
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl xl:text-4xl font-semibold tracking-tight">Locations & services</h1>
          <p className="text-sm text-muted-foreground mt-1">Add a location, then the services and employees available there.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          {(multiLocation || locations.length === 0) && (
            <Button variant="outline" onClick={openNewLocation} className="rounded-xl">
              <MapPin className="h-4 w-4 mr-1" /> New location
            </Button>
          )}
          <Button onClick={() => openNew()} className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90 shadow-glow">
            <Plus className="h-4 w-4 mr-1" /> New service
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="glass rounded-2xl p-12 text-center text-sm text-muted-foreground">Loading...</div>
      ) : locations.length === 0 && services.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center">
          <p className="font-medium">Nothing set up yet</p>
          <p className="text-sm text-muted-foreground mt-1">Start with a location, then add the services offered there.</p>
          <Button onClick={openNewLocation} className="mt-4 rounded-xl"><MapPin className="h-4 w-4 mr-1" /> Add location</Button>
        </div>
      ) : (
        <div className="space-y-6">
          {locations.map((l) => {
            const items = services.filter((s) => s.location_id === l.id);
            const locCategories = categoriesForLocation(l.id);
            const uncategorised = items.filter((s) => !s.category_id || !locCategories.some((c) => c.id === s.category_id));
            return (
              <div key={l.id} className="glass rounded-2xl p-4 md:p-6">
                <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div className="min-w-0">
                    <h2 className="font-semibold text-lg flex items-center gap-2"><MapPin className="h-4 w-4" /> {l.name}</h2>
                    {l.address && <p className="text-sm text-muted-foreground mt-1">{l.address}</p>}
                    {l.maps_url && (
                      <a href={l.maps_url} target="_blank" rel="noopener noreferrer" className="text-sm text-primary inline-flex items-center gap-1 mt-1">
                        Google Maps <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1 lg:justify-end">
                    <Button variant="outline" size="sm" onClick={() => openNewCategory(l.id)} className="rounded-lg">
                      <Plus className="h-3.5 w-3.5 mr-1" /> Category
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => openNew(l.id)} className="rounded-lg">
                      <Plus className="h-3.5 w-3.5 mr-1" /> Service
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => openEditLocation(l)} className="h-8 w-8"><Pencil className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" onClick={() => removeLocation(l)} className="h-8 w-8 text-destructive"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  {locCategories.map((c) => {
                    const catItems = items.filter((s) => s.category_id === c.id);
                    const key = `${l.id}:${c.id}`;
                    const isOpen = !!openCats[key];
                    return (
                      <div
                        key={c.id}
                        draggable
                        onDragStart={(e) => { setDragCat({ locId: l.id, catId: c.id }); e.dataTransfer.effectAllowed = "move"; }}
                        onDragOver={(e) => { if (dragCat?.locId === l.id) e.preventDefault(); }}
                        onDrop={(e) => { e.preventDefault(); if (dragCat?.locId === l.id) void reorderCategories(l.id, dragCat.catId, c.id); setDragCat(null); }}
                        onDragEnd={() => setDragCat(null)}
                        className={`rounded-xl border border-border ${dragCat?.catId === c.id && dragCat.locId === l.id ? "opacity-50" : ""}`}
                      >
                        <div className="flex items-center justify-between gap-2 px-3 py-2">
                          <GripVertical className="h-4 w-4 shrink-0 text-muted-foreground cursor-grab" aria-label="Drag to reorder" />
                          <button type="button" onClick={() => toggleCat(key)} className="flex items-center gap-2 min-w-0 flex-1 text-left">
                            {isOpen ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                            <span className="min-w-0">
                              <span className="font-medium truncate block">{c.name}</span>
                              {c.description && <span className="text-xs text-muted-foreground truncate block">{c.description}</span>}
                            </span>
                            <span className="text-xs text-muted-foreground rounded-full bg-secondary px-2 py-0.5">{catItems.length}</span>
                          </button>
                          <div className="flex gap-1 shrink-0">
                            <Button variant="ghost" size="sm" onClick={() => openNew(l.id, c.id)} className="rounded-lg h-7 px-2 text-xs">
                              <Plus className="h-3 w-3 mr-1" /> Service
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => openCategoryTeam(c)} className="rounded-lg h-7 px-2 text-xs" title="Assign employees to every service in this category">
                              <Users className="h-3 w-3 mr-1" /> Employees
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => openEditCategory(c)} className="h-7 w-7"><Pencil className="h-3.5 w-3.5" /></Button>
                            <Button variant="ghost" size="icon" onClick={() => removeCategory(c, l.id)} className="h-7 w-7 text-destructive"><Trash2 className="h-3.5 w-3.5" /></Button>
                          </div>
                        </div>
                        {isOpen && (
                          <div className="px-3 pb-3">
                            {catItems.length === 0 ? (
                              <p className="text-sm text-muted-foreground">No services in this category yet.</p>
                            ) : (
                              <div className="grid md:grid-cols-2 2xl:grid-cols-3 gap-4">{catItems.map(serviceCard)}</div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {uncategorised.length > 0 && (locCategories.length > 0 ? (
                    <div className="rounded-xl border border-border">
                      <button type="button" onClick={() => toggleCat(`${l.id}:other`)} className="flex items-center gap-2 w-full px-3 py-2 text-left">
                        {openCats[`${l.id}:other`] ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        <span className="font-medium">Other services</span>
                        <span className="text-xs text-muted-foreground rounded-full bg-secondary px-2 py-0.5">{uncategorised.length}</span>
                      </button>
                      {openCats[`${l.id}:other`] && (
                        <div className="px-3 pb-3 grid md:grid-cols-2 2xl:grid-cols-3 gap-4">{uncategorised.map(serviceCard)}</div>
                      )}
                    </div>
                  ) : (
                    <div className="grid md:grid-cols-2 2xl:grid-cols-3 gap-4">{uncategorised.map(serviceCard)}</div>
                  ))}

                  {items.length === 0 && locCategories.length === 0 && (
                    <p className="text-sm text-muted-foreground">No services at this location yet.</p>
                  )}
                </div>
              </div>
            );
          })}


          {unassigned.length > 0 && (
            <div className="glass rounded-2xl p-5">
              <h2 className="font-semibold text-lg">Without a location</h2>
              <p className="text-sm text-muted-foreground mt-1">These services show for every customer. Assign them to a location to group them.</p>
              <div className="grid md:grid-cols-2 2xl:grid-cols-3 gap-4 mt-4">{unassigned.map(serviceCard)}</div>
            </div>
          )}
        </div>
      )}

      {/* Location dialog */}
      <Dialog open={locOpen} onOpenChange={setLocOpen}>
        <DialogContent className="glass-strong">
          <DialogHeader>
            <DialogTitle>{editingLoc ? "Edit location" : "New location"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submitLocation} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="lname">Name</Label>
              <Input id="lname" required value={locName} onChange={(e) => setLocName(e.target.value)} placeholder="Downtown branch" className="rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="laddr">Address</Label>
              <Input id="laddr" value={locAddress} onChange={(e) => setLocAddress(e.target.value)} placeholder="123 Main St, Suite 4, City" className="rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lmaps">Google Maps link</Label>
              <Input id="lmaps" type="url" value={locMaps} onChange={(e) => setLocMaps(e.target.value)} placeholder="https://maps.google.com/?q=..." className="rounded-xl" />
              <p className="text-xs text-muted-foreground">Open Google Maps, search this branch, tap Share → Copy link. It is sent with booking confirmations.</p>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setLocOpen(false)}>Cancel</Button>
              <Button type="submit" className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90">{editingLoc ? "Save" : "Create"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Category employees dialog */}
      <Dialog open={!!teamCat} onOpenChange={(o) => { if (!o) setTeamCat(null); }}>
        <DialogContent className="glass-strong max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Employees for {teamCat?.name}</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Ticked employees provide every service in this category. Unticking removes them from all of its services.
          </p>
          {employees.length === 0 ? (
            <p className="text-sm text-muted-foreground">No employees yet — add them in Settings.</p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-2">
              {employees.filter((emp) => emp.is_active || teamIds.includes(emp.id)).map((emp) => {
                const checked = teamIds.includes(emp.id);
                return (
                  <button
                    type="button"
                    key={emp.id}
                    onClick={() => setTeamIds((ids) => (checked ? ids.filter((x) => x !== emp.id) : [...ids, emp.id]))}
                    className={`flex items-center gap-2 rounded-xl p-2 border text-left transition-all ${checked ? "border-primary ring-2 ring-primary/30 bg-primary/5" : "border-border hover:bg-secondary/50"}`}
                  >
                    {emp.image_url ? (
                      <img src={emp.image_url} alt="" className="h-8 w-8 rounded-full object-cover" />
                    ) : (
                      <div className="h-8 w-8 rounded-full bg-gradient-primary flex items-center justify-center text-xs font-semibold text-primary-foreground">{emp.name.charAt(0).toUpperCase()}</div>
                    )}
                    <p className="text-sm font-medium truncate flex-1 min-w-0">{emp.name}</p>
                    {checked && <Check className="h-4 w-4 text-primary shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setTeamCat(null)}>Cancel</Button>
            <Button type="button" disabled={teamSaving} onClick={saveCategoryTeam} className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90">
              {teamSaving ? "Saving…" : "Apply to category"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Category dialog */}
      <Dialog open={catOpen} onOpenChange={setCatOpen}>
        <DialogContent className="glass-strong">
          <DialogHeader>
            <DialogTitle>{editingCat ? "Edit category" : "New category"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submitCategory} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="cname">Name</Label>
              <Input id="cname" required value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Hair" className="rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cdesc">Description (optional)</Label>
              <Textarea id="cdesc" value={catDesc} onChange={(e) => setCatDesc(e.target.value)} placeholder="Shown to customers under the category name" className="rounded-xl" rows={2} />
            </div>
            {multiLocation && locations.length > 1 && (
              <div className="space-y-2">
                <Label>Locations</Label>
                <p className="text-[11px] text-muted-foreground">Pick every location that offers this category. Leave all off to use it everywhere.</p>
                <div className="grid gap-2">
                  {locations.map((l) => (
                    <label key={l.id} className="flex items-center gap-2 text-sm">
                      <Switch
                        checked={catLocIds.includes(l.id)}
                        onCheckedChange={(v) => setCatLocIds((ids) => (v ? [...ids, l.id] : ids.filter((x) => x !== l.id)))}
                      />
                      <span>{l.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setCatOpen(false)}>Cancel</Button>
              <Button type="submit" className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90">{editingCat ? "Save" : "Create"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Service dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="glass-strong max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit service" : "New service"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="loc">Location</Label>
              <select
                id="loc"
                value={locationId}
                onChange={(e) => { setLocationId(e.target.value); setCategoryId(""); }}
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">No specific location</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
            {multiLocation && locations.filter((l) => l.id !== locationId).length > 0 && (
              <div className="space-y-2">
                <Label>{editing ? "Copy to other locations" : "Also add to other locations"}</Label>
                <p className="text-[11px] text-muted-foreground">
                  Each location gets its own copy — editing it later in one location won't change the others.
                </p>
                <div className="grid gap-2">
                  {locations.filter((l) => l.id !== locationId).map((l) => (
                    <label key={l.id} className="flex items-center gap-2 text-sm">
                      <Switch
                        checked={copyLocIds.includes(l.id)}
                        onCheckedChange={(v) => setCopyLocIds((ids) => (v ? [...ids, l.id] : ids.filter((x) => x !== l.id)))}
                      />
                      <span>{l.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="cat">Category</Label>
              <select
                id="cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">No category</option>
                {categoriesForLocation(locationId || null).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="60-minute consultation" className="rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="desc">Description</Label>
              <Textarea id="desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional details for your customers" className="rounded-xl" rows={3} />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border p-3">
              <div>
                <p className="text-sm font-medium">This service has a duration</p>
                <p className="text-[11px] text-muted-foreground">Turn off to hide the duration. Each booking takes one time slot.</p>
              </div>
              <Switch checked={hasDuration} onCheckedChange={setHasDuration} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              {hasDuration && (
              <div className="space-y-2">
                <Label htmlFor="dur">Duration (min)</Label>
                <Input id="dur" type="number" min={5} max={480} required value={duration} onChange={(e) => setDuration(e.target.value)} className="rounded-xl" />
              </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="price">Price ({currencySymbol(currency)})</Label>
                <Input id="price" type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className="rounded-xl" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="scap">Bookings per slot</Label>
                <div className="flex items-center gap-2">
                  {slotCapacity === "unlimited" ? (
                    <div className="flex h-10 flex-1 items-center rounded-xl border border-border px-3 text-sm text-muted-foreground">Unlimited</div>
                  ) : (
                    <Input id="scap" type="number" min={1} max={100} required value={slotCapacity} onChange={(e) => setSlotCapacity(e.target.value)} className="rounded-xl flex-1" />
                  )}
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground whitespace-nowrap">
                    <Switch checked={slotCapacity === "unlimited"} onCheckedChange={(v) => setSlotCapacity(v ? "unlimited" : "1")} />
                    Unlimited
                  </label>
                </div>
                <p className="text-[11px] text-muted-foreground">Customers allowed at the same time.</p>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border p-3">
              <div>
                <p className="text-sm font-medium">Customers pick a date</p>
                <p className="text-[11px] text-muted-foreground">Turn off to let customers book straight away without choosing a date.</p>
              </div>
              <Switch checked={hasSchedule} onCheckedChange={setHasSchedule} />
            </div>
            {hasSchedule && (
            <div className="flex items-center justify-between rounded-xl border border-border p-3">
              <div>
                <p className="text-sm font-medium">Customers also pick a time</p>
                <p className="text-[11px] text-muted-foreground">Turn off to let customers pick a date only. "Bookings per slot" becomes bookings per day.</p>
              </div>
              <Switch checked={hasTime} onCheckedChange={setHasTime} />
            </div>
            )}
            {hasSchedule && hasTime && (
            <div className="space-y-2">
              <Label htmlFor="sint">Slot interval (min)</Label>
              <Input id="sint" type="number" min={5} max={480} required value={slotInterval} onChange={(e) => setSlotInterval(e.target.value)} className="rounded-xl" />
              <p className="text-[11px] text-muted-foreground">How often a new time slot starts.</p>
            </div>
            )}
            {hasSchedule && (
            <div className="space-y-3 pt-2 border-t border-border">
              <div>
                <Label>Service schedule</Label>
                <p className="text-[11px] text-muted-foreground">The exact days and times customers can book this service.</p>
              </div>
              <div className="space-y-1.5">
                {DAY_LABELS.map(({ key, label }) => {
                  const d = serviceHours[key] ?? DEFAULT_WORKING_HOURS[key];
                  return (
                    <div key={key} className="flex items-center gap-2 text-sm">
                      <Switch checked={d.enabled} onCheckedChange={(v) => updateServiceDay(key, { enabled: v })} />
                      <span className="w-20 text-muted-foreground">{label}</span>
                      {hasTime && <Input type="time" value={d.open} disabled={!d.enabled} onChange={(e) => updateServiceDay(key, { open: e.target.value })} className="rounded-lg h-8 text-xs flex-1" />}
                      {hasTime && <Input type="time" value={d.close} disabled={!d.enabled} onChange={(e) => updateServiceDay(key, { close: e.target.value })} className="rounded-lg h-8 text-xs flex-1" />}
                    </div>
                  );
                })}
              </div>
            </div>
            )}

            <div className="space-y-3 pt-2 border-t border-border">
              <div>
                <Label>Service providers</Label>
                <p className="text-[11px] text-muted-foreground">Pick who delivers this service. Add or edit employees in Settings → Employees.</p>
              </div>
              {employees.length === 0 ? (
                <p className="text-sm text-muted-foreground">No employees yet — add them in Settings. Without providers, the service schedule is used.</p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-2">
                  {employees.filter((emp) => emp.is_active || staff.some((m) => m.id === emp.id)).map((emp) => {
                    const checked = staff.some((m) => m.id === emp.id);
                    return (
                      <button
                        type="button"
                        key={emp.id}
                        disabled={!emp.is_active && !checked}
                        onClick={() =>
                          setStaff((arr) => (checked ? arr.filter((m) => m.id !== emp.id) : [...arr, toStaffSnapshot(emp)]))
                        }
                        className={`flex items-center gap-2 rounded-xl p-2 border text-left transition-all ${checked ? "border-primary ring-2 ring-primary/30 bg-primary/5" : "border-border hover:bg-secondary/50"} ${!emp.is_active ? "opacity-50" : ""}`}
                      >
                        {emp.image_url ? (
                          <img src={emp.image_url} alt="" className="h-8 w-8 rounded-full object-cover" />
                        ) : (
                          <div className="h-8 w-8 rounded-full bg-gradient-primary flex items-center justify-center text-xs font-semibold text-primary-foreground">{emp.name.charAt(0).toUpperCase()}</div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate">{emp.name}</p>
                          <p className="text-[11px] text-muted-foreground truncate">{!emp.is_active ? "Inactive — remove to save" : emp.has_own_schedule ? "Own schedule" : "Service schedule"}</p>
                        </div>
                        {checked && <Check className="h-4 w-4 text-primary shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90">{editing ? "Save" : "Create"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
