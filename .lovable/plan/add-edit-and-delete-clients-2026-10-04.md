# Add, edit and delete clients

## Outcome
- **New client** button on the Clients page: enter name, email, phone and (optionally) a client ID. If the ID is blank, the next one in order is assigned automatically. Duplicates (same email or phone) are flagged so you don't create the same person twice.
- **Edit** on every client: change name, email and phone. Their client ID and booking history stay the same.
- **Delete** on every client, with a confirmation. Their past bookings stay in Bookings, just no longer linked to a client profile.
- Bulk delete: select several clients with the existing checkboxes and delete them together.

## Technical details
- All work is in the Clients page; writes go to the existing clients table, which already allows the business and its team to create, edit and delete.
- Deleting a client already unlinks their bookings automatically (bookings are kept).
- Editing updates the matching keys (phone digits / name) so future self-bookings still land on the right profile.
