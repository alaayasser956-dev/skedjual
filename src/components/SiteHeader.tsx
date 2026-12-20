import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Menu, X } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";


export function SiteHeader() {
  const navigate = useNavigate();
  const [authed, setAuthed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setAuthed(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setAuthed(!!session);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const links = [
    { to: "/" as const, label: "Home" },
    { to: "/contact" as const, label: "Contact" },
  ];

  return (
    <header className="fixed top-0 left-0 right-0 z-50">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-4">
        <div className="glass-strong rounded-2xl flex items-center justify-between px-4 sm:px-6 py-3">
          <Link to="/" className="flex items-center group">
            <span className="text-lg sm:text-xl leading-none tracking-[0.08em] font-black uppercase" style={{ fontFamily: '"Big Shoulders Display", "Anton", "Arial Narrow", sans-serif' }}>
              SKEDJUAL
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {links.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={(e) => {
                  e.preventDefault();
                  navigate({ to: l.to });
                }}
                className="px-3 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                activeProps={{ className: "px-3 py-2 rounded-lg text-sm text-foreground cursor-pointer" }}
                activeOptions={{ exact: true }}
              >
                {l.label}
              </Link>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-2">
            <ThemeToggle />
            {authed ? (
              <Button onClick={() => navigate({ to: "/dashboard" })} className="rounded-xl">
                Dashboard
              </Button>
            ) : (
              <>
                <Button variant="ghost" onClick={() => navigate({ to: "/login" })} className="rounded-xl">
                  Login
                </Button>
                <Button onClick={() => navigate({ to: "/signup" })} className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90 shadow-glow">
                  Request access
                </Button>

              </>
            )}
          </div>

          <button
            className="md:hidden h-9 w-9 rounded-lg flex items-center justify-center hover:bg-secondary"
            onClick={() => setOpen((v) => !v)}
            aria-label="Toggle menu"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {open && (
          <div className="md:hidden mt-2 glass-strong rounded-2xl p-3 space-y-1">
            {links.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={() => setOpen(false)}
                className="block px-3 py-2 rounded-lg text-sm hover:bg-secondary"
              >
                {l.label}
              </Link>
            ))}
            <div className="pt-2 border-t border-border flex gap-2">
              {authed ? (
                <Button className="flex-1 rounded-xl" onClick={() => { setOpen(false); navigate({ to: "/dashboard" }); }}>
                  Dashboard
                </Button>
              ) : (
                <>
                  <Button variant="outline" className="flex-1 rounded-xl" onClick={() => { setOpen(false); navigate({ to: "/login" }); }}>
                    Login
                  </Button>
                  <Button className="flex-1 rounded-xl bg-gradient-primary text-primary-foreground" onClick={() => { setOpen(false); navigate({ to: "/signup" }); }}>
                    Request access
                  </Button>

                </>
              )}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
