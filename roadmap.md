# Roadmap

## Lead form question flow and scheduling
- [x] Animate one question at a time with back/next controls and preserved answers
- [x] Use service/provider schedules and reserve available booking slots atomically with each lead
- [x] Verify question navigation, validation, availability, and mobile layout; real test reservations, idempotency and capacity rejection pass on desktop and mobile

## Lead form (admin-enabled per account)
- [x] Admin → Accounts "Lead form" switch, enforced in the database
- [x] Dashboard Lead form page: questions (text, long text, dropdown), recipient emails, booking-page mode, leads list
- [x] Public booking page form; submission stored and emailed to the chosen recipients (verified with a real test submission and a sent email)
- [x] Signed-in dashboard lead form question/recipient saving and persistence after reload verified with a temporary owner

## Skedjual Studios module
- [x] Admin module selector (Standard / Studios), enforced in the database
- [x] Studio data: rooms, classes (single + recurring), packages, customer packages, session ledger, attendance
- [x] Instructor logins (from employees) with own-schedule-only access + commission settings
- [x] Studio dashboard, class calendar (day/week/month), roster + attendance
- [x] Packages catalog, assign to clients, manual adjustments with audit; client profile studio panel
- [x] Commission report (owner: all, instructor: own; date filters, monthly)
- [x] Public timetable booking, filters, spots left; cancel/reschedule within rules; emailed "My classes" link
- [x] Verify the session, overbooking, attendance and commission rules against the database (dry run, rolled back) and that the Studio pages render
- [ ] Verify with a real Studios business signed in: instructor login, public timetable booking, "My classes" email link — waits on a business being switched to Studios in Admin → Accounts

- [x] Fix only the six selected approval, team-management, service-publication, and reminder-access findings; verified live access denials, approved-owner team create/edit/delete, public service publishing, reminder authorization, and regression tests.

- [x] Fix only the selected unrestricted category-read and business-asset listing findings; verified real booking category selection and linked logo, three live access tests, signed-in own-file upload/list/delete, and a clean basic security scan.

- [x] Restore the reference's grass-over-dashboard scroll reveal and modern black landing typography; verify desktop, tablet, mobile, and reduced motion.

- [x] Refresh the landing page using the supplied scenic reference, real platform features, and a privacy-safe dashboard screenshot.
- [x] Verify landing navigation, feature controls, and desktop/mobile layouts.

- [x] Add and persist optional team booking email notifications.
- [x] Notify eligible team members for new bookings, cancellations, and booking changes; verify opt-in and location permission rules.
- [ ] Verify signed-in team preference save and real booking email delivery — blocked because the requesting user has no matching app session; requires sign-in in the preview.

- [x] Optimize dashboard pages for laptop widths using the selected Command Bento direction.
- [x] Align and standardize buttons, filters, controls, and section spacing so nothing looks out of place.
- [x] Optimize tablet and mobile layouts as well, preserving all current functionality.
- [x] Verify primary dashboard pages at laptop and mobile widths.
- [x] Ensure customer services remain visible through the complete mobile booking flow.
- [x] Add active/inactive controls for services and employees, hiding inactive choices from customers.
- [x] Verify booking and management flows on mobile and desktop.

- [x] Reorganize Settings into clearly separated, responsive sections without changing behavior.

- [x] Email both designated owners after a new access request, retaining account approval and existing authentication behavior.
- [x] Match the rounded liquid-glass request-access button to the supplied reference.
- [x] Fix the dashboard closer-look scroll target and always open the landing page at the top.
- [x] Verify request-access notifications and landing interactions on desktop and mobile; both managed-email send events confirmed after a real form submission.

- [x] Add a no-login, single-page sample workspace linked from the landing page, isolated from real accounts and messaging.
- [x] Verify demo booking, client, service, reset, and mobile/desktop flows; four data-isolation tests and anonymous end-to-end flows pass, with no write requests or runtime errors.

- [x] Replace the stand-in demo with the real dashboard running on fabricated in-browser sample data (no login, no writes, no messages); verified Overview, Bookings, Clients, Services, Settings, public booking page, exit and mobile.
