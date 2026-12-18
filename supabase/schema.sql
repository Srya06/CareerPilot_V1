-- CareerPilot V1 — Option A Authoritative 24-Table PostgreSQL Schema + Security Hardening
-- Aligns supabase/schema.sql to Blueprint §8 + LangGraph checkpoints + distributed rate limits + deny-by-default RLS.

create extension if not exists pgcrypto;

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  headline text not null default '',
  degree text,
  branch text,
  institution text,
  grad_year integer,
  experience_years integer not null default 0,
  onboarding_step text not null default 'welcome',
  onboarded_at timestamptz,
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Consents
create table if not exists public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('age_18', 'resume_processing', 'terms')),
  version text not null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_consents_user_kind on public.consents (user_id, kind);

-- 3. Preferences
create table if not exists public.preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  source_types text[] not null default '{}',
  roles text[] not null default '{}',
  cities text[] not null default '{}',
  work_modes text[] not null default '{}',
  relocate boolean not null default false,
  employment_types text[] not null default '{}',
  experience_band text not null default 'fresher',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. User Settings
create table if not exists public.user_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  discovery_enabled boolean not null default true,
  auto_prepare_enabled boolean not null default true,
  match_threshold integer not null default 70 check (match_threshold >= 0 and match_threshold <= 100),
  daily_draft_limit integer not null default 5 check (daily_draft_limit >= 1 and daily_draft_limit <= 10),
  recruiter_visible boolean not null default false,
  email_digest boolean not null default false,
  appearance text not null default 'light',
  include_roles text[] not null default '{}',
  exclude_roles text[] not null default '{}',
  preferred_resume_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Resumes
create table if not exists public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_path text,
  sha256 text,
  page_count integer,
  filename text not null,
  size_bytes integer not null default 0,
  parse_status text not null default 'uploaded',
  version integer not null default 1,
  raw_text text not null default '',
  parsed_json jsonb,
  error_code text,
  confirmed_at timestamptz,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_resumes_user_current on public.resumes (user_id, is_current, created_at desc);

-- 6. Resume Skills
create table if not exists public.resume_skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  resume_id uuid not null references public.resumes(id) on delete cascade,
  name text not null,
  canonical_name text not null,
  category text not null default 'Technical',
  evidence text not null default '',
  confidence numeric not null default 1,
  confirmed boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_resume_skills_user on public.resume_skills (user_id, confirmed);

-- 7. Resume Entries
create table if not exists public.resume_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  resume_id uuid not null references public.resumes(id) on delete cascade,
  kind text not null check (kind in ('education', 'project', 'experience', 'certification')),
  title text not null,
  organisation text,
  description text not null default '',
  technologies text[] not null default '{}',
  start_date text,
  end_date text,
  evidence text not null default '',
  confidence numeric not null default 1,
  confirmed boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_resume_entries_user on public.resume_entries (user_id, confirmed);

-- 8. Job Sources (Registry)
create table if not exists public.job_sources (
  id text primary key,
  source_type text not null check (source_type in ('greenhouse', 'lever', 'ashby', 'adzuna', 'pasted')),
  name text not null,
  board_token text not null,
  company_name text not null,
  terms_url text not null,
  terms_approved boolean not null default true,
  enabled boolean not null default true,
  consecutive_failures integer not null default 0,
  last_success_at timestamptz,
  last_error text,
  last_yield_count integer not null default 0,
  last_latency_ms integer,
  reliability_score integer not null default 100,
  paused_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 9. Jobs
create table if not exists public.jobs (
  id text primary key,
  source_id text references public.job_sources(id) on delete set null,
  source_name text not null,
  source_type text not null,
  owner_user_id uuid references auth.users(id) on delete cascade,
  external_id text not null,
  company text not null,
  title text not null,
  description text not null,
  city text,
  country text not null default 'India',
  work_mode text not null default 'unknown',
  employment_type text not null default 'unknown',
  min_exp numeric,
  max_exp numeric,
  grad_years integer[] not null default '{}',
  degrees text[] not null default '{}',
  branches text[] not null default '{}',
  salary_text text,
  url text,
  posted_at timestamptz,
  last_verified_at timestamptz,
  missed_cycles integer not null default 0,
  status text not null default 'active' check (status in ('active', 'expired', 'closed', 'hidden')),
  skills_json jsonb not null default '[]'::jsonb,
  canonical_fingerprint text,
  first_seen_at timestamptz default now(),
  liveness_status text not null default 'unverified',
  liveness_checked_at timestamptz,
  requirements_json jsonb not null default '[]'::jsonb,
  legitimacy_signals_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_jobs_status_city on public.jobs (status, city, last_verified_at desc);
create index if not exists idx_jobs_owner on public.jobs (owner_user_id);
create index if not exists idx_jobs_canonical_fp on public.jobs (canonical_fingerprint);

-- 10. Job Skills (Normalized)
create table if not exists public.job_skills (
  id uuid primary key default gen_random_uuid(),
  job_id text not null references public.jobs(id) on delete cascade,
  name text not null,
  canonical_name text not null,
  required boolean not null default true,
  unique (job_id, canonical_name)
);

-- 11. Matches
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id text not null references public.jobs(id) on delete cascade,
  score integer,
  eligibility text not null,
  breakdown_json jsonb not null default '{}'::jsonb,
  useful_vote boolean,
  stale boolean not null default false,
  computed_at timestamptz not null default now(),
  unique (user_id, job_id)
);

-- 12. Applications
create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id text not null references public.jobs(id) on delete cascade,
  status text not null default 'saved',
  notes text not null default '',
  approved_at timestamptz,
  applied_at timestamptz,
  outcome_reason text,
  outcome_stage text,
  outcome_note text,
  offer_ctc_lpa numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, job_id)
);
create index if not exists idx_applications_user_status on public.applications (user_id, status);

-- 13. Application Events
create table if not exists public.application_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  from_status text,
  to_status text not null,
  note text,
  created_at timestamptz not null default now()
);

-- 14. Drafts (Application Kits)
create table if not exists public.drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  version integer not null default 1,
  provenance text not null default 'ai_generated',
  bullets jsonb not null default '[]'::jsonb,
  cover_letter jsonb not null default '{}'::jsonb,
  answers jsonb not null default '[]'::jsonb,
  questions text[] not null default '{}',
  fact_check jsonb not null default '{}'::jsonb,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 15. Recruiter Contacts
create table if not exists public.recruiter_contacts (
  id text primary key,
  owner_user_id uuid references auth.users(id) on delete cascade,
  company text not null,
  name text,
  role_title text,
  email text not null,
  city text not null default 'Bengaluru',
  state text not null default 'Karnataka',
  country text not null default 'India',
  source_type text not null default 'user_provided',
  source_url text,
  verification_status text not null default 'user_provided',
  last_checked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists idx_contacts_owner_company_email
  on public.recruiter_contacts (coalesce(owner_user_id::text, 'public'), lower(company), lower(email));

-- 16. Outreach Messages
create table if not exists public.outreach_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  contact_id text not null references public.recruiter_contacts(id) on delete cascade,
  job_id text references public.jobs(id) on delete set null,
  version integer not null default 1,
  provenance text not null default 'ai_generated',
  channel text not null default 'email',
  status text not null default 'needs_review',
  recipient text not null,
  subject text not null,
  body text not null,
  resume_id uuid,
  claims jsonb not null default '[]'::jsonb,
  fact_check jsonb not null default '{"passed":true,"verdicts":[],"flagged_sentences":[]}'::jsonb,
  missing_info text[] not null default '{}',
  contact_source_url text,
  verification_status text not null default 'user_provided',
  approved_at timestamptz,
  sent_at timestamptz,
  user_reported_sent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 17. Outreach Events
create table if not exists public.outreach_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  outreach_id uuid not null references public.outreach_messages(id) on delete cascade,
  event_type text not null,
  detail text,
  created_at timestamptz not null default now()
);

-- 18. Connected Accounts
create table if not exists public.connected_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  scopes text[] not null default '{}',
  token_encrypted text,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

-- 19. Quality Reports
create table if not exists public.quality_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_user_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('job', 'recruiter_contact', 'match', 'outreach')),
  target_id text not null,
  category text not null,
  description text,
  evidence_url text,
  status text not null default 'submitted',
  resolution_note text,
  duplicate_group_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 20. Quality Report Events
create table if not exists public.quality_report_events (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.quality_reports(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  from_status text,
  to_status text not null,
  note text,
  created_at timestamptz not null default now()
);

-- 21. Quality Checks
create table if not exists public.quality_checks (
  id uuid primary key default gen_random_uuid(),
  target_type text not null,
  target_id text not null,
  check_name text not null,
  passed boolean not null,
  detail text,
  checked_at timestamptz not null default now()
);

-- 22. Ingestion Runs
create table if not exists public.ingestion_runs (
  id uuid primary key default gen_random_uuid(),
  trigger_mode text not null,
  fetched_count integer not null default 0,
  inserted_count integer not null default 0,
  updated_count integer not null default 0,
  expired_count integer not null default 0,
  sources_json jsonb not null default '[]'::jsonb,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

-- 23. Idempotency Keys
create table if not exists public.idempotency_keys (
  user_id uuid not null references auth.users(id) on delete cascade,
  route text not null,
  key text not null,
  status_code integer not null,
  response_json jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, route, key)
);

-- 24. AI Runs (Privacy-safe telemetry & budgets — zero prompts or PII)
create table if not exists public.ai_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  workflow text not null,
  provider text not null,
  model_id text not null,
  provenance text not null,
  pii_redacted boolean not null default true,
  latency_ms integer not null default 0,
  success boolean not null default true,
  error_code text,
  created_at timestamptz not null default now()
);
create index if not exists idx_ai_runs_user_day on public.ai_runs (user_id, created_at desc);

-- Supporting Tables: LangGraph Checkpoints, Rate Limits, Public Reports, Deletion Audit Log
create table if not exists public.langgraph_checkpoints (
  thread_id text not null,
  checkpoint_ns text not null default '',
  checkpoint_id text not null,
  parent_checkpoint_id text,
  user_id uuid references auth.users(id) on delete cascade,
  checkpoint_json jsonb not null,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (thread_id, checkpoint_ns, checkpoint_id)
);

create table if not exists public.rate_limits (
  bucket_key text primary key,
  count integer not null default 0,
  reset_at timestamptz not null
);

create table if not exists public.public_reports (
  id uuid primary key default gen_random_uuid(),
  url text not null,
  reason text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.deletion_audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id_hash text not null,
  storage_deleted boolean not null default false,
  auth_user_deleted boolean not null default false,
  deleted_at timestamptz not null default now()
);

-- Enable Row-Level Security on ALL tables
alter table public.profiles enable row level security;
alter table public.consents enable row level security;
alter table public.preferences enable row level security;
alter table public.user_settings enable row level security;
alter table public.resumes enable row level security;
alter table public.resume_skills enable row level security;
alter table public.resume_entries enable row level security;
alter table public.job_sources enable row level security;
alter table public.jobs enable row level security;
alter table public.job_skills enable row level security;
alter table public.matches enable row level security;
alter table public.applications enable row level security;
alter table public.application_events enable row level security;
alter table public.drafts enable row level security;
alter table public.recruiter_contacts enable row level security;
alter table public.outreach_messages enable row level security;
alter table public.outreach_events enable row level security;
alter table public.connected_accounts enable row level security;
alter table public.quality_reports enable row level security;
alter table public.quality_report_events enable row level security;
alter table public.quality_checks enable row level security;
alter table public.ingestion_runs enable row level security;
alter table public.idempotency_keys enable row level security;
alter table public.ai_runs enable row level security;
alter table public.langgraph_checkpoints enable row level security;
alter table public.rate_limits enable row level security;
alter table public.public_reports enable row level security;
alter table public.deletion_audit_log enable row level security;

-- Deny-by-default explicit user ownership RLS policies (plus service_role backend access)
create policy "profiles_owner" on public.profiles for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "consents_owner" on public.consents for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "preferences_owner" on public.preferences for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "settings_owner" on public.user_settings for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "resumes_owner" on public.resumes for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "resume_skills_owner" on public.resume_skills for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "resume_entries_owner" on public.resume_entries for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "jobs_read_public_or_owner" on public.jobs for select using (owner_user_id is null or auth.uid() = owner_user_id);
create policy "jobs_write_owner" on public.jobs for all using (auth.uid() = owner_user_id) with check (auth.uid() = owner_user_id);
create policy "matches_owner" on public.matches for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "applications_owner" on public.applications for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "app_events_owner" on public.application_events for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "drafts_owner" on public.drafts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "contacts_read_verified_or_owner" on public.recruiter_contacts for select using ((owner_user_id is null and verification_status <> 'invalid') or auth.uid() = owner_user_id);
create policy "contacts_write_owner" on public.recruiter_contacts for all using (auth.uid() = owner_user_id) with check (auth.uid() = owner_user_id);
create policy "outreach_owner" on public.outreach_messages for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "outreach_events_owner" on public.outreach_events for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "connected_accounts_owner" on public.connected_accounts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "quality_reports_owner" on public.quality_reports for select using (auth.uid() = reporter_user_id);
create policy "quality_reports_insert" on public.quality_reports for insert with check (auth.uid() = reporter_user_id);
create policy "idempotency_owner" on public.idempotency_keys for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "ai_runs_owner" on public.ai_runs for select using (auth.uid() = user_id);
create policy "checkpoints_owner" on public.langgraph_checkpoints for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- V2 Supporting Intelligence, Tailored CV, Follow-up, Interview Prep & Growth Tables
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

alter table public.job_evaluations enable row level security;
alter table public.tailored_resume_versions enable row level security;
alter table public.follow_ups enable row level security;
alter table public.interview_prep_packs enable row level security;
alter table public.star_stories enable row level security;
alter table public.career_roadmaps enable row level security;

create policy "job_evaluations_owner" on public.job_evaluations for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "tailored_resumes_owner" on public.tailored_resume_versions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "follow_ups_owner" on public.follow_ups for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "interview_prep_owner" on public.interview_prep_packs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "star_stories_owner" on public.star_stories for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "career_roadmaps_owner" on public.career_roadmaps for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Private resumes storage bucket & per-folder owner RLS policies
insert into storage.buckets (id, name, public)
values ('resumes', 'resumes', false)
on conflict (id) do update set public = false;

drop policy if exists "resumes_bucket_owner_read" on storage.objects;
create policy "resumes_bucket_owner_read"
  on storage.objects for select to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "resumes_bucket_owner_insert" on storage.objects;
create policy "resumes_bucket_owner_insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "resumes_bucket_owner_delete" on storage.objects;
create policy "resumes_bucket_owner_delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);
