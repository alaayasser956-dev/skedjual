import type { ComponentType } from 'react'

export interface TemplateEntry {
  component: ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  displayName?: string
  previewData?: Record<string, any>
  /** Fixed recipient — overrides caller-provided recipientEmail when set. */
  to?: string
}

/**
 * Template registry — maps template names to their React Email components.
 * Import and register new templates here after creating them in this directory.
 *
 * Example:
 *   import { template as welcomeTemplate } from './welcome'
 *   // then add to TEMPLATES: 'welcome': welcomeTemplate
 */
import { template as bookingConfirmation } from './booking-confirmation'
import { template as bookingReminder } from './booking-reminder'
import { template as newBookingNotification } from './new-booking-notification'
import { template as bookingCancelled } from './booking-cancelled'
import { template as bookingCancelledNotification } from './booking-cancelled-notification'
import { template as contactMessage } from './contact-message'
import { template as accessRequest } from './access-request'
import { template as studioAccessLink } from './studio-access-link'
import { template as leadSubmission } from './lead-submission'
import { template as teamInvite } from './team-invite'
import { template as accountApproved } from './account-approved'
import { template as accountDeclined } from './account-declined'

export const TEMPLATES: Record<string, TemplateEntry> = {
  'booking-confirmation': bookingConfirmation,
  'booking-reminder': bookingReminder,
  'new-booking-notification': newBookingNotification,
  'booking-cancelled': bookingCancelled,
  'booking-cancelled-notification': bookingCancelledNotification,
  'contact-message': contactMessage,
  'access-request': accessRequest,
  'studio-access-link': studioAccessLink,
  'lead-submission': leadSubmission,
  'team-invite': teamInvite,
  'account-approved': accountApproved,
  'account-declined': accountDeclined,
}
