# REPOSITORY_BASELINE.md — Verified Workspace State (CareerPilot V2)

**Updated:** 2026-12-18  
**Architecture Baseline:** Option A — Express 4 + React 19 + Vite 8.3 + TypeScript + Supabase PostgreSQL (`schema.sql` + `001` + `002_careerpilot_v2.sql`) + `@langchain/langgraph` + Gemini (`gemini-4-hydrogen`).  
**Environment Boundary:** `.git/` is absent in this workspace; live port `3000` dev server responds `200 OK` on `/api/health` (`"storage_mode":"supabase","gemini_configured":true,"supabase_configured":true,"supabase_schema_ready":true,"jobs_count":0`). Remote execution of V2 migration `/supabase/migrations/002_careerpilot_v2.sql` in Supabase SQL Editor remains `NOT VERIFIED`.

---

## 1. Verified Key Artifacts on Disk

| Path | Role |
| --- | --- |
| `/package.json` | Dependencies & scripts (`dev`, `start`, `build`, `lint`); `@langchain/langgraph`, `zod`, `@google/genai`, `@supabase/supabase-js`, `jose`, `unpdf`, `multer` |
| `/.env.example` & `/.gitignore` | Safe env var template (`ALLOW_REAL_PII_TO_LLM=false`); `.gitignore` excludes `.env*`, `data/`, `dist/`, `.playwright-cli/` |
| `/server.ts` & `/api/index.ts` | Local dev/prod server (`port 3000`) & Vercel serverless handler |
| `/server/config.ts`, `/server/logger.ts` | Centralized runtime config (disables demo auth in prod) & PII-redacted structured JSON logger (`request_id`) |
| `/server/securityMiddleware.ts`, `/server/validation.ts` | Security headers, CORS allowlist, sliding-window rate limits, `Idempotency-Key`, strict Zod schemas (V1 + V2) |
| `/server/auth.ts` | Pinned Supabase JWKS (`RS256`/`ES256`/`EdDSA`), dev-only HS256 demo, timing-safe `X-Internal-Secret`, `404` non-admin conceal |
| `/server/repository.ts` | `CareerRepository`, `SupabaseRepository`, `IsolatedDevMemoryRepository`, `UnavailableProductionRepository` |
| `/server/pdfGenerator.ts` | Pure-JS single-column ATS PDF 1.4 generator (no headless HTML rendering; mitigates `SEC-015`) |
| `/server/ai/*` | `provider.ts` (`GeminiLLMProvider` + `FakeLLMProvider`), `privacy.ts`, `workflows.ts` (V1 + V2 LangGraph/AI workflows), `checkpointer.ts` |
| `/server/ingestion.ts` | Approved public ATS & feeds (`Greenhouse`, `Lever`, `Ashby`, `Remotive`, `Arbeitnow`), `ensureLiveJobsWarmup`, `discoverLiveHrContactsFromJobs`, redirect-safe SSRF `verifyJobUrlLiveness`, canonical dedup, circuit breakers, 2-miss expiry |
| `/server/app.ts` & `/server/gemini.ts` | V1 + V2 Express API router (incl. `/api/contacts/discover-live`, `/api/outreach/:id/mark-sent-gmail`, `/api/jobs/ingest`) + workflow facade |
| `/src/lib/*` | Pure tested `matching.ts`, `jobIntelligence.ts`, `atsAudit.ts`, `careerAnalytics.ts`, `resumeGuard.ts`, `hrContactExtraction.ts`, `gmailMime.ts`, `gmail.ts`, `stateMachines.ts`, `urlSafety.ts`, `api.ts` |
| `/src/components/*` | `Shell`, `LandingPage`, `AuthGate`, `OnboardingFlow`, `HomeAndJobs`, `ApplicationsView`, `OutreachView`, `GrowthView`, `ProfileReportsLegal` |
| `/firebase-applet-config.json` | Firebase Auth project config used by client-side Gmail OAuth (`gmail.compose`, `gmail.send`) |
| `/supabase/schema.sql`, `migrations/001*.sql`, `migrations/002_careerpilot_v2.sql` | V1 schema (`supabase_schema_ready: true`) + additive V2 Postgres DDL & RLS policies (`NOT VERIFIED` remotely) |
| `/.github/workflows/ci.yml` & `ingest.yml` | CI workflow & 6-hour scheduled ATS ingestion workflow |
| `/*.test.ts` | `matching.test.ts`, `safety.test.ts`, `jobIntelligence.test.ts`, `atsAudit.test.ts`, `careerAnalytics.test.ts`, `hrContactExtraction.test.ts`, `server/ai/evals.test.ts`, `server/app.test.ts` |

---

## 2. Verification Checks Executed (`2026-12-18`)

| Check | Command | Outcome | Scope / Notes |
| --- | --- | --- | --- |
| TypeScript check | `npm run lint` (`tsc --noEmit`) | **PASSED (exit 0)** | Clean across `src/`, `server/`, `api/`, `scripts/`, tests |
| Production build | `vite build` (`compile_applet`) | **PASSED (exit 0)** | Compiled client bundle into `dist/` |
| Automated Test Suite | `npx tsx --test src/lib/matching.test.ts src/lib/safety.test.ts src/lib/jobIntelligence.test.ts src/lib/atsAudit.test.ts src/lib/careerAnalytics.test.ts src/lib/hrContactExtraction.test.ts server/ai/evals.test.ts server/app.test.ts` | **PASSED (39/39)** | All 39 unit, safety, HR contact extraction, MIME/CRLF, intelligence, ATS audit, growth analytics, AI eval, and API integration tests pass |
| Cloud V2 Migration (`002`) | Remote Supabase SQL Editor | **NOT VERIFIED** | `/supabase/migrations/002_careerpilot_v2.sql` must be applied in Supabase SQL Editor for live cloud V2 table persistence |
| Git History & Remote CI | `git status` | **NOT VERIFIED (`no .git directory`)** | Workspace container has no `.git` metadata |
