# Chaos Review — Round 1: `cbt-weekly-summary`

## Findings

### [P0] Cookie `Path` & `.html` Slug Mismatch Breaks API Auth
- **Failure Injection:** User visits `/patient1.html`. If the cookie is scoped with `Path=/patient1.html`, browser requests to `/api/patient/patient1/state` or `/api/patient/patient1.html/state` will **not** include the cookie. Additionally, `[slug]` in Next.js will receive `"patient1.html"` while config/DB may expect `"patient1"`, causing silent `404` or `401` loops.
- **Required Fix:** Define a single canonical slug normalization rule (e.g., strip trailing `.html` at the route/API boundary or store canonical `patient1` everywhere while rewriting `/patient1.html` -> `/patient1`), and set the `HttpOnly` cookie with `Path=/` using a per-slug cookie name (`cbt_sess_<slug>`) plus `slug` inside the signed HMAC payload verified against the route `[slug]`.

### [P0] First-Save Optimistic Lock Deadlock (`version = 0` / Missing Row)
- **Failure Injection:** A new patient (`patient1`) logs in before any row exists in `patient_responses`. If `GET /state` returns a synthetic `version: 0` without creating the row, `PUT /state` (`UPDATE ... WHERE patient_slug = $1 AND version = 0`) updates 0 rows and returns `409 Conflict` forever. If two tabs both `INSERT` simultaneously, one fails with a `23505` unique violation (`500`).
- **Required Fix:** On `GET /state`, execute an idempotent `INSERT INTO patient_responses (patient_slug, version, answers) VALUES ($1, 1, '{"q1":"","q2":"","rating":null}') ON CONFLICT (patient_slug) DO NOTHING` followed by `SELECT`, guaranteeing a row with `version >= 1` always exists before any `PUT` or `POST /clear`.

### [P1] Rate-Limit Bypass via `x-forwarded-for` Spoofing
- **Failure Injection:** An attacker sends `X-Forwarded-For: 1.2.3.4` (rotating per request) to `/api/patient/patient1/auth`, bypassing the 5-attempt / 15-minute cooldown if the server reads the leftmost `x-forwarded-for` IP.
- **Required Fix:** Read `x-real-ip` (set by Vercel edge) as the rate-limit key, falling back cleanly, and enforce `Content-Type: application/json` + `Origin`/`Host` validation on `POST`/`PUT` routes.

### [P1] Mobile Auto-Save Data Loss on App Switch / Tab Close
- **Failure Injection:** On iOS Safari or Android Chrome, a patient finishes typing and locks her phone or switches apps within the 600ms debounce window. The timer never fires and the last edit is lost.
- **Required Fix:** Flush dirty state immediately on `visibilitychange` (`hidden`) and `pagehide` using `fetch(..., { keepalive: true })` (unless in `Conflict` state), and attach `beforeunload` warning when unsaved edits exist.

### [P2] Unbounded `auth_rate_limits` Growth & Unvalidated Payload Shapes
- **Failure Injection:** Expired rate-limit rows accumulate in Neon, or a crafted `PUT` sends `rating: 99` or non-string `q1`.
- **Required Fix:** Enforce strict server-side schema validation (`q1`/`q2` strings `<= 10000`, `rating` integer `1..7` or `null`) before DB writes, and prune/reset expired `auth_rate_limits` rows on check.

---

# Chaos Review — Round 2: `cbt-weekly-summary`
All Round 1 findings (P0, P1, and P2) have been verified as addressed in `cbt-weekly-summary.md`:
- **[P0] Slug & Cookie Scope:** Resolved via canonical `.html` stripping, `Path=/`, `cbt_sess_<slug>` naming, and signed `slug` claim verification.
- **[P0] First-Save Optimistic Lock Deadlock:** Resolved via idempotent `INSERT ... ON CONFLICT (patient_slug) DO NOTHING` (`version = 1`) before `SELECT` in `getState`.
- **[P1] Rate-Limit Spoofing & CSRF:** Resolved via `x-real-ip` + canonical `slug` keying and `Origin`/`Host` + `application/json` checks on `POST`/`PUT`.
- **[P1] Mobile Auto-Save Drop:** Resolved via `visibilitychange`/`pagehide` `keepalive: true` flush and `beforeunload` guard.
- **[P2] Payload & Table Hygiene:** Resolved via strict server-side payload validation and expired `auth_rate_limits` pruning.

**Result:** 0 open P0/P1 findings. Spec is hardened.
