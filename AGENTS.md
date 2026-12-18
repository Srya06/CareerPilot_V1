# AGENTS.md — CareerPilot V1 Execution & Governance Protocol

> Canonical, vendor-neutral operating instructions for **Google AI Studio**, **Antigravity**, **Gemini agents**, automated coding tools, and human contributors working on **CareerPilot V1** (`https://github.com/Srya06/CareerPilot_V1`).

---

## 1. Mandatory Startup Read Order (Before Proposing or Writing Any Code)

Every agent session MUST inspect workspace files directly in this exact order before making claims, plans, or edits:

1. `/AGENTS.md` (this file — execution rules, gates, and reporting format).
2. `/public/assets/aistudio/MASTER_BLUEPRINT_v4_461496aa.md` (Target Product & Architecture Specification, including Section **19: REPOSITORY REALITY, EVIDENCE AND EXECUTION CONTROL**).
   - *Path note:* Blueprint Section 0 references `docs/MASTER_BLUEPRINT.md`; in this workspace the authoritative blueprint file resides at `/public/assets/aistudio/MASTER_BLUEPRINT_v4_461496aa.md`. Do not fabricate `docs/MASTER_BLUEPRINT.md` unless explicitly approved via ADR.
3. `/docs/REPOSITORY_BASELINE.md` (verified current files, dependencies, storage, auth, and runtime baseline).
4. `/docs/IMPLEMENTATION_STATUS.md` (strict evidence-backed `M01`–`M14` status table).
5. `/docs/DECISIONS.md` (approved ADRs and unapproved code divergences awaiting human decision).
6. `/docs/ARCHITECTURE_GAP_ANALYSIS.md` (concrete deltas between current repository and target blueprint).
7. `/docs/SECURITY_FINDINGS.md` (verified security gaps and remediation requirements).
8. Actual source files for the exact module you are touching (never rely solely on doc summaries or file names).

---

## 2. Core Behavioral Rules (Anti-Hallucination & Evidence Discipline)

1. **Blueprint ≠ Reality:** Treat Sections 0–18 of the Master Blueprint as the **target architecture**, never as proof that a feature, stack component, DB table, route, LangGraph graph, or security check already exists.
2. **Inspect First, Speak Second:** Never cite a file path, line number, symbol, table, column, env var, route, or command result unless directly observed in this session.
3. **Zero Fabricated Claims:**
   - Do not claim a task is complete, tested, deployed, or secure without fresh post-edit verification output.
   - Label anything unreachable or unexecuted (e.g., remote GitHub `main` history, live Vercel env/logs, live Supabase project DB/RLS, E2E Playwright runs) explicitly as `NOT VERIFIED` or `UNKNOWN`.
4. **Strict Status Vocabulary:** Use ONLY these seven statuses in docs, reviews, and reports:
   - `NOT STARTED`
   - `IMPLEMENTED`
   - `PARTIALLY IMPLEMENTED`
   - `TESTED`
   - `VERIFIED COMPLETE`
   - `BLOCKED`
   - `NOT VERIFIED`
5. **No Unapproved Scope Expansion:**
   - Do not implement `P1` (outreach/contacts/Gmail send) or `P2` features ahead of broken `P0` foundations/acceptance gates (`A1`–`A6`) unless explicitly instructed by a human.
   - Do not inject unrequested chatbots, free-text AI assistants, mock data, or synthetic job/profile records.
6. **Secret & PII Hygiene:**
   - Never read, echo, commit, or log real `.env` secrets, bearer tokens, cookies, or real candidate PII/resumes from `data/store.json` or `data/resumes/`.
   - Never weaken existing safety rules (consent gate, PDF validation, verbatim evidence substring check, fact-check blocking, manual apply/send confirmation).

---

## 3. Standard Execution Workflow

For any new feature or fix:

1. **Plan First:** Read relevant files and state:
   - Requirements in your own words + target blueprint module (`M01`–`M14`) & acceptance gate (`A1`–`A6`),
   - Exact files to read/create/modify,
   - Automated + browser tests to run/add,
   - Blockers / Human Approval Gates required (`Section 4`),
   - Any `UNAPPROVED CODE DIVERGENCE` in `/docs/DECISIONS.md` affected by the work.
2. **Check Approval Gates:** Stop and request explicit human decision BEFORE crossing any boundary listed in Section 4.
3. **Implement Minimally & Cleanly:** Edit only scoped files; keep fallbacks/mocks clearly tagged and non-silent when AI/storage is required.
4. **Verify Strictly:**
   - Run `npm run lint` (`tsc --noEmit`), unit/integration tests (`tsx --test ...` with isolated state), `npm run build`, and UI browser verification where UI changes.
   - Inspect tests to ensure they test real invariants and do not pollute `data/store.json`.
5. **Update Governance Docs:** Update `/docs/IMPLEMENTATION_STATUS.md`, `/docs/DECISIONS.md`, `/docs/SECURITY_FINDINGS.md`, and `/docs/ARCHITECTURE_GAP_ANALYSIS.md` with fresh verified evidence before reporting completion.

---

## 4. Human Approval Gates (MANDATORY STOP POINTS)

Agents MUST pause and obtain explicit human approval (recorded as an approved ADR in `/docs/DECISIONS.md`) **before** performing any of the following:

1. **Architecture or Framework Change:** Switching between the current Express+Vite TypeScript monolith and the Blueprint target Next.js 16 + Python FastAPI split (or modifying hosting topology).
2. **Authentication, Session, or JWT Model Change:** Changing token verification, disabling/keeping `/api/auth/demo`, adding/changing OAuth flows, or changing session storage.
3. **Database Schema, Storage Engine, or RLS Change:** Creating/altering tables or columns in `supabase/schema.sql`, changing primary persistence between `data/store.json` and Supabase/Postgres, writing RLS policies, or adding Alembic migrations.
4. **API Contract Change:** Changing route prefixes (`/api/*` vs `/v1/*`), payload fields, enum values, error schemas, or pagination behavior.
5. **New Job Source or Contact Source:** Adding any scraper, API adapter, web-search tool, or third-party feed beyond Blueprint-approved legal/terms-checked sources (`Greenhouse`, `Lever`, `Ashby`, `Adzuna` after `H5`).
6. **AI Model, Orchestration, or Privacy Boundary Change:** Changing Gemini model IDs, enabling `ALLOW_REAL_PII_TO_LLM=true` (requires Blueprint `H6` sign-off), enabling LLM tools (e.g. `google_search`), changing LangGraph/provider structure, or changing PII redaction rules.
7. **New OAuth Scopes or Third-Party Integrations:** Requesting Google Gmail `gmail.send` scope (requires Blueprint `H7` + CASA/verification review) or any Workspace/external OAuth integration.
8. **New Dependencies:** Installing any npm or Python package.
9. **Production Deployment, Paid Infrastructure, or Cron Provisioning:** Deploying to Vercel, running Supabase production migrations, provisioning Cloud SQL / LangGraph Postgres, enabling paid LLM billing, or activating scheduled ingestion workflows.
10. **Weakening or Bypassing Safety Guardrails:** Allowing fact-check overrides (`override_fact_check`), skipping `confirmed_by_user` confirmation before apply/send, bypassing consent checks, or weakening PDF limits.

---

## 5. Verification & Test Integrity Rules

1. **Never Weakening Tests:** Do not delete tests, mark tests `.skip`, relax numeric assertions, or return hardcoded test fixtures to manufacture a green run.
2. **Isolated Test State:** Do not run integration tests that write directly to live `data/store.json` without isolating storage path / mocking store state cleanly. (Note: `server/app.test.ts` currently writes test records into the active store unless isolated — see `/docs/IMPLEMENTATION_STATUS.md`.)
3. **Dual-Check Before Completion Claims:** Any claim of `VERIFIED COMPLETE` MUST pass every item in Blueprint Section 19, Rule 4 (`Completion Evidence Checklist`). If integration, AI eval, or Playwright E2E tests have not been run, the maximum permitted status for an audited module is `TESTED` (if unit-tested) or `PARTIALLY IMPLEMENTED`.

---

## 6. Escalation Format for Unknowns & Blockers

When blocked or facing unverified state, report using exact headings:
- `WHAT IS UNKNOWN:`
- `WHY IT MATTERS:`
- `EVIDENCE AVAILABLE:`
- `HOW TO VERIFY:`
- `REQUIRED HUMAN ACTION:`

---

## 7. Mandatory End-of-Task Report Format

Every engineering task report must end with:

1. **Task & Target Blueprint Module:** Scope worked on + `M01`–`M14` ID.
2. **Verified Changes:** Exact files edited (`file:line`), excluding secrets/PII.
3. **Status Classification:** Updated status using ONLY the 7 allowed statuses.
4. **Verification Output:** Exact commands run, exit codes, pass/fail counts, UI checks performed, and anything `NOT VERIFIED`.
5. **Security & Contract Impact:** Ownership, auth, URL/PII/prompt safety, and API/schema impact.
6. **Governance Docs Updated:** Confirm updates to `/docs/*`.
7. **Remaining Unknowns / Blockers & Next Single Step.**
