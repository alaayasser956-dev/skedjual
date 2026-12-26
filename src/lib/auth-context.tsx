import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/data-client";
import { resolveLocationIds, resolveOwnStaffId, resolvePermissions, type TeamPermissions } from "@/lib/team-access";
import { DEFAULT_TIMEZONE } from "@/lib/availability";
import { setBusinessZone } from "@/lib/business-clock";
import { isDemoDashboard } from "@/lib/demo/demo-mode";

export type { TeamPermissions };

export interface WorkingHoursDay {
  enabled: boolean;
  open: string;  // HH:MM
  close: string; // HH:MM
}
export type WorkingHours = Record<string, WorkingHoursDay>;

export interface AccountFeatures {
  qr_enabled?: boolean;
  clients_enabled?: boolean;
  bookings_enabled?: boolean;
  services_enabled?: boolean;
  send_email_enabled?: boolean;
  send_message_enabled?: boolean;
  email_confirmations_enabled?: boolean;
  email_reminders_enabled?: boolean;
  /** The owner's own choice in Settings; every other key is set by the platform admin. */
  reminders_off_by_owner?: boolean;
  multi_location_enabled?: boolean;
  studio_packages_enabled?: boolean;
  studio_logins_enabled?: boolean;
  studio_commission_enabled?: boolean;
  studio_rooms_enabled?: boolean;
}

export interface BusinessProfile {
  id: string;
  email: string;
  business_name: string | null;
  full_name: string | null;
  logo_url: string | null;
  brand_color: string | null;
  currency: string;
  timezone: string | null;
  slug: string | null;
  working_hours: WorkingHours;
  slot_interval_minutes: number;
  slot_capacity: number;
  show_booking_codes: boolean;
  email_branding_enabled: boolean;
  google_review_url?: string | null;
  google_place_id?: string | null;
  review_request_enabled?: boolean;
  approval_status: "pending" | "approved" | "rejected";
  is_active: boolean;
  features: AccountFeatures;
  business_module?: "standard" | "studios" | "salon";
  studio_rules?: StudioRules;
  /** Sales lead form on the booking page; only the platform admin can switch it on. */
  lead_form_enabled?: boolean;
}

export interface StudioRules {
  no_show_deducts?: boolean;
  cancel_cutoff_hours?: number;
  require_package?: boolean;
  /** Instructors see phone numbers and emails of the people in their classes. */
  instructors_see_contacts?: boolean;
}

/** A Skedjual Studios instructor login (an employee with their own account). */
export interface InstructorAccount {
  id: string;
  name: string;
  owner_id: string;
}


export interface TeamMembership {
  id: string;
  owner_id: string;
  member_id: string;
  email: string;
  full_name: string | null;
  access: "full" | "custom";
  permissions: TeamPermissions;
  location_ids: string[];
  booking_emails_enabled?: boolean;
  employee_id?: string | null;
  own_bookings_only?: boolean;
  invite_pending?: boolean;
}

interface AuthCtx {
  user: User | null;
  session: Session | null;
  loading: boolean;
  profile: BusinessProfile | null;
  isAdmin: boolean;
  /** The business whose data this session works with (own id, or the owner's id for team accounts). */
  businessId: string | null;
  membership: TeamMembership | null;
  /** Set when this login belongs to a Studios instructor. */
  instructor: InstructorAccount | null;
  /** An instructor whose access is switched off: by the studio, or with instructor accounts for the whole business. */
  instructorOff: boolean;
  /** The business has the Skedjual Studios module turned on by the platform admin. */
  isStudio: boolean;
  /** The business has the Skedjual Salon module: visits with several services. */
  isSalon: boolean;
  permissions: TeamPermissions;
  allowedLocationIds: string[] | null;
  /** The employee whose bookings are the only ones this login sees ("none" when not linked), or null. */
  ownStaffId: string | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}


const Ctx = createContext<AuthCtx | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [membership, setMembership] = useState<TeamMembership | null>(null);
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [instructor, setInstructor] = useState<InstructorAccount | null>(null);
  const [instructorOff, setInstructorOff] = useState(false);

  const loadProfile = async (uid: string) => {
    const { data } = await supabase
      .from("profiles")
      .select("id, email, business_name, full_name, logo_url, brand_color, currency, timezone, slug, working_hours, slot_interval_minutes, slot_capacity, show_booking_codes, email_branding_enabled, google_review_url, google_place_id, review_request_enabled, approval_status, is_active, features, booking_theme, booking_template, reminder_hours_before, business_module, studio_rules, lead_form_enabled")
      .eq("id", uid)
      .maybeSingle();
    if (!data) return;
    // The demo's sample bookings are made on the visitor's own clock.
    setBusinessZone(isDemoDashboard() ? null : data.timezone?.trim() || DEFAULT_TIMEZONE);
    setProfile(data as unknown as BusinessProfile);
  };

  /** Resolve which business this session belongs to, then load that business's profile. */
  const loadMembershipAndProfile = async (uid: string) => {
    const { data, error } = await supabase
      .from("team_members")
      .select("id, owner_id, member_id, email, full_name, access, permissions, location_ids, employee_id, own_bookings_only")
      .eq("member_id", uid)
      .maybeSingle();
    // Without an answer we can't tell a team account from an owner, so keep what we had and try again.
    if (error) {
      console.error("Could not load account access", error.code);
      return;
    }
    const m = (data ?? null) as unknown as TeamMembership | null;
    setMembership(m);
    let instr: InstructorAccount | null = null;
    let off = false;
    if (!m) {
      const { data: emp, error: empError } = await supabase
        .from("employees")
        .select("id, name, user_id, member_id, is_active")
        .eq("member_id", uid)
        .maybeSingle();
      // Without an answer an instructor would look like an owner with an empty business.
      if (empError) {
        console.error("Could not load account access", empError.code);
        return;
      }
      if (emp) {
        // The studio's profile is readable only while this person's access is on.
        const { data: studio, error: studioError } = await supabase.from("profiles").select("id").eq("id", emp.user_id).maybeSingle();
        if (studioError) return;
        instr = { id: emp.id, name: emp.name, owner_id: emp.user_id };
        off = !studio;
      }
    }
    setInstructor(instr);
    setInstructorOff(off);
    const ownerId = m?.owner_id ?? instr?.owner_id ?? uid;
    setBusinessId(ownerId);
    if (!off) await loadProfile(ownerId);
  };

  const loadAdmin = async (uid: string) => {
    const { data } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", uid)
      .eq("role", "admin")
      .maybeSingle();
    setIsAdmin(!!data);
  };

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setUser(newSession?.user ?? null);
      if (newSession?.user) {
        setTimeout(() => {
          loadMembershipAndProfile(newSession.user.id);
          loadAdmin(newSession.user.id);
        }, 0);
      } else {
        setProfile(null);
        setIsAdmin(false);
        setMembership(null);
        setInstructor(null);
        setInstructorOff(false);
        setBusinessId(null);
      }
    });

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        loadMembershipAndProfile(data.session.user.id);
        loadAdmin(data.session.user.id);
      }
      setLoading(false);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  const refreshProfile = async () => {
    if (user) await loadMembershipAndProfile(user.id);
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  const isStudio = profile?.business_module === "studios";
  const isSalon = profile?.business_module === "salon";
  const permissions = resolvePermissions(membership, !!instructor);
  const allowedLocationIds = resolveLocationIds(membership);
  const ownStaffId = resolveOwnStaffId(membership);

  return (
    <Ctx.Provider
      value={{
        user, session, loading, profile, isAdmin,
        businessId, membership, instructor, instructorOff, isStudio, isSalon, permissions, allowedLocationIds, ownStaffId,
        refreshProfile, signOut,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}



export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
