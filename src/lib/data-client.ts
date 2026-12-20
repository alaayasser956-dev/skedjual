import { supabase as realClient } from "@/integrations/supabase/client";
import { demoClient } from "@/lib/demo/mock-supabase";
import { isDemoBookingPage, isDemoDashboard } from "@/lib/demo/demo-mode";

type Client = typeof realClient;

function route(pick: () => boolean): Client {
  return new Proxy({} as Client, {
    get(_, prop) {
      const target = (pick() ? demoClient : realClient) as unknown as Record<PropertyKey, unknown>;
      const value = target[prop];
      return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(target) : value;
    },
  });
}

/** Dashboard data client: the real backend, except inside the no-login live demo (sample data in this browser only). */
export const supabase = route(isDemoDashboard);

/** Public booking page client: real backend, except on the sample business's own booking page. */
export const publicSupabase = route(isDemoBookingPage);
