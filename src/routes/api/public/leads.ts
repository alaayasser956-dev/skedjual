import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import type { Json, TablesInsert } from "@/integrations/supabase/types";
import { MAX_ANSWER_LENGTH, cleanRecipientEmails, parseLeadQuestions, validateLeadAnswers } from "@/lib/lead-form";

const Schema = z.object({
  requestId: z.string().uuid().optional(),
  businessId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320),
  phone: z.string().trim().max(40).optional().default(""),
  preferredAt: z.string().datetime({ offset: true }).optional(),
  meetingServiceId: z.string().uuid().optional(),
  meetingStaffId: z.string().max(100).nullable().optional(),
  meetingOffset: z.number().int().min(-840).max(840).optional(),
  preferredLabel: z.string().trim().max(80).optional().default(""),
  answers: z.record(z.string().max(64), z.string().max(MAX_ANSWER_LENGTH)).default({}),
});

/** Public lead form submit: stores the lead, then emails the business's chosen recipients (read from the database, never from the request). */
export const Route = createFileRoute("/api/public/leads")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: unknown;
        try { body = await request.json(); } catch { return Response.json({ error: "Invalid request." }, { status: 400 }); }
        const parsed = Schema.safeParse(body);
        if (!parsed.success) return Response.json({ error: "Please check your details and try again." }, { status: 400 });
        const input = parsed.data;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: prof } = await supabaseAdmin
          .from("profiles")
          .select("id, business_name, lead_form_enabled, approval_status, is_active")
          .eq("id", input.businessId)
          .maybeSingle();
        if (!prof || !prof.lead_form_enabled || prof.approval_status !== "approved" || !prof.is_active) {
          return Response.json({ error: "This form is not available." }, { status: 404 });
        }
        const { data: form } = await supabaseAdmin
          .from("lead_forms")
          .select("questions, notify_emails, ask_phone, ask_meeting_time")
          .eq("owner_id", prof.id)
          .maybeSingle();

        const questions = parseLeadQuestions(form?.questions ?? []);
        const checked = validateLeadAnswers(questions, input.answers);
        if (!checked.ok) return Response.json({ error: checked.error }, { status: 400 });

        const askPhone = form?.ask_phone ?? true;
        const askMeeting = form?.ask_meeting_time ?? false;
        if (askPhone && !input.phone) return Response.json({ error: "Please add your phone number." }, { status: 400 });

        let preferredAt: string | null = null;
        if (askMeeting && input.preferredAt) {
          const t = new Date(input.preferredAt).getTime();
          if (!Number.isFinite(t) || t < Date.now() - 60 * 60 * 1000 || t > Date.now() + 366 * 24 * 60 * 60 * 1000) {
            return Response.json({ error: "Please pick a meeting time in the future." }, { status: 400 });
          }
          if (!input.meetingServiceId || input.meetingOffset === undefined) {
            return Response.json({ error: "Please choose an available meeting time." }, { status: 400 });
          }
          preferredAt = new Date(t).toISOString();
        }

        const requestId = input.requestId ?? crypto.randomUUID();
        let reservedBookingId: string | null = null;
        let lead: { id: string } | null = null;
        if (preferredAt && input.meetingServiceId && input.meetingOffset !== undefined) {
          const { data, error } = await supabaseAdmin.rpc("reserve_lead_meeting", {
            p_request_id: requestId, p_business_id: prof.id, p_service_id: input.meetingServiceId,
            p_staff_id: input.meetingStaffId ?? "", p_starts_at: preferredAt,
            p_offset: input.meetingOffset, p_name: input.name, p_email: input.email,
            p_phone: askPhone ? input.phone : "", p_answers: checked.answers as unknown as NonNullable<Json>,
          });
          // The database treats an empty provider id as no provider (see RPC).
          if (error || !data?.[0]) {
            const message = error?.message ?? "";
            const safeErrors = ["This time just filled up. Please pick another time", "Closed on this date", "Pick an available meeting time", "Pick an available future meeting time", "This provider is not available", "Choose a provider", "Choose a service with available meeting times"];
            return Response.json({ error: safeErrors.find((e) => message.includes(e)) ?? "Couldn't reserve this meeting. Please choose another available time." }, { status: 400 });
          }
          lead = { id: data[0].lead_id };
          reservedBookingId = data[0].booking_id;
        } else {
          const row: TablesInsert<"lead_submissions"> = {
            id: requestId,
            owner_id: prof.id,
            name: input.name,
            email: input.email.toLowerCase(),
            phone: askPhone ? input.phone || null : null,
            answers: checked.answers as unknown as NonNullable<Json>,
            preferred_at: preferredAt,
          };
          const { data: saved, error } = await supabaseAdmin
            .from("lead_submissions")
            .insert(row)
            .select("id")
            .single();
          if (error || !saved) {
            if (error?.code === "23505") {
              const { data: existing } = await supabaseAdmin.from("lead_submissions").select("id")
                .eq("id", requestId).eq("owner_id", prof.id).eq("email", input.email.toLowerCase()).maybeSingle();
              if (existing) return Response.json({ success: true });
            }
            console.error("lead insert failed", error?.code);
            return Response.json({ error: "We couldn't send your request. Please try again." }, { status: 500 });
          }

          lead = saved;
        }
        if (!lead) return Response.json({ error: "Couldn't save your request." }, { status: 500 });
        if (reservedBookingId) {
          try {
            const { deliverBookingConfirmation } = await import("@/lib/email/booking-confirmation.server");
            await deliverBookingConfirmation(supabaseAdmin, reservedBookingId, false);
          } catch { console.error("lead booking notification failed"); }
        }

        const { emails } = cleanRecipientEmails(form?.notify_emails ?? []);
        if (emails.length > 0) {
          const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
          const templateData = {
            businessName: prof.business_name ?? "",
            name: input.name,
            email: input.email,
            phone: askPhone ? input.phone : "",
            preferredTime: preferredAt ? input.preferredLabel || preferredAt : "",
            answers: checked.answers,
          };
          await Promise.all(
            emails.map(async (to, i) => {
              try {
                await sendTemplateEmail("lead-submission", to, {
                  templateData,
                  idempotencyKey: `lead-${requestId}-${i}`,
                  replyTo: input.email,
                });
              } catch (err) {
                console.error("lead email failed", err instanceof Error ? err.message : "unknown");
              }
            }),
          );
        }

        return Response.json({ success: true });
      },
    },
  },
});
