# CareerPilot OS V2 — Architecture

> Additive expansion layered cleanly on top of the working CareerPilot V1 Express + Vite + React + Supabase TypeScript monolith. Zero existing V1 routes, schemas, or auth flows were removed or rewritten.

## High-Level Layers

1. **Core V1 Application (Preserved Intact)**
   - Express API router at `/api/*` (`server/app.ts`)
   - Authoritative Supabase Postgres & Storage (`server/repository.ts`, `server/supabaseSync.ts`)
   - Auth & consent enforcement (`server/auth.ts`, `GET /api/auth/config`, Google Gmail `gmail.compose` + `gmail.send` client OAuth)
   - Live job ingestion (`greenhouse`, `lever`, `ashby`, `remotive`, `arbeitnow`), ATS audits, resume-grounded kits, outreach, and growth analytics

2. **V2 OS Modular Foundation (New, Additive)**
   - **Feature Flags (`server/featureFlags.ts`)**: Backend-enforced opt-out flags (`CAREERPILOT_V2_ENABLED`, `CAREER_TWIN_ENABLED`, `CAREER_AUTOPILOT_ENABLED`, `SKILL_GRAPH_ENABLED`, `INTERVIEW_LAB_ENABLED`, `JOB_TRUST_INDEX_ENABLED`, `SHARED_INTELLIGENCE_ENABLED`). Disabled flags return `404 { code: 'feature_disabled', flag }`.
   - **Provider Registry & Event Bus (`server/providerRegistry.ts`)**: Typed registry distinguishing 5 `live_active` official APIs/feeds from 6 `planned_investigation` adapters requiring terms/robots approval, plus an internal career event bus.
   - **Career Autopilot (`server/autopilot.ts`)**: 10 configurable automation templates with idempotent `run_key` tracking, in-process locking, execution logs, and in-app notifications. External actions require explicit human confirmation; `recruiter_reply_check` remains safely disabled until `gmail.readonly` scope approval.
   - **Additive API Router (`server/v2OsRouter.ts`)**: Mounted at `/api/v2/*` inside `createApiRouter`.

3. **Pure Intelligence Engines (`src/lib/*`)**
   - `careerTwin.ts` — Deterministic Evidence-Based Skill Graph (`verified_evidence`, `user_claimed_only`, `missing_evidence`) and 4-dimension Career Digital Twin readiness score.
   - `jobTrust.ts` — Job Trust Index separating verified facts from inferred legitimacy signals (with anti-brigading cap on community reports) and anonymized Shared Job Intelligence Network summaries (zero reporter PII).
   - `applicationIntelligence.ts` — Closed-loop conversion analytics across resume variant, match bucket, source platform, stage turnaround medians, and converting skills with `n < 5` uncertainty badges.
   - `interviewLab.ts` — Non-repeating mock prompts grounded in confirmed `CandidateFact[]` items with ethical, non-penalizing STAR+R feedback.
   - `localWorkspace.ts` — Local-first offline scratch notes with deterministic conflict detection (never silently overwrites) and validated JSON export/import.

4. **Modular Frontend Views (`src/components/os/*`)**
   - `/app/twin` → `CareerTwinView.tsx`
   - `/app/trust` → `TrustAndNetworkView.tsx`
   - `/app/autopilot` → `AutopilotView.tsx`
   - `/app/interview-lab` → `InterviewLabView.tsx`
   - Embedded inside `/app/growth` → `AppIntelligenceSection.tsx`
   - Header drawer → `OfflineWorkspaceBar.tsx`

## Additive SQL Migrations (File Only — Not Applied Remotely)

- `supabase/migrations/003_fix_job_sources_constraint.sql` — Extends `job_sources_source_type_check` to include `'remotive'` and `'arbeitnow'`.
- `supabase/migrations/004_careerpilot_os_innovations.sql` — Defines additive tables (`job_source_references`, `job_verification_history`, `career_twin_snapshots`, `autopilot_rules`, `autopilot_executions`, `notifications`, `interview_lab_sessions`, `career_workspace_notes`) with RLS policies.
