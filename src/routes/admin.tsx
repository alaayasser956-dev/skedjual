import { createFileRoute, Link, Outlet, redirect, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, BarChart3, Building2, Calendar, History, LogOut, Menu, Settings, Shield, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";

export const Route = createFileRoute("/admin")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
    const { data: role } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", data.session.user.id)
      .eq("role", "admin")
      .maybeSingle();
    if (!role) throw redirect({ to: "/dashboard" });
  },
  component: AdminLayout,
});

const navItems = [
  { to: "/admin" as const, label: "Overview", icon: BarChart3, exact: true },
  { to: "/admin/accounts" as const, label: "Businesses", icon: Building2, exact: false },
  { to: "/admin/bookings" as const, label: "All bookings", icon: Calendar, exact: false },
  { to: "/admin/activity" as const, label: "Activity", icon: History, exact: false },
  { to: "/admin/settings" as const, label: "Settings", icon: Settings, exact: false },
];

function AdminLayout() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSignOut = async () => {
    await signOut();
    navigate({ to: "/" });
  };

  useEffect(() => { setMobileOpen(false); }, [location.pathname]);

  const currentLabel = navItems.find((i) => (i.exact ? location.pathname === i.to : location.pathname.startsWith(i.to)))?.label ?? "Admin";

  const Nav = ({ onNav }: { onNav?: () => void }) => (
    <nav className="space-y-1">
      {navItems.map((item) => {
        const active = item.exact ? location.pathname === item.to : location.pathname.startsWith(item.to);
        return (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNav}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
              active ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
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
        <aside className="hidden md:flex flex-col w-64 min-h-screen border-r border-border p-4 sticky top-0">
          <Link to="/" className="flex items-center gap-2 px-2 py-2">
            <div className="h-8 w-8 rounded-lg bg-gradient-primary flex items-center justify-center shadow-glow">
              <Shield className="h-4 w-4 text-primary-foreground" strokeWidth={2.5} />
            </div>
            <span className="font-semibold tracking-tight">Skedjual Admin</span>
          </Link>

          <div className="mt-4 mb-2 glass rounded-xl p-3">
            <p className="text-xs text-muted-foreground">Signed in as</p>
            <p className="text-sm font-medium truncate">{user?.email}</p>
          </div>

          <div className="mt-2 flex-1">
            <Nav />
          </div>

          <Link to="/dashboard" className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-secondary/60">
            <ArrowLeft className="h-4 w-4" /> Back to dashboard
          </Link>

          <div className="border-t border-border pt-3 mt-2 flex items-center justify-between gap-2">
            <Button variant="ghost" size="sm" className="justify-start flex-1" onClick={handleSignOut}>
              <LogOut className="h-4 w-4 mr-2" /> Sign out
            </Button>
            <ThemeToggle />
          </div>
        </aside>

        <div className="md:hidden fixed top-0 left-0 right-0 z-40 glass-strong border-b border-border">
          <div className="flex items-center justify-between px-3 py-2.5 gap-2">
            <button onClick={() => setMobileOpen(true)} className="p-2 -ml-1 rounded-lg hover:bg-secondary/60">
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0 flex-1 justify-center">
              <Shield className="h-4 w-4 text-primary" />
              <span className="font-semibold text-sm truncate">{currentLabel}</span>
            </div>
            <ThemeToggle />
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden fixed inset-0 z-50">
            <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
            <aside className="absolute left-0 top-0 bottom-0 w-72 max-w-[85vw] bg-background border-r border-border p-4 flex flex-col shadow-2xl">
              <div className="flex items-center justify-between mb-4">
                <span className="font-semibold">Skedjual Admin</span>
                <button onClick={() => setMobileOpen(false)} className="p-2 rounded-lg hover:bg-secondary/60">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto"><Nav onNav={() => setMobileOpen(false)} /></div>
              <Link to="/dashboard" onClick={() => setMobileOpen(false)} className="mt-2 flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:bg-secondary/60">
                <ArrowLeft className="h-4 w-4" /> Back to dashboard
              </Link>
              <Button variant="ghost" size="sm" className="justify-start mt-2" onClick={() => { setMobileOpen(false); handleSignOut(); }}>
                <LogOut className="h-4 w-4 mr-2" /> Sign out
              </Button>
            </aside>
          </div>
        )}

        <main className="flex-1 p-4 md:p-8 pt-16 md:pt-8 max-w-7xl mx-auto w-full">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
