import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  ApplicationDraft,
  ApplicationEvent,
  ApplicationRecord,
  ConsentRecord,
  JobRecord,
  OutreachMessage,
  QualityReport,
  RecruiterContact,
  ResumeEntry,
  ResumeRecord,
  ResumeSkill,
  UserPreferences,
  UserProfile,
  UserSettings,
} from '../src/types.ts';

let adminClient: SupabaseClient | null = null;

export function getPublicSupabaseConfig(): {
  supabaseUrl: string | null;
  supabasePublishableKey: string | null;
} {
  const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim() || null;
  const supabasePublishableKey =
    (
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      ''
    ).trim() || null;
  return { supabaseUrl, supabasePublishableKey };
}

export function isSupabaseEnvConfigured(): boolean {
  const { supabaseUrl, supabasePublishableKey } = getPublicSupabaseConfig();
  const hasSecret = Boolean(
    (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  );
  return Boolean(supabaseUrl && (supabasePublishableKey || hasSecret));
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const secretKey = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !secretKey) return null;
  if (!adminClient) {
    adminClient = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return adminClient;
}

let schemaReadyCache: { checkedAt: number; ready: boolean } | null = null;

export async function isSupabaseSchemaReady(force = false): Promise<boolean> {
  const sb = getSupabaseAdmin();
  if (!sb) return false;
  const now = Date.now();
  if (!force && schemaReadyCache && now - schemaReadyCache.checkedAt < 15000) {
    return schemaReadyCache.ready;
  }
  try {
    const { error } = await sb.from('profiles').select('user_id').limit(1);
    const ready = !error;
    schemaReadyCache = { checkedAt: now, ready };
    return ready;
  } catch {
    schemaReadyCache = { checkedAt: now, ready: false };
    return false;
  }
}

export async function uploadPdfToSupabase(
  userId: string,
  resumeId: string,
  buffer: Buffer
): Promise<string | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return null;
  const storagePath = `${userId}/${resumeId}.pdf`;
  try {
    let { error } = await sb.storage.from('resumes').upload(storagePath, buffer, {
      contentType: 'application/pdf',
      upsert: true,
    });
    if (error && /not found|bucket/i.test(error.message)) {
      await sb.storage.createBucket('resumes', { public: false });
      const retry = await sb.storage.from('resumes').upload(storagePath, buffer, {
        contentType: 'application/pdf',
        upsert: true,
      });
      error = retry.error;
    }
    if (error) return null;
    return storagePath;
  } catch {
    return null;
  }
}

export async function syncJobsToSupabase(jobs: JobRecord[]): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb || jobs.length === 0) return;
  if (!(await isSupabaseSchemaReady())) return;
  try {
    await sb.from('jobs').upsert(
      jobs.map((j) => ({
        id: j.id,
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
        status: j.status,
        skills_json: j.skills,
      })),
      { onConflict: 'id' }
    );
  } catch {
    // Non-fatal mirror error
  }
}

export async function syncUserDataToSupabase(
  userId: string,
  payload: {
    profile?: UserProfile;
    consents?: ConsentRecord[];
    preferences?: UserPreferences;
    settings?: UserSettings;
    resumes?: ResumeRecord[];
    skills?: ResumeSkill[];
    entries?: ResumeEntry[];
    applications?: ApplicationRecord[];
    drafts?: ApplicationDraft[];
    events?: ApplicationEvent[];
    outreach?: OutreachMessage[];
    reports?: QualityReport[];
    userJobs?: JobRecord[];
    userContacts?: RecruiterContact[];
  }
): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) return;
  if (!(await isSupabaseSchemaReady())) return;

  try {
    if (payload.profile) {
      await sb
        .from('profiles')
        .upsert({ ...payload.profile, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    }
    if (payload.preferences) {
      await sb
        .from('preferences')
        .upsert({ ...payload.preferences, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    }
    if (payload.settings) {
      await sb
        .from('user_settings')
        .upsert({ ...payload.settings, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    }
    if (payload.consents && payload.consents.length > 0) {
      await sb.from('consents').upsert(payload.consents, { onConflict: 'id' });
    }
    if (payload.resumes && payload.resumes.length > 0) {
      await sb.from('resumes').upsert(
        payload.resumes.map((r) => ({
          id: r.id,
          user_id: r.user_id,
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
        })),
        { onConflict: 'id' }
      );
    }
    if (payload.skills) {
      await sb.from('resume_skills').delete().eq('user_id', userId);
      if (payload.skills.length > 0) {
        await sb.from('resume_skills').insert(payload.skills.map((s) => ({ ...s, user_id: userId })));
      }
    }
    if (payload.entries) {
      await sb.from('resume_entries').delete().eq('user_id', userId);
      if (payload.entries.length > 0) {
        await sb.from('resume_entries').insert(payload.entries.map((e) => ({ ...e, user_id: userId })));
      }
    }
    if (payload.userJobs && payload.userJobs.length > 0) {
      await syncJobsToSupabase(payload.userJobs);
    }
    if (payload.applications && payload.applications.length > 0) {
      await sb.from('applications').upsert(
        payload.applications.map((a) => ({
          id: a.id,
          user_id: a.user_id,
          job_id: a.job_id,
          status: a.status,
          notes: a.notes,
          approved_at: a.approved_at,
          applied_at: a.applied_at,
          created_at: a.created_at,
          updated_at: a.updated_at,
        })),
        { onConflict: 'id' }
      );
    }
    if (payload.events && payload.events.length > 0) {
      await sb.from('application_events').upsert(
        payload.events.map((e) => ({ ...e, user_id: userId })),
        { onConflict: 'id' }
      );
    }
    if (payload.drafts && payload.drafts.length > 0) {
      await sb.from('drafts').upsert(
        payload.drafts.map((d) => ({ ...d, user_id: userId })),
        { onConflict: 'id' }
      );
    }
    if (payload.userContacts && payload.userContacts.length > 0) {
      await sb.from('recruiter_contacts').upsert(payload.userContacts, { onConflict: 'id' });
    }
    if (payload.outreach && payload.outreach.length > 0) {
      await sb.from('outreach_messages').upsert(
        payload.outreach.map((m) => ({
          id: m.id,
          user_id: m.user_id,
          contact_id: m.contact_id,
          job_id: m.job_id,
          version: m.version,
          status: m.status,
          recipient: m.recipient,
          subject: m.subject,
          body: m.body,
          resume_id: m.resume_id,
          claims: m.claims,
          missing_info: m.missing_info,
          contact_source_url: m.contact_source_url,
          verification_status: m.verification_status,
          approved_at: m.approved_at,
          sent_at: m.sent_at,
          user_reported_sent: m.user_reported_sent,
          created_at: m.created_at,
          updated_at: m.updated_at,
        })),
        { onConflict: 'id' }
      );
    }
    if (payload.reports && payload.reports.length > 0) {
      await sb.from('quality_reports').upsert(payload.reports, { onConflict: 'id' });
    }
  } catch {
    // Non-fatal mirror error; local store preserves state
  }
}

export interface HydratedUserPayload {
  profile: UserProfile;
  consents: ConsentRecord[];
  preferences?: UserPreferences;
  settings?: UserSettings;
  resumes: ResumeRecord[];
  skills: ResumeSkill[];
  entries: ResumeEntry[];
  applications: ApplicationRecord[];
  events: ApplicationEvent[];
  drafts: ApplicationDraft[];
  outreach: OutreachMessage[];
  reports: QualityReport[];
  userJobs: JobRecord[];
  userContacts: RecruiterContact[];
}

export async function hydrateUserFromSupabase(userId: string): Promise<HydratedUserPayload | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return null;
  if (!(await isSupabaseSchemaReady())) return null;

  try {
    const { data: profRow, error } = await sb
      .from('profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !profRow) return null;

    const [
      consentsRes,
      prefsRes,
      settingsRes,
      resumesRes,
      skillsRes,
      entriesRes,
      appsRes,
      eventsRes,
      draftsRes,
      outreachRes,
      reportsRes,
      jobsRes,
      contactsRes,
    ] = await Promise.all([
      sb.from('consents').select('*').eq('user_id', userId),
      sb.from('preferences').select('*').eq('user_id', userId).maybeSingle(),
      sb.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
      sb.from('resumes').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      sb.from('resume_skills').select('*').eq('user_id', userId),
      sb.from('resume_entries').select('*').eq('user_id', userId),
      sb.from('applications').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      sb.from('application_events').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
      sb.from('drafts').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      sb.from('outreach_messages').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      sb.from('quality_reports').select('*').eq('reporter_user_id', userId).order('created_at', { ascending: false }),
      sb.from('jobs').select('*').eq('owner_user_id', userId),
      sb.from('recruiter_contacts').select('*').eq('owner_user_id', userId),
    ]);

    return {
      profile: {
        user_id: String(profRow.user_id),
        email: String(profRow.email ?? ''),
        full_name: String(profRow.full_name ?? ''),
        headline: String(profRow.headline ?? ''),
        degree: (profRow.degree as string | null) ?? null,
        branch: (profRow.branch as string | null) ?? null,
        institution: (profRow.institution as string | null) ?? null,
        grad_year: profRow.grad_year ? Number(profRow.grad_year) : null,
        experience_years: Number(profRow.experience_years ?? 0),
        onboarding_step: (profRow.onboarding_step as UserProfile['onboarding_step']) ?? 'welcome',
        onboarded_at: (profRow.onboarded_at as string | null) ?? null,
        role: (profRow.role as 'user' | 'admin') ?? 'user',
      },
      consents: (consentsRes.data ?? []) as ConsentRecord[],
      preferences: prefsRes.data ? (prefsRes.data as UserPreferences) : undefined,
      settings: settingsRes.data ? (settingsRes.data as UserSettings) : undefined,
      resumes: (resumesRes.data ?? []).map((r) => ({
        id: String(r.id),
        user_id: String(r.user_id),
        filename: String(r.filename),
        size_bytes: Number(r.size_bytes ?? 0),
        parse_status: r.parse_status as ResumeRecord['parse_status'],
        version: Number(r.version ?? 1),
        raw_text: String(r.raw_text ?? ''),
        parsed: (r.parsed_json as ResumeRecord['parsed']) ?? null,
        error_code: (r.error_code as string | null) ?? null,
        confirmed_at: (r.confirmed_at as string | null) ?? null,
        is_current: Boolean(r.is_current),
        created_at: String(r.created_at),
      })),
      skills: (skillsRes.data ?? []) as ResumeSkill[],
      entries: (entriesRes.data ?? []) as ResumeEntry[],
      applications: (appsRes.data ?? []) as ApplicationRecord[],
      events: (eventsRes.data ?? []) as ApplicationEvent[],
      drafts: (draftsRes.data ?? []) as ApplicationDraft[],
      outreach: (outreachRes.data ?? []) as OutreachMessage[],
      reports: (reportsRes.data ?? []) as QualityReport[],
      userJobs: (jobsRes.data ?? []).map((j) => ({
        ...(j as Record<string, unknown>),
        skills: (j.skills_json as JobRecord['skills']) ?? [],
      })) as JobRecord[],
      userContacts: (contactsRes.data ?? []) as RecruiterContact[],
    };
  } catch {
    return null;
  }
}

export async function deleteUserFromSupabase(userId: string): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) return;
  try {
    const { data: files } = await sb.storage.from('resumes').list(userId);
    if (files && files.length > 0) {
      await sb.storage.from('resumes').remove(files.map((f) => `${userId}/${f.name}`));
    }
    if (await isSupabaseSchemaReady()) {
      await sb.from('quality_reports').delete().eq('reporter_user_id', userId);
      await sb.from('outreach_messages').delete().eq('user_id', userId);
      await sb.from('recruiter_contacts').delete().eq('owner_user_id', userId);
      await sb.from('drafts').delete().eq('user_id', userId);
      await sb.from('application_events').delete().eq('user_id', userId);
      await sb.from('applications').delete().eq('user_id', userId);
      await sb.from('jobs').delete().eq('owner_user_id', userId);
      await sb.from('resume_entries').delete().eq('user_id', userId);
      await sb.from('resume_skills').delete().eq('user_id', userId);
      await sb.from('resumes').delete().eq('user_id', userId);
      await sb.from('user_settings').delete().eq('user_id', userId);
      await sb.from('preferences').delete().eq('user_id', userId);
      await sb.from('consents').delete().eq('user_id', userId);
      await sb.from('profiles').delete().eq('user_id', userId);
    }
  } catch {
    // Best-effort cleanup
  }
}
