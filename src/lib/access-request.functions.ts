import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const schema = z.object({
  businessName: z.string().trim().min(1).max(200),
  fullName: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320),
  password: z.string().min(6).max(128),
});

export const requestAccess = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => schema.parse(input))
  .handler(async ({ data }) => {
    const { createClient } = await import("@supabase/supabase-js");
    const { getRequest } = await import("@tanstack/react-start/server");
    // Use normal public signup, not privileged account creation: existing
    // verification, approval and auth-provider signup rate limits still apply.
    const client = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const origin = new URL(getRequest().url).origin;
    const { data: result, error } = await client.auth.signUp({
      email: data.email,
      password: data.password,
      options: {
        emailRedirectTo: `${origin}/login`,
        data: { business_name: data.businessName, full_name: data.fullName },
      },
    });
    if (error) return { success: false as const, error: error.message };

    // Existing-account obfuscation may return a synthetic user with no
    // identities. Never send another owner notification for that response.
    const user = result.user;
    if (!user || user.identities?.length === 0) return { success: true as const, notified: true };
    const { notifyAccessRequest } = await import("./access-request-notification.server");
    const notification = await notifyAccessRequest({
      id: user.id,
      businessName: data.businessName,
      fullName: data.fullName,
      email: user.email ?? data.email,
    });
    return { success: true as const, notified: notification.notified };
  });