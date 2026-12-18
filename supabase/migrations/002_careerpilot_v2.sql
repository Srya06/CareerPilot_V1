-- CareerPilot V2 Additive Schema Migration (Idempotent)
-- Adds job intelligence columns, source health telemetry, outcome analytics,
-- follow-ups, A-H job evaluations, tailored CV versions, interview prep + STAR+R bank, and growth roadmaps.

-- 1. Job Sources V2 telemetry & circuit breaker columns
alter table public.job_sources add column if not exists last_yield_count integer not null default 0;
alter table public.job_sources add column if not exists last_latency_ms integer;
alter table public.job_sources add column if not exists reliability_score integer not null default 100;
alter table public.job_sources add column if not exists paused_reason text;

-- 2. Jobs V2 liveness, freshness & canonical deduplication columns
alter table public.jobs add column if not exists canonical_fingerprint text;
alter table public.jobs add column if not exists first_seen_at timestamptz default now();
alter table public.jobs add column if not exists liveness_status text not null default 'unverified';
alter table public.jobs add column if not exists liveness_checked_at timestamptz;
alter table public.jobs add column if not exists requirements_json jsonb not null default '[]'::jsonb;
alter table public.jobs add column if not exists legitimacy_signals_json jsonb not null default '[]'::jsonb;
create index if not exists idx_jobs_canonical_fp on public.jobs (canonical_fingerprint);

-- 3. Applications V2 structured outcome analytics columns
alter table public.applications add column if not exists outcome_reason text;
alter table public.applications add column if not exists outcome_stage text;
alter table public.applications add column if not exists outcome_note text;
alter table public.applications add column if not exists offer_ctc_lpa numeric;

-- 4. Outreach V2 channel & deterministic fact-check summary
alter table public.outreach_messages add column if not exists channel text not null default 'email';
alter table public.outreach_messages add column if not exists fact_check jsonb default '{"passed":true,"verdicts":[],"flagged_sentences":[]}'::jsonb;

-- 5. Job Evaluations (Blocks A-H deep evaluation artifact)
create table if not exists public.job_evaluations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id text not null references public.jobs(id) on delete cascade,
  resume_id uuid references public.resumes(id) on delete set null,
  provenance text not null default 'ai_generated',
  grade_1_to_5 numeric not null,
  verdict text not null check (verdict in ('strong_apply', 'worth_applying', 'stretch', 'skip')),
  confidence text not null default 'medium' check (confidence in ('high', 'medium', 'low')),
  blocks_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, job_id)
);
create index if not exists idx_job_evaluations_user on public.job_evaluations (user_id, updated_at desc);

-- 6. Tailored Resume Versions (per-application targeted ATS PDF versions)
create table if not exists public.tailored_resume_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  job_id text not null references public.jobs(id) on delete cascade,
  base_resume_id uuid references public.resumes(id) on delete set null,
  version integer not null default 1,
  provenance text not null default 'ai_generated',
  target_headline text not null,
  summary_json jsonb not null default '{}'::jsonb,
  skills_highlighted text[] not null default '{}',
  bullets_json jsonb not null default '[]'::jsonb,
  fact_check jsonb not null default '{}'::jsonb,
  ats_score integer,
  created_at timestamptz not null default now()
);
create index if not exists idx_tailored_resumes_app on public.tailored_resume_versions (user_id, application_id, version desc);

-- 7. Follow-Ups Planner (application & outreach cadence reminders)
create table if not exists public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_kind text not null check (target_kind in ('application', 'outreach')),
  target_id text not null,
  company text not null,
  role_title text,
  cadence_step integer not null default 1,
  due_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'snoozed', 'completed', 'dismissed')),
  suggested_note text not null default '',
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_follow_ups_user_due on public.follow_ups (user_id, status, due_at asc);

-- 8. Interview Prep Packs
create table if not exists public.interview_prep_packs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  job_id text not null references public.jobs(id) on delete cascade,
  provenance text not null default 'ai_generated',
  company_overview text not null default '',
  likely_rounds_json jsonb not null default '[]'::jsonb,
  questions_json jsonb not null default '[]'::jsonb,
  study_checklist_json jsonb not null default '[]'::jsonb,
  comp_consistency_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, application_id)
);

-- 9. STAR+R Story Bank
create table if not exists public.star_stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid references public.applications(id) on delete set null,
  title text not null,
  competency text not null default 'ownership',
  situation text not null default '',
  task text not null default '',
  action text not null default '',
  result text not null default '',
  reflection text not null default '',
  fact_ids text[] not null default '{}',
  fact_check_passed boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_star_stories_user on public.star_stories (user_id, updated_at desc);

-- 10. Career Growth Roadmaps
create table if not exists public.career_roadmaps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provenance text not null default 'ai_generated',
  focus_skills text[] not null default '{}',
  learning_modules_json jsonb not null default '[]'::jsonb,
  project_recommendations_json jsonb not null default '[]'::jsonb,
  milestones_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_career_roadmaps_user on public.career_roadmaps (user_id, created_at desc);

-- Enable Row-Level Security & Owner Policies for all new V2 tables
alter table public.job_evaluations enable row level security;
alter table public.tailored_resume_versions enable row level security;
alter table public.follow_ups enable row level security;
alter table public.interview_prep_packs enable row level security;
alter table public.star_stories enable row level security;
alter table public.career_roadmaps enable row level security;

drop policy if exists "job_evaluations_owner" on public.job_evaluations;
create policy "job_evaluations_owner" on public.job_evaluations for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "tailored_resumes_owner" on public.tailored_resume_versions;
create policy "tailored_resumes_owner" on public.tailored_resume_versions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "follow_ups_owner" on public.follow_ups;
create policy "follow_ups_owner" on public.follow_ups for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "interview_prep_owner" on public.interview_prep_packs;
create policy "interview_prep_owner" on public.interview_prep_packs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "star_stories_owner" on public.star_stories;
create policy "star_stories_owner" on public.star_stories for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "career_roadmaps_owner" on public.career_roadmaps;
create policy "career_roadmaps_owner" on public.career_roadmaps for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
