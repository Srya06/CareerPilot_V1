# CareerPilot OS V2 — Testing & Verification Guide

## Automated Commands

- **Unit, Integration & AI Safety Evals:** `npm test`
  - Runs all baseline V1 tests plus all 7 new V2 OS test suites via `tsx --test`.
  - `.github/workflows/ci.yml` executes `npm test` directly so newly added test files are never skipped.
- **Typecheck:** `npm run lint` (`tsc --noEmit`)
- **Production Build:** `npm run build` (`vite build`)

## Test Suites Added in V2 OS

- `src/lib/careerTwin.test.ts` — Skill graph evidence tiering, unsupported-claim audit, and transparent 4-dimension readiness scoring.
- `src/lib/jobTrust.test.ts` — Verified facts vs inferred signals, anti-brigading community report cap, and anonymized network aggregation (zero PII).
- `src/lib/applicationIntelligence.test.ts` — Closed-loop conversion metrics, stage turnaround medians, and `n < 5` uncertainty flagging.
- `src/lib/interviewLab.test.ts` — Grounded project-defense prompts, non-repeating prompt selection, and ethical non-penalizing rubric scoring.
- `src/lib/localWorkspace.test.ts` — Deterministic note conflict resolution and JSON export bundle validation.
- `server/featureFlags.test.ts` — Master switch propagation, per-flag opt-out parsing, and `404 feature_disabled` middleware enforcement.
- `server/autopilot.test.ts` — Rule initialization, Gmail `gmail.readonly` scope lock on `recruiter_reply_check`, idempotency on duplicate `run_key`, and notification lifecycle.

## Browser Verification

Desktop (`1440×900`) Playwright CLI checks cover `/app/twin`, `/app/trust`, `/app/autopilot`, `/app/interview-lab`, and `/app/growth` with console error verification and visual screenshot review.

## What Is Verified Locally vs Remote

- **Verified Locally:** TypeScript typecheck, unit/integration tests, Vite production build, local API smoke tests (`/api/health`, `/api/auth/config`, `/api/v2/flags`), and headless Chromium UI rendering.
- **NOT Verified Remotely:** Applying SQL migrations `003` and `004` against live Supabase Postgres, and live `gmail.readonly` reply checking (intentionally disabled pending OAuth scope approval).
