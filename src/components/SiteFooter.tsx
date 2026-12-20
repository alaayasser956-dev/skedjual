import { Link } from "@tanstack/react-router";

export function SiteFooter() {
  return (
    <footer className="border-t border-border mt-32">
      <div className="mx-auto max-w-7xl px-6 py-12 flex flex-col md:flex-row items-center justify-between gap-6">
        <Link to="/" className="flex items-center">
          <span
            className="text-xl tracking-[0.08em] font-black uppercase leading-none"
            style={{ fontFamily: '"Big Shoulders Display", "Anton", "Arial Narrow", sans-serif' }}
          >
            SKEDJUAL
          </span>
        </Link>
        <nav aria-label="Footer navigation" className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm text-muted-foreground">
          <Link to="/contact" className="hover:text-foreground">Contact</Link>
          <Link to="/privacy" className="hover:text-foreground">Privacy Policy</Link>
          <Link to="/terms" className="hover:text-foreground">Terms of Service</Link>
          <Link to="/login" className="hover:text-foreground">Login</Link>
        </nav>
        <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} Skedjual. All rights reserved.</p>
      </div>
    </footer>
  );
}
