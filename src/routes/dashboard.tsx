import { createFileRoute, Link, Navigate, Outlet, redirect, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Calendar, CalendarDays, CalendarRange, ChevronRight, Inbox, LayoutDashboard, LogOut, Menu, Repeat, Plus, ScanLine, Settings, Settings2, Shield, Ticket, UserRound, Users, Wallet, X } from "lucide-react";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { businessZone } from "@/lib/business-clock";
import { findPage } from "@/lib/team-access";

import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";
import { hasAdminReturn, returnToAdmin, clearAdminReturn } from "@/lib/impersonation";
import { exitDemoMode, isDemoDashboard } from "@/lib/demo/demo-mode";
import { resetDemoDb } from "@/lib/demo/mock-supabase";


export const Route = createFileRoute("/dashboard")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      throw redirect({ to: "/login" });
    }
  },
  component: DashboardLayout,
});

function DashboardLayout() {
  const navigate = useNavigate();
  const { user, profile, isAdmin, loading, signOut, refreshProfile, permissions, instructor, instructorOff, isStudio, isSalon, membership, businessId, allowedLocationIds, ownStaffId } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const businessName = profile?.business_name || user?.email?.split("@")[0] || "Your business";

  const inDemo = isDemoDashboard();
  const handleSignOut = async () => {
    if (inDemo) {
      // Leave the sample workspace with a full reload so the real sign-in state starts clean.
      exitDemoMode();
      window.location.assign("/");
      return;
    }
    clearAdminReturn(); await signOut();
    navigate({ to: "/" });
  };

  // Re-check the profile periodically and on tab focus so admin deactivations
  // kick the user out of the dashboard without needing a manual refresh.
  useEffect(() => {
    if (!user) return;
    const tick = () => { void refreshProfile(); };
    const interval = window.setInterval(tick, 30000);
    const onVisible = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(interval); document.removeEventListener("visibilitychange", onVisible); };
  }, [user, refreshProfile]);

  // Instructor logins only ever see the Studios pages and their own account.
  const offStudioPath = !!instructor && !instructorOff && !["/dashboard/studio", "/dashboard/account"].some((p) => location.pathname.startsWith(p));
  useEffect(() => {
    if (offStudioPath) void navigate({ to: "/dashboard/studio", replace: true });
  }, [offStudioPath, navigate]);

  // Gate: pending approval or deactivated
  if (!loading && profile && (profile.approval_status !== "approved" || !profile.is_active) && !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="glass-strong rounded-2xl p-8 max-w-md text-center">
          <div className="mx-auto h-12 w-12 rounded-full bg-warning/15 flex items-center justify-center mb-4">
            <Shield className="h-6 w-6 text-warning" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {profile.approval_status === "pending" ? "Awaiting approval" :
             profile.approval_status === "rejected" ? "Access denied" : "Account deactivated"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {profile.approval_status === "pending" && "Your account is pending admin approval. You'll get access as soon as it's reviewed."}
            {profile.approval_status === "rejected" && "Your access request was rejected by the admin."}
            {profile.approval_status === "approved" && !profile.is_active && "Your account has been deactivated. Please contact the admin."}
          </p>
          <Button onClick={handleSignOut} variant="outline" className="mt-6 rounded-xl">
            <LogOut className="h-4 w-4 mr-2" /> Sign out
          </Button>
        </div>
      </div>
    );
  }

  if (!loading && instructorOff) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="glass-strong rounded-2xl p-8 max-w-md text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Your access is off</h1>
          <p className="mt-2 text-sm text-muted-foreground">The studio has switched off your instructor account. Ask them if you think this is a mistake.</p>
          <Button onClick={handleSignOut} variant="outline" className="mt-6 rounded-xl"><LogOut className="h-4 w-4 mr-2" /> Sign out</Button>
        </div>
      </div>
    );
  }

  const features = profile?.features ?? {};
  // Classes are bookings, so the Studio pages follow the Bookings section.
  const studioStaff = isStudio && (!!instructor || (permissions.bookings === true && ownStaffId === null));
  const today = { to: "/dashboard" as const, label: "Today", icon: LayoutDashboard, exact: true, show: permissions.overview !== false };
  const bookings = { to: "/dashboard/bookings" as const, label: "Bookings", icon: Calendar, exact: false, show: features.bookings_enabled !== false && permissions.bookings !== false };
  // A salon plans its day by person.
  const calendar = { to: "/dashboard/calendar" as const, label: "Calendar", icon: CalendarRange, exact: false, show: isSalon && bookings.show };
  const scan = { to: "/dashboard/scan" as const, label: "Scan QR", icon: ScanLine, exact: false, show: features.qr_enabled !== false && permissions.scan !== false };
  const clients = { to: "/dashboard/clients" as const, label: "Clients", icon: Users, exact: false, show: features.clients_enabled !== false && permissions.clients !== false };
  const services = { to: "/dashboard/services" as const, label: "Services", icon: Settings2, exact: false, show: features.services_enabled !== false && permissions.services !== false };
  const leads = { to: "/dashboard/leads" as const, label: "Lead form", icon: Inbox, exact: false, show: profile?.lead_form_enabled === true && (!membership || membership.access === "full") };
  const settings = { to: "/dashboard/settings" as const, label: "Settings", icon: Settings, exact: false, show: permissions.settings !== false };
  const schedule = { to: "/dashboard/studio/classes" as const, label: "Schedule", icon: CalendarDays, exact: false, show: studioStaff };
  const studioPages = [
    { ...today, show: today.show && studioStaff },
    schedule,
    { to: "/dashboard/studio/class-list" as const, label: "Classes", icon: Repeat, exact: false, show: studioStaff },
    clients,
    { to: "/dashboard/studio/packages" as const, label: "Packages", icon: Ticket, exact: false, show: studioStaff && features.studio_packages_enabled !== false },
    { to: "/dashboard/studio/team" as const, label: "Team", icon: UserRound, exact: false, show: permissions.settings !== false },
    leads,
    settings,
  ];
  // Opened from Schedule and Today. Someone who can only scan still needs it in the menu.
  const studioLinked = [{ ...bookings, show: bookings.show }, ...(studioStaff && today.show ? [scan] : [])];
  const instructorPages = [
    { to: "/dashboard/studio" as const, label: "Today", icon: LayoutDashboard, exact: true, show: isStudio },
    { ...schedule, show: isStudio },
    { to: "/dashboard/studio/clients" as const, label: "Clients", icon: Users, exact: false, show: isStudio },
    { to: "/dashboard/studio/earnings" as const, label: "Earnings", icon: Wallet, exact: false, show: isStudio && features.studio_commission_enabled !== false },
  ];
  const menuPages = instructor ? instructorPages
    : isStudio ? [...studioPages, ...(studioStaff ? [] : [bookings]), ...(studioLinked.includes(scan) ? [] : [scan])]
    : [today, calendar, bookings, scan, clients, services, leads, settings];
  const pages = instructor || !isStudio ? menuPages : [...menuPages, ...studioLinked, { ...services, show: false }];
  const navItems = menuPages.filter((i) => i.show);
  // A page that is not in the menu can't be opened by its address either.
  const page = findPage(pages, location.pathname);
  const blocked = !!businessId && !!profile && !!page && !page.show;
  const firstPage = navItems[0]?.to;
  // Signing in lands on Today; someone without it starts on their first page instead.
  const sendToFirst = blocked && page.to === "/dashboard" && !!firstPage;



  // Phone bottom bar: the pages used most, a + for a new booking, and the full menu under More.
  const barItems = instructor ? navItems : navItems.filter((i) => ["/dashboard", isStudio ? "/dashboard/studio/classes" : isSalon ? "/dashboard/calendar" : "/dashboard/bookings", "/dashboard/clients"].includes(i.to));
  const canAdd = !instructor && navItems.some((i) => i.to === (isStudio ? "/dashboard/studio/classes" : "/dashboard/bookings"));
  // A studio's list of bookings belongs to its Schedule.
  const activePath = isStudio && studioStaff && location.pathname.startsWith("/dashboard/bookings") ? "/dashboard/studio/classes" : location.pathname;
  const isActive = (i: { to: string; exact: boolean }) => (i.exact ? activePath === i.to : activePath.startsWith(i.to));
  const barTab = (item: (typeof navItems)[number]) => (
    <Link key={item.to} to={item.to} aria-current={isActive(item) ? "page" : undefined}
      className={`flex min-w-0 flex-1 flex-col items-center gap-1 pb-1.5 pt-2 text-[11px] font-medium ${isActive(item) ? "text-foreground" : "text-muted-foreground"}`}>
      <item.icon className="h-5 w-5" strokeWidth={isActive(item) ? 2.4 : 1.8} />
      <span className="max-w-full truncate">{item.label}</span>
    </Link>
  );

  const currentLabel = navItems.find(isActive)?.label ?? (page?.show ? page.label : null)
    ?? (location.pathname.startsWith("/dashboard/account") ? "Your account" : "Dashboard");

  const NavLinks = ({ onNav }: { onNav?: () => void }) => (
    <nav className="space-y-1.5">
      {navItems.map((item) => {
        const active = isActive(item);
        return (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNav}
            className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
              active ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-sm" : "text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/70"
            }`}
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-background">
      <div className="flex">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex flex-col w-60 xl:w-72 h-screen border-r border-sidebar-border bg-sidebar sticky top-0 shrink-0">
          <div className="p-4 xl:p-6 pb-2 xl:pb-3 shrink-0">
            <Link to="/" reloadDocument={inDemo} className="flex items-center px-2 py-2">
              <span className="text-base leading-none tracking-[0.08em] font-black uppercase" style={{ fontFamily: '"Big Shoulders Display", "Anton", "Arial Narrow", sans-serif' }}>
                SKEDJUAL
              </span>
            </Link>

            <Link to="/dashboard/account" aria-label="Your account" className="mt-4 mb-2 rounded-xl border border-sidebar-border bg-sidebar-accent/55 p-3 flex items-center gap-3 transition-colors hover:bg-sidebar-accent">
              {profile?.logo_url ? (
                <img src={profile.logo_url} alt={businessName} className="h-10 w-10 rounded-lg object-cover bg-secondary" />
              ) : (
                <div className="h-10 w-10 rounded-lg bg-gradient-primary flex items-center justify-center text-primary-foreground font-semibold">
                  {businessName.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{businessName}</p>
                <p className="text-[11px] text-muted-foreground truncate">{user?.email}</p>
              </div>
              <ChevronRight className="ml-auto h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-3 xl:px-4 py-2">
            <NavLinks />
            {isAdmin && (
              <Link to="/admin" className="mt-2 flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm bg-primary/10 text-primary hover:bg-primary/15 transition-colors">
                <Shield className="h-4 w-4" /> Admin
              </Link>
            )}
          </div>

          <div className="shrink-0 border-t border-sidebar-border p-3 xl:p-4 flex items-center justify-between gap-2 bg-sidebar">
            <Button variant="ghost" size="sm" className="justify-start flex-1" onClick={handleSignOut}>
              <LogOut className="h-4 w-4 mr-2" /> {inDemo ? "Exit demo" : "Sign out"}
            </Button>
            <ThemeToggle />
          </div>
        </aside>



        {/* Mobile top bar */}
        <div className="md:hidden fixed top-0 left-0 right-0 z-40 glass-strong border-b border-border">
          <div className="flex items-center justify-between px-3 py-2.5 gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-1 pl-1">
              {profile?.logo_url ? (
                <img src={profile.logo_url} alt={businessName} className="h-7 w-7 rounded-lg object-cover" />
              ) : (
                <div className="h-7 w-7 rounded-lg bg-gradient-primary flex items-center justify-center">
                  <Calendar className="h-3.5 w-3.5 text-primary-foreground" strokeWidth={2.5} />
                </div>
              )}
              <span className="font-semibold text-sm truncate">{currentLabel}</span>
            </div>
            <ThemeToggle />
          </div>
        </div>

        {/* Mobile bottom bar */}
        <nav aria-label="Main" className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
          <div className="mx-auto flex max-w-md items-stretch px-2">
            {barItems.slice(0, 2).map(barTab)}
            {canAdd && (
              <Link {...(isStudio ? { to: "/dashboard/studio/classes" as const } : { to: "/dashboard/bookings" as const })} search={{ add: true }} aria-label={isStudio ? "Add class" : "Add booking"} className="flex flex-1 items-center justify-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground"><Plus className="h-5 w-5" /></span>
              </Link>
            )}
            {barItems.slice(2).map(barTab)}
            <button type="button" onClick={() => setMobileOpen(true)} className={`flex min-w-0 flex-1 flex-col items-center gap-1 pb-1.5 pt-2 text-[11px] font-medium ${barItems.some(isActive) ? "text-muted-foreground" : "text-foreground"}`}>
              <Menu className="h-5 w-5" strokeWidth={barItems.some(isActive) ? 1.8 : 2.4} /> More
            </button>
          </div>
        </nav>

        {/* Mobile slide-over menu */}
        {mobileOpen && (
          <div className="md:hidden fixed inset-0 z-50">
            <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
            <aside className="absolute left-0 top-0 bottom-0 w-72 max-w-[85vw] bg-background border-r border-border p-4 flex flex-col shadow-2xl">
              <div className="flex items-center justify-between mb-4">
                <Link to="/" reloadDocument={inDemo} onClick={() => setMobileOpen(false)} className="flex items-center">
                  <span className="text-base leading-none tracking-[0.08em] font-black uppercase" style={{ fontFamily: '"Big Shoulders Display", "Anton", "Arial Narrow", sans-serif' }}>
                    SKEDJUAL
                  </span>
                </Link>
                <button onClick={() => setMobileOpen(false)} className="p-2 rounded-lg hover:bg-secondary/60">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <Link to="/dashboard/account" aria-label="Your account" onClick={() => setMobileOpen(false)} className="glass rounded-xl p-3 flex items-center gap-3 mb-3">
                {profile?.logo_url ? (
                  <img src={profile.logo_url} alt={businessName} className="h-10 w-10 rounded-lg object-cover" />
                ) : (
                  <div className="h-10 w-10 rounded-lg bg-gradient-primary flex items-center justify-center text-primary-foreground font-semibold">
                    {businessName.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{businessName}</p>
                  <p className="text-[11px] text-muted-foreground truncate">{user?.email}</p>
                </div>
                <ChevronRight className="ml-auto h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>

              <div className="flex-1 overflow-y-auto">
                <NavLinks onNav={() => setMobileOpen(false)} />
                {isAdmin && (
                  <Link to="/admin" onClick={() => setMobileOpen(false)} className="mt-2 flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm bg-primary/10 text-primary hover:bg-primary/15 transition-colors">
                    <Shield className="h-4 w-4" /> Admin
                  </Link>
                )}
              </div>


              <Button variant="ghost" size="sm" className="justify-start" onClick={() => { setMobileOpen(false); handleSignOut(); }}>
                <LogOut className="h-4 w-4 mr-2" /> {inDemo ? "Exit demo" : "Sign out"}
              </Button>

            </aside>
          </div>
        )}

        <main className="min-w-0 flex-1 px-4 pb-28 pt-16 sm:px-6 md:px-7 md:py-8 xl:px-10 xl:py-10 2xl:px-12">
          <div className="mx-auto w-full max-w-[1600px]">
            {inDemo && <DemoBanner />}
            <AdminReturnBanner email={user?.email} />
            {offStudioPath ? null
              : sendToFirst ? <Navigate to={firstPage} replace />
              : !businessId ? <p className="py-20 text-center text-sm text-muted-foreground">Loading…</p>
              : blocked ? <NoAccess to={firstPage} label={navItems[0]?.label} />
              : <Outlet key={businessZone() ?? "device"} />}
          </div>
        </main>
      </div>
    </div>
  );
}

function NoAccess({ to, label }: { to?: string; label?: string }) {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <h1 className="text-xl font-semibold tracking-tight">You don't have access to this page</h1>
      <p className="mt-2 text-sm text-muted-foreground">Ask the business owner if you need it.</p>
      {to && <Button asChild variant="outline" className="mt-6 rounded-xl"><Link to={to}>Go to {label}</Link></Button>}
    </div>
  );
}

function AdminReturnBanner({ email }: { email?: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => { setShow(hasAdminReturn()); }, []);
  if (!show) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm">
      <span className="flex items-center gap-2"><Shield className="h-4 w-4 text-primary" /> You're viewing <b>{email}</b> as admin.</span>
      <Button size="sm" onClick={async () => {
        const ok = await returnToAdmin();
        window.location.href = ok ? "/admin/accounts" : "/login";
      }}>Back to admin</Button>
    </div>
  );
}

function DemoBanner() {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm" data-testid="demo-banner">
      <span className="flex items-center gap-2">
        <Shield className="h-4 w-4 text-primary" />
        <span><b>Live demo</b> — sample business and fictional clients. Nothing here is saved to a real account or sent to anyone.</span>
      </span>
      <span className="flex items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => { resetDemoDb(); window.location.reload(); }}>Reset sample data</Button>
        <Button size="sm" asChild><Link to="/signup" reloadDocument>Get started</Link></Button>
      </span>
    </div>
  );
}
