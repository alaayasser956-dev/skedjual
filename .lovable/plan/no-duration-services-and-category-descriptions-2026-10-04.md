# No-duration services and category descriptions

## Outcome
- **Service duration on/off**: a new "This service has a duration" switch in the service form. When off, the duration field is hidden and no duration is shown anywhere customers or staff see it (booking page, confirmation emails, service cards, manual booking list). Customers still pick a time; that booking just takes up one time slot.
- **Category description**: the category form gets an optional description. It shows under the category name on the Services page and on the public booking page when customers choose a category.

## Technical details
- Migration: `services.has_duration boolean NOT NULL DEFAULT true` and `service_categories.description text` (additive). Recreate `get_active_services_for_business` to also return `has_duration`.
- When `has_duration` is false, the stored `duration_minutes` is set to the service's slot interval so slot generation and capacity checks keep working unchanged.
- Files: `dashboard.services.tsx`, `book.$businessId.tsx`, `dashboard.bookings.tsx`, booking email templates (omit the duration line when the service has none).
