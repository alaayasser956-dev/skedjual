export interface NotificationMember {
  email: string;
  booking_emails_enabled?: boolean;
  access: string;
  permissions?: { bookings?: boolean };
  location_ids?: string[];
}

export function canReceiveBookingEmail(member: NotificationMember, locationId: string | null): boolean {
  if (member.booking_emails_enabled !== true) return false;
  if (member.access === "full") return true;
  if (member.permissions?.bookings !== true) return false;
  const locations = member.location_ids ?? [];
  return locations.length === 0 || (locationId !== null && locations.includes(locationId));
}