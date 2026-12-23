export interface TeamBookingAccess {
  access: string;
  permissions?: { bookings?: boolean };
  location_ids?: string[];
  own_bookings_only?: boolean;
  employee_id?: string | null;
}

export interface NotificationMember extends TeamBookingAccess {
  email: string;
  booking_emails_enabled?: boolean;
}

/** May work with bookings at all. Which bookings is decided by the database when the row is read. */
export function canManageBookings(member: TeamBookingAccess): boolean {
  return member.access === "full" || member.permissions?.bookings === true;
}

export function canReceiveBookingEmail(member: NotificationMember, locationId: string | null, staffId: string | null = null): boolean {
  if (member.booking_emails_enabled !== true || !canManageBookings(member)) return false;
  if (member.access === "full") return true;
  if (member.own_bookings_only && (!member.employee_id || member.employee_id !== staffId)) return false;
  const locations = member.location_ids ?? [];
  return locations.length === 0 || (locationId !== null && locations.includes(locationId));
}
