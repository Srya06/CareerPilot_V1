# CAREERPILOT_V2_ROADMAP.md — Phased Upgrade Plan (CareerPilot V1 -> V2)

**Objective:** Upgrade CareerPilot V1 into CareerPilot V2 by adapting valuable capabilities from `career-ops-hq/career-ops` cleanly into CareerPilot's approved stack (**React 19 + Vite 8.3 + TS**, **Express 4 + TS**, **Supabase Postgres + Auth + Private Storage**, **Gemini API via `LLMProvider` + `@langchain/langgraph`**) **without replacing existing working features or breaking API contracts**.

**Strict Execution Order (TASK 3 Prioritization):**
1. Security & Data Integrity
2. Existing Architecture Stabilization
3. Job Intelligence & Discovery Hygiene
4. Matching & Structured Evaluation
5. Resume Intelligence
6. Career Management
7. Career Growth
8. Production Readiness

---

## 1. What We Do NOT Copy / Rebuild From Career-Ops
- **No external agent CLI / slash-command workflows:** All intelligence runs via server-side TypeScript `LLMProvider` + `@langchain/langgraph` (`server/ai/workflows.ts`), not local Claude/Codex/OpenCode markdown agents.
- **No local TSV/markdown persistence:** Everything persists in Supabase Postgres with RLS (`auth.uid() = user_id`), not `reports/*.md` or `data/scan-history.tsv`.
- **No Puppeteer HTML-to-PDF or uncontrolled scraping:** Pasted-URL liveness checks use SSRF-hardened `fetch` (`validateSafeExternalFetchUrl`); tailored PDFs use safe server-side pure-JS PDF generation (`ADR-010`).
- **No replacement of working V1 core:** Keep `server/ingestion.ts` ATS boards, `src/lib/matching.ts` (`match-1.0`), `src/lib/resumeGuard.ts`, `ApplicationsView` 10-state FSM, and `OutreachView` Bengaluru-only compose flow intact.

---

## 2. Phased Implementation Roadmap (One Approved Module at a Time)

### Phase 1 — Security & Data Integrity (`P0`)
- **Modules / Features:** `C2` (`SEC-013` Outreach claim-check parity), `F3`, `F6` base rules.
- **Scope:**
  - Wire `verifyKitClaimsDeterministic` into `POST /api/outreach/prepare`, `PATCH /api/outreach/:id`, and enforce fact-check gating on `POST /api/outreach/:id/mark-opened` & `mark-sent` (`SEC-013`).
  - Add `fact_check_json` column migration (`002_outreach_and_stabilization.sql`) + inline verification warning UI in `OutreachView.tsx`.
  - Add integration tests in `server/app.test.ts` + `src/lib/safety.test.ts`.

### Phase 2 — Existing Architecture Stabilization & Live Cloud Verification (`P0`/`P1`)
- **Modules / Features:** Live Supabase ingestion seeding (`jobs_count: 0` -> populated), `F1` (`npm test` script + cloud RLS/Storage/Auth smoke check), `M02`/`M04`/`M14` live verification.
- **Scope:**
  - Trigger initial `runIngestionCycle` against live Supabase Postgres (`jobs_count > 0`, `last_ingestion_at` populated).
  - Execute end-to-end live Supabase verification: signup/login JWT (`RS256`/`ES256`), private `resumes` bucket PDF upload + signed URL, two-user RLS isolation check, and `DELETE /api/account` (`auth.admin.deleteUser`) smoke verification.
  - Add `"test"` script in `package.json` matching `.github/workflows/ci.yml`.

### Phase 3 — Job Intelligence & Discovery Hygiene (`P1`/`P2`)
- **Modules / Features:** `A1` (Active URL Liveness), `A2` (Canonical Repost Dedup), `A3` (Freshness Decay & Filters), `A4` (Source Reliability & Circuit Breaker UI), `A5` (Board Probe Validator).
- **Scope:**
  - Schema migration `003_v2_job_discovery.sql`: `canonical_fingerprint`, `canonical_job_id`, `first_seen_at`, `repost_count`, `liveness_status`, `liveness_checked_at`, `liveness_http_status` on `jobs`; `last_yield_count`, `last_latency_ms`, `auto_disabled_at` on `job_sources`.
  - SSRF-safe `verifyJobUrlLiveness()` (`SEC-014`: `redirect: 'manual'`, `<= 2` hops, `5s` timeout, `256 KB` cap), `POST /api/jobs/:id/verify-liveness`, `POST /api/jobs/paste` optional live check.
  - Cross-source canonical dedup in `upsertIngestedJobs` & `listJobs()`; `src/lib/jobFreshness.ts` (`<7d`/`14d`/`30d`/`>30d stale`) + feed filters; `AdminModerationView` source health & board probe.

### Phase 4 — Matching & Structured A–H Evaluation (`P1`/`P2`)
- **Modules / Features:** `B1` (Structured A–H Job Evaluation), `B2` (Requirement-Level Matrix), `B3` (Explainable Breakdown Notes), `B4` (Max-Exp & Constraint Eligibility), `B5` (Posting Legitimacy & Confidence).
- **Scope:**
  - Schema migration `004_v2_job_evaluations.sql`: `job_evaluations` table (`user_id`, `job_id`, `resume_id`, `grade_1_to_5`, `verdict`, `blocks_json`, `confidence`, `provenance` + RLS); optional `max_exp`, `requirements_json`, `legitimacy_signals_json` on `jobs`.
  - `JobEvaluationGraph` (`server/ai/workflows.ts`) + `evaluateJobDeep` (`LLMProvider`) adhering strictly to `ADR-008` (never mutating `matches.score`) and `SEC-016` (XML delimiting, comp provenance labels, Eval Suite C adversarial tests).
  - Deep-dive `A–H` evaluation tabs & Requirement-vs-Proof table in `JobDetailView`.

### Phase 5 — Resume Intelligence Upgrade (`P2`/`P3`)
- **Modules / Features:** `C3` (ATS Parseability & JD-Keyword Audit), `C4` (Tailored Resume Versions + Safe Pure-JS PDF Download), `C5` (Cover Letter Tone & TXT Export).
- **Scope:**
  - Pure `src/lib/atsAudit.ts` (`GET /api/resumes/:id/ats-audit`) scoring structure, sections, and JD keyword coverage.
  - Schema migration `005_v2_tailored_resumes.sql`: `tailored_resume_versions` table with RLS + `fact_ids[]` & `fact_check_json`.
  - Safe server-side programmatic PDF compiler (`pdfkit` — `ADR-010`, `SEC-015`) emitting machine-readable ATS-clean PDFs gated strictly on `verifyKitClaimsDeterministic` (`GET /api/applications/:id/tailored-cv.pdf`).

### Phase 6 — Career Management Expansion (`P2`/`P3`)
- **Modules / Features:** `D2` (Follow-Up Planner), `D6` (Structured Outcome Reasons), `D4` (STAR+R Interview Prep), `D5` (Company-Specific Interview Questions), `D3` (LinkedIn `<=300` char note option + 90d staleness worker).
- **Scope:**
  - Schema migration `006_v2_career_management.sql`: `follow_ups`, `interview_prep_packs`, `star_stories` tables with RLS + `applications.outcome_reason`, `outcome_stage`, `outcome_recorded_at`, `offer_ctc_lpa`.
  - Auto-cadence scheduler hooks (`submitted_confirmed` -> `+5d` follow-up, `sent` outreach -> `+4d`, auto-dismiss on `rejected`/`offer`/`withdrawn`).
  - Interview Prep tab + STAR+R story builder grounded in `CandidateFact[]` inside `ApplicationsView.tsx`.

### Phase 7 — Career Growth & Analytics (`P2`/`P3`)
- **Modules / Features:** `E1` (Rejection Analytics), `E2` (Cross-Job Skill-Gap Heatmap), `E3` (Learning Recommendations), `E4` (Project Recommendations), `E5` (Career Progression Roadmap).
- **Scope:**
  - Pure deterministic `src/lib/careerAnalytics.ts` + `GET /api/analytics/career-growth` (funnel conversion, rejection-stage breakdown, aggregated `missing_skills` lift).
  - Schema migration `007_v2_career_growth.sql`: `career_roadmaps` table with RLS.
  - Optional AI roadmap generator constrained strictly to `E2` recurring gaps + confirmed baseline skills (`GrowthView.tsx`), with interactive 30/60/90-day milestones.

### Phase 8 — Production Readiness (`P2`/`P3`)
- **Modules / Features:** `F1`/`F2` (Playwright E2E in CI), `F4` (Sentry PII-scrubbed error capture + Admin metrics), `F5` (Verified PITR & GDPR Export Restore check).
- **Scope:**
  - Install & conditionally initialize `@sentry/node` / `@sentry/react` (strict PII `beforeSend` scrubbing) + `ci.yml` Playwright E2E gate.
  - Add `scripts/verify_backup_restore.ts` & admin metrics dashboard; complete live mobile + desktop production smoke checklist.

---

## 3. Dependencies & Risk Register

| Risk | Severity | Affected Phases | Mitigation |
| --- | --- | --- | --- |
| **Vercel Serverless Function Bundle & Timeout Limits** | High | Phases 4, 5, 6 | Avoid Chromium/Puppeteer (`ADR-010`); keep `evaluateJobDeep` / `interviewPrep` LLM calls bounded (`<15s`), structured JSON only, and budget-capped in `ai_runs`. |
| **SSRF / Redirect Bypass on Arbitrary Pasted URLs** | High | Phase 3 (`A1`) | Strict `validateSafeExternalFetchUrl`, `redirect: 'manual'` re-validating every hop (`<= 2`), `5s` timeout, `256 KB` body read cap (`SEC-014`). |
| **LLM Hallucination in Salary Bands, STAR Stories & Roadmaps** | High | Phases 4, 6, 7 | Deterministic post-verifiers (`verifyKitClaimsDeterministic`), XML JD isolation, mandatory `fact_ids[]`, explicit `market_estimate_unverified` labels (`SEC-016`). |
| **AI Cost / Quota Exhaustion Across New Features** | Medium | Phases 4, 6, 7 | Share existing `20/user/day` & `500/global/day` `ai_runs` budget + `Idempotency-Key` + DB caching (`unique(user_id, job_id, resume_id)` on `job_evaluations`). |
| **Live Supabase Schema Drift During Incremental Rollout** | Medium | Phases 1–7 | Ship sequential idempotent `/supabase/migrations/002_*.sql`..`007_*.sql` AND keep `/supabase/schema.sql` synchronized; never rely on implicit defaults without migration tests. |

---

## 4. Exact First Recommended Implementation Task (Ready for Approval)

### Task ID: `V2-T01` — Outreach Claim Verification Parity (`SEC-013` / `C2`) + Live Ingestion Sync Verification (`Phase 1 & 2 Kickoff`)
**Why First:** Closes the single highest-priority open application security gap (`SEC-013`, ensuring outreach drafts match Application Kits under §13.4 anti-hallucination guarantees) and resolves the live `jobs_count: 0` empty-feed state without changing any public API contracts or adding fragile dependencies.

### Exact Acceptance Criteria for `V2-T01`
1. **Outreach Claim Verification Enforcement (`server/app.ts`, `src/lib/resumeGuard.ts`, `src/components/OutreachView.tsx`):**
   - `POST /api/outreach/prepare` and `PATCH /api/outreach/:id` run `verifyKitClaimsDeterministic` on the outreach `subject + body` against the user's confirmed `CandidateFact[]` and persist `fact_check_json` (`passed`, `issues[]`).
   - `POST /api/outreach/:id/mark-opened` and `POST /api/outreach/:id/mark-sent` reject with HTTP `422` (`code: 'fact_check_failed'`) if `fact_check.passed !== true`, with zero override flag.
   - `OutreachView.tsx` clearly renders any `fact_check.issues[]` inline and disables `"Open in Mail App"` until user edits resolve the unverified claim/skill.
2. **Schema & Additive Migration Hygiene:**
   - `/supabase/migrations/002_outreach_fact_check.sql` (idempotent `alter table if exists public.outreach_messages add column if not exists fact_check_json jsonb`) and `/supabase/schema.sql` stay synchronized.
3. **Live Cloud Ingestion & Package Test Script:**
   - `"test"` script added to `package.json` (`tsx --test src/lib/matching.test.ts src/lib/safety.test.ts server/ai/evals.test.ts server/app.test.ts`).
   - Trigger live ingestion cycle (`POST /api/internal/ingest` or verified cycle) so `GET /api/health?refresh=1` reports `jobs_count > 0` and non-null `last_ingestion_at`.
4. **Verification Gate:**
   - New integration test in `server/app.test.ts` proves injecting an unconfirmed skill or exaggerated metric into an outreach draft blocks `mark-opened` (`422`), and editing it cleanly unblocks transition to `opened_externally`.
   - `npm run lint`, `npm test` (`24+/24+` pass), and `npm run build` all pass cleanly.
