# Sachet alert governance

> **DEMO MODE — No real emergency messages are sent.** Every Sachet alert is a simulation. Sachet is not an
> official warning system and is not endorsed by any Nepali authority. The tiers, evidence rules and limits below
> are proposed defaults for a prototype (decision 041), not policy.

Code: `app/src/server/authz.ts` (policy), `app/src/services/sachet/alerts/` (state machine, validation,
geofence, service), `app/src/services/sachet/delivery/demo.ts` (adapter), migration
`app/src/server/db/migrations/0002_alert_governance.sql` (database guards).

## 1. Roles

All accounts are fictional seeded demo users (`seed-data.ts`). Sign-in is at `/login`.

| Role | Does |
| --- | --- |
| Public (no session) | Reads public alerts (approved, active, expired, cleared) and verified incidents; submits a report |
| reporter | Submits reports and sees the review queue |
| verifier | Verifies, rejects or marks reports duplicate (never their own) |
| author | Drafts, edits, submits, withdraws and cancels own drafts |
| approver | Approves or rejects others' alerts; cancels approved alerts; runs the demo delivery; clears active alerts |
| operator | Reads system health and the audit log |
| admin | Reads internal alerts and the audit log; adds cited safety guidance |

Each signed-in user also has a **scope** (country, province or district) and a **tier maximum**. An action on an
alert is allowed only when every target lies inside the user's scope (district → province → country ancestry)
and the alert tier is at most the user's tier maximum.

## 2. Permission matrix

One function, `authorize(permission, actor, context)`, decides every mutating route. It is pure and fails closed:
an unknown permission, missing actor, inactive user or missing context returns a denial, and the denial is audited.

| Permission | Roles | Extra conditions |
| --- | --- | --- |
| `report.submit` | anonymous, reporter, verifier, author | rate limited |
| `report.review` | reporter, verifier, author, approver, admin | — |
| `report.verify` | verifier | not the report's submitter; area in scope |
| `alert.view_internal` | author, approver, admin | — |
| `alert.draft` | author | targets in scope, tier ≤ max |
| `alert.edit`, `alert.submit`, `alert.withdraw`, `alert.cancel_draft` | author | must be the alert's author |
| `alert.approve`, `alert.reject` | approver | must **not** be the author; scope and tier |
| `alert.cancel_approved`, `alert.clear` | approver | scope and tier |
| `alert.simulate` | approver | must be the approver of record |
| `ops.health` | operator, admin | — |
| `audit.read` | operator, admin | — |
| `safety.manage` | admin | — |

## 3. Tiers and evidence

| Tier | Evidence needed | Longest validity |
| --- | --- | --- |
| advisory | a current assessment at **moderate** or above, or a verified incident | 72 h |
| watch | a current assessment at **high** or above, or a verified incident | 48 h |
| warning | a verified incident no older than 72 h **and** a current assessment at **high** or above | 24 h |

Blocking rules, applied at submission and again at approval:

- Unverified, rejected or duplicate reports can never be evidence.
- An assessment that is stale, past its expiry or `insufficient_data` does not count.
- The hazard of each piece of evidence must match the alert hazard.
- Expiry must be after the effective time and within the tier limit.
- Text containing false-authority phrases (for example claiming to be the government or police) or civil-unrest
  wording is blocked. Instruction-like text without an approved safety action raises a warning.
- The preview always starts with `[DEMO – SIMULATED ALERT, NOT AN OFFICIAL WARNING]`.

## 4. Separation of duties

- The author cannot approve or reject their own alert (checked in `authorize()` and covered by tests).
- Only the approver of record can run the demo delivery.
- A verifier cannot verify their own report.
- The seeded "Demo Senior Approver · Bagmati Province" exists so the demo can show one approver being refused
  and another succeeding (decision 049).

## 5. State machine

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> pending_approval: submit (author)
    draft --> cancelled: cancel draft (author)
    pending_approval --> draft: withdraw (author)
    pending_approval --> approved: approve (other approver, hash matches)
    pending_approval --> rejected: reject (other approver, reason)
    approved --> active: demo delivery (approver of record)
    approved --> cancelled: cancel (approver, reason)
    approved --> expired: system, expiry passed
    active --> cleared: all-clear (approver, reason)
    active --> expired: system, expiry passed
    rejected --> [*]
    cancelled --> [*]
    cleared --> [*]
    expired --> [*]
```

Transitions use a conditional update on the current state, so two simultaneous actions cannot both succeed (the
second gets 409). Expiry is applied lazily by `expireDue()` before every alert read and action (decision 042).

## 6. Content lock and corrections

- At submission Sachet stores a sha256 hash of the canonical content (title, message, tier, hazard, times,
  targets, evidence, actions, supersedes).
- The approver's request must include the hash shown on the screen they reviewed. If it differs from the stored or
  recomputed hash, approval is refused (409 `content_changed`).
- Simulation recomputes the hash again.
- A database trigger refuses changes to content fields, and to targets, actions and evidence, once the alert has
  left `draft` (decision 044). A route that hits the trigger returns 409 `locked`.
- To correct an approved or active alert, author a new alert that **supersedes** it. When the replacement is
  activated, the old alert is cleared (if active) or cancelled (if approved).

## 7. Geography

- The district is the finest target; local levels and wards are not loaded (decision 033).
- Province or country targets are refused, so no alert can cover a whole province or the country.
- Every evidence location must lie inside a target, and every target must contain evidence.
- Missing or invalid geometry blocks the alert. An uncertainty circle crossing the boundary raises a warning.
- The UI always notes that district boundaries are indicative and that targeting is district-level only.

## 8. Expiry and all-clear

An alert stops at its expiry automatically (state `expired`, `expired_at` set). An approver can end an active
alert early with an all-clear and a reason (state `cleared`). Both stay visible on the public alert list with
their state written out, not only coloured.

## 9. Demo boundary

Delivery runs only through the demo adapter (see `NOTIFICATION_SIMULATION.md`). It writes `demo_deliveries`
rows and nothing else. No SMS, email, push, cell broadcast, siren or webhook path exists.

## 10. Safety guidance library

Alerts may link only to entries in `safety_actions` with status `approved`. The library **ships empty**: no
guidance source (for example DHM, NDRRMA or WHO pages) could be reached and checked from the build environment,
and Sachet does not write guidance from memory (decision 046). Every alert form, detail and preview shows
"No approved safety action is available" when none is linked. An admin can add an entry through
`POST /api/sachet/safety-actions` only with an https source URL, the issuing authority and a review date.
