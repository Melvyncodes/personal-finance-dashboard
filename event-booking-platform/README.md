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
4. To extend with retained production mail, add a worker for the existing outbox and a Resend adapter. Configure a verified sending domain, explicit recipient permission, safe retry policy, and server-only credentials before making it reachable. This portfolio build deliberately does not include live Resend credentials or send real email.

`npm test` exercises booking and event CRUD through SQL, revocable administrator sessions and a real SMTP protocol exchange to a loopback test sink. The default-credential lab binds to localhost. Public deployment would additionally need a strong identity provider or rate limiting, HTTPS, secure cookies, guest verification, a real delivery worker, and operational monitoring.
