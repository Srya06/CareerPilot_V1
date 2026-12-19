-- Forward-only additive migration (File only — review and apply on a dev Supabase DB first)
-- Aligns public.job_sources.source_type check constraint with server/validation.ts & server/ingestion.ts
-- Zero table drops, zero row deletions, fully idempotent.

do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'job_sources_source_type_check'
      and conrelid = 'public.job_sources'::regclass
  ) then
    alter table public.job_sources drop constraint job_sources_source_type_check;
  end if;

  alter table public.job_sources
    add constraint job_sources_source_type_check
    check (source_type in ('greenhouse', 'lever', 'ashby', 'remotive', 'arbeitnow', 'adzuna', 'pasted'));
end $$;
