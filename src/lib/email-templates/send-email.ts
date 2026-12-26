import * as React from 'react'
import { render } from '@react-email/render'
import { createClient } from '@supabase/supabase-js'
import { sendBrevoEmail } from '@/lib/email/brevo.server'
import { TEMPLATES } from './registry'

// Server-only: reads BREVO_API_KEY and SUPABASE_SERVICE_ROLE_KEY. Never import from client components.

// Configuration baked in at scaffold time
const SITE_NAME = "SKEDJUAL"
// FROM_DOMAIN must be verified as a sender domain in Brevo (SPF + DKIM).
const FROM_DOMAIN = "skedjual.com"

export type SendTemplateEmailResult =
  | { sent: true }
  | { sent: false; reason: 'recipient_suppressed' }

export interface SendTemplateEmailOptions {
  templateData?: Record<string, any>
  /** Dedupes retries of the same logical send; defaults to a random UUID (no dedupe). */
  idempotencyKey?: string
  replyTo?: string
}

/**
 * True when the address bounced, complained or unsubscribed at Brevo (see the Brevo events hook).
 * Someone who only turned off optional emails on /unsubscribe still gets these: they are about a booking or an account.
 */
async function isSuppressed(email: string): Promise<boolean> {
  const url = process.env['SUPABASE_URL']
  const key = process.env['SUPABASE_SERVICE_ROLE_KEY']
  if (!url || !key) return false
  const supabase = createClient(url, key, { auth: { persistSession: false } })
  const { data, error } = await supabase
    .from('suppressed_emails')
    .select('metadata')
    .eq('email', email.toLowerCase())
    .maybeSingle()
  if (error) {
    console.error('Suppression lookup failed', { code: error.code })
    return false
  }
  return Boolean(data) && (data?.metadata as { scope?: string } | null)?.scope !== 'optional'
}

/**
 * Renders a registered template and sends it through Brevo. A suppressed
 * recipient is an expected outcome ({ sent: false }); any other failure
 * throws a BrevoError.
 */
export async function sendTemplateEmail(
  templateName: string,
  to: string,
  options: SendTemplateEmailOptions = {}
): Promise<SendTemplateEmailResult> {
  const template = TEMPLATES[templateName]
  if (!template) {
    throw new Error(
      `Template '${templateName}' not found. Available: ${Object.keys(TEMPLATES).join(', ')}`
    )
  }

  // Template-level `to` takes precedence — notification templates always
  // send to their fixed address.
  const recipient = template.to || to
  if (!recipient) {
    throw new Error('Recipient is required (the template defines no fixed recipient)')
  }

  const templateData = options.templateData ?? {}
  const element = React.createElement(template.component, templateData)
  const html = await render(element)
  const text = await render(element, { plainText: true })
  const subject =
    typeof template.subject === 'function'
      ? template.subject(templateData)
      : template.subject

  if (await isSuppressed(recipient)) {
    return { sent: false, reason: 'recipient_suppressed' }
  }

  await sendBrevoEmail({
    sender: { name: SITE_NAME, email: `noreply@${FROM_DOMAIN}` },
    to: [{ email: recipient }],
    subject,
    htmlContent: html,
    textContent: text,
    replyTo: options.replyTo ? { email: options.replyTo } : undefined,
    tags: [templateName],
  })

  return { sent: true }
}
