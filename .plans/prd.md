# PRD: CBT Weekly Summary (`cbt-weekly-summary`)

## Problem
CBT patients need a simple, shared place to record weekly reflections before therapy sessions, and the therapist needs to read those same entries during or before the session. Today there is no dedicated shared web page per patient where answers and a rating are auto-saved across devices until explicitly cleared.

## User & Job-to-be-Done
- **Patients (< 5 active):** Open a dedicated password-protected Hebrew (RTL) mobile-first page on `yael.melameds.net` (starting with `patient1.html`, to be renamed later), fill in two text responses and a 1–7 rating bar, and have their entries auto-saved until cleared.
- **Therapist:** Shares each patient's URL and hardcoded password in person, opens the same URL to review the patient's saved entries, and can clear the page when done.

## Success Metric
- `[UNVERIFIED]` User declined to define quantitative adoption/usage metrics for v1.
- Operational "done" threshold: All 5 acceptance criteria (AC-1 through AC-5) pass end-to-end on `yael.melameds.net` with auto-saved state persisting across two separate browsers/devices.

## Non-Goals
- Runtime admin dashboard or UI for creating/deleting patients or resetting passwords.
- Historical archive, version history, or recovery of cleared responses (clear permanently destroys current entries).
- Multi-user role separation (patient and therapist share the same page and password).
- Analytics, usage metrics, or notifications/reminders.
- Custom visual theming or complex branding (simple, un-themed mobile layout).

## Acceptance Criteria
- **AC-1 (Per-Patient Access Control):** Given `https://yael.melameds.net/patient1.html` (or another configured patient URL), when an unauthenticated user visits it, then they are prompted for a passcode; when an incorrect passcode is submitted, access is denied and no saved answers are returned; when the configured passcode is submitted, the patient's page loads.
- **AC-2 (Hebrew RTL Outline & Controls):** Given an authenticated patient page, when it renders on mobile, then the document direction is RTL in Hebrew with a simple un-themed layout displaying Question 1 with a text box, Question 2 with a text box, and a 1–7 rating bar.
- **AC-3 (Cross-Device Auto-Save):** Given an authenticated user edits either text box or changes the 1–7 rating bar, when typing/input pauses, then the state auto-saves to server-side storage without clicking a Save button, and opening the same URL on a second device with the passcode displays the exact saved text and rating.
- **AC-4 (Destructive Clear):** Given an authenticated page with saved text and rating, when any authenticated user triggers Clear and confirms, then both text boxes and the 1–7 rating bar reset to empty/unset, and reloading or opening from another device shows the cleared state with previous data permanently destroyed.
- **AC-5 (No Cross-Patient Leakage):** Given two configured patients A and B, when authenticated on Patient A's URL, then saving or clearing A's data never alters or exposes Patient B's data.

## Assumptions
- `[CONFIRMED]` Fewer than 5 active patients for v1, starting with `patient1.html` (to be renamed later).
- `[CONFIRMED]` Hosted on `yael.melameds.net` via Vercel, backed by Neon Postgres.
- `[CONFIRMED]` Passcodes are configured per patient in server-side environment variables (never committed to git) and communicated in person.
- `[CONFIRMED]` Interface language is Hebrew with RTL layout, mobile-first, simple and un-themed.
- `[CONFIRMED]` Rating bar scale is `1–7`.
- `[CONFIRMED]` Clear permanently destroys current responses.
- `[CONFIRMED]` User wants to review a UI mockup before full implementation.
- `[UNVERIFIED]` Exact Hebrew wording for Question 1, Question 2, and the rating bar is not yet supplied; placeholder Hebrew labels will be used for v1/mockup until provided.

## Kill Criteria
- `[UNVERIFIED]` User marked kill criteria as irrelevant for v1.

## Open Questions
1. When will the final Hebrew text for Question 1, Question 2, and the rating bar replace the placeholders?
