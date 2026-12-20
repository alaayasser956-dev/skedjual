import { z } from "zod";

/** Shared (browser + server) rules for the admin-enabled sales lead form. */

export type LeadQuestionType = "text" | "textarea" | "select";
export type LeadPageMode = "booking" | "lead" | "both";

export interface LeadQuestion {
  id: string;
  label: string;
  type: LeadQuestionType;
  required: boolean;
  options: string[];
}

export interface PublicLeadForm {
  page_mode: LeadPageMode;
  title: string;
  intro: string;
  submit_label: string;
  success_message: string;
  ask_phone: boolean;
  ask_meeting_time: boolean;
  questions: LeadQuestion[];
}

export const MAX_LEAD_QUESTIONS = 30;
export const MAX_LEAD_RECIPIENTS = 10;
export const MAX_ANSWER_LENGTH = 2000;

export const LEAD_QUESTION_TYPE_LABELS: Record<LeadQuestionType, string> = {
  text: "Short text",
  textarea: "Long text",
  select: "Dropdown",
};

const questionSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().trim().min(1).max(200),
  type: z.enum(["text", "textarea", "select"]),
  required: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
});

/** Reads stored questions, dropping anything malformed instead of failing the whole page. */
export function parseLeadQuestions(raw: unknown): LeadQuestion[] {
  if (!Array.isArray(raw)) return [];
  const out: LeadQuestion[] = [];
  for (const item of raw.slice(0, MAX_LEAD_QUESTIONS)) {
    const parsed = questionSchema.safeParse(item);
    if (!parsed.success) continue;
    const q = parsed.data;
    if (q.type === "select" && q.options.length === 0) continue;
    out.push({ ...q, options: q.type === "select" ? q.options : [] });
  }
  return out;
}

export function parsePageMode(raw: unknown): LeadPageMode {
  return raw === "booking" || raw === "both" ? raw : "lead";
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Cleans the owner's recipient list: trimmed, lower-case, valid, unique, at most 10. */
export function cleanRecipientEmails(list: string[]): { emails: string[]; invalid: string[] } {
  const emails: string[] = [];
  const invalid: string[] = [];
  for (const raw of list) {
    const e = raw.trim().toLowerCase();
    if (!e) continue;
    if (!EMAIL_RE.test(e) || e.length > 320) { invalid.push(raw.trim()); continue; }
    if (!emails.includes(e)) emails.push(e);
  }
  return { emails: emails.slice(0, MAX_LEAD_RECIPIENTS), invalid };
}

export interface LeadAnswer { question: string; answer: string }

/**
 * Checks a visitor's answers against the owner's questions: required questions
 * must be answered, dropdown answers must be one of the owner's options, and
 * answers to unknown questions are ignored.
 */
export function validateLeadAnswers(
  questions: LeadQuestion[],
  answers: Record<string, string>,
): { ok: true; answers: LeadAnswer[] } | { ok: false; error: string } {
  const out: LeadAnswer[] = [];
  for (const q of questions) {
    const value = (answers[q.id] ?? "").trim();
    if (!value) {
      if (q.required) return { ok: false, error: `Please answer "${q.label}".` };
      continue;
    }
    if (value.length > MAX_ANSWER_LENGTH) return { ok: false, error: `Your answer to "${q.label}" is too long.` };
    if (q.type === "select" && !q.options.includes(value)) {
      return { ok: false, error: `Please pick an option for "${q.label}".` };
    }
    out.push({ question: q.label, answer: value });
  }
  return { ok: true, answers: out };
}

export function newQuestionId(): string {
  return `q_${Math.random().toString(36).slice(2, 10)}`;
}

/** Contact validation shared by individual steps and the final review. */
export function validateLeadContact(name: string, email: string, phone: string, askPhone: boolean): { name?: string; email?: string; phone?: string } {
  return {
    ...(!name.trim() ? { name: "Please enter your full name." } : {}),
    ...(!EMAIL_RE.test(email.trim()) ? { email: "Please enter a valid email address." } : {}),
    ...(askPhone && !phone.trim() ? { phone: "Please add your phone number." } : {}),
  };
}
