/**
 * In-browser stand-in for the data client, used only by the live demo. It answers the same calls the
 * real dashboard makes (select/insert/update/delete, rpc, auth) from a fabricated sample database kept
 * in this browser's localStorage. Nothing here ever reaches a real account, backend or inbox.
 */
import { DEMO_EMAIL, DEMO_SLUG, DEMO_USER_ID, exitDemoMode } from "./demo-mode";
import { createDemoDb, type DemoDb, type Row } from "./demo-seed";

const STORE_KEY = "skedjual-demo-db-v1";
const SAMPLE_VERSION = 2;

type Result = { data: any; error: { message: string; code?: string } | null; count: number | null; status: number; statusText: string };
const ok = (data: any): Result => ({ data, error: null, count: null, status: 200, statusText: "OK" });
const fail = (message: string, code?: string): Result => ({ data: null, error: { message, code }, count: null, status: 400, statusText: "Bad Request" });

/* ---------- storage ---------- */
let memory: DemoDb | null = null;

function readDb(): DemoDb {
  if (typeof window === "undefined") return (memory ??= createDemoDb());
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { v: number; db: DemoDb };
      if (parsed.v === SAMPLE_VERSION && parsed.db) return parsed.db;
    }
  } catch { /* fall through to a fresh sample */ }
  const fresh = createDemoDb();
  writeDb(fresh);
  return fresh;
}

function writeDb(db: DemoDb) {
  memory = db;
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(STORE_KEY, JSON.stringify({ v: SAMPLE_VERSION, db })); } catch { /* storage full: keep in memory */ }
}

export function resetDemoDb() {
  writeDb(createDemoDb());
}

/* ---------- helpers ---------- */
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const nowIso = () => new Date().toISOString();
const digits = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const nameKey = (s: unknown) => String(s ?? "").trim().toLowerCase();

function normalizeCode(raw: unknown): { code: string; seq: number } | null {
  const d = digits(raw);
  if (!d) return null;
  const seq = Number(d);
  if (!Number.isFinite(seq) || seq <= 0) return null;
  return { code: `CL-${String(seq).padStart(7, "0")}`, seq };
}

function nextClientSeq(db: DemoDb) {
  return db.imported_clients.reduce((m, c) => Math.max(m, Number(c.client_seq) || 0), 0) + 1;
}

function bookingCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "BK-";
  for (let i = 0; i < 5; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

function randomToken() {
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
}

/** Mirrors the real system: a booking joins an existing client by email, phone or name, else a new client is created. */
function resolveClient(db: DemoDb, b: Row) {
  if (b.client_ref) return;
  const email = nameKey(b.customer_email);
  const phone = digits(b.customer_phone);
  const name = nameKey(b.customer_name);
  const found =
    (email && db.imported_clients.find((c) => nameKey(c.email) === email)) ||
    (phone && db.imported_clients.find((c) => c.phone_digits === phone)) ||
    (name && db.imported_clients.find((c) => c.name_key === name));
  if (found) { b.client_ref = found.id; return; }
  const seq = nextClientSeq(db);
  const client: Row = {
    id: newId(), user_id: b.user_id, name: b.customer_name, email: b.customer_email || null, phone: b.customer_phone || null, notes: null,
    client_code: `CL-${String(seq).padStart(7, "0")}`, client_seq: seq, name_key: name, phone_digits: phone || null,
    created_at: nowIso(), updated_at: nowIso(),
  };
  db.imported_clients.push(client);
  b.client_ref = client.id;
}

/* ---------- query builder ---------- */
class DemoQuery implements PromiseLike<Result> {
  private action: "select" | "insert" | "update" | "delete" = "select";
  private cols: string | undefined;
  private filters: ((r: Row) => boolean)[] = [];
  private sorts: { col: string; asc: boolean }[] = [];
  private from?: number;
  private to?: number;
  private payload: Row | Row[] | null = null;
  private returning = false;
  private mode: "many" | "single" | "maybe" = "many";

  constructor(private table: string) {}

  select(cols?: string) {
    if (this.action === "select") this.cols = cols; else { this.returning = true; this.cols = cols; }
    return this;
  }
  insert(values: Row | Row[]) { this.action = "insert"; this.payload = values; return this; }
  update(values: Row) { this.action = "update"; this.payload = values; return this; }
  upsert(values: Row | Row[]) { this.action = "insert"; this.payload = values; return this; }
  delete() { this.action = "delete"; return this; }
  eq(col: string, val: unknown) { this.filters.push((r) => r[col] === val); return this; }
  neq(col: string, val: unknown) { this.filters.push((r) => r[col] !== val); return this; }
  in(col: string, vals: unknown[]) { this.filters.push((r) => vals.includes(r[col])); return this; }
  gte(col: string, val: any) { this.filters.push((r) => r[col] >= val); return this; }
  lte(col: string, val: any) { this.filters.push((r) => r[col] <= val); return this; }
  gt(col: string, val: any) { this.filters.push((r) => r[col] > val); return this; }
  lt(col: string, val: any) { this.filters.push((r) => r[col] < val); return this; }
  match(obj: Row) { Object.entries(obj).forEach(([k, v]) => this.eq(k, v)); return this; }
  order(col: string, opts?: { ascending?: boolean }) { this.sorts.push({ col, asc: opts?.ascending !== false }); return this; }
  range(a: number, b: number) { this.from = a; this.to = b; return this; }
  limit(n: number) { this.from = 0; this.to = n - 1; return this; }
  single() { this.mode = "single"; return this; }
  maybeSingle() { this.mode = "maybe"; return this; }

  then<A = Result, B = never>(onOk?: ((v: Result) => A | PromiseLike<A>) | null, onErr?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve().then(() => this.run()).then(onOk, onErr);
  }

  private project(rows: Row[]) {
    const cols = (this.cols ?? "*").split(",").map((c) => c.trim()).filter(Boolean);
    if (!cols.length || cols.includes("*")) return rows.map((r) => ({ ...r }));
    return rows.map((r) => Object.fromEntries(cols.map((c) => [c, r[c] ?? null])));
  }

  private finish(rows: Row[]): Result {
    const out = this.project(rows);
    if (this.mode === "many") return ok(out);
    if (out.length === 1) return ok(out[0]);
    if (out.length === 0 && this.mode === "maybe") return ok(null);
    return fail("JSON object requested, multiple (or no) rows returned", "PGRST116");
  }

  private run(): Result {
    const db = readDb();
    const rows = (db[this.table] ??= []);
    const matches = () => rows.filter((r) => this.filters.every((f) => f(r)));

    if (this.action === "select") {
      let list = matches();
      for (const { col, asc } of [...this.sorts].reverse()) {
        list = [...list].sort((a, b) => {
          const x = a[col], y = b[col];
          if (x === y) return 0;
          if (x == null) return 1;
          if (y == null) return -1;
          return (x < y ? -1 : 1) * (asc ? 1 : -1);
        });
      }
      if (this.from !== undefined) list = list.slice(this.from, (this.to ?? list.length) + 1);
      return this.finish(list);
    }

    if (this.action === "insert") {
      const incoming = (Array.isArray(this.payload) ? this.payload : [this.payload ?? {}]) as Row[];
      const created: Row[] = [];
      for (const raw of incoming) {
        const row: Row = { ...raw };
        row.id ??= newId();
        row.created_at ??= nowIso();
        row.updated_at ??= nowIso();
        if (this.table === "imported_clients") {
          const supplied = normalizeCode(row.client_code);
          if (supplied && db.imported_clients.some((c) => c.client_code === supplied.code)) {
            return fail('duplicate key value violates unique constraint "imported_clients_client_code_key"', "23505");
          }
          const seq = supplied?.seq ?? nextClientSeq(db);
          row.client_seq = seq;
          row.client_code = supplied?.code ?? `CL-${String(seq).padStart(7, "0")}`;
          row.name_key = nameKey(row.name);
          row.phone_digits = digits(row.phone) || null;
          row.email ??= null; row.phone ??= null; row.notes ??= null;
        }
        if (this.table === "bookings") {
          row.status ??= "pending";
          row.booking_code ??= bookingCode();
          row.confirmation_token ??= randomToken();
          row.client_ref ??= null;
          for (const k of ["reminder_sent_at", "reminder_confirmed_at", "review_request_sent_at", "image_url", "staff_id", "staff_name", "notes"]) row[k] ??= null;
          resolveClient(db, row);
        }
        if (this.table === "services") {
          row.is_active ??= true; row.has_duration ??= true; row.has_schedule ??= true; row.has_time ??= true;
          row.staff_members ??= []; row.locations ??= [];
        }
        if (this.table === "service_categories") { row.location_ids ??= []; row.location_sort ??= {}; row.sort_order ??= db.service_categories.length; }
        if (this.table === "employees") { row.is_active ??= true; row.has_own_schedule ??= false; }
        if (this.table === "team_members") { row.member_id ??= newId(); row.booking_emails_enabled ??= false; row.location_ids ??= []; row.permissions ??= {}; }
        rows.push(row);
        created.push(row);
      }
      writeDb(db);
      return this.returning ? this.finish(created) : ok(null);
    }

    if (this.action === "update") {
      const hit = matches();
      const patch: Row = { ...(this.payload as Row) };
      if (this.table === "profiles") delete patch.slug; // the sample booking link stays fixed
      for (const r of hit) {
        Object.assign(r, patch, { updated_at: nowIso() });
        if (this.table === "imported_clients") {
          r.name_key = nameKey(r.name);
          r.phone_digits = digits(r.phone) || null;
        }
      }
      writeDb(db);
      return this.returning ? this.finish(hit) : ok(null);
    }

    // delete
    const hit = new Set(matches());
    db[this.table] = rows.filter((r) => !hit.has(r));
    if (this.table === "imported_clients") {
      const ids = new Set([...hit].map((r) => r.id));
      db.bookings.forEach((b) => { if (ids.has(b.client_ref)) b.client_ref = null; });
    }
    writeDb(db);
    return this.returning ? this.finish([...hit]) : ok(null);
  }
}

/* ---------- rpc used by the public booking page ---------- */
function rpc(name: string, args: Row): Result {
  const db = readDb();
  const profile = db.profiles[0];
  const publicProfile = () => ({
    booking_theme: profile.booking_theme, brand_color: profile.brand_color, business_name: profile.business_name, currency: profile.currency,
    email_branding_enabled: profile.email_branding_enabled, google_maps_url: profile.google_maps_url, google_review_url: profile.google_review_url,
    id: profile.id, location_address: profile.location_address, logo_url: profile.logo_url, show_booking_codes: profile.show_booking_codes,
    slot_capacity: profile.slot_capacity, slot_interval_minutes: profile.slot_interval_minutes, slug: profile.slug, working_hours: profile.working_hours,
  });
  const live = (b: Row) => b.status !== "cancelled";
  switch (name) {
    case "get_business_by_slug": return ok(args.p_slug === DEMO_SLUG ? [publicProfile()] : []);
    case "get_business_by_id": return ok(args.p_id === profile.id ? [publicProfile()] : []);
    case "get_booking_template_for_business": return ok(args.p_business_id === profile.id ? (profile.booking_template ?? "classic") : null);
    case "get_active_services_for_business":
      return ok(db.services.filter((s) => s.is_active).map(({ user_id: _u, created_at: _c, updated_at: _p, is_active: _a, ...s }) => s));
    case "get_locations_for_business":
      return ok(db.locations.map((l) => ({ id: l.id, name: l.name, address: l.address, maps_url: l.maps_url })));
    case "get_booking_categories_for_business":
      return ok(db.service_categories.map((c) => ({ id: c.id, name: c.name, description: c.description, location_ids: c.location_ids, location_sort: c.location_sort, sort_order: c.sort_order })));
    case "get_slot_counts": {
      const from = Date.parse(args.p_from), to = Date.parse(args.p_to);
      const counts = new Map<string, number>();
      db.bookings.filter((b) => live(b) && Date.parse(b.starts_at) >= from && Date.parse(b.starts_at) < to)
        .forEach((b) => counts.set(b.starts_at, (counts.get(b.starts_at) ?? 0) + 1));
      return ok([...counts].map(([starts_at, taken_count]) => ({ starts_at, taken_count })));
    }
    case "get_busy_blocks": {
      if (args.p_business_id !== profile.id) return ok([]);
      const from = Date.parse(args.p_from), to = Date.parse(args.p_to);
      return ok(db.bookings
        .filter((b) => live(b) && !b.class_session_id)
        .filter((b) => { const s = Date.parse(b.starts_at); return s < to && s + Math.max(Number(b.duration_minutes) || 1, 1) * 60_000 > from; })
        .map((b) => ({ starts_at: b.starts_at, duration_minutes: Math.max(Number(b.duration_minutes) || 1, 1), staff_id: b.staff_id ?? null, service_id: b.service_id ?? null })));
    }
    case "get_business_timezone": return ok(args.p_business_id === profile.id ? (profile.timezone || "Africa/Cairo") : null);
    case "get_service_day_count": {
      const from = Date.parse(args.p_from), to = Date.parse(args.p_to);
      return ok(db.bookings.filter((b) => live(b) && b.service_id === args.p_service_id && Date.parse(b.starts_at) >= from && Date.parse(b.starts_at) < to).length);
    }
    case "find_client_by_phone": {
      const phone = digits(args.p_phone);
      return ok((phone.length >= 7 && db.imported_clients.find((c) => c.phone_digits === phone)?.id) || null);
    }
    case "check_in_booking": {
      const b = db.bookings.find((x) => x.id === args.p_booking_id);
      if (!b) return fail("Booking not found");
      if (b.confirmation_token !== args.p_token) return fail("Invalid QR code");
      if (b.status === "cancelled") return fail("This booking was cancelled");
      const already_completed = b.status === "completed";
      b.status = "completed";
      writeDb(db);
      return ok([{ id: b.id, customer_name: b.customer_name, customer_email: b.customer_email, starts_at: b.starts_at, duration_minutes: b.duration_minutes, booking_code: b.booking_code, already_completed }]);
    }
    default: return ok(null);
  }
}

/* ---------- auth ---------- */
const demoUser = {
  id: DEMO_USER_ID, email: DEMO_EMAIL, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00.000Z",
};
const demoSession = { access_token: "demo", refresh_token: "demo", expires_in: 3600, token_type: "bearer", user: demoUser };

const auth = {
  getSession: async () => ({ data: { session: demoSession }, error: null }),
  getUser: async () => ({ data: { user: demoUser }, error: null }),
  onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  signOut: async () => { exitDemoMode(); return { error: null }; },
  updateUser: async () => ({ data: { user: demoUser }, error: null }),
};

/* ---------- storage: uploads are disabled in the demo ---------- */
const storage = {
  from: () => ({
    upload: async () => ({ data: null, error: { message: "Image uploads are turned off in the live demo." } }),
    getPublicUrl: (path: string) => ({ data: { publicUrl: path } }),
    remove: async () => ({ data: [], error: null }),
    list: async () => ({ data: [], error: null }),
  }),
};

export const demoClient = {
  from: (table: string) => new DemoQuery(table),
  rpc: (name: string, args: Row = {}) => Promise.resolve().then(() => rpc(name, args)),
  auth,
  storage,
};

const DEMO_LINK = "https://skedjual.com/join?t=demo";
const teamAccess = (data: Row) => ({
  full_name: data.fullName || null, access: data.access, permissions: data.permissions ?? {}, location_ids: data.locationIds ?? [],
  own_bookings_only: !!data.ownBookingsOnly, employee_id: data.employeeId ?? null, booking_emails_enabled: !!data.bookingEmailsEnabled,
});

/* ---------- stand-ins for server actions (the real ones send email / create logins) ---------- */
export const demoActions = {
  markReminderSent(bookingId: string) {
    const db = readDb();
    const b = db.bookings.find((x) => x.id === bookingId);
    if (b) { b.reminder_sent_at = nowIso(); writeDb(db); }
    return { sent: true };
  },
  teamInvite({ data }: { data: Row }) {
    const db = readDb();
    if (db.team_members.some((m) => nameKey(m.email) === nameKey(data.email))) throw new Error("This email already has a Skedjual account. Use a different one.");
    const memberId = newId();
    db.team_members.push({ id: newId(), owner_id: DEMO_USER_ID, member_id: memberId, email: data.email, ...teamAccess(data), invite_pending: true, created_at: nowIso(), updated_at: nowIso() });
    writeDb(db);
    return { memberId, sent: true, link: DEMO_LINK };
  },
  teamUpdate({ data }: { data: Row }) {
    const db = readDb();
    const m = db.team_members.find((x) => x.member_id === data.memberId);
    if (m) {
      Object.assign(m, teamAccess(data), { updated_at: nowIso() });
      writeDb(db);
    }
    return { ok: true };
  },
  teamSendLink({ data }: { data: Row }) {
    return { sent: data.email === true, link: DEMO_LINK };
  },
  teamDelete({ data }: { data: Row }) {
    const db = readDb();
    db.team_members = db.team_members.filter((x) => x.member_id !== data.memberId);
    writeDb(db);
    return { ok: true };
  },
};
