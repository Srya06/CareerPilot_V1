# PHASE_1_CHANGE_PLAN.md — Proposed Production Foundation (Awaiting Human Approval)

**Status:** `PROPOSED — DO NOT IMPLEMENT UNTIL EXPLICITLY APPROVED`  
**Zero-Disruption Scope:** Hardens the existing working CareerPilot baseline with feature flags, CI parity, additive migration hygiene, testability, and production readiness checks—without changing any existing user workflow, API contract, auth behavior, or database data.

---

## 1. Prioritized Multi-Phase Roadmap Overview

| Phase | Name | Key Deliverable | Feature Flag (Default) |
| --- | --- | --- | --- |
| **Phase 0** | Audit & Product Strategy *(Done — Read-Only)* | `BASELINE_BEFORE_V2.md`, `PRODUCT_DIFFERENTIATION.md`, `V2_IMPLEMENTATION_STATUS.md`, `PHASE_1_CHANGE_PLAN.md` | — |
| **Phase 1** | **Production Foundation** *(This Plan)* | Unified backend-enforced feature-flag registry, CI parity, additive `job_sources` constraint fix draft, config/env guardrails, Sentry stub boundary (no paid service), bundle/vite hygiene, baseline regression test expansion | `CAREERPILOT_V2_ENABLED` (`false` default for new modules; existing live features stay `on`) |
| **Phase 2** | Job Discovery Infrastructure | Provider adapter interface & registry (`Greenhouse`, `Lever`, `Ashby`, `Remotive`, `Arbeitnow` + investigate `Workday`, `BambooHR`, `Teamtailor`, `Breezy`, `SmartRecruiters`, `Recruitee`), verification history table, canonical source-link preservation | `CAREERPILOT_V2_ENABLED` |
| **Phase 3** | Advanced Job Intelligence & Trust Index | Transparent `Job Trust Index` (verified facts vs inferred signals), mandatory/preferred/inferred/unknown requirements, anonymized `Shared Job Intelligence` report aggregation & moderation | `JOB_TRUST_INDEX_ENABLED`, `SHARED_INTELLIGENCE_ENABLED` |
| **Phase 4** | Career Digital Twin & Evidence Skill Graph | Entity graph (`Candidate -> Skill -> Project/Experience/GitHub -> Evidence -> JD`), readiness breakdown, unsupported-claim detection | `CAREER_TWIN_ENABLED`, `SKILL_GRAPH_ENABLED` |
| **Phase 5** | Application Intelligence & Comms | Resume-version/source conversion analytics with `n < 5` uncertainty notices, follow-up effectiveness, Gmail inbox sync (only after explicit `gmail.readonly` scope approval) | `CAREERPILOT_V2_ENABLED` |
| **Phase 6** | Career Autopilot | Automation registry, idempotent scheduler, locking, retry/dead-letter queue, pause/resume, notifications, strict approval checkpoints | `CAREER_AUTOPILOT_ENABLED` |
| **Phase 7** | Interview Intelligence Lab | Interactive multi-turn mock interviews, claim-defense questions from real projects, rubric scoring, non-repeating history | `INTERVIEW_LAB_ENABLED` |
| **Phase 8** | Local-First Workspace | IndexedDB cache (jobs/notes/drafts/tasks), offline banner, conflict-aware sync against Supabase | `CAREERPILOT_V2_ENABLED` |
| **Phase 9** | Product Ecosystem | Typed integration registry, internal event bus, versioned `/api/v2/*` extension points, advanced reporting | `CAREERPILOT_V2_ENABLED` |
| **Phase 10** | Production Hardening | Load testing, two-user live cloud RLS test, AI golden regression evals, recovery drills, deployment sign-off | — |

---

## 2. Exact Proposed Changes for Phase 1 Only

### Existing Files to Modify (Minimal, Additive Edits Only)
1. **`server/config.ts`**
   - Add typed `featureFlags` object reading optional env vars:
     - `CAREERPILOT_V2_ENABLED` (default `false`)
     - `CAREER_TWIN_ENABLED` (default `false`)
     - `CAREER_AUTOPILOT_ENABLED` (default `false`)
     - `SKILL_GRAPH_ENABLED` (default `false`)
     - `INTERVIEW_LAB_ENABLED` (default `false`)
     - `JOB_TRUST_INDEX_ENABLED` (default `false`)
     - `SHARED_INTELLIGENCE_ENABLED` (default `false`)
   - Keep **every** existing env var and behavior unchanged.
2. **`server/app.ts`**
   - Expose read-only `flags` summary inside `GET /api/auth/config` (optional additive field; zero breaking change to existing keys).
   - Add one small `requireFeatureFlag(flagName)` middleware helper (returns `404` `{ code: 'feature_disabled' }` when off) ready for Phases 2–9 so disabled modules cannot trigger DB reads/writes or LLM spend.
   - Add `GET /api/internal/flags`? Not needed—keep public surface minimal.
3. **`.github/workflows/ci.yml`**
   - Update line 46 to run `npm test` instead of a hand-listed stale command, ensuring `src/lib/hrContactExtraction.test.ts` runs in CI automatically.
4. **`.env.example`**
   - Append commented documentation for the 7 optional feature flags (all defaulting `false`, zero secrets).
5. **`vite.config.ts`**
   - Replace `__dirname` with `import.meta.dirname` to eliminate the Vite 8.4.4 deprecation warning (no behavioral change).
6. **`src/App.tsx`** *(optional, only if you want smaller bundle warning fixed in Phase 1)*
   - Leave untouched in Phase 1 if you prefer zero UI diff; defer route-level `React.lazy` splitting to Phase 10 / later. (Recommended: **leave `src/App.tsx` untouched in Phase 1** for minimum risk.)

### New Files to Introduce in Phase 1
1. **`server/featureFlags.ts`**
   - Pure helper parsing env booleans cleanly, checking dependency rules (e.g., flag helpers), plus `requireFeatureFlag` Express middleware.
2. **`server/featureFlags.test.ts`**
   - Unit tests verifying every flag defaults `false`, toggles cleanly via env, and middleware blocks disabled endpoints without invoking downstream handlers.
3. **`supabase/migrations/003_fix_job_sources_constraint.sql`** *(FILE ONLY — NOT executed against any DB until you confirm a dev DB)*
   - Idempotent forward-only migration updating `job_sources_source_type_check` to also allow `'remotive'` and `'arbeitnow'` matching `server/validation.ts:25` and `server/ingestion.ts:1009-1010`.
   - Zero drops of tables or rows; preserves all existing records and RLS.
4. **`docs/ARCHITECTURE.md` & `docs/TESTING.md`** *(additive living docs per Section 26 — zero overwriting of existing files).*

### Files Explicitly NOT Touched in Phase 1
- All existing UI components (`src/components/*`), auth flows (`AuthGate.tsx`, `server/auth.ts`), Gmail integration (`src/lib/gmail.ts`, `src/lib/gmailMime.ts`), matching (`src/lib/matching.ts`), resume guard (`src/lib/resumeGuard.ts`), ingestion adapters (`server/ingestion.ts`), AI provider (`server/ai/provider.ts`), `package.json` dependencies / lockfiles (no new npm packages, zero paid services such as Sentry SDK yet unless approved), and `data/`.

---

## 3. Database / API / Security Impact

- **Database:** Zero tables dropped, truncated, or mutated. One forward-only migration file drafted (`003_fix_job_sources_constraint.sql`) for future execution on a **confirmed separate dev database**. Existing `002_careerpilot_v2.sql` remains untouched for you to run when ready.
- **API Contracts:** 100% backward compatible. Only additive optional `feature_flags` field returned on `GET /api/auth/config` (never exposes secrets or PII).
- **Auth & RLS:** Unchanged. Zero weakening of JWKS verification, consent gates, `fact_check` blocking, or `ALLOW_REAL_PII_TO_LLM=false`.
- **Paid Services / Credentials:** Zero new costs, zero new packages, zero OAuth scope changes.

---

## 4. Risks, Acceptance Criteria & Rollback Plan

| Risk | Mitigation |
| --- | --- |
| Accidental behavior change to existing live features | All 7 new flags default to `false` and do **not** gate any existing working V1/V2 route. |
| Running SQL against production accidentally | Phase 1 only writes migration `.sql` file; zero SQL executed remotely without explicit human approval & dev DB confirmation. |
| Test regression | Run full `npm test` (existing 41 + new flag unit tests), `npm run lint`, `npm run build`, and live `/api/health` + `/api/auth/config` checks. |

### Acceptance Criteria (Phase 1)
1. `featureFlags.ts` defaults all 7 V2 novelty flags to `false` and enforces backend `404` blocking when used.
2. `GET /api/auth/config` preserves all existing fields and includes additive `feature_flags`.
3. `.github/workflows/ci.yml` executes `npm test` (including `hrContactExtraction.test.ts`).
4. `npm test` passes (all 41 baseline tests + new flag tests), `npm run lint` exits `0`, `npm run build` exits `0` with zero `__dirname` warning.
5. Zero existing UI journeys, Gmail integration, Supabase V1 reads/writes, or API contracts altered.

### Rollback / Recovery
- Revert the 4 modified files (`server/config.ts`, `server/app.ts`, `.github/workflows/ci.yml`, `.env.example`, `vite.config.ts`) and remove `server/featureFlags.ts` / `server/featureFlags.test.ts`.
- Because no DB tables/rows are mutated and all flags default `false`, rollback is instant and zero-data-loss.

---

## 5. Questions Requiring Your Confirmation Before Phase 1 Starts

1. **Approve Phase 1 scope** as listed above (or request any adjustment, e.g., also installing Sentry SDK now vs keeping it deferred)?
2. **Baseline backup / Git snapshot:** Since `.git/` is absent inside this container, please confirm you have saved/pushed this current working version to your GitHub repo (e.g., tagged as a draft/baseline branch) so we keep it safely preserved.
3. **Separate Dev Supabase DB:** Do you want to create/confirm a separate dev Supabase project for applying `002_careerpilot_v2.sql` and `003_fix_job_sources_constraint.sql`, or hold all DB migrations until you verify?
