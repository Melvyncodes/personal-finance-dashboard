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
