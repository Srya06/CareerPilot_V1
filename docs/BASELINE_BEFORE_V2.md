# BASELINE_BEFORE_V2.md — Zero-Disruption Pre-Expansion Baseline

**Captured:** 2026-12-19  
**Mode:** Phase 0 Read-Only Audit (zero application code, database, migration, config, dependency, lockfile, CI/CD, or deployment files modified).  
**Preservation Guarantee:** All existing working features, UI flows, API contracts, Supabase V1 schema, Gmail client-side OAuth integration, and local workspace files remain completely untouched and preserved as the protected baseline ("drafted" snapshot).

---

## 1. Git & Environment State

| Item | Observed Value | Status / Note |
| --- | --- | --- |
| Git repository (`.git/`) | **Absent** (`fatal: not a git repository`) | Commit hash and feature branch creation cannot be executed inside this container. Recommend exporting/pushing a tagged snapshot (`v1-protected-baseline`) on GitHub before Phase 1 code changes. |
| Workspace root | `/app/applet` | Existing 9 files in `docs/` left unmodified. |
| Legacy local `data/` folder | Exists (`data/store.json` 738,912 bytes; `data/resumes/` directory) | **Not read or echoed** per PII hygiene rules. Runtime no longer writes to `data/`; archive/clean manually outside automated rollout if desired. |
| Process env key names visible in shell | `APP_URL`, `GEMINI_API_KEY`, `NODE_ENV` | Secret values intentionally never printed. Note Supabase keys are loaded at runtime into the dev server (`storage_mode: "supabase"` confirmed via `/api/health`). |
| Live `/api/health` snapshot | `200 OK` · `version: "1.0.0"` · `storage_mode: "supabase"` · `gemini_configured: true` · `supabase_configured: true` · `supabase_schema_ready: true` · `jobs_count: 138` · `last_ingestion_at: "2026-12-18T09:55:10.121+00:00"` | Live V1 Supabase schema is active and seeded with 138 jobs. |
| Live `/api/auth/config` snapshot | `supabase_configured: true` · `demo_auth_enabled: false` · `google_oauth_enabled: false` | Google sign-in provider is currently disabled on the Supabase Auth project; `AuthGate.tsx` gracefully hides the broken Google button and keeps Email & Password login active. |
| Target DB identity verification | **NOT VERIFIED** (separate dev vs prod Supabase project not confirmed) | Per Part C5, confirm a dedicated staging/dev Supabase project before applying new migrations. |

---

## 2. Baseline Verification Commands (Actual Output, 2026-12-18 / Baseline)

| Check | Command | Exit Code | Result |
| --- | --- | ---: | --- |
| Unit, Eval & Integration Tests | `npm test` (8 files via `tsx --test`) | `0` | **41/41 PASS** (`0` fail, `0` skipped, `4068.92ms`) |
| TypeScript Type Check | `npm run lint` (`tsc --noEmit`) | `0` | **PASS** (zero errors) |
| Production Frontend Build | `npm run build` (`vite build`) | `0` | **PASS** (`861ms`; `dist/index.html` 1.54 kB, CSS 40.13 kB, JS 1,113.92 kB) |
| Pre-existing Build Warnings | Vite 8.4.4 | — | (1) `__dirname` deprecation warning at `vite.config.ts:22:40`; (2) main JS bundle `1,113.92 kB` exceeds 500 kB chunk warning. Recorded as baseline debt (do not attribute to V2). |
| Remote GitHub Actions CI/Cron | `.github/workflows/ci.yml`, `ingest.yml` | — | **NOT VERIFIED** (no `.git/`). Note drift: `ci.yml:46` omits `src/lib/hrContactExtraction.test.ts` which `package.json` includes. |
| Cloud V2 Migration (`002_careerpilot_v2.sql`) | Supabase SQL Editor | — | **NOT VERIFIED** against remote Postgres. App handles missing V2 tables gracefully with `persisted: false` and `localStorage` caching for Growth roadmaps. |
| Live Multi-User Cloud RLS & `auth.admin.deleteUser` | Remote Supabase | — | **NOT VERIFIED** interactively. |
| Interactive Gmail OAuth Popup | User browser (`firebase-applet-config.json`) | — | **NOT VERIFIED** headlessly. |

### Exact Test Files Included in `npm test`
1. `src/lib/matching.test.ts` (10 tests)
2. `src/lib/safety.test.ts` (7 tests)
3. `src/lib/jobIntelligence.test.ts` (5 tests)
4. `src/lib/atsAudit.test.ts` (2 tests)
5. `src/lib/careerAnalytics.test.ts` (1 test)
6. `src/lib/hrContactExtraction.test.ts` (5 tests)
7. `server/ai/evals.test.ts` (AI evals)
8. `server/app.test.ts` (11 integration tests)

---

## 3. Existing Technology Stack (Retained — Zero Stack Replacement)

- **Frontend:** React 19, TypeScript 7.0.2, Vite 8.3/8.4, Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`
- **Backend:** Node.js, Express 4.21, TypeScript (`tsx` in dev), Zod 4.6, `jose` 6.3, `multer` 2.5, `unpdf` 3.1, `pdfkit` 0.21
- **AI / Orchestration:** `@google/genai` 2.4 (`MODEL_ID = 'gemini-4-hydrogen'` in `server/ai/provider.ts`), `@langchain/langgraph` 1.8
- **Database / Auth / Storage:** Supabase PostgreSQL (`@supabase/supabase-js` 2.120), Supabase Auth (JWKS `RS256`/`ES256`/`EdDSA`), Private Supabase Storage bucket `resumes`
- **Gmail OAuth:** Firebase JS SDK 13.5 client-side Google OAuth (`gmail.compose`, `gmail.send` — tokens held strictly in JS memory, never Web Storage)
- **Deployment / Automation:** Vercel serverless config (`vercel.json` -> `api/index.ts`), GitHub Actions (`ci.yml`, `ingest.yml` 6-hour cron)
- **Observability:** Structured JSON PII-redacted logger (`server/logger.ts`); `SENTRY_DSN` declared in `.env.example` and `server/config.ts` (SDK **not** yet installed/wired)

---

## 4. Existing Schema & Migrations Inventory (Read-Only)

- **`supabase/schema.sql`** (624 lines, 28 V1/support tables + 6 V2 tables + RLS enabled on all tables + private `resumes` storage bucket policies):
  - Core V1/Hardening: `profiles`, `consents`, `preferences`, `user_settings`, `resumes`, `resume_skills`, `resume_entries`, `job_sources`, `jobs`, `job_skills`, `matches`, `applications`, `application_events`, `drafts`, `recruiter_contacts`, `outreach_messages`, `outreach_events`, `connected_accounts`, `quality_reports`, `quality_report_events`, `quality_checks`, `ingestion_runs`, `idempotency_keys`, `ai_runs`, `langgraph_checkpoints`, `rate_limits`, `public_reports`, `deletion_audit_log`.
  - V2 Tables (also in `002_careerpilot_v2.sql`): `job_evaluations`, `tailored_resume_versions`, `follow_ups`, `interview_prep_packs`, `star_stories`, `career_roadmaps`.
- **`supabase/migrations/001_option_a_hardening.sql`** (additive hardening migration).
- **`supabase/migrations/002_careerpilot_v2.sql`** (additive idempotent V2 migration; remote apply **NOT VERIFIED**).
- **Schema Drift Found (Read-Only):**
  - `supabase/schema.sql:131` constrains `job_sources.source_type` to `('greenhouse', 'lever', 'ashby', 'adzuna', 'pasted')`, whereas `server/validation.ts:25` and `server/ingestion.ts:1009-1010` also support `'remotive'` and `'arbeitnow'`. This must be addressed via an additive forward-only migration in Phase 2 (not by editing old applied migrations).

---

## 5. Existing API Surface Inventory (`server/app.ts` — 2,955 lines)

All routes mount under `/api/*` via `createExpressApp` (must remain backward compatible):

- **Health / Config / Setup:** `GET /health`, `GET /setup/schema-sql`, `GET /auth/config`, `POST /public-reports`, `POST /auth/demo` (hard-blocked `404` in prod), `POST /internal/ingest` (`X-Internal-Secret`).
- **Identity / Profile / Consents:** `GET /me`, `POST /consents`, `GET|PUT /profile`, `PUT /preferences`, `PUT /onboarding`, `GET|PUT /settings`, `GET /account/export`, `DELETE /account`.
- **Resumes:** `GET|POST /resumes`, `GET|DELETE /resumes/:id`, `GET /resumes/:id/signed-url`, `GET /resumes/:id/ats-audit`, `POST /resumes/:id/retry`, `POST /resumes/:id/confirm`, `POST /resumes/manual-confirm`.
- **Jobs & Matching:** `GET /jobs`, `POST /jobs/ingest`, `POST /jobs/paste/extract`, `POST /jobs/paste`, `GET /jobs/:id`, `POST /jobs/:id/verify-liveness`, `GET|POST /jobs/:id/evaluation`, `POST /jobs/:id/match`.
- **Applications / Tailored CV / Interview Prep:** `GET|POST /applications`, `GET|DELETE /applications/:id`, `GET|POST /applications/:id/tailored-cv`, `GET /applications/:id/tailored-cv/:vid/pdf`, `GET|POST /applications/:id/interview-prep`, `POST /applications/prepare`, `PATCH /applications/:id/draft`, `POST /applications/:id/approve`, `PATCH /applications/:id/status`.
- **Contacts & Outreach:** `GET|POST /contacts`, `POST /contacts/discover-live`, `GET /outreach`, `GET /outreach/:id`, `POST /outreach/prepare`, `PATCH /outreach/:id`, `POST /outreach/:id/mark-opened`, `POST /outreach/:id/mark-sent`, `POST /outreach/:id/mark-sent-gmail`, `POST /outreach/:id/discard`.
- **Follow-Ups / STAR+R / Analytics:** `GET|POST /follow-ups`, `PATCH /follow-ups/:id`, `GET|POST /star-stories`, `DELETE /star-stories/:id`, `GET /analytics/career-growth`, `GET|POST /analytics/roadmap`.
- **Reports & Admin:** `GET|POST /reports`, `GET /reports/:id`, `GET /admin/reports`, `POST /admin/reports/:id/resolve`, `GET|POST /admin/sources`, `PATCH /admin/sources/:id`.

---

## 6. Existing Frontend Routes & User Journeys (`src/App.tsx`, `src/components/Shell.tsx`)

- **Public:** `/` (`LandingPage`), `/auth` (`AuthGate`), `/auth/callback`, `/privacy`, `/terms`, `/contact`, `/report-listing`.
- **Authenticated Workspace:**
  - `/app/onboarding` (`OnboardingFlow`)
  - `/app/home` (`HomeView`)
  - `/app/jobs` (`JobsFeedView`) & `/app/jobs/:id` (`JobDetailView`)
  - `/app/paste-job` (`PasteJobView` — secondary external URL utility)
  - `/app/applications` (`ApplicationsTrackerView`) & `/app/applications/:id` (`ApplicationDetailView`)
  - `/app/outreach` & `/app/referrals` (`OutreachView` — live HR discovery + Gmail compose/send)
  - `/app/growth` (`GrowthView` — KPI strip, above-the-fold 30/60/90 roadmap, pipeline, rejection analytics, missing skills)
  - `/app/reports` (`ReportsView`)
  - `/app/admin/reports` (`AdminModerationView`, returns 404 screen to non-admins)
  - `/app/profile` (`ProfileSettingsView` — profile, resume management, ATS audit, connected Gmail card, export/delete)

---

## 7. Existing Configuration & Feature Flags

Currently `server/config.ts` has environment-driven booleans (`demoAuthEnabled`, `allowRealPiiToLlm`, `useMockLlm`) and numeric caps (`aiDailyUserCap=20`, `aiDailyGlobalCap=500`), **but no unified V2 novelty feature-flag registry yet**. Introducing a single typed flag helper in `server/config.ts` (defaulting risky/new modules to `false`) is planned in Phase 1.

### Environment Variables in `.env.example` (Names Only)
`GEMINI_API_KEY`, `APP_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWT_ALGS`, `ENABLE_DEMO_AUTH`, `SESSION_SECRET`, `INTERNAL_SECRET`, `ALLOW_REAL_PII_TO_LLM`, `USE_MOCK_LLM`, `AI_DAILY_USER_CAP`, `AI_DAILY_GLOBAL_CAP`, `SENTRY_DSN`.

---

## 8. Existing Technical Debt (Recorded Before V2)

1. `server/app.ts` (2,955 lines) and `server/repository.ts` (3,110+ lines) are large modular files; extend incrementally without risky wholesale rewrites.
2. `server/ai/provider.ts` (1,577 lines) bundles all prompts/schemas; keep existing interfaces intact and add new workflows in separate focused modules under `server/ai/` when needed.
3. `.github/workflows/ci.yml` misses `src/lib/hrContactExtraction.test.ts` compared to `package.json`.
4. `supabase/schema.sql` `job_sources.source_type` check constraint omits `remotive` and `arbeitnow`.
5. `package.json` `"start": "node server.ts"` relies on runtime TS support; verify production container execution strategy vs `tsx` / compiled output before non-Vercel hosting.
6. `SENTRY_DSN` declared but SDK not installed or initialized.
7. Main Vite client bundle is `1,113.92 kB` (no route-level lazy code splitting yet).
8. `vite.config.ts:22` triggers `__dirname` deprecation warning on Vite 8.4.4.
9. Legacy `data/store.json` + `data/resumes/` remain on disk (unused at runtime; verify backup/removal outside V2 rollout).
10. No centralized V2 feature-flag registry or backend enforcement yet.
