# V2_IMPLEMENTATION_STATUS.md — Master Feature Matrix & Product Scorecard

**Audit Date:** 2026-12-19 (Phase 0 Read-Only Baseline)  
**Allowed Status Labels (Part C6):** `Planned` | `Implemented` | `Locally tested` | `Integration tested` | `Externally configured` | `Live verified`  
*(Note: Existing V1 baseline docs remain preserved unmodified under `/docs/IMPLEMENTATION_STATUS.md`.)*

---

## 1. Master Feature Matrix (Current Verified Reality vs V2 Target)

| Domain / Capability | Current Status | Code / Schema / Test Evidence | Missing / Next Gap | Target Phase |
| --- | --- | --- | --- | --- |
| **Auth & Ownership (Supabase JWKS, demo blocked in prod, admin 404 gate)** | `Integration tested` *(Live Email/Password UI `Externally configured`; Google OAuth `false`)* | `server/auth.ts`, `src/components/AuthGate.tsx`, `server/app.test.ts` Test #1, live `/api/auth/config` | Live two-user cloud RLS test; enable Google provider in Supabase if desired | Phase 1 |
| **Consent Gate, Export & Account Deletion** | `Integration tested` | `POST /api/consents`, `GET /api/account/export`, `DELETE /api/account`, `app.test.ts` | Verify `auth.admin.deleteUser` on dedicated dev Supabase project | Phase 1 |
| **Feature-Flag Registry (Backend-Enforced)** | `Locally tested` | `server/featureFlags.ts`, `server/featureFlags.test.ts`, `GET /api/v2/flags`, `GET /api/auth/config` (`feature_flags`) | Defaults `true` so labs run immediately; independently shut off via env `=false` returning `404 feature_disabled` | Phase 1 |
| **Observability (Structured Logs + Sentry)** | `Implemented` (logs) / `Planned` (Sentry SDK) | `server/logger.ts`; `SENTRY_DSN` in `.env.example` & `server/config.ts` | Wire Sentry SDK with strict PII scrubbing when approved (`SENTRY_DSN` deferred by user) | Phase 1 |
| **CI/CD Pipeline Hygiene** | `Locally tested` | `.github/workflows/ci.yml` (`run: npm test`), `package.json` (all 15 test suites) | Verify remote GitHub Actions run after pushing snapshot | Phase 1 |
| **Job Discovery — Greenhouse, Lever, Ashby, Remotive, Arbeitnow** | `Live verified` (138 active jobs in `/api/health`) | `server/ingestion.ts`, live `/api/health` (`jobs_count: 138`) | Fix `job_sources.source_type` SQL check constraint drift (`remotive`, `arbeitnow`) via additive migration | Phase 2 |
| **Job Discovery — Workday, BambooHR, Teamtailor, Breezy, SmartRecruiters, Recruitee** | `Planned` | Not in `server/ingestion.ts` | Investigate official public JSON endpoints & ToS/robots.txt; build plugin provider registry | Phase 2 |
| **Job Liveness, Freshness, Canonical Dedup & Legitimacy Signals** | `Integration tested` | `src/lib/jobIntelligence.ts`, `server/ingestion.ts`, `jobIntelligence.test.ts` (5/5), `app.test.ts` | Verification history table, cross-source linked source references table (never drop provenance) | Phase 2 / 3 |
| **Explainable Matching (`match-1.0`) & Eligibility** | `Integration tested` | `src/lib/matching.ts`, `matching.test.ts` (10/10) | Mandatory/preferred/inferred/unknown tags + user-editable match feedback loop | Phase 3 |
| **Structured A–H Job Evaluation** | `Integration tested` (fallback path if V2 table missing) | `server/ai/workflows.ts` (`runJobEvaluationWorkflow`), `server/app.ts` `/jobs/:id/evaluation` | Apply `002_careerpilot_v2.sql` on dev DB for live Postgres persistence | Phase 3 |
| **Job Trust Index (Transparent Score + Evidence Split)** | `Locally tested` | `src/lib/jobTrust.ts`, `src/lib/jobTrust.test.ts`, `TrustAndNetworkView.tsx`, `/api/v2/jobs/trust-index` | Apply `004_careerpilot_os_innovations.sql` on dev DB for historical verification log persistence | Phase 3 |
| **Shared Job Intelligence Network (Anonymized Reports + Moderation)** | `Integration tested` (single-report baseline) | `/api/public-reports`, `/api/reports`, `/api/admin/reports`, `AdminModerationView` | Aggregated anonymized freshness/trust signals, anti-brigading weights, correction workflow | Phase 3 |
| **Resume Fact Provenance, Evidence Guard & ATS Audit** | `Integration tested` | `src/lib/resumeGuard.ts`, `src/lib/atsAudit.ts`, `atsAudit.test.ts` (2/2), `safety.test.ts` | Extend into full Evidence-Based Skill Graph | Phase 4 |
| **Tailored Resume Versions + Pure-JS ATS PDF** | `Integration tested` | `server/pdfGenerator.ts`, `POST /api/applications/:id/tailored-cv`, `app.test.ts` | Persist versions in cloud DB after `002_careerpilot_v2.sql` | Phase 4 / 5 |
| **Career Digital Twin** | `Locally tested` | `src/lib/careerTwin.ts`, `src/lib/careerTwin.test.ts`, `CareerTwinView.tsx`, `/api/v2/twin` | Apply `004_careerpilot_os_innovations.sql` for saved readiness snapshots | Phase 4 |
| **Evidence-Based Skill Graph** | `Locally tested` | `src/lib/careerTwin.ts` (`buildEvidenceSkillGraph`), `CareerTwinView.tsx` (table, SVG graph, claim audit), `/api/v2/skill-graph` | Optional permitted GitHub proof importer | Phase 4 |
| **Application Tracker, Outcome Taxonomy & Follow-Ups** | `Integration tested` | `src/lib/stateMachines.ts`, `ApplicationsView.tsx`, `/api/follow-ups` | Correlate resume version & source performance (`Application Intelligence` dashboard) | Phase 5 |
| **Application Intelligence (Conversion & Correlation Dashboard)** | `Locally tested` | `src/lib/applicationIntelligence.ts`, `applicationIntelligence.test.ts`, `AppIntelligenceSection.tsx` in `GrowthView.tsx` | Populate real-world outcomes to clear `n < 5` uncertainty badges | Phase 5 |
| **Gmail Integration (Draft & Confirmed Send)** | `Implemented` / `Locally tested` (MIME+error unit tests) / **NOT VERIFIED** live popup | `src/lib/gmail.ts`, `src/lib/gmailMime.ts`, `OutreachView.tsx`, `hrContactExtraction.test.ts` | Keep current `gmail.compose` + `gmail.send` intact; request approval before adding `gmail.readonly` for reply/interview/rejection sync | Phase 5 |
| **Recruiter Outreach & Live Verbatim HR Extraction** | `Integration tested` | `src/lib/hrContactExtraction.ts`, `POST /api/contacts/discover-live`, `SEC-013` claim guard | 90-day staleness sweep + opt-in reply classification | Phase 5 |
| **Career Autopilot (Automation Registry, Scheduler, Locks, Notifications)** | `Locally tested` | `server/autopilot.ts`, `server/autopilot.test.ts`, `AutopilotView.tsx`, `/api/v2/autopilot` | Durable DB lock/log tables in `004_careerpilot_os_innovations.sql`; `recruiter_reply_check` locked pending `gmail.readonly` | Phase 6 |
| **Interview Prep Packs & STAR+R Bank** | `Integration tested` (graceful `persisted: false` fallback) | `server/ai/workflows.ts` (`runInterviewPrepWorkflow`), `/api/applications/:id/interview-prep`, `/api/star-stories` | Upgrade to interactive mock interviews, rubric answer scoring, question history (`Interview Lab`) | Phase 7 |
| **Interview Intelligence Lab (Interactive Mock + Rubric Coach)** | `Locally tested` | `src/lib/interviewLab.ts`, `interviewLab.test.ts`, `InterviewLabView.tsx`, `/api/v2/interview-lab/*` | Apply `004_careerpilot_os_innovations.sql` for cross-session cloud persistence | Phase 7 |
| **Career Growth & 30/60/90 Roadmap** | `Integration tested` + browser-verified (`localStorage` cache) | `GrowthView.tsx`, `src/lib/careerAnalytics.ts`, `/api/analytics/roadmap` | Cloud persistence after `002_careerpilot_v2.sql` + longitudinal skill-progress tracking | Phase 4 / 9 |
| **Local-First Career Workspace (Offline Cache + Conflict Sync)** | `Locally tested` | `src/lib/localWorkspace.ts`, `localWorkspace.test.ts`, `OfflineWorkspaceBar.tsx` | Optional cloud sync against `career_workspace_notes` once `004` is applied | Phase 8 |
| **Provider / Integration Registry & Event Bus** | `Locally tested` | `server/providerRegistry.ts`, `/api/v2/providers`, `/api/v2/ecosystem/events` | Per-tenant legal/robots review for the 6 planned adapters | Phase 9 |
| **AI Evaluation Framework (Regression Dataset, Cost, Latency)** | `Locally tested` (unit evals with `FakeLLMProvider`) | `server/ai/evals.test.ts`, `ai_runs` table | Representative regression suite, real-API benchmark harness (with user approval for spend), prompt versioning | Phase 10 |

---

## 2. Phase 0 Honest Product Scorecard (Evidence-Backed — Never Auto-10/10)

| Dimension | Baseline Score | Target | Evidence & Primary Gap to 10/10 |
| --- | ---: | ---: | --- |
| Core functionality | **7.5/10** | 10/10 | Full V1+V2 core works (`41/41` tests, 138 live jobs), but cloud V2 tables (`002`) remain unverified remotely. |
| Job discovery reliability | **6.5/10** | 10/10 | 5 live sources + circuit breakers + SSRF liveness guard; missing `job_sources` SQL check constraint update and additional ATS adapters (Workday/SmartRecruiters/etc.). |
| Job matching quality | **7.5/10** | 10/10 | Audited `match-1.0` (10/10 tests) + separate A–H eval; needs mandatory/preferred/inferred/unknown granularity and feedback-tuned evidence graph. |
| Resume intelligence | **7.5/10** | 10/10 | Strong provenance, claim blocker, ATS audit, pure-JS PDF; needs Evidence-Based Skill Graph & GitHub/assessment proof linking. |
| Automation reliability | **3.5/10** | 10/10 | Only 6h ingest cron & boot warmup; no user-facing Career Autopilot registry, locking, retries, dead-letter queue, or notification center yet. |
| AI quality | **6.5/10** | 10/10 | Strong anti-hallucination deterministic guards + PII scrubbing; needs offline/live golden eval dataset, token/cost telemetry, and prompt versioning. |
| Security and privacy | **7.5/10** | 10/10 | Strong headers, JWKS pin, RLS DDL, default `ALLOW_REAL_PII_TO_LLM=false`, pure-JS PDF, memory-only Gmail token; needs live 2-user cloud RLS audit, `data/` cleanup, and Sentry PII-scrubbed monitoring. |
| User experience | **7.5/10** | 10/10 | Clean calm design, mobile nav, above-the-fold Growth roadmap, graceful disabled-Google auth UX; needs unified command center for Digital Twin, Autopilot, and Notifications. |
| Performance | **6.5/10** | 10/10 | Fast Vite build (`861ms`); main JS chunk is `1.11 MB` (needs route-based lazy splitting) and no load testing yet. |
| Test coverage and reliability | **7.0/10** | 10/10 | 41/41 passing unit/integration tests; missing `hrContactExtraction.test.ts` in `ci.yml`, no automated Playwright CI E2E job yet. |
| Product differentiation | **5.5/10** | 10/10 | Anti-hallucination provenance & live India early-career focus are genuine seeds; signature moats (Digital Twin, Skill Graph, Job Trust Index, Autopilot, Interview Lab) are still planned. |
| Production readiness | **5.5/10** | 10/10 | Live V1 Supabase works, `demo_auth_enabled=false`; blocked on Git snapshot/branching, dev-vs-prod DB separation, `002` migration verification, Sentry, CI sync, and load/recovery drills. |

---

## 3. External Configuration & Deployment Blockers (Current)

1. **No `.git/` repository inside container** — Push/tag current working baseline (`v1-protected-baseline`) externally before Phase 1 code edits.
2. **Dev vs Prod Supabase DB separation unconfirmed** — Verify separate dev project before applying `002_careerpilot_v2.sql` or any new Phase 1+ migrations.
3. **Google OAuth Provider disabled in Supabase Auth** (`google_oauth_enabled: false`) — Optional toggle in Supabase Dashboard if Google sign-in alongside Email & Password is desired.
4. **Gmail read/sync scopes (`gmail.readonly`) not granted** — Only `gmail.compose` and `gmail.send` are authorized today. Explicit user approval + Google OAuth review required before adding inbox classification.
5. **Sentry DSN deferred by user** — Revisit when preparing production monitoring.
6. **Legacy `data/store.json` & `data/resumes/` on disk** — Unused by runtime; review/archive manually without letting automated scripts delete user data.

---

## 4. Post-V2 OS Verification Summary (2026-12-19)

- `npm test`: **53/53 passing** (all 41 baseline tests + 12 new V2 OS unit tests).
- `npm run lint` (`tsc --noEmit`): **0 errors**.
- `npm run build`: **Succeeded**.
- Live HTTP smoke check: `/api/health` `200 OK` (`jobs_count: 138`, `storage_mode: "supabase"`), `/api/auth/config` `200 OK` (includes `feature_flags`), `/api/v2/flags` `200 OK`, `/api/v2/twin` `401` unauthenticated.
- Headless Chromium (`1440×900`): Verified `/app/twin` (table + SVG graph), `/app/trust`, `/app/autopilot` (rule run), `/app/interview-lab` (rubric evaluation), and `/app/growth` (`AppIntelligenceSection`) with **0 console/page errors**.
- **Additive SQL Migrations Saved (File Only, NOT Applied Remotely):** `supabase/migrations/003_fix_job_sources_constraint.sql` and `supabase/migrations/004_careerpilot_os_innovations.sql`.

