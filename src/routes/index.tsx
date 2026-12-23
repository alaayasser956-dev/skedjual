import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { motion, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ArrowDown, ArrowRight, CalendarDays, Check, ChevronDown, LayoutDashboard, MapPin, Users, BellRing, SlidersHorizontal, UserRoundCheck } from "lucide-react";
import { SiteFooter } from "@/components/SiteFooter";
import { Button } from "@/components/ui/button";
import { LandingHeader } from "@/components/LandingHeader";
import sky from "@/assets/skedjual-open-sky.webp.asset.json";
import grass from "@/assets/skedjual-grass.webp.asset.json";
import dashboard from "@/assets/skedjual-dashboard.webp.asset.json";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Skedjual — Bookings & client management, beautifully together" },
      { name: "description", content: "Your booking page, client history, service providers, locations, and automated email reminders. Bring your service business together with Skedjual." },
      { property: "og:title", content: "Skedjual — Bookings & client management" },
      { property: "og:description", content: "Less admin. More room for your business. Discover booking pages, client management, team access, and multi-location services in one platform." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:image", content: sky.url },
      { name: "twitter:image", content: sky.url },
    ],
    links: [{ rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700;800&display=swap" }],
  }),
  component: LandingPage,
});

const features = [
  { icon: CalendarDays, label: "Bookings", title: "Your next booking. Already organized.", text: "A booking page that works around your services. Customers choose a location, category, service, and provider, then book an available date or time.", points: ["Timed, date-only, or unscheduled services", "Manual bookings with an existing-client picker", "Edit, reschedule, and manage booking status"] },
  { icon: Users, label: "Clients", title: "Every visit becomes part of the picture.", text: "Keep the relationship, not another spreadsheet. New bookings connect to existing clients, so their visits and spending stay together.", points: ["Permanent client IDs and booking history", "Client import and export with CSV", "Search, edit, and organize your client list"] },
  { icon: UserRoundCheck, label: "Your team", title: "The right people. In the right place.", text: "Manage service providers once and assign them to individual services or an entire category. Invite them by email and choose what each person can see.", points: ["Provider schedules and service assignments", "A role for everyone, or custom access", "Optional booking emails for team members"] },
  { icon: MapPin, label: "Locations", title: "More locations. Still one clear view.", text: "Keep each location's services, categories, and schedules independent, without losing sight of the whole business.", points: ["Location-first customer booking", "Independent service copies at each location", "Location filters across your dashboard"] },
];


function LandingPage() {
  const reducedMotion = useReducedMotion();
  const revealRef = useRef<HTMLDivElement>(null);
  const dashboardRef = useRef<HTMLElement>(null);
  const dashboardTravel = useMotionValue(0);
  useEffect(() => {
    const scene = revealRef.current;
    const figure = dashboardRef.current;
    const header = scene?.querySelector<HTMLElement>(".landing-header");
    const hero = scene?.querySelector<HTMLElement>(".landing-hero");
    if (!figure || !header || !hero || reducedMotion) return;

    const measure = () => {
      // Keep the entire screenshot below navigation at every reveal position.
      const clearance = Math.max(0, figure.offsetTop - header.offsetHeight - 16);
      dashboardTravel.set(Math.min(figure.offsetHeight * 0.7, clearance));
    };
    measure();
    const observer = new ResizeObserver(measure);
    [figure, header, hero].forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [dashboardTravel, reducedMotion]);
  useEffect(() => {
    // Old section hashes and the browser's persisted position must not open
    // the public homepage halfway through its sticky reveal.
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    const reset = () => window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    reset();
    let secondFrame = 0;
    const firstFrame = requestAnimationFrame(() => { secondFrame = requestAnimationFrame(reset); });
    window.addEventListener("pageshow", reset);
    return () => {
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
      window.removeEventListener("pageshow", reset);
      window.history.scrollRestoration = previousRestoration;
    };
  }, []);
  const takeCloserLook = () => {
    const scene = revealRef.current;
    if (!scene) return;
    if (reducedMotion) {
      document.getElementById("dashboard")?.scrollIntoView({ behavior: "auto", block: "center" });
      return;
    }
    const hero = scene.querySelector<HTMLElement>(".landing-hero");
    if (!hero) return;
    // Scroll the scene's stable track, never its transformed/sticky figure.
    const stickyTop = Number.parseFloat(getComputedStyle(hero).top) || 0;
    const top = window.scrollY + scene.getBoundingClientRect().top + (scene.offsetHeight - hero.offsetHeight) * 0.85 - stickyTop;
    window.scrollTo({ top, behavior: "smooth" });
  };
  const { scrollYProgress } = useScroll({ target: revealRef, offset: ["start start", "end end"] });
  const dashboardY = useTransform(() => -Math.min(1, Math.max(0, scrollYProgress.get() / 0.85)) * dashboardTravel.get());
  const dashboardScale = useTransform(scrollYProgress, [0, 0.85], [0.94, 1]);
  const grassY = useTransform(scrollYProgress, [0, 0.85], ["0%", "100%"]);
  const copyY = useTransform(scrollYProgress, [0, 0.6], [0, -180]);
  useMotionValueEvent(scrollYProgress, "change", progress => {
    revealRef.current?.style.setProperty("--landing-copy-opacity", String(Math.max(0, 1 - progress / 0.28)));
  });
  const [active, setActive] = useState(0);
  const feature = features[active] ?? features[0];
  if (!feature) return null;
  return (
    <div className="skedjual-landing">
      <main>
        <div ref={revealRef} className={`landing-reveal${reducedMotion ? " is-reduced-motion" : ""}`}>
        <section className="landing-hero" aria-labelledby="landing-title">
          <img src={sky.url} className="landing-scenery" alt="" fetchPriority="high" />
          <LandingHeader homeSections />
          <motion.div className="landing-hero-copy" style={reducedMotion ? undefined : { y: copyY }}>
            <h1 id="landing-title">Bookings &amp; client<br />management.</h1>
            <p className="landing-hero-description">More room for the work you love. Your bookings, clients,<br className="hidden sm:block" /> and team — beautifully together in one platform.</p>
            <div className="landing-hero-actions">
              <Button asChild size="lg" className="landing-primary-cta"><Link to="/signup">Get started <ArrowRight /></Link></Button>
              <Button asChild variant="outline" size="lg" className="landing-demo-cta"><Link to="/demo">Try live demo <LayoutDashboard /></Link></Button>
              <Button variant="ghost" className="landing-tour-link" onClick={takeCloserLook}>Take a closer look <ArrowDown /></Button>
            </div>
            <p className="landing-hero-note">Your services. Your schedule. Your way.</p>
          </motion.div>
          <motion.figure ref={dashboardRef} id="dashboard" className="landing-dashboard-figure" style={reducedMotion ? undefined : { y: dashboardY, scale: dashboardScale }}>
            <div className="landing-browser-bar"><span className="landing-browser-dots"><i /><i /><i /></span><span><LayoutDashboard /> skedjual.com/dashboard</span><span className="landing-browser-live"><span /> One clear view</span></div>
            <img src={dashboard.url} alt="Skedjual's actual Today screen showing the next client, today's appointments, upcoming bookings, and bookings waiting to be confirmed, with illustrative data" width="1440" height="1000" fetchPriority="high" />
            <figcaption>Actual Skedjual dashboard · Illustrative business data</figcaption>
          </motion.figure>
          <motion.img src={grass.url} className="landing-grass" alt="" aria-hidden="true" fetchPriority="high" style={reducedMotion ? undefined : { y: grassY }} />
        </section>
        </div>

        <section className="landing-dashboard-section" aria-labelledby="dashboard-heading">
          <div className="landing-dashboard-caption"><h2 id="dashboard-heading">Less juggling.<br className="sm:hidden" /> More perspective.</h2><div><p>Bookings, revenue, and your next appointments.<br />The details you need, without the noise.</p><Button asChild variant="link" className="landing-inline-link"><Link to="/demo">Explore the live demo <ArrowRight /></Link></Button></div></div>
          <div className="landing-capabilities" aria-label="Platform capabilities">
            {[{ icon: CalendarDays, label: "Online bookings" }, { icon: Users, label: "Client management" }, { icon: BellRing, label: "Email reminders" }, { icon: MapPin, label: "Multiple locations" }].map(item => <span key={item.label}><item.icon />{item.label}</span>)}
          </div>
        </section>

        <section id="features" className="landing-features" aria-labelledby="features-heading">
          <div className="landing-section-heading"><p className="landing-kicker">THE PLATFORM</p><h2 id="features-heading">All the moving parts.<br /><em>One calmer day.</em></h2><p>Built around the way service businesses actually work.</p></div>
          <div className="landing-feature-tabs" role="tablist" aria-label="Explore platform features">
            {features.map((item, index) => <Button key={item.label} variant="ghost" role="tab" id={`feature-tab-${index}`} aria-selected={active === index} aria-controls={`feature-panel-${index}`} tabIndex={active === index ? 0 : -1} onClick={() => setActive(index)} onKeyDown={event => { if (["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) { event.preventDefault(); const next = event.key === "Home" ? 0 : event.key === "End" ? features.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + features.length) % features.length; setActive(next); document.getElementById(`feature-tab-${next}`)?.focus(); } }} className={active === index ? "landing-feature-tab is-active" : "landing-feature-tab"}><item.icon />{item.label}</Button>)}
          </div>
          <div key={active} id={`feature-panel-${active}`} role="tabpanel" aria-labelledby={`feature-tab-${active}`} className="landing-feature-panel">
            <div className="landing-feature-heading"><feature.icon /><h3>{feature.title}</h3></div>
            <div><p>{feature.text}</p><ul>{feature.points.map(point => <li key={point}><Check />{point}</li>)}</ul><Button asChild variant="link" className="landing-inline-link"><Link to="/contact">Let's talk about your business <ArrowRight /></Link></Button></div>
          </div>
        </section>

        <section className="landing-details" aria-label="More Skedjual features">
          {[{ icon: BellRing, title: "Keep everyone in the loop.", text: "Automatic email confirmations and configurable reminders, plus booking updates for your team." }, { icon: SlidersHorizontal, title: "Flexible by nature.", text: "Service categories, optional durations, custom schedules, and booking limits — including unlimited capacity." }, { icon: LayoutDashboard, title: "Know where you stand.", text: "Booking trends, client totals, and revenue by service, together in your business overview." }].map(item => <article key={item.title}><item.icon /><h3>{item.title}</h3><p>{item.text}</p></article>)}
        </section>

        <section id="how-it-works" className="landing-how" aria-labelledby="how-heading">
          <div className="landing-section-heading"><p className="landing-kicker">FROM SETUP TO SHOWING UP</p><h2 id="how-heading">A simpler way to<br /><em>get things booked.</em></h2></div>
          <div className="landing-steps">{[{ title: "Make it yours", text: "Add your locations, service categories, and providers. Set availability that fits your business." }, { title: "Share your page", text: "Give customers your booking link. They choose what they need and book with you directly." }, { title: "Get on with your day", text: "Manage appointments, follow client history, and let confirmations and reminders handle the follow-up." }].map((step, index) => <article key={step.title}><span className="landing-step-number">0{index + 1}</span><h3>{step.title}</h3><p>{step.text}</p></article>)}</div>
        </section>

        <section className="landing-faq" aria-labelledby="faq-heading"><h2 id="faq-heading">A few good questions.</h2><div>{[{ q: "Can I keep my existing client list?", a: "Yes. Import your clients from a CSV file, including their existing client IDs. Future bookings can match an existing client by their email, phone number, or name, keeping their history together." }, { q: "Can my services have different schedules?", a: "Yes. Each service can have its own schedule, and providers can have custom availability. Services can accept a date and time, a date only, or a booking without a schedule." }, { q: "Can my team use the dashboard?", a: "Yes. Create individual team accounts in Settings and choose their access. Booking email notifications are optional, and can be limited by their location access." }, { q: "How do I get started?", a: "Request access to create your account, or contact us to discuss your business. Once your account is approved, you can set up your services and share your booking page." }].map(item => <details key={item.q}><summary>{item.q}<ChevronDown /></summary><p>{item.a}</p></details>)}</div></section>

        <section className="landing-closing"><p className="landing-kicker">A LITTLE SPACE FOR WHAT'S NEXT</p><h2>Your business.<br /><em>With room to grow.</em></h2><p>Bring your bookings and clients together with Skedjual.</p><Button asChild size="lg" className="landing-primary-cta"><Link to="/signup">Request access <ArrowRight /></Link></Button><Link to="/contact" className="landing-closing-contact">Have a question? Let's talk.</Link></section>
      </main>
      <SiteFooter />
    </div>
  );
}
