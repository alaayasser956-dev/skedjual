/**
 * What a signed-in person may open. The database enforces the same limits (see the
 * team_access_limits migration); this keeps the menus and pages in step with it.
 */
export interface TeamPermissions {
  overview?: boolean;
  bookings?: boolean;
  clients?: boolean;
  services?: boolean;
  scan?: boolean;
  settings?: boolean;
}

export const ALL_TEAM_PERMISSIONS: TeamPermissions = {
  overview: true, bookings: true, clients: true, services: true, scan: true, settings: true,
};

interface Access {
  access: "full" | "custom";
  permissions: TeamPermissions | null;
  location_ids: string[] | null;
  own_bookings_only?: boolean;
  employee_id?: string | null;
}

/** Only a section that is switched on counts; a missing one is off, as in the database. */
export function resolvePermissions(member: Access | null, isInstructor = false): TeamPermissions {
  const on = isInstructor ? {} : !member || member.access === "full" ? ALL_TEAM_PERMISSIONS : { ...(member.permissions ?? {}), settings: false };
  return {
    overview: on.overview === true, bookings: on.bookings === true, clients: on.clients === true,
    services: on.services === true, scan: on.scan === true, settings: on.settings === true,
  };
}

/** Locations the person is limited to, or null for every location. */
export function resolveLocationIds(member: Access | null): string[] | null {
  return member?.access === "custom" && (member.location_ids?.length ?? 0) > 0 ? member.location_ids : null;
}

/** The employee whose bookings are the only ones this person sees; "none" when no employee is linked. Null means no such limit. */
export function resolveOwnStaffId(member: Access | null): string | null {
  return member?.access === "custom" && member.own_bookings_only ? member.employee_id ?? "none" : null;
}

/** The menu entry a dashboard address belongs to: the longest match wins, so /dashboard/studio/setup is not /dashboard/studio. */
export function findPage<T extends { to: string; exact: boolean }>(pages: T[], pathname: string): T | undefined {
  const path = pathname.replace(/\/+$/, "") || "/";
  return pages
    .filter((p) => path === p.to || (!p.exact && path.startsWith(`${p.to}/`)))
    .sort((a, b) => b.to.length - a.to.length)[0];
}

/* ---------- ready-made roles ---------- */

export type TeamRole = "manager" | "front_desk" | "staff" | "custom";

export interface RoleAccess {
  access: "full" | "custom";
  permissions: TeamPermissions;
  own_bookings_only: boolean;
}

const sections = (on: TeamPermissions): TeamPermissions => ({ overview: false, bookings: false, clients: false, services: false, scan: false, ...on });

export const TEAM_ROLES: { id: TeamRole; label: string; description: string }[] = [
  { id: "manager", label: "Manager", description: "Everything, including settings. Only you can manage sign-ins." },
  { id: "front_desk", label: "Front desk", description: "Everyone's bookings, clients and check-in." },
  { id: "staff", label: "Staff", description: "Only their own bookings and check-in." },
  { id: "custom", label: "Custom", description: "Pick what they can open." },
];

export const ROLE_ACCESS: Record<Exclude<TeamRole, "custom">, RoleAccess> = {
  manager: { access: "full", permissions: {}, own_bookings_only: false },
  front_desk: { access: "custom", permissions: sections({ overview: true, bookings: true, clients: true, scan: true }), own_bookings_only: false },
  staff: { access: "custom", permissions: sections({ overview: true, bookings: true, scan: true }), own_bookings_only: true },
};

const SECTION_KEYS = ["overview", "bookings", "clients", "services", "scan"] as const;

/** The ready-made role an account's access matches, or "custom". */
export function roleOf(m: { access: "full" | "custom"; permissions: TeamPermissions | null; own_bookings_only?: boolean }): TeamRole {
  if (m.access === "full") return "manager";
  for (const id of ["front_desk", "staff"] as const) {
    const role = ROLE_ACCESS[id];
    if (role.own_bookings_only === !!m.own_bookings_only && SECTION_KEYS.every((k) => (m.permissions?.[k] === true) === role.permissions[k])) return id;
  }
  return "custom";
}

/* ---------- one list of people ---------- */

export interface PersonEmployee { id: string; name: string; email: string | null; image_url: string | null; is_active: boolean; member_id?: string | null }
export interface PersonLogin { member_id: string; email: string; full_name: string | null; employee_id?: string | null }
export interface Person<E extends PersonEmployee, L extends PersonLogin> { key: string; name: string; email: string | null; employee: E | null; login: L | null }

/** Joins the people clients book with and the people who sign in, so someone who does both appears once. */
export function mergePeople<E extends PersonEmployee, L extends PersonLogin>(employees: E[], logins: L[]): Person<E, L>[] {
  const linked = new Map(logins.filter((l) => l.employee_id).map((l) => [l.employee_id, l]));
  const fromEmployees = employees.map((e) => {
    const login = linked.get(e.id) ?? null;
    return { key: e.id, name: e.name, email: login?.email ?? e.email, employee: e, login };
  });
  const ids = new Set(employees.map((e) => e.id));
  const loginOnly = logins
    .filter((l) => !l.employee_id || !ids.has(l.employee_id))
    .map((l) => ({ key: l.member_id, name: l.full_name || l.email, email: l.email, employee: null, login: l }));
  return [...fromEmployees, ...loginOnly].sort((a, b) => a.name.localeCompare(b.name));
}
