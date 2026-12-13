# Sachet notification simulation

> **DEMO MODE — No real emergency messages are sent.**

Code: `app/src/services/sachet/delivery/demo.ts`; called only from `simulateDelivery()` in
`app/src/services/sachet/alerts/service.ts`; route `POST /api/sachet/alerts/:id/simulate-delivery`.

## The adapter

- A pure function: it takes the alert's targets and returns a result per target. It does no I/O, opens no socket
  and reads no environment variables. Its only imports are `zod` and `@/core/sachet`.
- Its configuration is a frozen object `{ mode: "demo", channel: "demo", adapter: "demo" }`. Any other value fails
  closed (503 `invalid_demo_configuration`).
- Channels such as sms, cell broadcast, email, push, whatsapp, voice, webhook, dispatch, telegram, viber and siren are listed as prohibited
  and refused (403 `real_transport_refused`).
- The `demo_deliveries` table has `CHECK (adapter = 'demo')` and is append-only.

## Preconditions (checked in order)

1. The alert has not expired (409 `alert_expired`).
2. It is `approved` (409 `not_approved`) and has an approver of record (409 `missing_approval`).
3. The caller is that approver.
4. The content hash still matches (409 `content_changed`).
5. It has at least one target (422 `missing_target`).
6. A superseding alert may only replace an alert the caller can act on (403 `supersede_not_permitted`).

## What it does

- Writes one `demo_deliveries` row per target district, sharing a `run_id`, with the audience label, attempt and
  completion times and the requester.
- If any target was "sent", the alert becomes `active`, and a superseded alert is cleared or cancelled.
- The UI shows "Simulated delivery recorded — no message was sent" or the failure text, never "sent".

## Failure drills

The request may ask for `adapter_failure` (every target fails, the alert stays approved) or `partial_failure`
(some targets fail). These exist so the demo can show how failures are recorded; they are simulated outcomes.

## Tests that guard the boundary (`app/test/sachet/delivery.test.ts`)

- `fetch`, `http.request`, `https.request`, `net.connect` and `tls.connect` are spied on during a delivery and must not be called.
- The adapter source may import only the allowed modules.
- `package.json` and `package-lock.json` must not contain messaging SDKs (Twilio, SendGrid, nodemailer, Mailgun,
  AWS SNS/SES/Pinpoint and similar).
- No source file under `src/` may reference those SDKs or messaging API hosts, and no env schema may define
  messaging credentials.
