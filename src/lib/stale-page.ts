/**
 * After an update goes live, a page opened just before it can ask for files
 * that no longer exist. Loading the page again fixes that, but the update takes
 * a minute or two to reach everywhere, so we try a few times with growing waits.
 */
const KEY = "skedjual-stale-reload";
export const RELOAD_WAITS_MS = [1_000, 3_000, 6_000, 12_000, 20_000, 30_000];
/** Tries older than this belong to an earlier update. */
const FORGET_AFTER_MS = 5 * 60_000;

/** True when a page's code couldn't be loaded, in the words of Chrome, Firefox or Safari. */
export function isMissingFileError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";
  return /dynamically imported module|importing a module script failed|unable to preload css/i.test(message);
}

/** How long to wait before the next reload, or null when it has been tried enough. */
export function nextReload(saved: string | null, now: number): { wait: number; save: string } | null {
  const [first, tries] = (saved ?? "").split(":").map(Number);
  const fresh = first > 0 && tries > 0 && now - first < FORGET_AFTER_MS;
  const count = fresh ? tries : 0;
  const wait = RELOAD_WAITS_MS[count];
  return wait === undefined ? null : { wait, save: `${fresh ? first : now}:${count + 1}` };
}

/** Plans the next reload and returns a way to stop it, or null when the page should show its error instead. */
export function scheduleReload(): (() => void) | null {
  try {
    if (!navigator.onLine) return null;
    const next = nextReload(sessionStorage.getItem(KEY), Date.now());
    if (!next) return null;
    const timer = setTimeout(() => {
      // Counted when it happens, so a plan that was stopped doesn't use up a try.
      sessionStorage.setItem(KEY, next.save);
      window.location.reload();
    }, next.wait);
    return () => clearTimeout(timer);
  } catch {
    return null; // Without storage we can't count, and must not reload forever.
  }
}
