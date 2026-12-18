# ARCHITECTURE_GAP_ANALYSIS.md — CareerPilot V2 Implementation vs Blueprint Target

**Baseline Reference:** `/public/assets/aistudio/MASTER_BLUEPRINT_v4_461496aa.md` (§0–§18) + CareerPilot V2 Upgrade (`2026-12-18`).

---

## 1. Layer-by-Layer Architecture Alignment (Option A V2)

| Domain | Option A V2 Target | Verified Current State (`2026-12-18`) | Residual Gap / Blocker |
| --- | --- | --- | --- |
| **Frontend Framework & UI Flows** | Hardened React 19 + Vite SPA (`src/`), scripted `OnboardingFlow`, structured `Home` (`Follow-ups Due`), `Jobs` (A–H Deep Eval + Legitimacy + Freshness + Liveness), `Applications` (Tailored ATS CV, Interview Prep, STAR+R, Outcome modal), `Outreach` (`Email` & `LinkedIn <=300`), `Growth` (`30/60/90 Roadmap`, `Rejection Analytics`), `Profile` (`ATS Resume Health Audit`), `Moderation` (`Permitted ATS Sources`) | Implemented & verified in headless Chromium (`1440x900` & `390x844` mobile, `0` console errors, `0` console warnings) | Live browser E2E against remote Supabase Auth/Postgres post-`002_careerpilot_v2.sql` remains `NOT VERIFIED` |
| **Backend API & Security** | Modular TypeScript Express (`/api/*`) with Zod schemas, rate limits, `Idempotency-Key`, pinned JWT `algorithms`, security headers, pure-JS ATS PDF builder, redirect-safe liveness checker, `SEC-013` outreach guard | Implemented in `server/app.ts`, `server/pdfGenerator.ts`, `server/validation.ts`, `server/securityMiddleware.ts`, `server/auth.ts`, `server/config.ts`; verified in `server/app.test.ts` | Uses `/api/*` prefix (`ADR-001`) rather than `/v1/*`; `SENTRY_DSN` SDK wiring remains optional/unconfigured (`SEC-017`) |
| **Persistence & Schema** | Authoritative PostgreSQL (`SupabaseRepository`) across V1 (`supabase/schema.sql`) + V2 (`supabase/migrations/002_careerpilot_v2.sql`) + private `resumes` Storage bucket | V1 tables active (`supabase_schema_ready: true`); V2 DDL authored with `auth.users` FKs & RLS in `/supabase/migrations/002_careerpilot_v2.sql`; full V2 repo methods verified in `IsolatedDevMemoryRepository` | **Cloud V2 Migration Pending:** Remote Supabase execution of `/supabase/migrations/002_careerpilot_v2.sql` is `NOT VERIFIED` until applied in Supabase SQL Editor |
| **Authentication** | Supabase Auth JWKS (`RS256`/`ES256`/`EdDSA`), dev-only `demoAuth`, strict `404` admin gate | Verified in `server/auth.ts` & `server/app.test.ts` (`prod demoAuth=404`, non-admin `404`, `alg=none` rejected) | Live Supabase email/OAuth login & deletion tested once cloud V2 schema is applied |
| **AI & Orchestration** | `LLMProvider` (`MODEL_ID = 'gemini-4-hydrogen'`, `GeminiLLMProvider` + `FakeLLMProvider`), LangGraph workflows + V2 workflows (A–H Eval, Tailored CV, Interview Prep, Career Roadmap), `ai_runs` budgets, default `ALLOW_REAL_PII_TO_LLM=false`, no search tools | Implemented in `server/ai/*`; verified in `server/ai/evals.test.ts` and `server/app.test.ts` | Live Gemini runtime latency/quota testing deferred to cloud runbook smoke test |
| **Ingestion & Scheduling** | Approved ATS (`Greenhouse`, `Lever`, `Ashby`), SSRF URL guard, redirect-safe liveness checker, canonical repost dedup, circuit breakers, `/internal/ingest`, 6h GitHub cron, 2-miss expiry | Implemented & verified (`server/ingestion.ts`, `.github/workflows/ingest.yml`, `app.test.ts`) | Live Postgres `jobs_count: 0` until ingestion run triggers against Supabase |
| **Testing & CI/CD** | Typecheck + Vite build + unit (`matching`, `safety`, `jobIntelligence`, `atsAudit`, `careerAnalytics`) + AI evals + isolated API tests + Chromium E2E + CI workflow | **All 34 local Node tests, `tsc --noEmit`, `vite build`, and Playwright Chromium audit PASS (`0` errors)** | Live remote GitHub Actions CI run `NOT VERIFIED` (no `.git` directory in container) |

---

## 2. Database Schema Coverage (`supabase/schema.sql` + `002_careerpilot_v2.sql`)

All V1 tables (`supabase/schema.sql` + `001_option_a_hardening.sql`) are active in cloud (`supabase_schema_ready: true`). CareerPilot V2 adds 6 normalized tables (`job_evaluations`, `tailored_resume_versions`, `follow_ups`, `interview_prep_packs`, `star_stories`, `career_roadmaps`) and additive columns on `jobs`, `job_sources`, `applications`, and `outreach_messages` in `/supabase/migrations/002_careerpilot_v2.sql`, all protected by `auth.users(id)` cascade FKs and `auth.uid()` RLS policies.
