import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";

export function LandingHeader({ homeSections = false }: { homeSections?: boolean }) {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  return (
    <header className="landing-header">
      <Link to="/" className="landing-wordmark" aria-label="Skedjual home">SKEDJUAL</Link>
      <nav className="landing-desktop-nav" aria-label="Main navigation">
        {homeSections ? <Button variant="link" className="landing-section-link" onClick={() => document.getElementById("features")?.scrollIntoView({ behavior: "smooth" })}>The platform</Button> : <Link to="/">Home</Link>}
        {homeSections && <Button variant="link" className="landing-section-link" onClick={() => document.getElementById("how-it-works")?.scrollIntoView({ behavior: "smooth" })}>How it works</Button>}
        <Link to="/contact">Contact</Link>
      </nav>
      <div className="landing-header-actions">
        <Button asChild variant="ghost" className="landing-login"><Link to={user ? "/dashboard" : "/login"}>{user ? "Dashboard" : "Log in"}</Link></Button>
        <Button asChild className="landing-nav-cta"><Link to="/signup">Request access <ArrowRight /></Link></Button>
        <Button variant="ghost" size="icon" className="landing-menu-button" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="landing-mobile-nav" onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</Button>
      </div>
      {open && <nav id="landing-mobile-nav" className="landing-mobile-nav" aria-label="Mobile navigation">
        {homeSections ? <Button variant="link" className="landing-section-link" onClick={() => { setOpen(false); document.getElementById("features")?.scrollIntoView({ behavior: "smooth" }); }}>The platform</Button> : <Link to="/">Home</Link>}
        {homeSections && <Button variant="link" className="landing-section-link" onClick={() => { setOpen(false); document.getElementById("how-it-works")?.scrollIntoView({ behavior: "smooth" }); }}>How it works</Button>}
        <Link to="/contact">Contact</Link>
        <Link to={user ? "/dashboard" : "/login"}>{user ? "Dashboard" : "Log in"}</Link>
      </nav>}
    </header>
  );
}

