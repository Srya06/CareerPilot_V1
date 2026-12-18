# RUNBOOK_AND_DEPLOYMENT.md — Operations, Deployment & Verification Runbook

## 1. Environment Configuration (`.env` / Vercel Dashboard)

Configure the following environment variables in Vercel (**never commit real values to Git**):

- **Required (Backend & Frontend Supabase):**
  - `VITE_SUPABASE_URL` — Project API URL (`https://<ref>.supabase.co`)
  - `VITE_SUPABASE_PUBLISHABLE_KEY` — Supabase publishable (`anon`) key
  - `SUPABASE_URL` — Same Supabase Project API URL
  - `SUPABASE_SECRET_KEY` — Service-role secret key (server-side only; never prefix `VITE_`)
  - `SUPABASE_JWT_ALGS` — Default `RS256,ES256` (optional `EdDSA`)
- **Required (AI & Scheduled Jobs):**
  - `GEMINI_API_KEY` — Google Gemini API key (server-side only)
  - `INTERNAL_SECRET` — Random 32+ char secret matching GitHub Actions `INTERNAL_SECRET`
  - `APP_URL` — Production canonical URL (`https://<your-app>.vercel.app`) for CORS & cron calls
  - `ALLOW_REAL_PII_TO_LLM` — Keep `false` (default) until Gate `H6` paid AI data-privacy sign-off
- **Optional Controls:**
  - `ENABLE_DEMO_AUTH` — Always ignored/blocked (`404`) when `NODE_ENV=production` or `VERCEL_ENV=production`
  - `USE_MOCK_LLM` — `true` only in CI or isolated offline testing
  - `AI_DAILY_USER_CAP` (`20`), `AI_DAILY_GLOBAL_CAP` (`500`)

---

## 2. Database Migration & Storage Setup (Required Unblock Step)

Before deploying to production or authenticating live users on port `3000`:

1. Open your Supabase project **SQL Editor** (or use Supabase CLI `supabase db push` linked to your project).
2. Execute the complete idempotent migration:
   - `/supabase/migrations/20261218000000_hardening_schema.sql`
3. Verify the API reports schema readiness:
   ```bash
   curl -s https://<your-app>.vercel.app/api/health
   # Expected: "status":"ok","storage_mode":"supabase","supabase_schema_ready":true
   ```
4. If migrating existing dev records from `data/store.json`:
   ```bash
   # Preview PII-free audit first:
   npx tsx scripts/migrate_store_to_postgres.ts
   # Commit valid UUID profiles, public ATS jobs, and related records:
   SUPABASE_URL=... SUPABASE_SECRET_KEY=... npx tsx scripts/migrate_store_to_postgres.ts --execute
   ```
5. Enable **Google OAuth** in Supabase Authentication -> Providers -> Google, and add `<APP_URL>/auth/callback` to **Redirect URLs**.

---

## 3. GitHub Actions CI & Scheduled ATS Ingestion

Add these repository secrets in GitHub (**Settings -> Secrets and variables -> Actions**):
- `APP_URL`: `https://<your-app>.vercel.app`
- `INTERNAL_SECRET`: identical to Vercel `INTERNAL_SECRET`

Workflows included in `/.github/workflows/`:
- `ci.yml`: Runs on every push/PR (`npm ci` or `npm install --no-audit`, `npm run lint`, `npm run build`, `tsx --test` across all 4 suites, `bun audit`).
- `ingest.yml`: Runs every 6 hours (`0 */6 * * *`) and via `workflow_dispatch`, sending `POST ${APP_URL}/api/internal/ingest` with `X-Internal-Secret` header.

---

## 4. Incident & Operations Checklist

- **Promote Admin Moderator:**
  ```sql
  update public.profiles set role = 'admin' where email = '<operator-email>';
  ```
  Non-admins continue receiving `404` on `/api/admin/reports` and `/app/admin/reports`.
- **Job Source Circuit Breaker:** Sources failing consecutively are tracked in `job_sources.consecutive_failures`; jobs missing across 2 consecutive ingestion cycles (`missed_cycles >= 2`) automatically move to `status = 'expired'`.
- **AI Budget Breaches:** Daily caps (`ai_runs` table) fail closed with HTTP `429` before quota overruns; inspect `request_id` in structured JSON logs (`server/logger.ts`) without exposing candidate PII.
- **Git Hygiene Before Push:**
  Ensure `data/` and `.env*` (except `.env.example`) are NOT staged (`git status`). If legacy PII was ever committed on GitHub prior to this workspace export, purge remote Git history with `git filter-repo` before public launch.
