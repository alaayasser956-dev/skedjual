# One client profile per person, with ordered client IDs

## Outcome

- When someone books on your booking page, the system checks your existing client list first. If their email, phone number, or full name matches a client you already have, the booking goes into that client's history instead of creating a duplicate profile.
- Every new client gets the next client ID in sequence (CL-0000001, CL-0000002, …), continuing from the IDs already in your uploaded list.
- Client IDs stop changing: once a client has an ID, it stays with them forever.

## How matching works

A booking is attached to an existing client when any of these matches, checked in this order:

1. Email (case-insensitive)
2. Phone number (compared digits-only, so +20 100… and 0100… match)
3. Full name (case-insensitive, exact)

If none match, a brand-new client profile is created and given the next ID in the sequence.

Note: name-only matching can merge two different people who share the exact same name and have no email/phone overlap. Email and phone are checked first, so this only applies when a booking has a name the list already contains and no matching contact details.

## Implementation

**Database**
- Store client IDs permanently on the client record: add `client_code` (e.g. CL-0000042) and `client_seq` (the number) to the clients table, unique per business.
- Backfill existing clients in upload order so current rows get CL-0000001 upward.
- Add a normalized phone column (digits only) for reliable matching.
- A database function assigns the next sequence number per business on insert, under a lock so two simultaneous bookings never get the same ID.
- Add `client_ref` on bookings pointing at the client record, and a trigger that on every new booking resolves the client by email → phone → name, creating one if needed, then links the booking. This covers public bookings, dashboard-created bookings, and anything added later.
- Backfill `client_ref` on existing bookings using the same rules, creating client records for booking-only customers so their history and ID carry over.

**Clients page**
- Group history, totals, and spend by the linked client record rather than by email.
- Show the stored client ID (no longer derived from the email) in the list, detail panel, exports, and search.
- CSV import: use the `client_id` column from the file when present and valid; otherwise assign the next ID automatically. Matching on import follows the same email → phone → name rules so uploads don't duplicate existing clients.

**Admin bookings export**
- Use the stored client ID instead of the email-derived one.
