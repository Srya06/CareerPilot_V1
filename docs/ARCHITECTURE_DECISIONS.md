# ARCHITECTURE_DECISIONS.md — CareerPilot V1 Baseline & V2 Upgrade ADRs

**Authority Note:** CareerPilot's approved stack (**React 19 + Vite 8.3 + TypeScript**, **Node.js + Express 4 + TypeScript**, **Supabase PostgreSQL**, **Supabase Auth**, **Private Supabase Storage**, and **Gemini API via `LLMProvider` abstraction + `@langchain/langgraph`**) is authoritative. Capabilities inspired by `career-ops-hq/career-ops` are adapted into this architecture rather than copying CLI markdown files, local TSV logs, or standalone headless-browser scripts.

*(See `/docs/DECISIONS.md` for initial Option A historical context; this document consolidates V1 baseline truths and establishes V2 ADRs `ADR-007`..`ADR-013`.)*

---

## Decision Status Legend
- `APPROVED (BASELINE)` — Implemented and verified in CareerPilot V1 (`23/23` tests passing).
- `PROPOSED` — V2 architecture decision awaiting user sign-off before code implementation.

---

## 1. Consolidated V1 Authoritative ADRs (`ADR-001`..`ADR-006`)

### ADR-001: Hardened Express 4 + TypeScript Modular API (`/api/*`)
- **Status:** `APPROVED (BASELINE)`
- **Evidence:** `server.ts`, `api/index.ts`, `server/app.ts`, `server/validation.ts`, `server/securityMiddleware.ts`, `server/config.ts`, `server/logger.ts`.
- **Rule:** Keep single-repo Vercel serverless Express deployment (`/api/*`); all middleware touching async repositories must explicitly catch/forward errors via `try/catch` / `asyncHandler` (`SEC-012`).

### ADR-002: React 19 + Vite 8.3 SPA with Scripted Onboarding & Safe Routing
- **Status:** `APPROVED (BASELINE)`
- **Evidence:** `src/App.tsx`, `src/components/OnboardingFlow.tsx`, `src/components/HomeAndJobs.tsx`, `src/components/ApplicationsView.tsx`, `src/components/OutreachView.tsx`, `src/components/ProfileReportsLegal.tsx`, `src/components/SchemaSetupPanel.tsx`, `src/lib/urlSafety.ts`.

### ADR-003: Authoritative PostgreSQL (`SupabasePostgresRepository`) + Private Storage
- **Status:** `APPROVED (BASELINE)` *(Corrected File Path)*
- **Evidence:** `server/repository.ts`, `/supabase/schema.sql` (`28` tables + RLS + private `resumes` bucket), `/supabase/migrations/001_option_a_hardening.sql`.
- **Rule:** Zero runtime reads/writes to `data/store.json`. Fail closed in production (`UnavailableProductionRepository` HTTP `503`) if Supabase credentials are missing, or `503 schema_not_initialized` if schema cache misses (`PGRST205`/`42P01`).

### ADR-004: `LLMProvider` (`gemini-4-hydrogen`) + `@langchain/langgraph` + `ALLOW_REAL_PII_TO_LLM=false`
- **Status:** `APPROVED (BASELINE)` *(Corrected Model ID)*
- **Evidence:** `server/ai/provider.ts` (`MODEL_ID = 'gemini-4-hydrogen'`), `server/ai/privacy.ts`, `server/ai/workflows.ts`, `server/ai/checkpointer.ts`, `server/ai/evals.test.ts` (`3/3` pass).
- **Rule:** All LLM calls flow through `LLMProvider` + `ai_runs` budget accounting (`20/user/day`, `500/global/day`); PII scrubbed by default; search tools (`google_search`) forbidden.

### ADR-005: Strict ATS Ingestion Allowlist & Unbypassable Fact-Check Gate
- **Status:** `APPROVED (BASELINE)`
- **Evidence:** `server/ingestion.ts` (Ashby/Greenhouse/Lever allowlist, 2-miss expiry), `src/lib/resumeGuard.ts` (`verifyKitClaimsDeterministic`), `src/lib/matching.ts` (`match-1.0`).
- **Rule:** `override_fact_check` remains permanently forbidden (`422` enforced when failed).

### ADR-006: `P1` Outreach Scope Lock (Bengaluru-Only Compose Flow)
- **Status:** `APPROVED (BASELINE — Step 1)`
- **Evidence:** `POST /api/contacts`, `POST /api/outreach/prepare`, `OutreachView.tsx`. Direct Gmail OAuth sending remains deferred behind `H4`.

---

## 2. Proposed CareerPilot V2 ADRs (`ADR-007`..`ADR-013`)

### ADR-007: Adapting Career-Ops A–H Evaluation into `@langchain/langgraph` + `GeminiLLMProvider` (No Agent CLI / Filesystem State)
- **Status:** `PROPOSED`
- **Context:** Career-Ops implements rich Blocks `A–H` evaluation (`modes/oferta.md`) using interactive AI CLI slash commands reading/writing local markdown files (`reports/*.md`, `data/*.tsv`).
- **Decision:** Translate Blocks `A–H` into a typed `JobEvaluationGraph` inside `server/ai/workflows.ts` backed by `LLMProvider.evaluateJobDeep(...)` (`gemini-4-hydrogen` / `FakeLLMProvider`), persisted in a new Postgres table `job_evaluations` (`user_id`, `job_id`, `resume_id`, RLS owner-scoped), checkpointed in `langgraph_checkpoints`, and counted against `ai_runs`.
- **Forbidden Patterns from Reference:** No shelling out to external agent CLIs, no flat markdown/TSV persistence, no Playwright scraping of unauthorized job sites.

### ADR-008: Strict Separation of Deterministic Eligibility/Score (`match-1.0`) vs Qualitative LLM A–H Evaluation
- **Status:** `PROPOSED`
- **Context:** Career-Ops scores jobs `1–5` holistically via LLM (`>= 4.5` threshold) and mixes qualitative rationale with gating. CareerPilot already has a deterministic, audited `0–100` scoring engine (`src/lib/matching.ts`, `10/10` tests).
- **Decision:** Keep `src/lib/matching.ts` (`match-1.0`) as the **sole deterministic ranking and eligibility engine** (`eligible` / `not_eligible` / `unknown`, numeric `0–100` score or `null`). Store Career-Ops-inspired structured evaluation (`grade_1_to_5`, `verdict`, `blocks A..H`, `legitimacy_signals`, `confidence`) in `job_evaluations` as a deep-dive advisory artifact triggered per job (`POST /api/jobs/:id/evaluate`), never mutating deterministic `matches.score`.

### ADR-009: Job Discovery Hygiene — Safe Liveness Verification, Canonical Repost Dedup & Freshness Decay
- **Status:** `PROPOSED`
- **Context:** CareerPilot currently checks `missed_cycles >= 2` per board (`id = ${source}-${token}-${external_id}`) and lacks cross-board repost detection (`dedup-tracker.mjs`), active pasted-URL HTTP checks (`check-liveness.mjs`), and freshness scoring/badges.
- **Decision:**
  1. Add canonical fingerprint column `canonical_fingerprint` (`sha256(normalize(company) + '|' + normalize(title) + '|' + normalize(city))`) + `repost_group_id` on `jobs` so duplicate reposts across Ashby/Greenhouse/Lever/pasted boards collapse cleanly in feed queries without dropping source provenance.
  2. Add SSRF-hardened single-job liveness verifier (`verifyJobUrlLiveness`) using `validateSafeExternalFetchUrl` + `redirect: 'manual'` (`<= 2` allowlisted hops), `5s` timeout, `<= 256 KB` read cap, and explicit closed-posting markers (`"job not found"`, `"no longer accepting"`, HTTP `404`/`410`). Persist `liveness_status` & `liveness_checked_at` on `jobs`.
  3. Add freshness age classification (`fresh_7d`, `recent_14d`, `aging_30d`, `stale_gt_30d`) surfaced in UI and used as an optional sort/decay signal (never overwriting deterministic match score).

### ADR-010: Tailored ATS CV PDF Generation & Deterministic ATS Structure Audit (Zero-Headless-HTML)
- **Status:** `PROPOSED`
- **Context:** Career-Ops builds tailored HTML resumes and prints them with Puppeteer (`generate-pdf.mjs`), which creates XSS/SSRF risks and heavy binary dependencies unsuitable for Vercel serverless functions.
- **Decision:**
  1. Implement deterministic ATS structure/keyword auditor (`src/lib/atsAudit.ts`) checking section detection, text density, keyword coverage vs JD `skills_required`/`skills_preferred`, contact hygiene, and formatting warnings.
  2. Implement tailored CV draft composer (`tailored_resume_versions` table) generating job-targeted summary + reordered/tailored bullets strictly grounded in confirmed `CandidateFact[]` and verified by `verifyKitClaimsDeterministic` (mandatory pass before export).
  3. Render downloadable ATS-clean single-column PDF directly in pure JS/TS (`pdfkit` or deterministic PDF writer library running inside Vercel Node runtime) — **zero** Puppeteer/Chromium runtime, zero raw HTML interpolation, zero external CSS/font network calls (`SEC-015`).

### ADR-011: Human-Confirmed Follow-Up Cadences & Grounded STAR+R Interview Prep Workspace
- **Status:** `PROPOSED`
- **Context:** CareerPilot tracks application & outreach states but lacks scheduled follow-up reminders (`follow-ups.md`), structured outcome reasons, and interview preparation (`modes/interview-prep.md`).
- **Decision:**
  1. Add `follow_ups` table (`user_id`, `application_id` or `outreach_id`, `due_at`, `cadence_step`, `status: pending|snoozed|completed|dismissed`, `draft_note`) automatically seeded on `'submitted_confirmed'` (`+5d`, `+12d`) and `'sent'` outreach (`+4d`, `+10d`), with manual in-app reminders and draft follow-up templates (user confirms send; zero automated emails).
  2. Extend `applications` with structured `outcome_reason`, `outcome_stage`, and `outcome_notes` (captured via non-breaking optional modal/fields when transitioning to `rejected`/`offer`/`withdrawn`).
  3. Add `interview_prep_packs` & `star_stories` tables storing company/role round breakdowns, grounded behavioral/technical questions, and candidate STAR+R stories tied explicitly to `fact_ids[]` and audited against unverified claims.

### ADR-012: Deterministic Career Growth & Rejection Analytics Engine
- **Status:** `PROPOSED`
- **Context:** Users receive rejections without visibility into funnel drop-off rates or recurring missing skill patterns across applications.
- **Decision:** Build a deterministic analytics aggregator (`GET /api/analytics/career-growth`) computing application conversion funnel, rejection-stage breakdown, and cross-job recurring `missing_skills` frequency from existing `applications`, `application_events`, and `matches` tables. Layer an optional `GeminiLLMProvider` roadmap generator (`career_roadmaps` table) strictly constrained to top recurring missing skills + user's confirmed baseline skills, marking external learning/project links as verification-pending guidance rather than claiming job guarantees.

### ADR-013: Production Observability, Automated E2E CI & Restore Drills
- **Status:** `PROPOSED`
- **Decision:** Wire `@sentry/node` / `@sentry/react` conditionally when `SENTRY_DSN` / `VITE_SENTRY_DSN` are configured (using `redactString()` scrubbing hook), add `"test"` script to `package.json`, add Playwright smoke E2E CI job against `IsolatedDevMemoryRepository`, and provide an audited `POST /api/account/restore` (dry-run validated) or restore CLI script matching `GET /api/account/export`.
