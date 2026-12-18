# DECISIONS.md — Architecture Decision Records (ADRs)

> **Rule (Blueprint §19 Rule 5):** Deviations from `MASTER_BLUEPRINT_v4_461496aa.md` are recorded here with explicit scope and remediation controls. Under the **Option A** mandate (`2026-12-18`), CareerPilot V1 retains and hardens its unified TypeScript/Express/Vite/Supabase architecture rather than splitting into Next.js + FastAPI.

---

## Decision Status Legend
- `PROPOSED` — Awaiting human sign-off.
- `APPROVED (OPTION A MANDATE)` — Authorized architectural baseline for this hardening phase; verified via automated tests & CI.
- `SUPERSEDED` — Replaced by a newer ADR.

---

### ADR-001: Hardened Express + TypeScript Modular API under Option A (Replaces Split FastAPI Backend)
- **Date:** 2026-12-18
- **Status:** `APPROVED (OPTION A MANDATE)`
- **Blueprint Reference:** §2, §7, §10
- **Decision:** Retain Node.js TypeScript + Express 4 mounted at `/api/*` on Vercel Serverless (`api/index.ts`, `vercel.json`) with shared pure TypeScript domain modules (`src/types.ts`, `src/lib/matching.ts`, `src/lib/resumeGuard.ts`, `src/lib/stateMachines.ts`, `src/lib/urlSafety.ts`), refactored with strict Zod schemas (`server/validation.ts`), security middleware (`server/securityMiddleware.ts`), centralized config (`server/config.ts`), and structured JSON PII-free logging (`server/logger.ts`).
- **Rationale:** Preserves Vercel single-repo deployment while eliminating schema-less request handling, rate-limit gaps, and weak error envelopes.

### ADR-002: React 19 + Vite SPA Router with Scripted Onboarding & Structured UI
- **Date:** 2026-12-18
- **Status:** `APPROVED (OPTION A MANDATE)`
- **Blueprint Reference:** §4.1, §4.2, §5, §11
- **Decision:** Retain Vite 8.3 + React 19 SPA (`src/App.tsx`), remove `ConversationalCompanion.tsx` and `/api/companion/chat`, mount the deterministic `OnboardingFlow.tsx` and structured `HomeView`, fix `/auth/callback` hangs, add `/app/jobs` pagination (`page_size=12`), `/app/admin/reports` moderation UI, and enforce `safeExternalHref()` on all rendered external links.

### ADR-003: Authoritative PostgreSQL (`SupabaseRepository`) + 25-Table Migration Replacing `data/store.json`
- **Date:** 2026-12-18
- **Status:** `APPROVED (OPTION A MANDATE)`
- **Blueprint Reference:** §7, §8
- **Decision:** Eliminate runtime reads/writes to `data/store.json` and local `data/resumes/` PDFs. Introduce `CareerRepository` (`server/repository.ts`) backed by `SupabaseRepository` in cloud/production (failing closed with `UnavailableProductionRepository` HTTP `503` in production if unconfigured) and strictly volatile `IsolatedDevMemoryRepository` in local dev/unit tests without Supabase. Deliver additive hardened DDL in `supabase/migrations/20261218000000_hardening_schema.sql` and one-time audit/migration CLI `scripts/migrate_store_to_postgres.ts`.
- **Note on Execution:** Applying `20261218000000_hardening_schema.sql` against the live Supabase project remains `BLOCKED` locally until SQL is executed via Supabase Dashboard / `supabase db push` (verified `supabase_schema_ready: false` via `/api/health`).

### ADR-004: `LLMProvider` + `@langchain/langgraph` Workflows + `RepositoryCheckpointSaver` + Default-Deny PII Boundary
- **Date:** 2026-12-18
- **Status:** `APPROVED (OPTION A MANDATE)`
- **Blueprint Reference:** §3 `H6`, §7.4, §13
- **Decision:** Implement `LLMProvider` (`GeminiLLMProvider` using `gemini-2.5-flash` + `FakeLLMProvider`), enforce `ALLOW_REAL_PII_TO_LLM=false` by default (hard-blocking binary PDF calls and scrubbing email/phone/Aadhaar/PAN before any LLM prompt), orchestrate resume parsing and application kit generation/verification via `@langchain/langgraph` `StateGraph` (`server/ai/workflows.ts`) checkpointed to `langgraph_checkpoints` (`RepositoryCheckpointSaver`), record telemetry/budgets in `ai_runs` (`20/user/day`, `500/global/day`), surface explicit provenance (`gemini` vs `fake_mock` vs `deterministic_fallback`), and disable all LLM search tools (`google_search` removed).

### ADR-005: Strict Ingestion Allowlist, Secret-Protected Cron, and No Fact-Check Override
- **Date:** 2026-12-18
- **Status:** `APPROVED (OPTION A MANDATE)`
- **Blueprint Reference:** §6, §11 M06/M09, §13.4
- **Decision:** Restrict public job ingestion (`server/ingestion.ts`) strictly to approved public ATS/job sources (`Greenhouse`, `Lever`, `Ashby`, plus public `Remotive` & `Arbeitnow` JSON feeds) with SSRF host allowlist validation, 2-miss active job expiry (`missed_cycles >= 2`), timing-safe `X-Internal-Secret` guard on `/api/internal/ingest`, server startup warmup (`ensureLiveJobsWarmup`), and scheduled `.github/workflows/ingest.yml`. Remove `override_fact_check` everywhere (`POST /applications/:id/approve` returns `422` unless `fact_check.passed === true` including §13.4 numeric & unconfirmed-skill checks).

### ADR-006: `P1` Outreach, Live HR Discovery & Client-Side Gmail OAuth (`compose`/`send` Confirmed Flow)
- **Date:** 2026-12-18
- **Status:** `APPROVED (OPTION A MANDATE)` *(User explicitly authorized Gmail OAuth scopes `gmail.compose` & `gmail.send` in UI)*
- **Blueprint Reference:** §11 M11–M12, `H7`
- **Decision:** Retain the `OutreachView.tsx` (`/app/referrals` alias) compose flow hardened with `POST /api/contacts` Bengaluru validation (`422`), `(owner_user_id, company, lower(email))` deduplication, `Idempotency-Key`, `email` + `linkedin_note` (`<= 300` chars) channels, deterministic claim verification (`verifyOutreachClaims` resolving `SEC-013`), and RFC-2822 CRLF header safety (`src/lib/gmailMime.ts`). Enable **client-side-only** Firebase Google OAuth (`src/lib/gmail.ts`, access tokens held strictly in JS memory) for saving drafts in Gmail Drafts and sending emails strictly after an explicit confirmation modal reviewing full Recipient, Subject, and Body, recorded via `POST /api/outreach/:id/mark-sent-gmail`. Add deterministic verbatim HR email extraction (`src/lib/hrContactExtraction.ts`, `POST /api/contacts/discover-live`) that stores only real published hiring emails and never fabricates addresses.

### ADR-007: Additive V2 PostgreSQL Schema Migration (`/supabase/migrations/002_careerpilot_v2.sql`)
- **Date:** 2026-12-18
- **Status:** `APPROVED (OPTION A MANDATE)` *(Remote Supabase SQL execution `NOT VERIFIED`)*
- **Decision:** Add V2 capabilities via strictly additive, idempotent DDL in `/supabase/migrations/002_careerpilot_v2.sql` (`job_evaluations`, `tailored_resume_versions`, `follow_ups`, `interview_prep_packs`, `star_stories`, `career_roadmaps`, plus V2 columns on `jobs`, `job_sources`, `applications`, and `outreach_messages`), enforcing `auth.users` cascade FKs and `auth.uid()` RLS policies while maintaining backwards-compatible fallbacks in `SupabaseRepository` (`503 schema_not_initialized` UI notices) until applied.

### ADR-008: Programmatic Pure-JS Tailored ATS PDF Generator (`server/pdfGenerator.ts`, Resolves `SEC-015`)
- **Date:** 2026-12-18
- **Status:** `APPROVED (OPTION A MANDATE)`
- **Decision:** Instead of spawning headless Chromium/Puppeteer over HTML templates (which carries XSS/SSRF risks and heavy serverless binary weight), compile tailored single-column ATS PDFs server-side in pure TypeScript/PDF-1.4 (`server/pdfGenerator.ts`) with WinAnsi/ASCII literal escaping, zero network fetches, and mandatory `verifyTailoredResumeClaims` pre-export blocking (`422`).

### ADR-009: Redirect-Safe Job Liveness Verification & Circuit Breakers (`server/ingestion.ts`, Resolves `SEC-014`)
- **Date:** 2026-12-18
- **Status:** `APPROVED (OPTION A MANDATE)`
- **Decision:** Perform URL liveness checks via `verifyJobUrlLiveness` using `validateSafeExternalFetchUrl`, `redirect: 'manual'` (max 2 re-validated hops), `HEAD`-then-capped-`GET`, `5s` timeout, and per-source circuit breakers (`reliability_score`, `consecutive_failures >= 3` auto-pause, admin reset via `/api/admin/sources`).

### ADR-010: Grounded V2 AI Workflows with Explicit Provenance (`server/ai/workflows.ts`, Resolves `SEC-016`)
- **Date:** 2026-12-18
- **Status:** `APPROVED (OPTION A MANDATE)`
- **Decision:** Extend `LLMProvider` (`MODEL_ID = 'gemini-4-hydrogen'`) and LangGraph workflows with `evaluateJobBlocksAH`, `generateTailoredResume`, `generateInterviewPrepPack`, and `generateCareerRoadmap`, wrapping untrusted JD inputs in `<job_description>` delimiters and tagging ungrounded advisory/market sections explicitly (`market_estimate_unverified`, `ai_guidance_unverified`).

### ADR-011: Job-Seeker Primary Navigation & Real-Time Job Discovery Positioning
- **Date:** 2026-12-18
- **Status:** `APPROVED (OPTION A MANDATE)`
- **Decision:** Remove `"Paste Job"` from top header CTAs, primary sidebar/bottom navigation (`Shell.tsx`), and empty-state primary buttons (`HomeAndJobs.tsx`) so the workspace stays focused on live multi-platform job discovery (`Find Jobs` / `Sync Live Jobs`), direct `Apply on Site` links, and verified recruiter outreach, while keeping `/app/paste-job` (`Score an External Job URL`) accessible as a discreet secondary tool.
