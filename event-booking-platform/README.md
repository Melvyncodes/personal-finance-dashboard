# Seat Signal | Event booking portfolio build

A local-first Next.js / PostgreSQL event desk with organizer authentication, event CRUD, capacity-limited guest RSVP, idempotent email reuse, and a transactional confirmation outbox. No payments, no outbound attendee mail.

## Run the review build

Node.js 22+, then:

```sh
npm ci
npm test
npm run dev
```

Open http://127.0.0.1:3000. Reserve a seat using a fictional name and an `example.test` email. Reusing the same email for the same event does not book another seat. In Organizer Desk, sign in with the credential-free local fixture passphrase `local-demo-only`; create, edit and remove an event. Removing a booked event cancels it without deleting its reservations. The organizer view shows confirmation state, not addresses. Demo data lives in an ephemeral PostgreSQL engine (PGlite); a process restart resets it.

The organizer sees active upcoming events first, earliest first, and can switch to
Event history for ended or cancelled events (latest scheduled date first).
Both organizer lists show up to 60 per page with stable ID tie-breaking.
Guests still see only the first 60 active upcoming events in date order.
Invalid organizer page numbers use page 1; page numbers are capped at 1,000,000.
Page boundaries reflect current data if events change while you browse.

## Persistent PostgreSQL and local email preview

1. Copy `.env.example` to `.env.local`. Point `DATABASE_URL` at a private PostgreSQL database dedicated to this lab, and set a random organizer passphrase of at least 16 characters. Tables initialize automatically.
2. Optional: run a local mail sink bound to loopback, such as Mailpit, and set its SMTP port in `LOCAL_SMTP_PORT` (typically 1025). The app sends only to the reserved `rsvp-preview@example.test`. Use a sink that does not forward message previews.
3. Run `npm run dev`. The booked seat and confirmation record are committed atomically, separate from SMTP. Without a sink, state is `pending`; a verified local preview is `sent`; SMTP failure is `failed` and does not undo the RSVP. The sender claims each pending confirmation before transport. If delivery is interrupted before an acknowledgement, inspect the sink and outbox; there is no automatic retry.
## Opt-in Resend provider check (no attendee delivery)

This operator-only check accepts **one synthetic pending outbox row**. It is not called from the RSVP form, and cannot use an attendee address or outbox message body at the provider.

1. Run the app against an isolated loopback PostgreSQL database with `LOCAL_SMTP_PORT` unset. Create a fictional RSVP with the exact address `rsvp-resend-check@example.test` so its confirmation stays pending. Obtain that synthetic reservation ID from the lab database.
2. If you already have an authorized Resend test key, set `RESEND_TEST_ENABLED=true` and `RESEND_API_KEY` in the ignored, local `.env.local`. Never commit or paste the key into a public review. Use `npm run mail:resend-test -- <id>` with that ID. The sender and recipient are fixed to the Resend test identities; the body is static synthetic text.
3. A successful API acknowledgment records a provider reference and reads **test provider accepted** in the organizer log. It does not prove external email delivery. A rejected request is marked failed. An ambiguous or interrupted send stays reserved for review and is never requeued by either transport. Inspect the provider before doing anything else. The only retry is one bounded immediate attempt using the original idempotency key, inside [Resend’s 24-hour deduplication window](https://resend.com/docs/dashboard/emails/idempotency-keys).

The check is tested with mocked provider responses; no live key or actual provider acceptance is included. See [Resend's test-address documentation](https://resend.com/changelog/sending-test-emails). A production sender or background worker is a separate feature, not enabled by the test key.

`npm test` exercises booking and event CRUD through SQL, revocable administrator sessions and a real SMTP protocol exchange to a loopback test sink. The default-credential lab binds to localhost. Public deployment would additionally need a strong identity provider or rate limiting, HTTPS, secure cookies, guest verification, a real delivery worker, and operational monitoring.

## Protected hosting preview (optional, not a public launch)

Run only behind host-enforced access protection. If using Vercel, import only this
folder (`event-booking-platform`) from the `portfolio-event-booking` branch,
scope these variables to **Preview** only, and verify that a signed-out browser
cannot access the raw URL before entering any fixtures. This app rejects Vercel
production builds at runtime. Do not disable protection to make a share link.

- `SEAT_SIGNAL_MODE=protected-preview`
- `DATABASE_URL`: pooled TLS PostgreSQL URL for a **dedicated fictional staging database**, with `sslmode=require` or `sslmode=verify-full`. Never reuse customer data or the finance database.
- `ADMIN_PASSPHRASE`: a private generated passphrase, at least 16 characters.
- `COOKIE_SECURE=true`; leave SMTP and Resend disabled in this environment.

The hosted runtime fails closed if these requirements are missing. It uses secure
session cookies, accepts only fictional `@example.test` RSVP addresses, and
does not send confirmation mail. Test the email adapter separately on loopback.
A transient database initialization failure can be retried by the next request.
An empty hosted database intentionally has no events. Once the dedicated staging
DB is configured locally with the same preview settings, run:

```sh
npm run seed:staging -- --confirm-fictional-staging
```

This inserts one future fictional event with one seat. Re-running or running
concurrently does not duplicate the event, change its date, or erase bookings.
Use a fresh staging database or edit the event as organizer for later tests.
Enter only fictional guest names and reserve the last seat. Refresh to verify
it persists; repeat with the same address to verify there is no extra RSVP.
Sign out and verify the organizer controls are gone. A hosted preview does not
establish public deployment or real email delivery.
