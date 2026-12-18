-- Non-destructive incremental migration for existing 14-table Supabase deployments
-- Adds missing tables/columns/indexes/RLS without dropping existing user data.

alter table public.resumes add column if not exists storage_path text;
alter table public.resumes add column if not exists sha256 text;
alter table public.resumes add column if not exists page_count integer;

alter table public.jobs add column if not exists source_id text;
alter table public.jobs add column if not exists missed_cycles integer not null default 0;

alter table public.drafts add column if not exists provenance text not null default 'ai_generated';
alter table public.outreach_messages add column if not exists provenance text not null default 'ai_generated';
alter table public.quality_reports add column if not exists duplicate_group_key text;

create table if not exists public.job_sources (
  id text primary key,
  source_type text not null,
  name text not null,
  board_token text not null,
  company_name text not null,
  terms_url text not null,
  terms_approved boolean not null default true,
  enabled boolean not null default true,
  consecutive_failures integer not null default 0,
  last_success_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.job_skills (
  id uuid primary key default gen_random_uuid(),
  job_id text not null,
  name text not null,
  canonical_name text not null,
  required boolean not null default true,
  unique (job_id, canonical_name)
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  job_id text not null,
  score integer,
  eligibility text not null,
  breakdown_json jsonb not null default '{}'::jsonb,
  useful_vote boolean,
  stale boolean not null default false,
  computed_at timestamptz not null default now(),
  unique (user_id, job_id)
);

create table if not exists public.outreach_events (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  outreach_id uuid not null,
  event_type text not null,
  detail text,
  created_at timestamptz not null default now()
);

create table if not exists public.connected_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  provider text not null,
  scopes text[] not null default '{}',
  token_encrypted text,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

create table if not exists public.quality_report_events (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null,
  actor_user_id text,
  from_status text,
  to_status text not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.quality_checks (
  id uuid primary key default gen_random_uuid(),
  target_type text not null,
  target_id text not null,
  check_name text not null,
  passed boolean not null,
  detail text,
  checked_at timestamptz not null default now()
);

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

create table if not exists public.idempotency_keys (
  user_id text not null,
  route text not null,
  key text not null,
  status_code integer not null,
  response_json jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, route, key)
);

create table if not exists public.ai_runs (
  id uuid primary key default gen_random_uuid(),
  user_id text,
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

create table if not exists public.langgraph_checkpoints (
  thread_id text not null,
  checkpoint_ns text not null default '',
  checkpoint_id text not null,
  parent_checkpoint_id text,
  user_id text,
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
