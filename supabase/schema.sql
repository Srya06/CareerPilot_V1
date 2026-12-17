-- AI Career Companion — Blueprint Section 8 Postgres Schema (Supabase)
-- Run this once in your Supabase SQL Editor to enable persistent storage.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id text not null unique,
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

create table if not exists public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  kind text not null check (kind in ('age_18', 'resume_processing', 'terms')),
  version text not null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.preferences (
  id uuid primary key default gen_random_uuid(),
  user_id text not null unique,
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

create table if not exists public.user_settings (
  id uuid primary key default gen_random_uuid(),
  user_id text not null unique,
  discovery_enabled boolean not null default true,
  auto_prepare_enabled boolean not null default true,
  match_threshold integer not null default 70 check (match_threshold >= 0 and match_threshold <= 100),
  daily_draft_limit integer not null default 3 check (daily_draft_limit >= 1 and daily_draft_limit <= 10),
  recruiter_visible boolean not null default false,
  email_digest boolean not null default false,
  appearance text not null default 'light',
  include_roles text[] not null default '{}',
  exclude_roles text[] not null default '{}',
  preferred_resume_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  storage_path text,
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

create table if not exists public.resume_skills (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  resume_id uuid not null,
  name text not null,
  canonical_name text not null,
  category text not null default 'Technical',
  evidence text not null default '',
  confidence numeric not null default 1,
  confirmed boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.resume_entries (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  resume_id uuid not null,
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

create table if not exists public.jobs (
  id text primary key,
  source_name text not null,
  source_type text not null,
  owner_user_id text,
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
  status text not null default 'active',
  skills_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  job_id text not null,
  status text not null default 'saved',
  notes text not null default '',
  approved_at timestamptz,
  applied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, job_id)
);

create table if not exists public.application_events (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  application_id uuid not null,
  from_status text,
  to_status text not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.drafts (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  application_id uuid not null,
  version integer not null default 1,
  bullets jsonb not null default '[]'::jsonb,
  cover_letter jsonb not null default '{}'::jsonb,
  answers jsonb not null default '[]'::jsonb,
  questions text[] not null default '{}',
  fact_check jsonb not null default '{}'::jsonb,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.recruiter_contacts (
  id text primary key,
  owner_user_id text,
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

create table if not exists public.outreach_messages (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  contact_id text not null,
  job_id text,
  version integer not null default 1,
  status text not null default 'needs_review',
  recipient text not null,
  subject text not null,
  body text not null,
  resume_id text,
  claims jsonb not null default '[]'::jsonb,
  missing_info text[] not null default '{}',
  contact_source_url text,
  verification_status text not null default 'user_provided',
  approved_at timestamptz,
  sent_at timestamptz,
  user_reported_sent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.quality_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_user_id text not null,
  target_type text not null check (target_type in ('job', 'recruiter_contact', 'match', 'outreach')),
  target_id text not null,
  category text not null,
  description text,
  evidence_url text,
  status text not null default 'submitted',
  resolution_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Enable RLS with deny-all policies for anon/authenticated (server uses secret key + code-level user_id scoping per Blueprint §7.2)
alter table public.profiles enable row level security;
alter table public.consents enable row level security;
alter table public.preferences enable row level security;
alter table public.user_settings enable row level security;
alter table public.resumes enable row level security;
alter table public.resume_skills enable row level security;
alter table public.resume_entries enable row level security;
alter table public.jobs enable row level security;
alter table public.applications enable row level security;
alter table public.application_events enable row level security;
alter table public.drafts enable row level security;
alter table public.recruiter_contacts enable row level security;
alter table public.outreach_messages enable row level security;
alter table public.quality_reports enable row level security;

-- Create private resumes storage bucket
insert into storage.buckets (id, name, public)
values ('resumes', 'resumes', false)
on conflict (id) do nothing;
