import { useRef, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion, type Variants } from "framer-motion";
import type { BookingTemplate } from "@/lib/booking-templates";

export type BookingStep = "location" | "category" | "service" | "staff" | "slot" | "details" | "done";

const ORDER: BookingStep[] = ["location", "category", "service", "staff", "slot", "details", "done"];

function variantsFor(template: BookingTemplate, reduced: boolean): Variants {
  if (reduced) {
    return {
      enter: { opacity: 0 },
      center: { opacity: 1, transition: { duration: 0.15 } },
      exit: { opacity: 0, transition: { duration: 0.1 } },
    };
  }
  if (template === "glass") {
    return {
      enter: (dir: number) => ({ opacity: 0, x: dir * 56, scale: 0.97, filter: "blur(8px)" }),
      center: {
        opacity: 1, x: 0, scale: 1, filter: "blur(0px)",
        transition: { type: "spring", stiffness: 260, damping: 26 },
      },
      exit: (dir: number) => ({
        opacity: 0, x: dir * -40, scale: 0.98, filter: "blur(6px)",
        transition: { duration: 0.16, ease: "easeIn" },
      }),
    };
  }
  if (template === "aurora") {
    return {
      enter: (dir: number) => ({ opacity: 0, y: 26, x: dir * 18, scale: 0.97 }),
      center: {
        opacity: 1, y: 0, x: 0, scale: 1,
        transition: { type: "spring", stiffness: 200, damping: 18 },
      },
      exit: { opacity: 0, y: -12, scale: 0.98, transition: { duration: 0.15, ease: "easeIn" } },
    };
  }
  return {
    enter: { opacity: 0, y: 10 },
    center: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } },
    exit: { opacity: 0, transition: { duration: 0.12 } },
  };
}

/** Animated container that transitions between booking steps (direction-aware). */
export function BookingStage({ template, step, children }: { template: BookingTemplate; step: BookingStep; children: ReactNode }) {
  const reduced = useReducedMotion() ?? false;
  const prev = useRef<BookingStep>(step);
  const dir = useRef(1);
  if (prev.current !== step) {
    dir.current = ORDER.indexOf(step) >= ORDER.indexOf(prev.current) ? 1 : -1;
    prev.current = step;
  }

  if (template === "classic") return <div className="tpl-stage">{children}</div>;

  return (
    <AnimatePresence mode="wait" initial={false} custom={dir.current}>
      <motion.div
        key={step}
        custom={dir.current}
        variants={variantsFor(template, reduced)}
        initial="enter"
        animate="center"
        exit="exit"
        className="tpl-stage"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/** Slim animated progress bar shown by the richer templates. */
export function BookingProgress({
  step, hasLocations, hasCategories, hasStaff, hasSchedule,
}: { step: BookingStep; hasLocations: boolean; hasCategories: boolean; hasStaff: boolean; hasSchedule: boolean }) {
  const reduced = useReducedMotion() ?? false;
  const flow: BookingStep[] = [
    ...(hasLocations ? (["location"] as BookingStep[]) : []),
    ...(hasCategories ? (["category"] as BookingStep[]) : []),
    "service",
    ...(hasStaff ? (["staff"] as BookingStep[]) : []),
    ...(hasSchedule ? (["slot"] as BookingStep[]) : []),
    "details",
  ];
  const idx = step === "done" ? flow.length : Math.max(flow.indexOf(step), 0) + 1;
  const pct = Math.min(100, (idx / flow.length) * 100);
  return (
    <div className="tpl-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Booking progress">
      <motion.div
        className="tpl-progress-fill"
        initial={false}
        animate={{ width: `${pct}%` }}
        transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 140, damping: 20 }}
      />
    </div>
  );
}
