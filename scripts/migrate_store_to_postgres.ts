/**
 * CareerPilot V1 — Safe Migration & Reconciliation Script
 * Usage:
 *   npx tsx scripts/migrate_store_to_postgres.ts            (read-only dry-run audit)
 *   npx tsx scripts/migrate_store_to_postgres.ts --execute  (takes /tmp snapshot + migrates into Supabase Postgres)
 */
import 'dotenv/config';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { StoreState } from '../server/store.ts';
import { getRuntimeConfig } from '../server/config.ts';
import { getSupabaseAdmin, isSupabaseSchemaReady, uploadResumePdfStrict } from '../server/supabaseSync.ts';
import { DEFAULT_JOB_SOURCES } from '../server/repository.ts';

function isValidUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

async function main() {
  const execute = process.argv.includes('--execute');
  const storePath = path.resolve(process.cwd(), 'data', 'store.json');

  if (!fs.existsSync(storePath)) {
    console.log(JSON.stringify({ status: 'no_local_store', message: 'data/store.json does not exist; nothing to migrate.' }));
    return;
  }

  const rawText = fs.readFileSync(storePath, 'utf8');
  const store = JSON.parse(rawText) as StoreState;

  const userIds = Object.keys(store.profiles ?? {});
  const validUserIds = userIds.filter(isValidUuid);
  const invalidUserIds = userIds.filter((u) => !isValidUuid(u));
  const syntheticJobIds = (store.jobs ?? []).filter(
    (j) => (j.url ?? '').includes('example.in') || j.source_name.startsWith('Curated Sample')
  );

  // Deduplicate jobs by id
  const jobMap = new Map<string, (typeof store.jobs)[number]>();
  let duplicateJobs = 0;
  for (const job of store.jobs ?? []) {
    if ((job.url ?? '').includes('example.in')) continue;
    if (jobMap.has(job.id)) {
      duplicateJobs++;
    } else {
      jobMap.set(job.id, job);
    }
  }

  // Count orphan records or duplicate contacts
  const contactKeys = new Set<string>();
  let duplicateContacts = 0;
  const cleanContacts = (store.contacts ?? []).filter((c) => {
    if (c.email.endsWith('.example.in')) return false;
    const key = `${c.owner_user_id ?? 'public'}::${c.company.toLowerCase()}::${c.email.toLowerCase()}`;
    if (contactKeys.has(key)) {
      duplicateContacts++;
      return false;
    }
    contactKeys.add(key);
    return true;
  });

  const auditSummary = {
    mode: execute ? 'execute' : 'dry_run',
    profiles_total: userIds.length,
    profiles_valid_uuid: validUserIds.length,
    profiles_skipped_non_uuid: invalidUserIds.length,
    jobs_valid: jobMap.size,
    jobs_synthetic_excluded: syntheticJobIds.length,
    jobs_duplicates_collapsed: duplicateJobs,
    contacts_clean: cleanContacts.length,
    contacts_duplicates_collapsed: duplicateContacts,
    applications_total: validUserIds.reduce((n, uid) => n + (store.applications?.[uid]?.length ?? 0), 0),
    resumes_total: validUserIds.reduce((n, uid) => n + (store.resumes?.[uid]?.length ?? 0), 0),
    outreach_total: validUserIds.reduce((n, uid) => n + (store.outreach?.[uid]?.length ?? 0), 0),
    reports_total: (store.reports ?? []).length,
    public_reports_total: (store.publicReports ?? []).length,
  };

  console.log('Migration Audit Summary (PII-free):', JSON.stringify(auditSummary, null, 2));

  if (!execute) {
    console.log('Dry-run complete. Re-run with --execute when SUPABASE_URL and SUPABASE_SECRET_KEY are configured.');
    return;
  }

  const cfg = getRuntimeConfig();
  const sb = getSupabaseAdmin(cfg);
  if (!sb) {
    console.error('ERROR: SUPABASE_URL and SUPABASE_SECRET_KEY are required for --execute.');
    process.exit(1);
  }
  const schemaReady = await isSupabaseSchemaReady(true, cfg);
  if (!schemaReady) {
    console.error('ERROR: Supabase schema is not applied yet. Run supabase/schema.sql first.');
    process.exit(1);
  }

  // Backup snapshot before mutating remote database
  const backupPath = path.join(os.tmpdir(), `careerpilot-store-backup-${Date.now()}.json`);
  fs.writeFileSync(backupPath, rawText, 'utf8');
  console.log(`Snapshot backup written to ${backupPath}`);

  // 1. Seed job_sources registry
  await sb.from('job_sources').upsert(DEFAULT_JOB_SOURCES, { onConflict: 'id' });

  // 2. Migrate public/non-synthetic jobs
  const publicJobs = Array.from(jobMap.values()).filter((j) => !j.owner_user_id || validUserIds.includes(j.owner_user_id));
  for (let i = 0; i < publicJobs.length; i += 50) {
    const batch = publicJobs.slice(i, i + 50).map((j) => ({
      id: j.id,
      source_id: j.source_id ?? null,
      source_name: j.source_name,
      source_type: j.source_type,
      owner_user_id: j.owner_user_id,
      external_id: j.external_id,
      company: j.company,
      title: j.title,
      description: j.description,
      city: j.city,
      country: j.country,
      work_mode: j.work_mode,
      employment_type: j.employment_type,
      min_exp: j.min_exp,
      max_exp: j.max_exp,
      grad_years: j.grad_years,
      degrees: j.degrees,
      branches: j.branches,
      salary_text: j.salary_text,
      url: j.url,
      posted_at: j.posted_at,
      last_verified_at: j.last_verified_at,
      missed_cycles: j.missed_cycles ?? 0,
      status: j.status,
      skills_json: j.skills,
    }));
    await sb.from('jobs').upsert(batch, { onConflict: 'id' });
  }

  // 3. Migrate valid UUID users (only those existing in auth.users or skipping orphan synthetic UUIDs)
  let migratedUsers = 0;
  let skippedUnmatchedAuthUsers = 0;
  for (const uid of validUserIds) {
    const authRes = await sb.auth.admin.getUserById(uid);
    if (authRes.error || !authRes.data.user) {
      skippedUnmatchedAuthUsers++;
      continue;
    }

    const prof = store.profiles[uid];
    await sb.from('profiles').upsert(prof, { onConflict: 'user_id' });
    if (store.preferences?.[uid]) await sb.from('preferences').upsert(store.preferences[uid], { onConflict: 'user_id' });
    if (store.settings?.[uid]) await sb.from('user_settings').upsert(store.settings[uid], { onConflict: 'user_id' });
    if ((store.consents?.[uid] ?? []).length > 0) await sb.from('consents').upsert(store.consents[uid], { onConflict: 'id' });

    const resumes = store.resumes?.[uid] ?? [];
    for (const r of resumes) {
      let storagePath = r.storage_path ?? null;
      const localPdf = path.resolve(process.cwd(), 'data', 'resumes', uid, `${r.id}.pdf`);
      if (!storagePath && fs.existsSync(localPdf)) {
        const up = await uploadResumePdfStrict(uid, r.id, fs.readFileSync(localPdf), cfg);
        if (up.ok) storagePath = up.storagePath;
      }
      await sb.from('resumes').upsert(
        {
          id: r.id,
          user_id: r.user_id,
          storage_path: storagePath,
          filename: r.filename,
          size_bytes: r.size_bytes,
          parse_status: r.parse_status,
          version: r.version,
          raw_text: r.raw_text,
          parsed_json: r.parsed,
          error_code: r.error_code,
          confirmed_at: r.confirmed_at,
          is_current: r.is_current,
          created_at: r.created_at,
        },
        { onConflict: 'id' }
      );
    }

    const skills = store.resumeSkills?.[uid] ?? [];
    if (skills.length > 0) {
      await sb.from('resume_skills').upsert(skills.map((s) => ({ ...s, user_id: uid })), { onConflict: 'id' });
    }
    const entries = store.resumeEntries?.[uid] ?? [];
    if (entries.length > 0) {
      await sb.from('resume_entries').upsert(entries.map((e) => ({ ...e, user_id: uid })), { onConflict: 'id' });
    }

    const apps = store.applications?.[uid] ?? [];
    if (apps.length > 0) {
      await sb.from('applications').upsert(apps, { onConflict: 'id' });
    }
    const events = store.applicationEvents?.[uid] ?? [];
    if (events.length > 0) {
      await sb.from('application_events').upsert(events.map((e) => ({ ...e, user_id: uid })), { onConflict: 'id' });
    }
    const drafts = store.drafts?.[uid] ?? [];
    if (drafts.length > 0) {
      await sb.from('drafts').upsert(drafts.map((d) => ({ ...d, user_id: uid })), { onConflict: 'id' });
    }
    migratedUsers++;
  }

  console.log(
    JSON.stringify({
      status: 'completed',
      migrated_users: migratedUsers,
      skipped_non_auth_users: skippedUnmatchedAuthUsers,
      migrated_jobs: publicJobs.length,
    })
  );
}

main().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
