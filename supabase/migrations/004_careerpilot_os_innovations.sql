-- CareerPilot OS Innovations — Forward-Only Additive Schema Migration (Idempotent)
-- File only — review and test on a separate dev Supabase project before production apply.
-- Zero drops, zero truncates, zero modifications to existing rows; RLS enabled on every table.

-- 1. Cross-source canonical job provenance references (preserves every source URL on dedup)
create table if not exists public.job_source_references (
  id uuid primary key default gen_random_uuid(),
  canonical_fingerprint text not null,
  job_id text not null references public.jobs(id) on delete cascade,
  source_type text not null,
  source_url text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (canonical_fingerprint, job_id)
);
create index if not exists idx_job_src_refs_fp on public.job_source_references (canonical_fingerprint);

-- 2. Job verification & liveness history
create table if not exists public.job_verification_history (
  id uuid primary key default gen_random_uuid(),
  job_id text not null references public.jobs(id) on delete cascade,
  liveness_status text not null,
  http_status integer,
  detail text,
  checked_at timestamptz not null default now()
);
create index if not exists idx_job_verif_hist_job on public.job_verification_history (job_id, checked_at desc);

-- 3. Career Digital Twin Snapshots (owner-only historical readiness)
create table if not exists public.career_twin_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  readiness_score integer not null check (readiness_score >= 0 and readiness_score <= 100),
  evidence_coverage_pct integer not null check (evidence_coverage_pct >= 0 and evidence_coverage_pct <= 100),
  snapshot_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_twin_snapshots_user on public.career_twin_snapshots (user_id, created_at desc);

-- 4. Career Autopilot rules & execution logs
create table if not exists public.autopilot_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  rule_key text not null,
  enabled boolean not null default false,
  cadence text not null default 'daily' check (cadence in ('daily', 'weekly', 'on_event')),
  threshold integer,
  last_run_at timestamptz,
  last_status text not null default 'idle',
  updated_at timestamptz not null default now(),
  unique (user_id, rule_key)
);

create table if not exists public.autopilot_executions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  rule_key text not null,
  run_key text not null,
  status text not null,
  attempts integer not null default 1,
  summary text not null default '',
  notifications_created integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, rule_key, run_key)
);
create index if not exists idx_autopilot_exec_user on public.autopilot_executions (user_id, created_at desc);

-- 5. User Notifications (in-app approval-first alerts)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  rule_key text not null default 'system',
  severity text not null default 'info' check (severity in ('info', 'action_needed', 'warning')),
  title text not null,
  body text not null,
  action_href text,
  read boolean not null default false,
  dismissed boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_notifications_user on public.notifications (user_id, dismissed, created_at desc);

-- 6. Interview Intelligence Lab Sessions
create table if not exists public.interview_lab_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id text references public.jobs(id) on delete set null,
  role_title text not null,
  company text not null,
  difficulty text not null default 'standard' check (difficulty in ('foundation', 'standard', 'stretch')),
  questions_json jsonb not null default '[]'::jsonb,
  answers_json jsonb not null default '{}'::jsonb,
  evaluations_json jsonb not null default '{}'::jsonb,
  average_score integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_interview_lab_user on public.interview_lab_sessions (user_id, updated_at desc);

-- 7. Local-First Workspace Synced Notes (conflict-aware timestamps)
create table if not exists public.career_workspace_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_note_id text not null,
  title text not null,
  body text not null default '',
  updated_at timestamptz not null default now(),
  unique (user_id, client_note_id)
);

-- Enable RLS & Strict Owner Policies
alter table public.job_source_references enable row level security;
alter table public.job_verification_history enable row level security;
alter table public.career_twin_snapshots enable row level security;
alter table public.autopilot_rules enable row level security;
alter table public.autopilot_executions enable row level security;
alter table public.notifications enable row level security;
alter table public.interview_lab_sessions enable row level security;
alter table public.career_workspace_notes enable row level security;

drop policy if exists "job_source_refs_public_read" on public.job_source_references;
create policy "job_source_refs_public_read" on public.job_source_references for select using (true);

drop policy if exists "job_verif_hist_public_read" on public.job_verification_history;
create policy "job_verif_hist_public_read" on public.job_verification_history for select using (true);

drop policy if exists "twin_snapshots_owner" on public.career_twin_snapshots;
create policy "twin_snapshots_owner" on public.career_twin_snapshots for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "autopilot_rules_owner" on public.autopilot_rules;
create policy "autopilot_rules_owner" on public.autopilot_rules for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "autopilot_exec_owner" on public.autopilot_executions;
create policy "autopilot_exec_owner" on public.autopilot_executions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "notifications_owner" on public.notifications;
create policy "notifications_owner" on public.notifications for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "interview_lab_owner" on public.interview_lab_sessions;
create policy "interview_lab_owner" on public.interview_lab_sessions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "workspace_notes_owner" on public.career_workspace_notes;
create policy "workspace_notes_owner" on public.career_workspace_notes for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
