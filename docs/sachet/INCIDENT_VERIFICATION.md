# Sachet incident verification

> Reports are simulated community input. A report is never shown to the public, and never used as alert evidence,
> until a verifier has verified it.

Code: `app/src/services/sachet/incidents.ts`, routes `app/src/app/api/sachet/reports/**`, UI `/report` and the
review queue on `/incidents`.

## Intake (`POST /api/sachet/reports`)

- Anonymous submissions are allowed (decision 040). Signed-in reporters, verifiers and authors can also submit.
- Strict Zod schema: category, title, description, observed time (not in the future), latitude 26–31, longitude
  80–89, location precision 10–50 000 m. Unknown fields are rejected.
- The point must fall inside a Nepal district (resolved from the stored boundaries), otherwise 422.
- Phone numbers and email addresses in the text are refused, so personal data is not stored. Nothing is sent to
  any external service, including the AI assistant.
- Limits: 5 reports per 2 minutes per IP; a body over 32 KB is refused; cross-site `Origin` headers are refused;
  the same text at the same place within 10 minutes returns 409.
- Every report is stored with status `unverified`, `is_demo = true` and source `sachet-reports`, and an audit
  event is written.

## Review queue (`GET /api/sachet/reports`, `/api/sachet/reports/:id`)

Visible to reporter, verifier, author, approver and admin. Each report shows:

- **Possible duplicates:** a related category, within the combined location uncertainty (at least 1 km), and
  within 24 hours, with a text-similarity score. These are hints for the verifier, never automatic merges.
- **Nearby history:** related incidents within 15 km.
- **Context assessments** for the district.
- The audit trail, whether the current user can decide, and the decisions allowed.

## Decisions (`POST /api/sachet/reports/:id/verification`)

| From | Allowed decisions |
| --- | --- |
| unverified | under_review, verified, rejected, duplicate |
| under_review | verified, rejected, duplicate |
| verified, rejected, duplicate | none (final) |

- Only verifiers whose scope covers the district can decide, and never on their own report.
- A reason is required. `duplicate` must name the original report.
- Each decision appends a `verification_records` row (append-only by trigger) and an audit event, and uses a
  conditional update so a concurrent decision gets 409.
- Decisions are final and report content cannot be edited (decision 043). A mistake is handled with a new report.

## What verification means here

"Verified" means a demo verifier judged the report credible from the information on screen. Sachet does not
claim field confirmation, and verified demo reports keep their DEMO label everywhere.
