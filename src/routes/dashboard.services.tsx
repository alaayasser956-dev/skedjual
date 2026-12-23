import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Copy, MoreHorizontal, Pencil, Plus, Trash2, ChevronDown, ChevronRight, MapPin, ExternalLink, Check, Users, GripVertical } from "lucide-react";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { formatMoney } from "@/lib/currency";
import { DEFAULT_TIMEZONE } from "@/lib/availability";
import type { BusinessLocation, Service, ServiceCategory, StaffMember } from "@/lib/services";
import { ServiceForm, type ServiceFormTarget } from "@/components/ServiceForm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { fetchEmployees, toStaffSnapshot, type Employee } from "@/lib/employees";

export const Route = createFileRoute("/dashboard/services")({
  component: ServicesPage,
});

function ServicesPage() {
  const { user, profile, businessId, allowedLocationIds } = useAuth();
  // A branch account runs its own branch: it can't add or delete branches, or change what others share.
  const canEditCategory = (c: ServiceCategory) =>
    !allowedLocationIds || (c.location_ids.length > 0 && c.location_ids.every((id) => allowedLocationIds.includes(id)));
  const bizId = businessId ?? user?.id ?? "";
  const multiLocation = profile?.features?.multi_location_enabled !== false;
  const currency = profile?.currency ?? "USD";
  const [services, setServices] = useState<Service[]>([]);
  const [locations, setLocations] = useState<BusinessLocation[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [loading, setLoading] = useState(true);

  // Service form: null when closed
  const [form, setForm] = useState<ServiceFormTarget | null>(null);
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
    setServices(((svc ?? []) as unknown as Service[]).filter((s) => !allowedLocationIds || s.location_id).map((s) => ({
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

  const openNew = (locationId?: string, categoryId?: string) => setForm({ mode: "new", locationId, categoryId });
  const openEdit = (service: Service) => setForm({ mode: "edit", service });
  const openCopy = (service: Service) => setForm({ mode: "copy", service });

  const onServiceSaved = (saved: { locationId: string | null; categoryId: string | null }[]) => {
    setForm(null);
    // Unfold where the service landed, so it is visible straight away.
    setOpenCats((o) => ({ ...o, ...Object.fromEntries(saved.map((s) => [`${s.locationId}:${s.categoryId ?? "other"}`, true])) }));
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


  /* ---------------- render ---------------- */

  const serviceCard = (s: Service) => (
    <div key={s.id} className={`glass-strong rounded-2xl p-5 h-full ${!s.is_active ? "opacity-60" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold truncate">{s.name}</h3>
          {s.description && <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{s.description}</p>}
        </div>
        <div className="flex gap-1 shrink-0">
          <Button variant="ghost" size="icon" onClick={() => openEdit(s)} aria-label={`Edit ${s.name}`} className="h-8 w-8"><Pencil className="h-4 w-4" /></Button>
          <ActionsMenu label={`More actions for ${s.name}`}>
            <DropdownMenuItem onSelect={() => openCopy(s)}><Copy className="mr-2 h-4 w-4" /> Duplicate</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void remove(s.id)} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" /> Delete</DropdownMenuItem>
          </ActionsMenu>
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
          <p className="text-sm text-muted-foreground mt-1">What clients can book, and where.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          {!allowedLocationIds && (multiLocation || locations.length === 0) && (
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
          <p className="text-sm text-muted-foreground mt-1">Add your first service. If you have a branch address, add it as a location.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button onClick={() => openNew()} className="rounded-xl"><Plus className="h-4 w-4 mr-1" /> Add service</Button>
            {!allowedLocationIds && <Button variant="outline" onClick={openNewLocation} className="rounded-xl"><MapPin className="h-4 w-4 mr-1" /> Add location</Button>}
          </div>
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
                    <Button variant="outline" size="sm" onClick={() => openNew(l.id)} className="rounded-lg">
                      <Plus className="h-3.5 w-3.5 mr-1" /> Service
                    </Button>
                    <ActionsMenu label={`More actions for ${l.name}`}>
                      <DropdownMenuItem onSelect={() => openNewCategory(l.id)}><Plus className="mr-2 h-4 w-4" /> Add category</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => openEditLocation(l)}><Pencil className="mr-2 h-4 w-4" /> Edit location</DropdownMenuItem>
                      {!allowedLocationIds && <DropdownMenuItem onSelect={() => void removeLocation(l)} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" /> Delete location</DropdownMenuItem>}
                    </ActionsMenu>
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
                        draggable={!allowedLocationIds}
                        onDragStart={(e) => { setDragCat({ locId: l.id, catId: c.id }); e.dataTransfer.effectAllowed = "move"; }}
                        onDragOver={(e) => { if (dragCat?.locId === l.id) e.preventDefault(); }}
                        onDrop={(e) => { e.preventDefault(); if (dragCat?.locId === l.id) void reorderCategories(l.id, dragCat.catId, c.id); setDragCat(null); }}
                        onDragEnd={() => setDragCat(null)}
                        className={`rounded-xl border border-border ${dragCat?.catId === c.id && dragCat.locId === l.id ? "opacity-50" : ""}`}
                      >
                        <div className="flex items-center justify-between gap-2 px-3 py-2">
                          {!allowedLocationIds && <GripVertical className="h-4 w-4 shrink-0 text-muted-foreground cursor-grab" aria-label="Drag to reorder" />}
                          <button type="button" onClick={() => toggleCat(key)} className="flex items-center gap-2 min-w-0 flex-1 text-left">
                            {isOpen ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                            <span className="min-w-0">
                              <span className="font-medium truncate block">{c.name}</span>
                              {c.description && <span className="text-xs text-muted-foreground truncate block">{c.description}</span>}
                            </span>
                            <span className="text-xs text-muted-foreground rounded-full bg-secondary px-2 py-0.5">{catItems.length}</span>
                          </button>
                          <div className="flex gap-1 shrink-0">
                            <Button variant="ghost" size="sm" onClick={() => openNew(l.id, c.id)} aria-label={`Add a service to ${c.name}`} className="rounded-lg h-8 px-2 text-xs">
                              <Plus className="h-3 w-3 mr-1" /> Service
                            </Button>
                            <ActionsMenu label={`More actions for ${c.name}`}>
                              <DropdownMenuItem onSelect={() => openCategoryTeam(c)}><Users className="mr-2 h-4 w-4" /> Assign employees</DropdownMenuItem>
                              {canEditCategory(c) && <DropdownMenuItem onSelect={() => openEditCategory(c)}><Pencil className="mr-2 h-4 w-4" /> Edit category</DropdownMenuItem>}
                              {canEditCategory(c) && <DropdownMenuItem onSelect={() => void removeCategory(c, l.id)} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" /> Delete category</DropdownMenuItem>}
                            </ActionsMenu>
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

      {form && (
        <ServiceForm
          target={form}
          bizId={bizId}
          currency={currency}
          timeZone={profile?.timezone || DEFAULT_TIMEZONE}
          multiLocation={multiLocation}
          services={services}
          locations={locations}
          categories={categories}
          employees={employees}
          onCategoryAdded={(c) => setCategories((list) => [...list, c])}
          onEmployeeAdded={(e) => setEmployees((list) => [...list, e])}
          onClose={() => setForm(null)}
          onSaved={onServiceSaved}
        />
      )}
    </div>
  );
}

function ActionsMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} className="h-8 w-8"><MoreHorizontal className="h-4 w-4" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}
