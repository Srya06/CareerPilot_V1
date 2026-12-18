# FEATURE_GAP_ANALYSIS.md — CareerPilot V1 vs Career-Ops V2 Target (33 Features Across Categories A–F)

**Audit Rules Applied:**
1. Every feature status follows the strict evidence standard (`NOT STARTED`, `PARTIALLY IMPLEMENTED`, `IMPLEMENTED`, `TESTED`, `VERIFIED COMPLETE`, `BLOCKED`, `NOT VERIFIED`).
2. Existing working CareerPilot features are **preserved and never rebuilt**; V2 deltas only close gaps or adapt missing Career-Ops capabilities cleanly.
3. Exact Priority Ordering follows **TASK 3**: `(1) Security & data integrity` -> `(2) Existing architecture stabilization` -> `(3) Job intelligence / discovery` -> `(4) Matching & evaluation` -> `(5) Resume intelligence` -> `(6) Career management` -> `(7) Career growth` -> `(8) Production readiness`.

---

## Deduplication Summary: What CareerPilot Already Has (Do NOT Rebuild)
- **Approved ATS Multi-Board Ingestion (`server/ingestion.ts`):** Greenhouse, Lever, Ashby + 2-miss expiry + SSRF allowlist (`A4`, `A5` core) — do not replace with Career-Ops `scan.mjs` / `portals.yml` CLI script.
- **Deterministic Explainable Matching & Eligibility (`src/lib/matching.ts`):** 5-dimension weighted `0–100` scoring + `eligible`/`not_eligible`/`unknown` + quoted `CandidateFact` evidence (`B3`, `B4` core) — do not replace with LLM-only 1–5 scoring.
- **Resume Fact Provenance & Claim Guard (`src/lib/resumeGuard.ts`, `server/ai/workflows.ts`):** `filterParsedResumeByEvidence`, user confirmation gate, `verifyKitClaimsDeterministic`, unbypassable `fact_check` node (`C1`, `C2`, `C5`, `F6` core).
- **10-State Application Tracker & Bengaluru Recruiter Outreach (`src/lib/stateMachines.ts`, `ApplicationsView.tsx`, `OutreachView.tsx`):** Full FSM + manual confirmation + `application_events` + `outreach_messages` (`D1`, `D3` core).

---

## Category A — Job Discovery (`A1`–`A5`)

### `A1` — Job Liveness Verification
- **Existing implementation:** 2-miss expiry during scheduled ATS board sync (`missed_cycles >= 2` marks `is_active = false`), `last_verified_at` timestamp, and URL presence check inside `runQualityChecks`.
- **Exact file/function/API/schema evidence:** `server/repository.ts` (`upsertIngestedJobs` lines 900–975, `markJobsInactive` / `missed_cycles`); `server/ingestion.ts` (`runQualityChecks`); `/supabase/schema.sql` (`jobs.is_active`, `jobs.missed_cycles`, `jobs.last_verified_at`); `server/app.test.ts` Test #3.
- **Current implementation status:** `PARTIALLY IMPLEMENTED` (`TESTED` for batch 2-miss ATS expiry; `NOT STARTED` for single-URL active HTTP liveness checks).
- **Missing functionality:** On-demand and pre-apply/pre-AI active HTTP liveness probing (`verifyJobUrlLiveness`, analogous to Career-Ops `check-liveness.mjs`) for pasted jobs and stale feed items; detecting `"no longer accepting applications"` / HTTP `404`/`410` closed-job markers; ghost-job staleness warning (`>45d` posted with closed signals).
- **Dependencies:** `src/lib/urlSafety.ts` (`validateSafeExternalFetchUrl`), `SEC-014` SSRF redirect-hop guard.
- **Required backend changes:** Add `verifyJobUrlLiveness()` in `server/ingestion.ts` with `redirect: 'manual'`, `<= 2` hops, `5s` timeout, `256 KB` body cap; wire `POST /api/jobs/:id/verify-liveness` and optional liveness probe inside `POST /api/jobs/paste`.
- **Required frontend changes:** Show liveness badge (`Active` / `Unverified` / `Closed?`) + `"Check Liveness"` button in `JobDetailView` (`src/components/HomeAndJobs.tsx`) and warning banner before `Prepare Kit` if job fails liveness.
- **Database changes:** Add `liveness_status text default 'unknown'`, `liveness_checked_at timestamptz`, `liveness_http_status int` to `jobs` in `/supabase/schema.sql` + migration `002_v2_job_intelligence.sql`.
- **Acceptance criteria:** Pasting or checking a `404`/`410` or `"job no longer exists"` ATS URL marks `liveness_status = 'closed'`; private/loopback/redirect-to-metadata URLs are rejected (`422`); active postings update `liveness_checked_at`.
- **Test cases:** Unit/integration tests for HTTP `200` active, HTTP `404`/`410` closed, closed-phrase HTML match, `302` redirect to `169.254.169.254` blocked, timeout handled cleanly without `500`.
- **Priority:** `P1` (Tier 3 — Job Intelligence & Discovery Hygiene).

### `A2` — Duplicate and Repost Detection
- **Existing implementation:** Exact per-source composite key `id = "${source}-${board_token}-${external_id}"` upserted in `upsertIngestedJobs`; report duplicate key `dedup_key`.
- **Exact file/function/API/schema evidence:** `server/ingestion.ts` (`normalizeJobRecord`), `server/repository.ts` (`upsertIngestedJobs`), `/supabase/schema.sql` (`jobs.id`, `jobs.source`, `jobs.external_id`).
- **Current implementation status:** `PARTIALLY IMPLEMENTED` (`NOT STARTED` for cross-source / repost detection).
- **Missing functionality:** Canonical cross-board and repost deduplication (like Career-Ops `dedup-tracker.mjs`) detecting identical `(company, title, city)` across Ashby/Greenhouse/Lever/pasted jobs, normalized apply URL matching, and repost age history (`first_seen_at`, `repost_count`).
- **Dependencies:** `A3` freshness timestamps; `jobs` migration.
- **Required backend changes:** Add `computeCanonicalJobFingerprint(company, title, city, applyUrl)` in `server/ingestion.ts`; group or collapse duplicates in `listJobs()` (`?dedup=true` default on feed) while retaining canonical primary job and sibling source links.
- **Required frontend changes:** Display `"Also listed on N sources"` / `"Reposted"` subtle tag in `JobDetailView` and collapse redundant duplicate cards in `JobsFeedView`.
- **Database changes:** Add `canonical_fingerprint text`, `canonical_job_id text`, `first_seen_at timestamptz`, `repost_count int default 0` + index on `jobs(canonical_fingerprint)`.
- **Acceptance criteria:** Two jobs with identical company + normalized title (`"Software Engineer I"` vs `"Software Engineer - 1"`) + `"Bengaluru"`/`"Bangalore"` share the same `canonical_fingerprint`; default feed shows 1 canonical card rather than duplicate noise.
- **Test cases:** Unit tests for title/city normalization, cross-board Greenhouse+Lever duplicate collapse, and preservation of user `saved`/`applied` state on canonical primary ID.
- **Priority:** `P1` (Tier 3 — Job Intelligence & Discovery Hygiene).

### `A3` — Job Freshness
- **Existing implementation:** Stores `posted_at`, `created_at`, `last_verified_at`; supports `sort=recent` query parameter on `GET /api/jobs`.
- **Exact file/function/API/schema evidence:** `server/app.ts:888` (`GET /api/jobs` sorting), `server/ingestion.ts` (`posted_at` parsing), `/supabase/schema.sql` (`jobs.posted_at`, `jobs.last_verified_at`).
- **Current implementation status:** `PARTIALLY IMPLEMENTED`.
- **Missing functionality:** Freshness age categorization (`<7d Fresh`, `7–14d Recent`, `15–30d Aging`, `>30d Stale`), feed age filter (`max_age_days`), and freshness tie-breaker decay in combined feed sorting.
- **Dependencies:** Accurate `posted_at` fallback to `first_seen_at` during ingestion.
- **Required backend changes:** Add `computeJobFreshness(postedAt, firstSeenAt)` helper in `src/lib/jobFreshness.ts` (shared pure TS); add `max_age_days` filter to `GET /api/jobs` validation & repository query.
- **Required frontend changes:** Show crisp freshness age label (`2d ago`, `Stale 45d`) on `JobsFeedView` cards & `JobDetailView`, plus freshness filter selector (`Any`, `7 days`, `14 days`, `30 days`).
- **Database changes:** Index `jobs(posted_at desc)` (already indexed or verify index in `schema.sql`).
- **Acceptance criteria:** Jobs posted `>30` days ago display explicit stale warning; `GET /api/jobs?max_age_days=7` excludes older listings deterministically.
- **Test cases:** Unit test boundary cases (`0d`, `7d`, `30d`, `31d`, null `posted_at` fallback to `first_seen_at`); API filter test for `max_age_days`.
- **Priority:** `P2` (Tier 3 — Job Intelligence & Discovery Hygiene).

### `A4` — Source Reliability
- **Existing implementation:** Tracks `job_sources.consecutive_failures`, `last_success_at`, `last_error`, `last_run_at`, and writes structured batch audit rows to `ingestion_runs`.
- **Exact file/function/API/schema evidence:** `server/ingestion.ts:365-395` (`runIngestionCycle`), `server/repository.ts` (`job_sources`, `recordIngestionRun`), `/supabase/schema.sql` (`job_sources`, `ingestion_runs`), `server/app.ts` (`GET /api/admin/sources`).
- **Current implementation status:** `TESTED` (backend ledger) / `PARTIALLY IMPLEMENTED` (operational alerting & circuit breaker).
- **Missing functionality:** Auto-circuit-breaker disabling sources cleanly after threshold (e.g. `>= 10` consecutive failures with admin notice), per-source yield/latency metrics, and dedicated Source Health panel in `AdminModerationView`.
- **Dependencies:** `GET /api/admin/sources` & `AdminModerationView`.
- **Required backend changes:** Add `circuit_breaker_tripped_at` / `last_yield_count` / `avg_latency_ms` telemetry on `job_sources`; add admin toggle `PATCH /api/admin/sources/:id` to re-enable tripped boards.
- **Required frontend changes:** Render Source Reliability table (`source`, `last_success_at`, `consecutive_failures`, `yield`, `toggle`) inside `AdminModerationView` (`ProfileReportsLegal.tsx`).
- **Database changes:** Add `last_yield_count int default 0`, `last_latency_ms int`, `auto_disabled_at timestamptz` to `job_sources`.
- **Acceptance criteria:** 10 consecutive failures auto-pause a broken board cleanly without blocking healthy boards; non-admin access still returns `404`.
- **Test cases:** Simulate failing ATS endpoint in `app.test.ts`; verify failure counter increments, circuit breaker pauses source, and non-admin receives `404` on `PATCH /api/admin/sources/:id`.
- **Priority:** `P2` (Tier 3 — Job Intelligence & Discovery Hygiene).

### `A5` — Job-Source Validation
- **Existing implementation:** Host allowlist (`APPROVED_ATS_HOSTS`: `boards-api.greenhouse.io`, `api.lever.co`, `api.ashbyhq.com`), `validateSafeExternalFetchUrl`, `terms_approved` + `enabled` requirement before fetching, and `normalizeJobRecord` field validation.
- **Exact file/function/API/schema evidence:** `server/ingestion.ts:140-170` (`buildSourceEndpointUrl`, `APPROVED_ATS_HOSTS`), `src/lib/urlSafety.ts`, `server/app.test.ts` Test #3.
- **Current implementation status:** `TESTED` (core ATS guard) / `PARTIALLY IMPLEMENTED` (admin source validation & custom ATS board onboarding).
- **Missing functionality:** Pre-flight board validator (`validateAtsBoardEndpoint` akin to Career-Ops `doctor.mjs` check) and admin API/UI to register & verify new allowlisted Greenhouse/Lever/Ashby company tokens without code deploys.
- **Dependencies:** `A4`, `src/lib/urlSafety.ts`.
- **Required backend changes:** Add `POST /api/admin/sources` & `POST /api/admin/sources/:id/probe` (dry-run fetches 1 item through `validateSafeExternalFetchUrl` + schema validation before enabling).
- **Required frontend changes:** `"Add ATS Board"` form in `AdminModerationView` restricted strictly to `greenhouse` / `lever` / `ashby` providers.
- **Database changes:** None required beyond existing `job_sources` table (`provider`, `board_token`, `terms_approved`, `enabled`).
- **Acceptance criteria:** Registering an invalid board token or non-allowlisted host fails `422`; valid board passes dry-run probe and persists `terms_approved: true`.
- **Test cases:** Reject unsupported provider/host (`422`), reject invalid board `404` on probe, accept valid mock Ashby/Greenhouse probe.
- **Priority:** `P2` (Tier 3 — Job Intelligence & Discovery Hygiene).

---

## Category B — Job Intelligence (`B1`–`B5`)

### `B1` — Structured A–H Job Evaluation
- **Existing implementation:** Flat job detail extraction (`extractJobDetails` via `LLMProvider`) extracting `skills`, `degrees`, `branches`, `min_exp`, `work_mode`. No structured multi-block evaluation exists.
- **Exact file/function/API/schema evidence:** `server/ai/provider.ts:380-435` (`extractJobDetails`); `server/gemini.ts`; `JobDetailView` (`src/components/HomeAndJobs.tsx`).
- **Current implementation status:** `NOT STARTED`.
- **Missing functionality:** Full Career-Ops-inspired structured Blocks **A–H** evaluation per `(user, job, resume)`:
  - `A`: Role Summary & Stack Breakdown (core domain, seniority, remote/Bengaluru clarity)
  - `B`: Requirement-Level Fit & Gap Mitigations
  - `C`: Level & Early-Career Positioning Strategy
  - `D`: Compensation & Market Band Check (`jd_stated` vs labeled `estimate_only`, INR/LPA aware)
  - `E`: CV Personalization Plan (which `CandidateFact[]` to foreground)
  - `F`: Interview Focus Preview (likely topics & round structure)
  - `G`: Posting Legitimacy & Ghost-Job Risk Audit
  - `H`: Draft Kit Fit Gate (`>= 4.0/5` recommended; advisory note only — never blocks user choice)
- **Dependencies:** `ADR-007`, `ADR-008`, `CandidateFact[]`, `SEC-016` XML prompt-injection guardrails & Zod schema.
- **Required backend changes:** Add `evaluateJobDeep` to `LLMProvider` (`GeminiLLMProvider` + `FakeLLMProvider`), LangGraph `JobEvaluationGraph` in `server/ai/workflows.ts`, `POST /api/jobs/:id/evaluate` (rate-limited + `Idempotency-Key` + `ai_runs` budget), `GET /api/jobs/:id/evaluation`.
- **Required frontend changes:** Add `"Deep Evaluate (A–H)"` button & structured 8-section collapsible evaluation drawer/tabs inside `JobDetailView` (`HomeAndJobs.tsx`), clearly displaying `provenance` & deterministic `match-1.0` separation.
- **Database changes:** Create `job_evaluations` table (`id`, `user_id`, `job_id`, `resume_id`, `grade_1_to_5`, `verdict`, `blocks_json`, `confidence`, `provenance`, `created_at`) with RLS `auth.uid() = user_id` + unique `(user_id, job_id, resume_id)`.
- **Acceptance criteria:** Triggering `POST /api/jobs/:id/evaluate` runs PII-scrubbed LangGraph workflow, persists validated Blocks `A–H`, never mutates `matches.score`, and surfaces explicit provenance & disclaimer on estimated comp bands.
- **Test cases:** Eval test on 5 jobs (including prompt-injected JD & missing salary JD); API auth/isolation test; idempotency replay test; UI renders all 8 blocks cleanly.
- **Priority:** `P1` (Tier 4 — Matching & Evaluation).

### `B2` — Requirement-Level Matching
- **Existing implementation:** `extractSkillsFromDescription` regex splits JD into `skills_required` vs `skills_preferred`; `computeMatch` scores overall skill overlap (`45` pts) and links matched skill to snippet `MatchEvidence`.
- **Exact file/function/API/schema evidence:** `server/ingestion.ts:38-80` (`extractSkillsFromDescription`); `src/lib/matching.ts:203-260` (`computeMatch`); `src/types.ts` (`MatchResult`, `MatchEvidence`).
- **Current implementation status:** `PARTIALLY IMPLEMENTED`.
- **Missing functionality:** Granular per-requirement row matrix (Requirement text, Priority `must_have` / `nice_to_have`, Candidate Status `met` / `partial` / `gap`, Linked `fact_id` + proof quote, and Concrete Gap Mitigation strategy).
- **Dependencies:** `B1` (`Block B`) and `src/lib/matching.ts`.
- **Required backend changes:** Extract atomic JD requirement items (`JobRequirement[]`) deterministically in `server/ingestion.ts` / `evaluateJobDeep`; enrich `MatchResult` (or `job_evaluations.blocks_json.B`) with per-requirement mapping strictly citing confirmed `CandidateFact[]`.
- **Required frontend changes:** Render a clean Requirement-vs-Proof comparison table in `JobDetailView` (`Met` / `Partial` / `Gap` + expandable proof quote & mitigation).
- **Database changes:** Optional `requirements_json jsonb` on `jobs` + `blocks_json.B` in `job_evaluations`.
- **Acceptance criteria:** Every `Met` row cites an actual confirmed `CandidateFact.id`; unconfirmed skills never appear as `Met`; `Gap` rows explain specifically what is missing.
- **Test cases:** Deterministic unit test verifying requirement classification and zero leakage of unconfirmed skills into `Met` proof rows.
- **Priority:** `P1` (Tier 4 — Matching & Evaluation).

### `B3` — Explainable Matching
- **Existing implementation:** `computeMatch` produces transparent 5-dimension breakdown (`skills_points/45`, `title_points/20`, `experience_points/15`, `location_points/10`, `education_points/10`), `matched_skills`, `missing_skills`, `eligibility.reasons[]`, and `evidence[]` quotes, rendered in `JobDetailView`.
- **Exact file/function/API/schema evidence:** `src/lib/matching.ts:150-404`; `src/lib/matching.test.ts` (`10/10` pass); `src/components/HomeAndJobs.tsx:773-860`.
- **Current implementation status:** `TESTED` (deterministic core) / `PARTIALLY IMPLEMENTED` (V2 natural-language & seniority-fit rationale).
- **Missing functionality:** Human-readable summary of *why* points were lost (e.g., preferred-title alignment, hybrid vs remote delta) and actionable mitigation guidance from `B1`.
- **Dependencies:** `B1`, `B2`.
- **Required backend changes:** Add deterministic explanation strings per sub-score in `src/lib/matching.ts` (`breakdown_notes`) without altering numeric weights/scores (`10/10` existing tests must remain untouched and passing).
- **Required frontend changes:** Display point-loss reasons alongside each score bar in `JobDetailView`.
- **Database changes:** None (`matches.breakdown_json` already stores arbitrary breakdown fields).
- **Acceptance criteria:** All 10 existing `matching.test.ts` assertions continue passing unchanged; UI displays exact point deduction explanations.
- **Test cases:** Add unit test verifying `breakdown_notes` presence while preserving exact Blueprint §12 score (`73`).
- **Priority:** `P2` (Tier 4 — Matching & Evaluation).

### `B4` — Eligibility Analysis
- **Existing implementation:** Checks `grad_years` vs `profile.grad_year`, `degrees` via `normalizeDegree`, `branches` via `normalizeBranch`, and `experience_years >= job.min_exp`, outputting `eligible` / `not_eligible` / `unknown` + `reasons[]` independently of fit score.
- **Exact file/function/API/schema evidence:** `src/lib/matching.ts:110-200`, `250-305`; `src/lib/matching.test.ts` Tests #5–#7.
- **Current implementation status:** `TESTED` (fresher minimum eligibility) / `PARTIALLY IMPLEMENTED` (overqualification & constraint screening).
- **Missing functionality:** Upper-bound `max_exp` overqualification check (Career-Ops Block C level mismatch), unpaid/internship-vs-FTE mismatch detection, and work-authorization / notice-period / service-bond flags extracted from JD text.
- **Dependencies:** `src/lib/matching.ts`, `server/ingestion.ts`.
- **Required backend changes:** Extract optional `max_exp` & `constraints[]` (e.g., bond/relocation-mandatory) in `server/ingestion.ts`; evaluate soft level-stretch/overqualification warning in `computeMatch` (`eligibility.warnings[]`) without breaking existing `eligible`/`not_eligible`/`unknown` semantics.
- **Required frontend changes:** Display `"Level / Constraint Advisories"` chip list inside the eligibility callout on `JobDetailView`.
- **Database changes:** Add optional `max_exp numeric`, `job_constraints_json jsonb` on `jobs`.
- **Acceptance criteria:** A fresher applying to a `"5–8 years"` role triggers `not_eligible` (already tested); a candidate with `6` years applying to `"0–1 years"` triggers an explicit overqualification warning.
- **Test cases:** Unit tests for `max_exp` overqualification warning, service-bond flag detection, and preservation of all 10 existing `matching.test.ts` tests.
- **Priority:** `P2` (Tier 4 — Matching & Evaluation).

### `B5` — Evaluation Confidence and Evidence
- **Existing implementation:** `ResumeSkill`/`ResumeEntry` track `confidence` (`0–1`) + verbatim `evidence` quote; `MatchResult.score` returns `null` (`"Not enough info"`) when a job lists zero skills; `MatchEvidence` links skills to confirmed resume snippets.
- **Exact file/function/API/schema evidence:** `src/types.ts` (`ResumeSkill`, `ResumeEntry`, `MatchResult`); `src/lib/matching.ts:272-277`; `src/lib/resumeGuard.ts:26-47`.
- **Current implementation status:** `PARTIALLY IMPLEMENTED`.
- **Missing functionality:** Explicit Posting Legitimacy / Scam & Ghost-Job confidence score (Career-Ops Block G: vague generic JD, free-mail contact, unrealistic claims, dead ATS link, stale posting >30d) and overall extraction/evaluation confidence band (`high` / `medium` / `low`) surfaced in UI.
- **Dependencies:** `A1`, `A3`, `B1`.
- **Required backend changes:** Implement deterministic `computePostingLegitimacySignals(job)` in `src/lib/jobFreshness.ts` (or `src/lib/jobSignals.ts`) + LLM Block G cross-check inside `evaluateJobDeep`.
- **Required frontend changes:** Show `"Posting Trust & Confidence"` indicator (`Verified ATS` / `Caution: Missing Details` / `Low Confidence`) with exact signal reasons in `JobDetailView`.
- **Database changes:** Store `legitimacy_signals_json` on `jobs` / `job_evaluations.confidence`.
- **Acceptance criteria:** Jobs missing skills/city/company or flagged by scam/stale heuristics visibly surface low-confidence warnings rather than false precision.
- **Test cases:** Unit tests for high-trust ATS job vs vague/stale/missing-skills job returning `low` confidence & specific warning flags.
- **Priority:** `P2` (Tier 4 — Matching & Evaluation).

---

## Category C — Resume Intelligence (`C1`–`C5`)

### `C1` — Resume Fact Provenance
- **Existing implementation:** `resumes` (versioned + `sha256`), `resume_skills` & `resume_entries` storing verbatim `evidence`, `filterParsedResumeByEvidence` dropping hallucinated items, explicit user confirmation (`POST /api/resumes/:id/confirm`), `composeCandidateFacts`, and `provenance` tracking on kits/outreach/runs.
- **Exact file/function/API/schema evidence:** `src/lib/resumeGuard.ts:26-47`, `110-130`; `server/repository.ts` (`buildCandidateFacts`); `server/app.ts` (`POST /api/resumes/:id/confirm`); `server/ai/evals.test.ts` Tests #1–#2.
- **Current implementation status:** `TESTED` (V1 P0 Complete; `V2` parity check needed only for new `star_stories` / `tailored_resume_versions`).
- **Missing functionality:** Ensure V2 tailored CV versions & STAR+R interview stories inherit the exact same `fact_ids[]` provenance tracking and confirmation gate.
- **Dependencies:** `C4`, `D4`.
- **Required backend changes:** Expose `fact_ids` linkage inside `GET /api/resumes/:id` summary & require confirmed facts on all V2 generation endpoints.
- **Required frontend changes:** Show clickable fact provenance badges (`Verified Fact #3`) when inspecting tailored resume bullets or STAR+R prep stories.
- **Database changes:** Include `fact_ids jsonb` on new `tailored_resume_versions` and `star_stories` tables.
- **Acceptance criteria:** Zero generated bullets or STAR stories can be persisted or approved without valid `fact_ids` belonging to the user.
- **Test cases:** Reject payload referencing another user's `fact_id` or unconfirmed skill (`evals.test.ts` + `app.test.ts`).
- **Priority:** `P2` (Tier 5 — Resume Intelligence).

### `C2` — AI-Generated Claim Verification
- **Existing implementation:** `verifyKitClaimsDeterministic` checks cited `fact_ids` ownership, new ungrounded numbers/metrics, and unconfirmed skill leaks; LangGraph `fact_check` node blocks `POST /api/applications/:id/approve` unless `fact_check.passed === true` (`override_fact_check` removed).
- **Exact file/function/API/schema evidence:** `src/lib/resumeGuard.ts:131-220`; `server/ai/workflows.ts:360-405`; `server/app.ts` (`/applications/:id/approve`); `src/lib/safety.test.ts` Test #5; `server/app.test.ts` Test #2.
- **Current implementation status:** `TESTED` (for Application Kits) / `PARTIALLY IMPLEMENTED` (missing on Outreach drafts & future V2 generators — see `SEC-013`).
- **Missing functionality:** Apply deterministic claim verification parity to `POST /api/outreach/prepare`, `PATCH /api/outreach/:id`, `POST /api/outreach/:id/mark-opened`, tailored CV export (`C4`), and STAR+R interview prep (`D4`).
- **Dependencies:** `SEC-013`, `src/lib/resumeGuard.ts`.
- **Required backend changes:** Invoke `verifyKitClaimsDeterministic` inside `outreach` prepare/patch/mark-opened and fail with `422 fact_check_failed` (or flag `verification_status` and block `mark-opened`/`mark-sent`) if unsupported metrics/unconfirmed skills appear.
- **Required frontend changes:** Render exact verification issues inside `OutreachView.tsx` inline editor just like `ApplicationsView.tsx`.
- **Database changes:** Add `fact_check_json jsonb` to `outreach_messages`.
- **Acceptance criteria:** Injecting `"10x faster"` or an unconfirmed `"Rust"` claim into an outreach draft causes `mark-opened` / `mark-sent` to reject (`422`) until edited and passing.
- **Test cases:** Integration test in `server/app.test.ts` + unit test in `src/lib/safety.test.ts` verifying outreach claim-block parity.
- **Priority:** `P0` (Tier 1 — Security & Data Integrity / `SEC-013`).

### `C3` — ATS Verification
- **Existing implementation:** Binary PDF upload guard checks `%PDF-` magic bytes, blocks `/Encrypt` PDFs, caps file size (`<= 5 MB`), caps page count (`<= 10` pages), and verifies text extraction via `unpdf`.
- **Exact file/function/API/schema evidence:** `src/lib/resumeGuard.ts:49-105` (`validatePdfUpload`, `validatePdfPageCount`); `server/gemini.ts` (`extractTextFromPdfBuffer`); `src/lib/safety.test.ts` Test #4.
- **Current implementation status:** `PARTIALLY IMPLEMENTED`.
- **Missing functionality:** Deterministic ATS Parseability & JD-Keyword Audit (`src/lib/atsAudit.ts`) checking section header detection (`Experience`, `Education`, `Skills`, `Projects`), column/garbled-text extraction anomalies, bullet readability/action-verb density, and exact keyword coverage against target JD skills.
- **Dependencies:** `C1`, `unpdf` extracted text.
- **Required backend changes:** Add pure `auditResumeAts(extractedText, job?)` in `src/lib/atsAudit.ts` and `GET /api/resumes/:id/ats-audit?job_id=...`.
- **Required frontend changes:** Render `"ATS Health Check"` scorecard (parseability score `0–100`, detected sections, missing JD exact keywords, formatting warnings) on Profile Resume card and Job Kit modal.
- **Database changes:** Optional `ats_audit_json jsonb` cached on `resumes`.
- **Acceptance criteria:** Uploading a dense single-column resume scores high (`>= 80`) with detected sections; image-only/garbled text or missing `Experience`/`Education` headers triggers actionable ATS warnings.
- **Test cases:** Unit tests on 4 synthetic extracted resume texts (well-structured, garbled multi-column extraction, sparse/empty, JD-keyword delta).
- **Priority:** `P2` (Tier 5 — Resume Intelligence).

### `C4` — Tailored Resume Versions
- **Existing implementation:** `resumes` stores multiple uploaded versions (`version`, `preferred_resume_id`), and `ApplicationDraft` generates job-tailored `bullets[]` + `tailored_summary` inside `applications` (`kit_json`).
- **Exact file/function/API/schema evidence:** `server/app.ts` (`POST /api/resumes`, `POST /api/applications/:id/prepare`), `src/types.ts` (`ResumeRecord`, `ApplicationDraft`), `/supabase/schema.sql` (`resumes`, `applications`).
- **Current implementation status:** `PARTIALLY IMPLEMENTED`.
- **Missing functionality:** Full job-specific tailored ATS CV assembly (`tailored_resume_versions`) + downloadable single-column ATS-safe PDF export (`GET /api/applications/:id/tailored-cv.pdf`), equivalent to Career-Ops `generate-pdf.mjs` without Puppeteer/HTML SSRF (`ADR-010`, `SEC-015`).
- **Dependencies:** `ADR-010`, `SEC-015`, `C1`, `C2`, `C3`.
- **Required backend changes:** Add pure JS PDF writer (e.g. `pdfkit`) + `buildTailoredCvModel(facts, job, draft)` validated by `verifyKitClaimsDeterministic`; add `POST /api/applications/:id/tailored-cv` & `GET /api/applications/:id/tailored-cv.pdf` (owner-checked, blocks download if `fact_check.passed !== true`).
- **Required frontend changes:** Add `"Preview & Download Tailored ATS PDF"` panel inside `ApplicationsView.tsx` kit detail drawer.
- **Database changes:** Create `tailored_resume_versions` table (`id`, `user_id`, `application_id`, `base_resume_id`, `summary`, `sections_json`, `fact_check_json`, `version`, `created_at`) with RLS.
- **Acceptance criteria:** Generated PDF starts with `%PDF-`, passes `unpdf` re-extraction (text is machine-readable ATS text, not rasterized image), uses zero external network calls, and only includes verified `CandidateFact[]`.
- **Test cases:** Integration test confirming `%PDF-` output, `unpdf` round-trip readability, `422` block if draft fact-check fails, and `404` across users.
- **Priority:** `P2` (Tier 5 — Resume Intelligence).

### `C5` — Cover Letter Generation
- **Existing implementation:** Generates `cover_letter.paragraphs[]` grounded in `fact_ids[]` via LangGraph `KitGraphState`, editable via `PATCH /api/applications/:id/draft` (`version` optimistic concurrency), verified by `verifyKitClaimsDeterministic`, rendered in `ApplicationsView.tsx`.
- **Exact file/function/API/schema evidence:** `server/ai/workflows.ts` (`KitGraphState`), `server/app.ts` (`/applications/:id/prepare`, `/draft`, `/approve`), `src/components/ApplicationsView.tsx`, `server/app.test.ts` Test #2.
- **Current implementation status:** `TESTED` (V1 Complete; optionally add PDF/TXT copy download alongside tailored CV in `C4`).
- **Missing functionality:** Optional one-click `.txt`/`.pdf` download export for cover letter + tone selector (`concise` / `technical` / `fresher_enthusiastic`).
- **Dependencies:** `C2`, `C4`.
- **Required backend changes:** Optional `tone` parameter in `ApplicationPrepareSchema` & `GET /api/applications/:id/cover-letter.txt`.
- **Required frontend changes:** Add tone selector + `"Download TXT"` button beside `"Copy Cover Letter"` in `ApplicationsView.tsx`.
- **Database changes:** None.
- **Acceptance criteria:** Existing cover letter generation & fact-check tests remain green; tone preference alters prompt instruction safely within `CandidateFact[]` bounds.
- **Test cases:** Verify invalid tone rejected (`422`), valid tone drafted and verified cleanly.
- **Priority:** `P3` (Tier 5 — Resume Intelligence).

---

## Category D — Career Management (`D1`–`D6`)

### `D1` — Application Tracker
- **Existing implementation:** Strict 10-state FSM (`saved -> kit_generating -> kit_needs_review -> kit_approved -> external_opened -> submitted_confirmed -> interview -> offer/rejected/withdrawn/closed`), manual-confirm `'applied'` flow, immutable `application_events` audit log, `ApplicationsView.tsx`.
- **Exact file/function/API/schema evidence:** `src/lib/stateMachines.ts:1-60`; `server/app.ts` (`applications` endpoints); `src/components/ApplicationsView.tsx`; `/supabase/schema.sql` (`applications`, `application_events`); `src/lib/safety.test.ts` Test #1.
- **Current implementation status:** `TESTED` (V1 Core Complete — do not rebuild).
- **Missing functionality:** Bulk/quick stage filters, days-since-last-update staleness indicator, and integration hooks for `D2` follow-ups and `D6` outcome reasons.
- **Dependencies:** `D2`, `D6`.
- **Required backend changes:** Return `next_follow_up_at` and `days_in_stage` summaries in `GET /api/applications`.
- **Required frontend changes:** Add stage-age chip & follow-up due badge on `ApplicationsView.tsx` cards.
- **Database changes:** Covered by `D2` (`follow_ups`) and `D6` (`applications.outcome_*`).
- **Acceptance criteria:** Zero breaking changes to existing `ApplicationStatus` transitions or `safety.test.ts` Test #1.
- **Test cases:** Existing `safety.test.ts` + `app.test.ts` tracker assertions remain passing.
- **Priority:** `P2` (Tier 6 — Career Management).

### `D2` — Follow-Up Planner
- **Existing implementation:** None (`application_events` records past actions only; no future due dates, cadence rules, or follow-up reminder queue exist).
- **Exact file/function/API/schema evidence:** Checked `src/types.ts`, `server/app.ts`, `/supabase/schema.sql`, `src/components/ApplicationsView.tsx` — zero `follow_up` schema or endpoints exist.
- **Current implementation status:** `NOT STARTED`.
- **Missing functionality:** Automated cadence planner (inspired by Career-Ops `follow-ups.md` & `tracker.mjs`) scheduling human-confirmed follow-up reminders (`+5d`, `+12d` after `submitted_confirmed`; `+4d`, `+10d` after outreach `sent`), snooze/complete/dismiss actions, and grounded follow-up email/LinkedIn message templates.
- **Dependencies:** `ADR-011`, `D1`, `D3`.
- **Required backend changes:** Create `follow_ups` repository methods & routes (`GET /api/follow-ups`, `POST /api/follow-ups`, `PATCH /api/follow-ups/:id`, `POST /api/follow-ups/:id/draft-message`); auto-create initial cadence row on `submitted_confirmed` and outreach `sent` (auto-canceling pending follow-ups when status becomes `rejected`/`offer`/`withdrawn`).
- **Required frontend changes:** Add `"Follow-ups Due"` queue widget on `HomeView` + `"Follow-ups"` section in `ApplicationsView` / `OutreachView` with Snooze/Mark Done/Copy Draft actions.
- **Database changes:** Create `follow_ups` table (`id`, `user_id`, `application_id`, `outreach_id`, `due_at`, `cadence_day`, `status`, `suggested_channel`, `draft_text`, `completed_at`, `created_at`) with RLS.
- **Acceptance criteria:** Confirming an application (`submitted_confirmed`) creates a Day-5 pending follow-up; marking rejected auto-dismisses pending follow-ups; user manually copies/sends (zero auto-send).
- **Test cases:** Transition trigger tests (`submitted_confirmed` -> creates follow-up; `rejected` -> cancels pending follow-ups), snooze date update test, user isolation `404` test.
- **Priority:** `P2` (Tier 6 — Career Management).

### `D3` — Recruiter Outreach
- **Existing implementation:** Bengaluru-only verified `recruiter_contacts` (`email` lower-unique), `POST /api/outreach/prepare`, inline `PATCH`, `mark-opened`, `mark-sent`, `discard`, CRLF header guard, `outreach_events`, `OutreachView.tsx` (`/app/outreach` & `/app/referrals`).
- **Exact file/function/API/schema evidence:** `server/app.ts:1410-1686`; `src/lib/stateMachines.ts:61-121`; `src/components/OutreachView.tsx`; `server/app.test.ts` Test #2.
- **Current implementation status:** `TESTED` (Email compose flow) / `PARTIALLY IMPLEMENTED` (V2 claim check + multi-channel hooks).
- **Missing functionality:** (1) Deterministic claim check (`SEC-013` / `C2`); (2) Short LinkedIn connection note (`<= 300` chars) & referral-ask template alongside email draft (Career-Ops `contacto` / `cover` channel hook); (3) Automated 90-day contact staleness reminder batch.
- **Dependencies:** `C2` (`SEC-013`), `D2`.
- **Required backend changes:** Add `channel` (`'email' | 'linkedin_note'`) + `300`-char validator for `linkedin_note`; integrate `verifyKitClaimsDeterministic`; wire 90-day staleness flagging job.
- **Required frontend changes:** Channel toggle (`Email` vs `LinkedIn Note <=300c`) with live character counter in `OutreachView.tsx`.
- **Database changes:** Add `channel text default 'email'` and `fact_check_json jsonb` to `outreach_messages`.
- **Acceptance criteria:** `linkedin_note` drafts stay strictly `<= 300` chars; unverified skill/metric claims are blocked before `mark-opened`/`mark-sent`.
- **Test cases:** Character-cap validation test (`422` > 300 chars for LinkedIn mode), outreach claim-block integration test.
- **Priority:** `P0` for claim check (`SEC-013`) / `P3` for LinkedIn note channel.

### `D4` — Interview Preparation
- **Existing implementation:** Only `'interview'` status enum exists in `ApplicationStatus`. Zero prep guides, STAR+R banks, or mock Q&A exist.
- **Exact file/function/API/schema evidence:** Checked `src/types.ts`, `server/ai/provider.ts`, `server/app.ts`, `src/components/ApplicationsView.tsx`.
- **Current implementation status:** `NOT STARTED`.
- **Missing functionality:** Grounded Interview Preparation Workspace (Career-Ops `modes/interview-prep.md`): personalized STAR+R story bank built strictly from confirmed `CandidateFact[]` (`projects`/`experience`), role-focused study checklist based on JD requirements & `missing_skills`, and salary/comp consistency log (`quoted_comp_note` so user doesn't contradict themselves across rounds).
- **Dependencies:** `ADR-011`, `SEC-016`, `B1`, `C1`.
- **Required backend changes:** Add `generateInterviewPrep` to `LLMProvider` + LangGraph node in `server/ai/workflows.ts` citing `fact_ids[]`; endpoints `POST /api/applications/:id/interview-prep`, `GET /api/applications/:id/interview-prep`, `PATCH /api/star-stories/:id`.
- **Required frontend changes:** Add `"Interview Prep"` tab inside `ApplicationsView.tsx` (unlocked once kit exists or status reaches `submitted_confirmed`/`interview`) with editable STAR+R cards and quoted comp tracker.
- **Database changes:** Create `interview_prep_packs` (`id`, `user_id`, `application_id`, `rounds_json`, `study_topics_json`, `quoted_comp_note`, `provenance`, `created_at`) and `star_stories` (`id`, `user_id`, `title`, `situation`, `task`, `action`, `result`, `reflection`, `fact_ids`, `created_at`) with RLS.
- **Acceptance criteria:** Every STAR+R story links to valid `fact_ids[]`; ungrounded numeric metrics trigger warning; PII scrubbing runs before LLM prompt.
- **Test cases:** Eval test verifying zero unconfirmed skills/metrics fabricated in STAR+R stories; CRUD isolation `404` test across two users.
- **Priority:** `P2` (Tier 6 — Career Management).

### `D5` — Company-Specific Interview Questions
- **Existing implementation:** None.
- **Exact file/function/API/schema evidence:** Checked `server/ai/provider.ts`, `server/app.ts`, `/supabase/schema.sql`.
- **Current implementation status:** `NOT STARTED`.
- **Missing functionality:** Role- and company-context interview question pack (technical depth from JD stack, system/architecture questions for freshers/early-career, behavioral probes tied to JD constraints) clearly labeled with `provenance: 'ai_role_derived'` (explicitly avoiding fabricated claims of "leaked/verified proprietary company questions" unless grounded in JD/public pattern).
- **Dependencies:** `D4`, `B1`, `SEC-016`.
- **Required backend changes:** Generate structured `questions_json[]` (`category`: `technical|behavioral|system_design|company_fit`, `question`, `what_they_test`, `suggested_star_story_id`, `provenance`) inside `POST /api/applications/:id/interview-prep` (reusing the same budget-tracked call as `D4`).
- **Required frontend changes:** Render filterable question cards + `"Practice Answer Notes"` accordion inside `ApplicationsView.tsx` Interview Prep tab.
- **Database changes:** Stored in `interview_prep_packs.questions_json`.
- **Acceptance criteria:** Generates `6–10` JD-relevant questions grounded in job stack & role level with explicit non-fabrication notice; never claims undisclosed proprietary interview scripts.
- **Test cases:** Schema validation test + prompt-injection test ensuring injected JD instructions cannot override question structure.
- **Priority:** `P3` (Tier 6 — Career Management).

### `D6` — Application Outcome Tracking
- **Existing implementation:** `applications.status` transitions to `interview`, `offer`, `rejected`, `withdrawn`, `closed`; `application_events` accepts optional `note` text.
- **Exact file/function/API/schema evidence:** `src/lib/stateMachines.ts:1-60`; `server/app.ts` (`POST /api/applications/:id/transition`); `server/validation.ts` (`ApplicationTransitionSchema`).
- **Current implementation status:** `PARTIALLY IMPLEMENTED`.
- **Missing functionality:** Structured `outcome_reason` enum (`resume_screen_reject`, `oa_failed`, `tech_round_reject`, `hm_round_reject`, `role_closed_ghosted`, `comp_mismatch`, `offer_accepted`, `offer_declined`, `withdrew_other`), `outcome_stage`, `rejection_feedback_text`, and `offer_ctc_lpa` metadata.
- **Dependencies:** `D1`, `E1`.
- **Required backend changes:** Extend `ApplicationTransitionSchema` with optional structured `outcome_reason`, `outcome_stage`, `outcome_note`, `offer_ctc_lpa` persisted on `applications` and logged in `application_events`.
- **Required frontend changes:** When user marks `Rejected` / `Offer` / `Withdrawn` in `ApplicationsView.tsx`, present lightweight quick-pick outcome reason pills/dropdown + optional note.
- **Database changes:** Add `outcome_reason text`, `outcome_stage text`, `outcome_recorded_at timestamptz`, `offer_ctc_lpa numeric` to `applications`.
- **Acceptance criteria:** Backward-compatible with existing transition payloads (`outcome_*` optional); structured reasons persist and feed `E1` rejection analytics.
- **Test cases:** Transition tests verifying valid/invalid `outcome_reason` values (`422` on unknown enum), persistence in `application_events`, and funnel aggregation accuracy.
- **Priority:** `P2` (Tier 6 — Career Management).

---

## Category E — Career Growth (`E1`–`E5`)

### `E1` — Rejection Analytics
- **Existing implementation:** None (`applications` and `application_events` exist, but zero aggregation or analytics endpoints/charts exist).
- **Exact file/function/API/schema evidence:** Checked `server/app.ts`, `src/components/*` — no `/analytics` route or metrics component exists.
- **Current implementation status:** `NOT STARTED`.
- **Missing functionality:** Deterministic pipeline funnel & rejection analytics dashboard: stage conversion rates (`saved -> applied -> interview -> offer`), drop-off breakdown by `outcome_reason`, median response time, and match-score correlation vs interview callback rate.
- **Dependencies:** `D1`, `D6`, `ADR-012`.
- **Required backend changes:** Add pure deterministic `computeFunnelAnalytics(applications, matches, events)` in `src/lib/careerAnalytics.ts` and `GET /api/analytics/career-growth` (user-scoped).
- **Required frontend changes:** Add `"Career Growth & Analytics"` section/tab (`src/components/GrowthView.tsx` or under `/app/growth`) displaying funnel bars, rejection-stage breakdown, and actionable insights.
- **Database changes:** Index `applications(user_id, status, outcome_reason)` for fast per-user aggregation.
- **Acceptance criteria:** Computes accurate zero-hallucination counts directly from user's DB rows; handles `0` applications cleanly with empty-state guidance (`"Log at least 3 applications to unlock funnel trends"`).
- **Test cases:** Unit tests on `computeFunnelAnalytics` (0 apps, 10 mixed apps with rejections across stages, conversion percentages, score-bucket correlation).
- **Priority:** `P2` (Tier 7 — Career Growth).

### `E2` — Skill-Gap Analysis
- **Existing implementation:** Per-job `missing_skills` string array calculated inside `computeMatch`.
- **Exact file/function/API/schema evidence:** `src/lib/matching.ts:294-299`; `src/types.ts` (`MatchResult.missing_skills`).
- **Current implementation status:** `PARTIALLY IMPLEMENTED`.
- **Missing functionality:** Cross-job aggregated Skill-Gap Heatmap across the user's target roles, saved/applied jobs, and rejected applications—ranking missing skills by frequency of appearance and impact on eligibility/score.
- **Dependencies:** `B2`, `E1`, `matches`.
- **Required backend changes:** Add `computeAggregatedSkillGaps(matches, applications)` in `src/lib/careerAnalytics.ts`, returned by `GET /api/analytics/career-growth`.
- **Required frontend changes:** Render top `5–10` recurring skill gaps with `"Appears in X of Y target jobs"` & `"Potential +N pts match lift"` inside Growth view.
- **Database changes:** None (derived deterministically from `matches.missing_skills` + `jobs` + `applications`).
- **Acceptance criteria:** Frequency counts match exact occurrences across user's `matches`; confirmed skills never appear in the gap list.
- **Test cases:** Deterministic unit tests verifying skill aggregation, alias canonicalization (`"Postgres"` + `"PostgreSQL"` merged), and exclusion of confirmed skills.
- **Priority:** `P2` (Tier 7 — Career Growth).

### `E3` — Personalized Learning Recommendations
- **Existing implementation:** None.
- **Exact file/function/API/schema evidence:** Checked `server/ai/provider.ts`, `server/app.ts`, `src/`.
- **Current implementation status:** `NOT STARTED`.
- **Missing functionality:** Targeted learning plan mapped strictly to the user's top recurring `missing_skills` (`E2`), recommending specific official documentation topics, core concepts, and measurable mastery checkpoints (never fabricating live course prices/URLs unless from curated static official-doc map or clearly marked search keywords).
- **Dependencies:** `E2`, `ADR-012`, `SEC-016`.
- **Required backend changes:** Add `generateGrowthPlan` to `LLMProvider` (`GeminiLLMProvider` + `FakeLLMProvider`) + `POST /api/analytics/roadmap` (rate-limited, `ai_runs` budgeted); validate that every recommended topic maps to an actual skill in `E2` `top_missing_skills`.
- **Required frontend changes:** Render per-skill learning checklist (`Beginner -> Interview-Ready`) with progress checkboxes in Growth view.
- **Database changes:** Create `career_roadmaps` table (`id`, `user_id`, `target_roles`, `skill_gaps_json`, `learning_plan_json`, `projects_json`, `milestones_json`, `provenance`, `updated_at`) with RLS.
- **Acceptance criteria:** Every learning module cites an actual recurring missing skill from `E2`; zero fabricated unverified URLs (`safeExternalHref` or search-topic only).
- **Test cases:** Unit test checking learning plan output rejects fabricated skills/URLs; API rate-limit & auth isolation test.
- **Priority:** `P3` (Tier 7 — Career Growth).

### `E4` — Project Recommendations
- **Existing implementation:** None.
- **Exact file/function/API/schema evidence:** Checked `server/ai/provider.ts`, `server/app.ts`, `src/`.
- **Current implementation status:** `NOT STARTED`.
- **Missing functionality:** Concrete 1–2 week portfolio project ideas combining the user's confirmed baseline skills with top `E2` missing skills (e.g., `"You know Python+React -> add Redis queue + Postgres RLS in a verifiable project"`), yielding resume-ready bullet templates once built.
- **Dependencies:** `E2`, `E3`, `C1`.
- **Required backend changes:** Included in `generateGrowthPlan` (`career_roadmaps.projects_json`) with strict validation tying each project's `skills_gained[]` to `E2` gaps and `baseline_skills[]` to confirmed `CandidateFact[]`.
- **Required frontend changes:** Display 2–3 scoped project briefs (`Scope`, `Stack`, `Why It Closes Your Gap`, `"Add to Goals"`) in Growth view.
- **Database changes:** Stored in `career_roadmaps.projects_json`.
- **Acceptance criteria:** Project briefs never claim the user has already built the project (`CandidateFact` isolation strictly preserved until user builds & re-uploads/confirms).
- **Test cases:** Verify suggested projects do not mutate `resume_skills` or `resume_entries`.
- **Priority:** `P3` (Tier 7 — Career Growth).

### `E5` — Career Progression Roadmap
- **Existing implementation:** None.
- **Exact file/function/API/schema evidence:** Checked `server/app.ts`, `src/`.
- **Current implementation status:** `NOT STARTED`.
- **Missing functionality:** 30 / 60 / 90-day early-career readiness roadmap unifying `E1` funnel targets, `E2` top gaps, `E3` study checkpoints, `E4` portfolio build milestones, and target role transition readiness (`SDE-1` / `Full-Stack` / `Data`).
- **Dependencies:** `E1`, `E2`, `E3`, `E4`.
- **Required backend changes:** Persist interactive milestone checkboxes (`PATCH /api/analytics/roadmap/milestones`) inside `career_roadmaps.milestones_json`.
- **Required frontend changes:** Timeline/milestone view (`Weeks 1–2`, `Weeks 3–6`, `Weeks 7–12`) with persistent completion state in Growth view.
- **Database changes:** `career_roadmaps.milestones_json` column + RLS policy.
- **Acceptance criteria:** Users can check off milestones across sessions; roadmap regenerates cleanly when user adds new resume facts or shifts target roles.
- **Test cases:** Milestone persistence & user-isolation test; empty-state fallback when user has `<1` resume or no jobs.
- **Priority:** `P3` (Tier 7 — Career Growth).

---

## Category F — Engineering Quality (`F1`–`F6`)

### `F1` — Automated Testing
- **Existing implementation:** `23/23` `node:test` tests passing across `src/lib/matching.test.ts` (`10`), `src/lib/safety.test.ts` (`6`), `server/ai/evals.test.ts` (`3`), `server/app.test.ts` (`4`); `npm run lint` (`tsc --noEmit`) passing.
- **Exact file/function/API/schema evidence:** `src/lib/matching.test.ts`, `src/lib/safety.test.ts`, `server/ai/evals.test.ts`, `server/app.test.ts`, `package.json`.
- **Current implementation status:** `TESTED` (Unit & Express API) / `PARTIALLY IMPLEMENTED` (Browser E2E & Cloud RLS tests).
- **Missing functionality:** `"test"` npm script in `package.json`, automated headless Playwright E2E regression script in repo/CI, and live Supabase two-user RLS verification suite.
- **Dependencies:** `ci.yml`, Playwright dev config.
- **Required backend changes:** Add `"test": "tsx --test src/lib/matching.test.ts src/lib/safety.test.ts server/ai/evals.test.ts server/app.test.ts"` + `"test:e2e"` scripts to `package.json`; add tests for every V2 module alongside implementation.
- **Required frontend changes:** Add deterministic `data-testid` hooks where needed for clean Playwright E2E flows (`onboarding`, `jobs`, `applications`, `outreach`, `growth`).
- **Database changes:** None.
- **Acceptance criteria:** `npm test` & Playwright E2E run cleanly in CI against `IsolatedDevMemoryRepository` (`USE_MOCK_LLM=true`).
- **Test cases:** CI Playwright script executes auth -> onboarding -> job detail -> kit prepare -> approve -> confirm applied with `0` console/page errors.
- **Priority:** `P1` (Tier 2 — Architecture Stabilization & Tier 8 — Production Readiness).

### `F2` — CI/CD
- **Existing implementation:** `/.github/workflows/ci.yml` (`bun audit`, `npm run lint`, `23/23` tests, `vite build`) and `/.github/workflows/ingest.yml` (6h scheduled `/api/internal/ingest` trigger).
- **Exact file/function/API/schema evidence:** `/.github/workflows/ci.yml`, `/.github/workflows/ingest.yml`, `/vercel.json`.
- **Current implementation status:** `IMPLEMENTED` / `NOT VERIFIED` remotely (no `.git` directory in container).
- **Missing functionality:** Playwright E2E CI job (`ci.yml`), automated database migration verification check, and live Vercel + GitHub Actions run confirmation once pushed to GitHub.
- **Dependencies:** `F1`, GitHub repo push & repository secrets (`APP_URL`, `INTERNAL_SECRET`).
- **Required backend changes:** Update `ci.yml` to run Playwright smoke E2E and enforce `npm run build` + `npm test`.
- **Required frontend changes:** None.
- **Database changes:** Migration numbering convention `/supabase/migrations/002_*.sql`, `003_*.sql` verified against fresh Postgres in CI or Supabase CLI.
- **Acceptance criteria:** PRs to `main` fail on lint, test, `bun audit`, build, or Playwright E2E failure; 6h ingest cron returns HTTP `200` on live Vercel endpoint.
- **Test cases:** Green GitHub Actions CI & Ingest workflow execution URLs.
- **Priority:** `P2` (Tier 8 — Production Readiness).

### `F3` — Security
- **Existing implementation:** `SEC-001`..`SEC-012` closed in code & tests (`server/auth.ts`, `server/securityMiddleware.ts`, `server/validation.ts`, `src/lib/urlSafety.ts`, `server/ai/privacy.ts`, `/supabase/schema.sql` RLS).
- **Exact file/function/API/schema evidence:** `docs/SECURITY_FINDINGS.md`, `server/app.test.ts`, `src/lib/safety.test.ts`, `server/ai/evals.test.ts`.
- **Current implementation status:** `TESTED` (code/unit/API) / `OPEN` gaps identified in V2 (`SEC-013`..`SEC-017`).
- **Missing functionality:** Outreach claim-check parity (`SEC-013`), SSRF redirect-safe liveness verifier (`SEC-014`), zero-HTML PDF generation (`SEC-015`), LLM prompt-injection & provenance controls (`SEC-016`), and live multi-user cloud RLS verification (`SEC-017`).
- **Dependencies:** `SEC-013`..`SEC-017`.
- **Required backend changes:** Enforce controls per `docs/SECURITY_FINDINGS.md` prior to enabling each corresponding V2 feature.
- **Required frontend changes:** Maintain `safeExternalHref()` on all external links and explicit AI provenance banners on A–H / Prep / Roadmap views.
- **Database changes:** Strict RLS policies (`auth.uid() = user_id`) on every new V2 table (`job_evaluations`, `tailored_resume_versions`, `follow_ups`, `interview_prep_packs`, `star_stories`, `career_roadmaps`).
- **Acceptance criteria:** Every new V2 endpoint passes cross-user `404` isolation, Zod `.strict()` `422` rejection, and rate-limit enforcement tests.
- **Test cases:** Expand `server/app.test.ts` & `src/lib/safety.test.ts` for each V2 security invariant.
- **Priority:** `P0` (Tier 1 — Security & Data Integrity).

### `F4` — Monitoring
- **Existing implementation:** PII-redacting structured JSON logger (`server/logger.ts`), `X-Request-Id` correlation header, `GET /api/health` (`?refresh=1`), `ai_runs` cost/latency ledger, `ingestion_runs` ledger. `sentryDsn` is parsed in `server/config.ts:17,76` but **not initialized**.
- **Exact file/function/API/schema evidence:** `server/logger.ts`, `server/config.ts:17,76`, `server/app.ts` (`GET /api/health`), `grep -rnEi sentry server/ src/` (no SDK usage).
- **Current implementation status:** `PARTIALLY IMPLEMENTED`.
- **Missing functionality:** Actual Sentry SDK error capture (`@sentry/node` + `@sentry/react` when `SENTRY_DSN` configured, with PII `beforeSend` scrubbing via `redactObject`), uptime/failure threshold alerts (ingestion failure webhook, 5xx spike visibility), and LLM budget saturation alerting.
- **Dependencies:** `SEC-017`, `server/logger.ts`.
- **Required backend changes:** Add conditional Sentry initialization in `server.ts` / `api/index.ts` and root error handler forwarding (`beforeSend` scrubbing PII); expose `/api/admin/metrics` summary (ingestion failure rate, daily AI usage vs cap).
- **Required frontend changes:** Conditional `@sentry/react` error boundary in `src/main.tsx` if `VITE_SENTRY_DSN` is set; admin health widgets in `AdminModerationView`.
- **Database changes:** None (`ai_runs` & `ingestion_runs` already capture telemetry).
- **Acceptance criteria:** Unhandled server exceptions report anonymized stack trace + `request_id` to Sentry when `SENTRY_DSN` is set, with zero email/phone/token leakage; runs cleanly as no-op when unset.
- **Test cases:** Unit test verifying Sentry `beforeSend` scrubs emails/Indian phones/tokens before transmission.
- **Priority:** `P3` (Tier 8 — Production Readiness).

### `F5` — Backup and Restoration
- **Existing implementation:** GDPR JSON export (`GET /api/account/export`), deletion audit log (`deletion_audit_log`), and one-time import/snapshot script (`scripts/migrate_store_to_postgres.ts` writing `/tmp/careerpilot_migration_snapshot.json`).
- **Exact file/function/API/schema evidence:** `server/app.ts` (`/api/account/export`, `DELETE /api/account`), `scripts/migrate_store_to_postgres.ts`, `/supabase/schema.sql` (`deletion_audit_log`).
- **Current implementation status:** `PARTIALLY IMPLEMENTED`.
- **Missing functionality:** Documented & tested Supabase PITR/pg_dump backup verification runbook and verified per-user data restoration helper from `GET /api/account/export` JSON payload (`dry-run` validated).
- **Dependencies:** Live Supabase project access & admin scripts.
- **Required backend changes:** Add `scripts/verify_backup_restore.ts` supporting schema checksum + sample round-trip export/restore validation in isolated test project/schema.
- **Required frontend changes:** Clarify export timestamp & backup-import instructions on Profile Export card (`ProfileReportsLegal.tsx`).
- **Database changes:** None.
- **Acceptance criteria:** Running `GET /api/account/export` and re-importing non-file structured entities (preferences, applications, outreach, roadmaps) restores state losslessly in test run.
- **Test cases:** Round-trip export -> clear -> restore integrity test on `IsolatedDevMemoryRepository`.
- **Priority:** `P3` (Tier 8 — Production Readiness).

### `F6` — AI Hallucination Protection
- **Existing implementation:** `<job_description>` / `<resume_text>` XML prompt-injection delimiting, `ALLOW_REAL_PII_TO_LLM=false`, `filterParsedResumeByEvidence`, `verifyKitClaimsDeterministic`, strict Zod LLM JSON parsing, `google_search` disabled, `override_fact_check` deleted.
- **Exact file/function/API/schema evidence:** `server/ai/provider.ts`, `server/ai/privacy.ts`, `server/ai/workflows.ts`, `src/lib/resumeGuard.ts`, `server/ai/evals.test.ts` (`3/3` pass), `src/lib/safety.test.ts` (`6/6` pass).
- **Current implementation status:** `TESTED` (V1 resume & kit guards) / `PARTIALLY IMPLEMENTED` for V2 surfaces (`Outreach`, `A–H Eval`, `Interview Prep`, `Growth Roadmap`).
- **Missing functionality:** Extend deterministic post-LLM verification (`SEC-013`, `SEC-016`) to every new V2 generator: outreach parity check, A–H Block B/E/H fact-ID validation, Block D comp provenance labeling (`jd_stated` vs `market_estimate_unverified`), STAR+R fact verification, and adversarial eval suites for each new workflow.
- **Dependencies:** `C2`, `B1`, `D4`, `E3`–`E5`.
- **Required backend changes:** Enforce Zod + deterministic post-verifier helpers on all V2 LangGraph nodes before persistence.
- **Required frontend changes:** Surface provenance & confidence disclaimers wherever LLM insights appear alongside deterministic facts.
- **Database changes:** `provenance` & `fact_check_json` / `confidence` columns across new V2 tables.
- **Acceptance criteria:** Prompt-injection payloads inside JDs cannot inject unconfirmed skills, fake compensation claims, or unsupported numbers into stored evaluations, tailored CVs, outreach, or STAR stories.
- **Test cases:** Expand `server/ai/evals.test.ts` with Eval Suite C (5 adversarial A–H JD injection + tailored CV + STAR+R traps).
- **Priority:** `P0` (Tier 1 — Security & Data Integrity, co-developed with each V2 AI module).
