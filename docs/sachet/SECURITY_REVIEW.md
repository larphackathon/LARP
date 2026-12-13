# Sachet security review (Prompt 5)

This is the developer's own review of the governance code. **It is not a formal or independent security audit**,
and Sachet must not be used for real warnings.

## Authentication

- Demo sign-in with fictional seeded accounts (`POST /api/sachet/session`). No passwords are stored.
- Optional shared `DEMO_ACCESS_CODE`, compared with an HMAC-based constant-time comparison. If it is unset in
  production, sign-in is disabled.
- Session cookie `sachet_session`: HMAC-SHA256 with `SESSION_SECRET` (`node:crypto`, no new dependency), HttpOnly,
  SameSite=Strict, Secure over HTTPS, 8-hour lifetime. In production a missing secret disables sign-in; in
  development and tests a random per-process key is used.
- The cookie carries only the user id and expiry. Role, scope, tier maximum and the active flag are loaded from
  the database on every request, so deactivating a user takes effect at once.
- 5 wrong access codes per IP in 10 minutes lock sign-in for that IP.
- Secrets stay in server env vars; none use `NEXT_PUBLIC_`. Tokens are never logged.

## Authorization

Every mutating route goes through `sachetAction()` (rate limit, cross-site Origin refusal, 32 KB body limit,
strict Zod schema, UUID path check) and then `authorize()`. Denials are audited with outcome `denied`.

## Threats and controls

| Threat or misuse case | Control | Test |
| --- | --- | --- |
| Author approves own alert | SoD in `authorize()` | authz, governance |
| Content changed after review | content hash at submit, approve and simulate; DB content lock | governance, alert-rules |
| Unverified rumour used as evidence | evidence must be verified; tier rules | governance, alert-rules |
| Alert targets the whole country | province/country targets refused; evidence must be inside targets | alert-rules |
| Out-of-scope or over-tier approver | scope ancestry and tier check | authz |
| Real message leaves the system | pure demo adapter, prohibited channels, package/import/env scans | delivery |
| Audit tampering | append-only triggers on audit, verification and delivery tables | governance |
| Draft text leaks publicly | non-public states return 404 to outsiders | governance |
| Report spam | per-IP rate limit, duplicate refusal, body limit | governance |
| Personal data in reports | phone/email refused; nothing sent to external services | alert-rules |
| CSRF | SameSite=Strict cookie plus Origin check on mutations | governance |
| Forged cookie | HMAC verification with constant-time compare | authz |
| Access-code guessing | constant-time compare, failure lockout | governance |
| Concurrent conflicting actions | conditional updates return 409 | governance |
| False authority or unrest wording | blocked phrases in validation | alert-rules |
| Stale approved alert sent later | lazy expiry before every read and action | governance |

## Known limitations

- Demo authentication is not production identity: no per-user credentials, MFA or account recovery.
- Rate limits and lockouts are in process memory; they reset on restart and are not shared across instances.
- Expiry is lazy; there is no scheduler yet.
- District is the finest targeting unit; no local-level or ward boundaries.
- The safety guidance library is empty until cited entries are added.
- The Playwright check of these pages was run by hand and is not committed as a test.
- Blocked-phrase lists are short and English-only; they are a guard, not moderation.
