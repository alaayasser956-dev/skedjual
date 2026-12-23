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
