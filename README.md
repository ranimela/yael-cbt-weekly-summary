# CBT Weekly Summary (`yael-cbt-weekly-summary`)

Per-patient, password-protected Hebrew (`RTL`) weekly summary form for CBT patients and their therapist, hosted on Vercel (`yael.melameds.net`) and persisted in Neon Postgres.

## Setup
1. Install dependencies: `npm install`
2. Provision Neon Postgres (`neon init` / `neon deploy`) or copy `.env.example` to `.env.local` and fill in the environment variables below.

## Run
- Development server: `npm run dev` (open `http://localhost:3000/patient1.html`)
- Automated tests: `npm test`
- Lint & typecheck: `npm run lint` and `npx tsc --noEmit`
- Production build: `npm run build`

## Configuration
| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Neon Postgres pooled connection string |
| `SESSION_SECRET` | HMAC-SHA256 signing secret for scoped `HttpOnly` session cookies (min 16 chars) |
| `PATIENTS_CONFIG_JSON` | Server-only JSON map of patient slug to passcode, e.g. `{"patient1":"..."}` |

## Notes
- Fewer than 5 active patients are configured via server environment variables (`PATIENTS_CONFIG_JSON`).
- Clearing a page permanently destroys the current responses and increments the record version.
- Optimistic concurrency (`expected_version`) prevents stale browser tabs from silently overwriting newer edits.
