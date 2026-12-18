# IMPLEMENTATION_STATUS.md — Evidence-Based Module & Layer Status (CareerPilot V2 Upgrade)

**Audit Date:** 2026-12-18  
**Status Legend (Strict — Blueprint §19 Rule 3):**  
`NOT STARTED` | `IMPLEMENTED` | `PARTIALLY IMPLEMENTED` | `TESTED` | `VERIFIED COMPLETE` | `BLOCKED` | `NOT VERIFIED`

> **Audit Integrity Note:**  
> - **Verified Local Suite (`39/39` pass):** `npx tsx --test src/lib/matching.test.ts src/lib/safety.test.ts src/lib/jobIntelligence.test.ts src/lib/atsAudit.test.ts src/lib/careerAnalytics.test.ts src/lib/hrContactExtraction.test.ts server/ai/evals.test.ts server/app.test.ts` (`39` tests, `0` failures).  
> - **Typecheck & Build:** `npm run lint` (`tsc --noEmit`) and `vite build` pass with exit code `0`.  
> - **Gmail OAuth Integration:** Approved & configured client-side via Firebase Auth Google OAuth (`firebase-applet-config.json`, `src/lib/gmail.ts`, `src/lib/gmailMime.ts`); live Google account popup OAuth exchange requires interactive user browser sign-in (`NOT VERIFIED` automatically in headless container).  
> - **Cloud Database Boundary (`NOT VERIFIED`):** V1 schema (`/supabase/schema.sql` + `001_option_a_hardening.sql`) is live (`supabase_schema_ready: true`), whereas V2 additive migration (`/supabase/migrations/002_careerpilot_v2.sql`) requires execution in the Supabase SQL Editor (`NOT VERIFIED` against live remote Postgres). Code handles pre-migration `PGRST205` gracefully via `503 schema_not_initialized` UI notices rather than crashing.

---

## 1. System Layer Summary (CareerPilot V2 Current State)

| Layer | Status | Exact Code / Schema / Test Evidence | Remaining Gaps / Blockers |
| --- | --- | --- | --- |
| **Frontend UI & Routing** | `TESTED` | `src/App.tsx`, `src/components/Shell.tsx` (primary `Find Jobs` CTA, job-seeker nav without prominent `Paste Job`), `src/components/HomeAndJobs.tsx` (`Sync Live Jobs`, `Apply on Site`), `src/components/ApplicationsView.tsx`, `src/components/OutreachView.tsx` (Gmail Connect/Sign in with Google, `Discover Live HR Contacts`, `Save Draft to Gmail`, confirmed `Send via Gmail` modal), `src/components/GrowthView.tsx`, `src/components/ProfileReportsLegal.tsx` (Connected Email + ATS Audit + Admin Sources), `src/components/OnboardingFlow.tsx` | Live interactive Google OAuth popup + remote Supabase Auth/Postgres post-`002_careerpilot_v2.sql` click-through remain `NOT VERIFIED` |
| **Backend API & Middleware** | `TESTED` | `server.ts` (`ensureLiveJobsWarmup` on boot), `api/index.ts`, `server/app.ts` (`POST /api/contacts/discover-live`, `POST /api/outreach/:id/mark-sent-gmail`, `POST /api/jobs/ingest` dual shape + V1/V2 routes), `server/validation.ts`, `server/securityMiddleware.ts`, `server/pdfGenerator.ts`; `39/39` tests pass | `SENTRY_DSN` telemetry SDK wiring deferred (`SEC-017` LOW) |
| **Authentication & Ownership** | `TESTED` | `server/auth.ts` (`RS256`/`ES256`/`EdDSA` JWKS verification + dev-only HS256 demo returning `404` in production), `src/lib/gmail.ts` (client-side Firebase Google OAuth holding tokens in JS memory only), `requireAdmin` returning `404` to non-admins; verified in `server/app.test.ts` | Live Supabase Auth sign-in, two-user live cloud RLS check, live Google OAuth popup, and `auth.admin.deleteUser` remain `NOT VERIFIED` |
| **Database & Persistence** | `PARTIALLY IMPLEMENTED` | `server/repository.ts` (`SupabasePostgresRepository`, `IsolatedDevMemoryRepository`, `UnavailableRepository`, `upsertExtractedContacts`), `/supabase/schema.sql`, `/supabase/migrations/001_option_a_hardening.sql`, `/supabase/migrations/002_careerpilot_v2.sql` | Remote Supabase execution of `/supabase/migrations/002_careerpilot_v2.sql` is `NOT VERIFIED` until SQL is applied in Supabase Dashboard |
| **AI & Prompt Guardrails** | `TESTED` | `server/ai/provider.ts` (`MODEL_ID = 'gemini-4-hydrogen'`, `GeminiLLMProvider`, `FakeLLMProvider`), `server/ai/privacy.ts` (`ALLOW_REAL_PII_TO_LLM=false`), `server/ai/workflows.ts` (`@langchain/langgraph`), `server/ai/checkpointer.ts`, `server/ai/evals.test.ts` | Real-API Gemini calls not executed in offline CI (`FakeLLMProvider` used in `evals.test.ts` and `app.test.ts`) |
| **Ingestion & Matching** | `TESTED` | `server/ingestion.ts` (`Greenhouse`, `Lever`, `Ashby`, `Remotive`, `Arbeitnow`, startup `ensureLiveJobsWarmup`, `discoverLiveHrContactsFromJobs`, redirect-safe SSRF `verifyJobUrlLiveness`, canonical fingerprint dedup), `src/lib/hrContactExtraction.ts`, `src/lib/matching.ts` (`match-1.0`) | Live scheduled cron run via GitHub Actions `NOT VERIFIED` (no `.git` directory in container) |
| **Testing & CI/CD** | `TESTED` | `39/39` tests via `npx tsx --test` (incl. `src/lib/hrContactExtraction.test.ts` & extended `server/app.test.ts`), `tsc --noEmit` clean, `vite build` clean, `/.github/workflows/ci.yml`, `/.github/workflows/ingest.yml` | Remote GitHub Actions execution `NOT VERIFIED` |

---

## 2. Blueprint Modules (`M01`–`M14`) Detailed Status

| Module | Phase | Status | Verified Code & Tests | Remaining Gaps / Blockers |
| --- | --- | --- | --- | --- |
| **M01 — Foundation & Shell** | `P0` | `TESTED` | `server.ts`, `api/index.ts`, `server/securityMiddleware.ts`, `server/logger.ts`, `src/components/Shell.tsx` (`Find Jobs` CTA, job-seeker primary nav), `ci.yml` | Approved Option A unified Vite+Express deployment (`DECISIONS.md`) |
| **M02 — Auth, Consent & Ownership** | `P0` | `TESTED` | `server/auth.ts`, `AuthGate.tsx`, `POST /api/consents`, `/auth/callback`, `app.test.ts` Test #1 | Live Supabase Auth token + RLS verification in cloud pending interactive user test |
| **M03 — Onboarding** | `P0` | `TESTED` | `src/components/OnboardingFlow.tsx` (incl. `remotive` & `arbeitnow` source toggles), `SchemaSetupPanel.tsx` | Live Supabase Storage PDF resume step inside onboarding not yet smoke-tested against cloud bucket |
| **M04 — Resume Intelligence** | `P0` | `TESTED` | `src/lib/resumeGuard.ts`, `src/lib/atsAudit.ts` (`auditResumeForAts`), `server/pdfGenerator.ts`, `/resumes/:id/ats-audit`, `/applications/:id/tailor-cv`, `ProfileReportsLegal.tsx` | Live Supabase persistence of `tailored_resume_versions` depends on applying `002_careerpilot_v2.sql` |
| **M05 — Profile, Preferences & Settings** | `P0` | `TESTED` | `ProfileReportsLegal.tsx` (incl. Connected Email Gmail status card), strict Zod `/api/preferences` (`remotive`/`arbeitnow`) & `/api/settings` | Complete for V2 baseline |
| **M06 — Job Ingestion** | `P0` | `TESTED` | `server/ingestion.ts` (`Greenhouse`, `Lever`, `Ashby`, `Remotive`, `Arbeitnow`, `ensureLiveJobsWarmup`, SSRF URL guard, circuit breakers, canonical repost dedup), `AdminModerationView`, `app.test.ts` Test #6 & #10 | External scheduled cron trigger remains `NOT VERIFIED` |
| **M07 — Job Feed & Detail** | `P0` | `TESTED` | `HomeAndJobs.tsx` (`Sync Live Jobs` auto-sync fallback & button, direct `Apply on Site` links, freshness/liveness badges, A–H deep eval, discreet secondary external URL scoring link) | Live DB evaluation persistence (`job_evaluations`) depends on `002_careerpilot_v2.sql` |
| **M08 — Deterministic Matching & External URL Utility** | `P0` | `TESTED` | `src/lib/matching.ts` (`match-1.0`, `10/10` tests), `src/lib/jobIntelligence.ts` (`5/5` pass), `PasteJobView` retitled `Score an External Job URL` | Complete for V2 deterministic baseline |
| **M09 — Application Kit & Fact-Check** | `P0` | `TESTED` | `verifyKitClaimsDeterministic`, `verifyTailoredResumeClaims` (`src/lib/resumeGuard.ts`), `server/ai/workflows.ts`, `ApplicationsView.tsx` | Complete |
| **M10 — Tracker, Follow-Ups, Interview Prep & Growth** | `P0`/`P2` | `TESTED` | `src/lib/stateMachines.ts`, `src/lib/careerAnalytics.ts`, `ApplicationsView.tsx`, `HomeAndJobs.tsx`, `GrowthView.tsx` | Live Postgres persistence of V2 tables awaits `002_careerpilot_v2.sql` |
| **M11 — Outreach & Connected Gmail** | `P1` | `TESTED` | `OutreachView.tsx` (`Email` & `LinkedIn Note <=300 chars`, Gmail Connect/Save Draft/Confirm Send modal), `src/lib/gmail.ts`, `src/lib/gmailMime.ts`, `POST /api/outreach/prepare`, `PATCH`, `mark-opened`, `mark-sent`, `mark-sent-gmail`, `verifyOutreachDraftClaims` (`SEC-013` parity fixed & tested in `app.test.ts` & `hrContactExtraction.test.ts`) | Interactive Google OAuth popup flow in user browser (`NOT VERIFIED` headlessly) |
| **M12 — Recruiter Contacts & Verbatim Live Extraction** | `P1` | `TESTED` | `src/lib/hrContactExtraction.ts`, `POST /api/contacts/discover-live`, `upsertExtractedContacts` (dedup + invalid preserve), `POST /api/contacts` Bengaluru validation (`422` in `app.test.ts`), `safeExternalHref` | 90-day staleness sweep unscheduled in live runtime |
| **M13 — Reports & Quality** | `P1` | `TESTED` | `/api/public-reports`, `/api/reports`, `/api/admin/reports` (`404` non-admin conceal), `/api/admin/sources`, `AdminModerationView` | Live moderator triage against cloud DB pending |
| **M14 — Account, Export, Delete & Legal** | `P0`/`P2` | `TESTED` | `GET /api/account/export`, `DELETE /api/account` (`202` idempotent), sign-out/delete clears Gmail memory token, legal views | Live `auth.admin.deleteUser` and JSON-export restore workflow remain `NOT VERIFIED` on live cloud user |

---

## 3. CareerPilot V2 Capability Upgrade Summary (`A`–`F`)

- **A. Job Discovery (`A1`–`A5`):** `TESTED` — Automatic multi-platform live scraping (`Greenhouse`, `Lever`, `Ashby`, `Remotive`, `Arbeitnow`), startup & feed-empty warmup, redirect-safe URL liveness (`verifyJobUrlLiveness`), canonical fingerprint repost dedup, freshness bands, ATS source circuit breakers & reliability scores, Admin `Permitted ATS Sources` UI.
- **B. Job Intelligence (`B1`–`B5`):** `TESTED` — Structured A–H job evaluation (`JobEvaluationBlocks`), requirement-level mapping & evidence quotes, overqualification/eligibility constraint analysis, posting legitimacy signals, explicit evaluation confidence & provenance.
- **C. Resume Intelligence (`C1`–`C5`):** `TESTED` — Deterministic `auditResumeForAts` (`ATS Resume Health Audit`), claim-verified `TailoredResumeVersion` drafts, pure-JS programmatic PDF builder (`server/pdfGenerator.ts`) gated by `verifyTailoredResumeClaims`, tailored cover letter paragraphs & provenance.
- **D. Career Management (`D1`–`D6`):** `TESTED` — Tracker with structured outcome/rejection taxonomy, automated follow-up cadences, verbatim HR email extraction (`hrContactExtraction.ts`, `/api/contacts/discover-live`), client-side Gmail OAuth draft saving and confirmed sending (`gmail.ts`, `/api/outreach/:id/mark-sent-gmail`), `email` + `linkedin_note` (`<=300` chars) outreach verified via `verifyOutreachDraftClaims`, company/role Interview Prep Packs, STAR+R Story Bank.
- **E. Career Growth (`E1`–`E5`):** `TESTED` — Deterministic funnel/rejection analytics (`careerAnalytics.ts`), priority-weighted recurring missing skills, targeted learning modules, portfolio project recommendations, and 30/60/90-day career roadmap (`GrowthView.tsx`).
- **F. Engineering Quality (`F1`–`F6`):** `TESTED` — `39/39` automated tests pass, `tsc --noEmit` & `vite build` clean; live cloud `002_careerpilot_v2.sql` execution and interactive Google OAuth popup remain `NOT VERIFIED`.
