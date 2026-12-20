# Shared employees, collapsible categories, filtered manual booking

## Outcome
- **Settings → Employees**: add, edit, and remove employees once (name, photo, email for new-booking notices, optional custom weekly schedule).
- **Services**: instead of typing employees in each service, tick the service providers from your employee list. An employee's custom schedule still overrides the service schedule; with no providers picked, the service schedule is used.
- **Services page**: each category becomes a collapsible section (closed by default, with a service count), so the page stays tidy. "Other services" is collapsible too.
- **Manual booking**: pick Location → Category → Service → Employee as filters, so the service list only shows what matches the chosen category and the employee list only shows that service's providers.
- Cleaner, more consistent layout across these three areas (compact cards, clear section headers, search where lists get long).

## Existing data
- Employees already added inside services are copied into the new shared list automatically (matched by name/email, so the same person isn't duplicated) and stay linked to their services. No existing bookings change.

## Technical details
- New `employees` table (business-owned, RLS for owner + team members, public read through a SECURITY DEFINER function for the booking page).
- Migration backfills employees from `services.staff_members` and rewrites each service's `staff_members` to reference employee ids; the JSONB column is kept so the deployed app keeps working.
- Public booking page and the employee new-booking / cancellation emails read employee details from the shared list.
- Files: `dashboard.settings.tsx` (new Employees section component), `dashboard.services.tsx` (provider picker, collapsible categories), `dashboard.bookings.tsx` (category/employee filters in the add-booking form), `book.$businessId.tsx`, email notification helpers.
