# Project Architecture Rules

- Keep authenticated dashboard pages inside the shared wide responsive shell and use route-level grids for desktop density, because one narrow fixed column makes laptop views resemble mobile layouts.
- Store team booking email preferences on team memberships and apply booking permissions and location scope in the shared server notification helper, because email must not disclose bookings outside a member's access.
- Keep landing-page styling scoped to its own wrapper and publish dashboard captures with illustrative data only, because marketing changes must not alter dashboard themes or expose customer records.
- Use separate sky, dashboard, and transparent foreground layers in the landing's scroll-linked sticky scene, with a static reduced-motion layout; bound dashboard travel by measured header clearance so the reveal preserves readable navigation at every viewport size.
- Create access requests through normal server-side public signup and send fixed-recipient owner notifications only for newly created identities, because notification input must not become an arbitrary email relay or bypass approval.
- Scroll the landing's reveal using its stable outer track rather than transformed children, and clear stale landing anchors on entry, because native anchor scrolling can corrupt the sticky scene and restore visitors below the top.
- Share the scenic public header and scoped landing tokens between Home and Contact, because public navigation should retain its appearance without changing dashboard themes.
- Fetch public booking categories through the business-scoped database function and restrict asset listing to the caller's upload folder, because booking labels and linked photos must remain available without exposing full category or file inventories.

- Require approved active business ownership before server-only team administration, deny browser membership writes, protect account status in database triggers, and enforce approval in service policies/public reads, because dashboard-only gates and caller-created memberships are bypassable.
- Authenticate reminder cron with a database-held service-only credential, and send automatic reminders to approved, active accounts whose email reminder switch is on (owner decision 2026-12-21: not plan-gated; manual reminders stay Pro), because public project keys and browser controls cannot authorize jobs.
- Run the live demo on the real dashboard and booking screens through `src/lib/data-client.ts`, which swaps in the browser-only sample database in `src/lib/demo/`; wrap any new server action (email, logins) with `demoAware` and never add a demo path that writes to the real backend or sends messages, because visitors must see the identical dashboard without touching real records.
- In dashboard screens use `bizDate` from `src/lib/business-clock.ts` instead of `new Date`, and `toPicker`/`fromPicker` around the date picker, because times follow the business's time zone and not the device.
- Send emails that are not about a booking or an account only after `optionalEmailsOff`, and put `unsubscribeUrl` in them (`src/lib/email/unsubscribe.server.ts`), because clients can turn off only those on /unsubscribe.

- Public-facing email triggers must prove possession of the booking's secret confirmation token and a fresh booking; reschedule/cancel/reminder triggers use authenticated server functions with entitlement checks, because booking ids alone are guessable-by-leak and must not relay email.
- Public booking RPCs (business, locations, slot counts) only serve approved, active businesses with bounded date ranges, and booking-table policies require active accounts, because deactivation must cut off data access at the database.
- Escape untrusted text in exported CSVs (leading = + - @) and in HTML emails, because customer names are visitor-supplied.

- Public booking looks are scoped CSS templates (`.booking-tpl[data-tpl]` in `src/styles.css`) chosen in Settings and read through the business-scoped `get_booking_template_for_business` function; "classic" must stay unchanged, because new looks must never alter existing businesses' pages unless the owner picks them.

- Skedjual Studios is a per-business module (`profiles.business_module`, changeable only by platform admins via the profile trigger); gate Studio UI with `StudioGate` and enforce access in the database with `is_studio_staff` / `can_manage_studio_session`, because hidden navigation alone is bypassable.
- Class enrolments are `bookings` rows with `class_session_id`; create, move and mark them only through the `studio_*` database functions (capacity lock, attendance, session ledger), because direct writes would allow overbooking and double session deductions.
- Instructor pay comes only from `studio_class_pay`, which uses the rate in `studio_pay_rates` on the day of the class; change a rate with `studio_set_pay_rate` and record payment with `studio_mark_paid`, because editing a rate in place would rewrite past months. Owners, managers and the instructor themselves see pay, nobody else.
- Instructors read clients and attendance through `studio_class_roster` / `studio_my_clients`, never `bookings` or `imported_clients` directly, because those functions hide phone and email unless the owner allows it.
- Cancel or move a class through `studioCancelClass` / `studioNotifyClassMoved` in `src/lib/studio.functions.ts`, so everyone booked gets an email. Change or stop many dates through `src/lib/studio-plan-save.ts`, which does this in small batches.
- A weekly class is its `class_sessions` rows with one `recurrence_group`; `src/lib/studio-plan.ts` groups them and works out which dates to add, move or cancel (test beside it).
- The Studio admin switches (`studio_packages_enabled`, `studio_logins_enabled`, `studio_commission_enabled`, `studio_rooms_enabled`) are on unless `false`; a switch hides and blocks the feature but never deletes its data. Test: `src/lib/studio-flow.test.sql`.
- Instructors are `employees` with a server-set `member_id` login, never team members, because team membership grants access to all of a business's bookings and clients.
- The lead form is gated by admin-only `profiles.lead_form_enabled` (profile trigger); submissions are written only by `/api/public/leads` with the service role and emailed to recipients read from `lead_forms`, never from the request, because the form must not become an email relay or be self-enabled.

- Reserve lead-form meetings and save their leads in one server-only database transaction with schedule checks and capacity locking, because retries must not create duplicate meetings or orphan leads.

- Bookings reserved through the lead form (`findLeadMeetings`) never get a check-in QR code in emails, tickets or the dashboard; the ticket page reads its details from `/api/public/bookings/ticket` with the booking's secret token, and shares `getCancelState` with the cancel endpoint, because the page and the server must agree on when cancelling is allowed.

- Keep the service form (`src/components/ServiceForm.tsx`) short: name, price, duration, location, category, staff and an hours summary up front, everything else under "More options" with working defaults; new services start with the hours most used at that location (`startingHours`), because owners add services often and rarely need the rest.

- The dashboard opens on Today (next client, bookings to confirm, today's appointments) with totals below; Bookings lists through `listBookings` in `src/lib/booking-list.ts`, shows one main action per booking with the rest in a menu, and asks before cancelling, because cancelling emails the client.
- A manual booking may have no email: store `customer_email` as an empty string and set `client_ref` before inserting (`findClient` in `src/components/BookingForm.tsx`), because the database trigger would otherwise match every blank email to one client. Never send to or group by a blank email.

- Team limits (sections, locations, own bookings only) live in the database: policies go through `team_section_owner`, `team_booking_in_scope` and `team_location_ids`, and `src/lib/team-access.ts` keeps menus and pages in step. A new table or function holding business data must use them, never `is_business_member` alone, and `src/lib/team-access.test.sql` must cover it, because a hidden menu item is not a limit.
- Check-in goes through the `check_in_booking` database function, because someone with only Scan QR must not be able to read bookings.
- One People list (`src/components/people`) covers who takes bookings (`employees`) and who signs in (`team_members`), joined by `team_members.employee_id`. Roles are presets in `src/lib/team-access.ts` over the stored access fields, never a stored role, so the database has one source of truth.
- Owners never type or see a team member's password: invitations and password links go through `issueTeamLink`, which stores only a hash and keeps one link per person. Call server actions through `callServer`, because a refusal comes back as a `Response` value and would otherwise look like success.

- Skedjual has no plans or limits: every approved, active business gets what its switches allow. Do not add tiers back; the `subscriptions` table is unused.
- Per-business switches live in `profiles.features`, which only platform admins may change (profile trigger); the one key an owner may set is `reminders_off_by_owner`. Enforce a switch in the database with `my_business_has` in a RESTRICTIVE policy, or in the email code, and cover it in `src/lib/admin-controls.test.sql`, because a hidden menu item is not a limit.
- Platform admin actions are server functions in `src/lib/admin.functions.ts` that check the admin role and write to `admin_activity`; never change an account from the browser client, because the change would go unrecorded. Opening an account is recorded before access is given. Admin pages read accounts through `admin_account_summary`, which marks team and instructor logins with their business.
- Pass `businessId` to `sendAppEmail`, because the admin Overview uses it to show whose email failed.

- Skedjual Salon (`profiles.business_module = 'salon'`) books a visit: one `bookings` row per service, one after the other, sharing `visit_id`. Create and change visits only through `salon_book_visit` (public) and `salon_save_visit` (dashboard); confirm, finish, cancel and check in the whole visit, never one row.
- `salon_plan` in the database is the only place that decides who is free and when; the booking page, the visit form and the final check all go through it, so never work out salon times in the browser.
- Lists show a visit once (`collapseVisits` in `src/lib/salon.ts`), and emails, reminders and tickets go out once per visit through `src/lib/email/visit.server.ts`, with each staff member told only about their own services. Run `src/lib/salon.test.sql` after changing the salon database functions.
