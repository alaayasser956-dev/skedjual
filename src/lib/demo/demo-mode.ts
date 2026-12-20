/**
 * Live-demo switches. The demo runs the real dashboard screens against an in-browser sample
 * database (see mock-supabase.ts), so nothing here ever touches a real account or sends a message.
 */
export const DEMO_USER_ID = "00000000-0000-4000-8000-00000000d3a0";
export const DEMO_EMAIL = "demo@skedjual.com";
/** Fixed public booking-page slug of the sample business (never derived from edits made in the demo). */
export const DEMO_SLUG = "skedjual-live-demo";

const FLAG = "skedjual-demo-active";

const hasWindow = () => typeof window !== "undefined";

export function enterDemoMode() {
  if (hasWindow()) window.sessionStorage.setItem(FLAG, "1");
}

export function exitDemoMode() {
  if (hasWindow()) window.sessionStorage.removeItem(FLAG);
}

/** True only inside the dashboard of a tab that entered the demo from the landing page. */
export function isDemoDashboard() {
  if (!hasWindow()) return false;
  return window.sessionStorage.getItem(FLAG) === "1" && window.location.pathname.startsWith("/dashboard");
}

/** True on the sample business's public booking page (fabricated, public data only). */
export function isDemoBookingPage() {
  if (!hasWindow()) return false;
  const parts = window.location.pathname.split("/");
  return parts[1] === "book" && decodeURIComponent(parts[2] ?? "") === DEMO_SLUG;
}

/**
 * Wrap a server function so the demo never calls the real backend (which would try to send email).
 * Outside the demo the original function runs unchanged.
 */
export function demoAware<F extends (...args: never[]) => unknown>(
  fn: F,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fake: (...args: any[]) => unknown,
  active: () => boolean = isDemoDashboard,
): F {
  return ((...args: Parameters<F>) => (active() ? Promise.resolve(fake(...args)) : fn(...args))) as unknown as F;
}
