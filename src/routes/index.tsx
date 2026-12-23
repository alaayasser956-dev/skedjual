import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { motion, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ArrowDown, ArrowRight, BellRing, CalendarDays, Check, ChevronDown, LayoutDashboard, MapPin, Palette, Play, SlidersHorizontal, UserRoundCheck, Users } from "lucide-react";
import { SiteFooter } from "@/components/SiteFooter";
import { Button } from "@/components/ui/button";
import { LandingHeader } from "@/components/LandingHeader";
import { LANDING_COPY as copy } from "@/lib/landing-copy";
import { sharePreview } from "@/lib/share-preview";
import sky from "@/assets/skedjual-open-sky.webp.asset.json";
import grass from "@/assets/skedjual-grass.webp.asset.json";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: copy.meta.title },
      { name: "description", content: copy.meta.description },
      { property: "og:title", content: copy.meta.title },
      { property: "og:description", content: copy.meta.description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://skedjual.com/" },
      { name: "twitter:title", content: copy.meta.title },
      { name: "twitter:description", content: copy.meta.description },
      ...sharePreview,
    ],
    links: [
      { rel: "canonical", href: "https://skedjual.com/" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700;800&display=swap" },
    ],
  }),
  component: LandingPage,
});

const image = (name: string) => `/images/landing/${name}.webp`;
const FEATURE_ICONS = { bookings: CalendarDays, clients: Users, team: UserRoundCheck, locations: MapPin };
const DETAIL_ICONS = [BellRing, SlidersHorizontal, Palette];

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
      // A tall phone screenshot travels further, until its bottom edge is inside the scene.
      const overflow = figure.offsetTop + figure.offsetHeight + 24 - hero.offsetHeight;
      dashboardTravel.set(Math.min(Math.max(figure.offsetHeight * 0.7, overflow), clearance));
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

  return (
    <div className="skedjual-landing">
      <main>
        <div ref={revealRef} className={`landing-reveal${reducedMotion ? " is-reduced-motion" : ""}`}>
          <section className="landing-hero" aria-labelledby="landing-title">
            <img src={sky.url} className="landing-scenery" alt="" fetchPriority="high" />
            <LandingHeader homeSections />
            <motion.div className="landing-hero-copy" style={reducedMotion ? undefined : { y: copyY }}>
              <h1 id="landing-title">{copy.hero.title[0]}<br />{copy.hero.title[1]}</h1>
              <p className="landing-hero-description">{copy.hero.text}</p>
              <div className="landing-hero-actions">
                <Button asChild size="lg" className="landing-primary-cta"><Link to="/signup">{copy.cta} <ArrowRight /></Link></Button>
                <Button asChild variant="outline" size="lg" className="landing-demo-cta"><Link to="/demo">{copy.demo} <LayoutDashboard /></Link></Button>
                <Button variant="ghost" className="landing-tour-link" onClick={takeCloserLook}>{copy.hero.tour} <ArrowDown /></Button>
              </div>
            </motion.div>
            <motion.figure ref={dashboardRef} id="dashboard" className="landing-dashboard-figure" style={reducedMotion ? undefined : { y: dashboardY, scale: dashboardScale }}>
              <div className="landing-browser-bar"><span className="landing-browser-dots"><i /><i /><i /></span><span><LayoutDashboard /> skedjual.com/dashboard</span><span className="landing-browser-note">{copy.hero.caption}</span></div>
              <picture>
                <source media="(max-width: 767px)" srcSet={image("today-phone")} width="624" height="1350" />
                <img src={image("today")} alt={copy.hero.alt} width="1920" height="1248" fetchPriority="high" />
              </picture>
            </motion.figure>
            <motion.img src={grass.url} className="landing-grass" alt="" aria-hidden="true" fetchPriority="high" style={reducedMotion ? undefined : { y: grassY }} />
          </section>
        </div>

        <section className="landing-dashboard-section" aria-labelledby="dashboard-heading">
          <div className="landing-dashboard-caption">
            <h2 id="dashboard-heading">{copy.today.title}</h2>
            <div>
              <p>{copy.today.text}</p>
              <Button asChild variant="link" className="landing-inline-link"><Link to="/demo">{copy.today.link} <ArrowRight /></Link></Button>
            </div>
          </div>
        </section>

        <section className="landing-story" aria-labelledby="story-heading">
          <SectionHeading id="story-heading" kicker={copy.story.kicker} title={copy.story.title} text={copy.story.text} />
          <ol className="landing-story-steps">
            {copy.story.steps.map(step => (
              <li key={step.title}>
                <PhoneFrame name={step.image} alt={step.alt} />
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <FeatureTabs />

        <section className="landing-audience" aria-labelledby="audience-heading">
          <SectionHeading id="audience-heading" kicker={copy.audience.kicker} title={copy.audience.title} />
          <div className="landing-audience-list">
            {copy.audience.items.map(item => (
              <article key={item.title}>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
                <ul>{item.examples.map(example => <li key={example}>{example}</li>)}</ul>
              </article>
            ))}
          </div>
        </section>

        <LaunchFilm />

        <section className="landing-details" aria-label="More Skedjual features">
          {copy.details.map((item, index) => {
            const Icon = DETAIL_ICONS[index] ?? BellRing;
            return <article key={item.title}><Icon /><h3>{item.title}</h3><p>{item.text}</p></article>;
          })}
        </section>

        <section id="how-it-works" className="landing-how" aria-labelledby="how-heading">
          <SectionHeading id="how-heading" kicker={copy.how.kicker} title={copy.how.title} />
          <div className="landing-steps">
            {copy.how.steps.map((step, index) => <article key={step.title}><span className="landing-step-number">0{index + 1}</span><h3>{step.title}</h3><p>{step.text}</p></article>)}
          </div>
        </section>

        <section className="landing-faq" aria-labelledby="faq-heading">
          <h2 id="faq-heading">{copy.faq.title}</h2>
          <div>{copy.faq.items.map(item => <details key={item.q}><summary>{item.q}<ChevronDown /></summary><p>{item.a}</p></details>)}</div>
        </section>

        <section className="landing-closing">
          <h2>{copy.closing.title[0]}<br /><em>{copy.closing.title[1]}</em></h2>
          <p>{copy.closing.text}</p>
          <Button asChild size="lg" className="landing-primary-cta"><Link to="/signup">{copy.cta} <ArrowRight /></Link></Button>
          <Link to="/contact" className="landing-closing-contact">{copy.closing.question}</Link>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

function SectionHeading({ id, kicker, title, text }: { id: string; kicker: string; title: readonly [string, string]; text?: string }) {
  return (
    <div className="landing-section-heading">
      <p className="landing-kicker">{kicker}</p>
      <h2 id={id}>{title[0]}<br /><em>{title[1]}</em></h2>
      {text && <p>{text}</p>}
    </div>
  );
}

function PhoneFrame({ name, alt }: { name: string; alt: string }) {
  return <div className="landing-phone"><img src={image(name)} alt={alt} width="624" height="1350" loading="lazy" /></div>;
}

function FeatureTabs() {
  const { items, ...text } = copy.features;
  const [active, setActive] = useState(0);
  const feature = items[active] ?? items[0];
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const last = items.length - 1;
    const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
    document.getElementById(`feature-tab-${next}`)?.focus();
  };
  return (
    <section id="features" className="landing-features" aria-labelledby="features-heading">
      <SectionHeading id="features-heading" kicker={text.kicker} title={text.title} text={text.text} />
      <div className="landing-feature-tabs" role="tablist" aria-label={text.label}>
        {items.map((item, index) => {
          const Icon = FEATURE_ICONS[item.id];
          return (
            <Button key={item.id} variant="ghost" role="tab" id={`feature-tab-${index}`} aria-selected={active === index} aria-controls="feature-panel" tabIndex={active === index ? 0 : -1} onClick={() => setActive(index)} onKeyDown={event => onKeyDown(event, index)} className={active === index ? "landing-feature-tab is-active" : "landing-feature-tab"}>
              <Icon />{item.label}
            </Button>
          );
        })}
      </div>
      <div id="feature-panel" role="tabpanel" aria-labelledby={`feature-tab-${active}`}>
        <div className="landing-feature-panel">
          <h3>{feature.title}</h3>
          <div>
            <p>{feature.text}</p>
            <ul>{feature.points.map(point => <li key={point}><Check />{point}</li>)}</ul>
          </div>
        </div>
        {/* All screens stay mounted so switching tabs never waits for a download or changes the page height. */}
        <div className="landing-feature-screens">
          {items.map((item, index) => (
            <picture key={item.id} className={active === index ? "is-active" : undefined} aria-hidden={active !== index}>
              <source media="(max-width: 767px)" srcSet={image(`${item.id}-phone`)} width="624" height="1350" />
              <img src={image(item.id)} alt={`The ${item.label === "Your team" ? "People" : item.label} screen in Skedjual, with sample data`} width="1920" height="1248" loading="lazy" />
            </picture>
          ))}
        </div>
      </div>
    </section>
  );
}

function LaunchFilm() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const play = () => {
    setStarted(true);
    void videoRef.current?.play().catch(() => undefined);
    videoRef.current?.focus();
  };
  return (
    <section className="landing-film" aria-labelledby="film-heading">
      <h2 id="film-heading">{copy.film.title}</h2>
      <div className="landing-film-frame">
        <video ref={videoRef} src="/images/landing/launch-film.mp4" poster={image("launch-film")} preload="none" playsInline controls={started} aria-label={copy.film.label} width="1280" height="720" />
        {!started && <button type="button" className="landing-film-play" onClick={play}><span><Play /></span>{copy.film.play}</button>}
      </div>
    </section>
  );
}
