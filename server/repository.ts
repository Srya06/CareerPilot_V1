import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AiRunRecord,
  ApplicationDraft,
  ApplicationEvent,
  ApplicationRecord,
  ApplicationStatus,
  CandidateFact,
  CareerRoadmap,
  ConsentRecord,
  FollowUpRecord,
  IngestionRunRecord,
  InterviewPrepPack,
  JobEvaluationRecord,
  JobLivenessStatus,
  JobRecord,
  JobSourceRecord,
  MatchRecord,
  OnboardingStep,
  OutreachEvent,
  OutreachMessage,
  QualityCheckRecord,
  QualityReport,
  QualityReportEvent,
  RecruiterContact,
  ReportStatus,
  ResumeEntry,
  ResumeRecord,
  ResumeSkill,
  StarStoryItem,
  TailoredResumeVersion,
  UserPreferences,
  UserProfile,
  UserSettings,
} from '../src/types.ts';
import { canonicalizeSkill } from '../src/lib/matching.ts';
import { getRuntimeConfig, type RuntimeConfig } from './config.ts';
import {
  deleteResumeObject,
  deleteSupabaseAuthUser,
  deleteUserStorageFolder,
  getSupabaseAdmin,
  isSupabaseSchemaReady,
} from './supabaseSync.ts';

export class RepositoryError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, detail: string) {
    super(detail);
    this.status = status;
    this.code = code;
    this.name = 'RepositoryError';
  }
}

export const DEFAULT_JOB_SOURCES: JobSourceRecord[] = [
  {
    id: 'ashby-sarvam',
    source_type: 'ashby',
    name: 'Ashby · Sarvam AI',
    board_token: 'sarvam',
    company_name: 'Sarvam AI',
    terms_url: 'https://www.ashbyhq.com/terms',
    terms_approved: true,
    enabled: true,
    consecutive_failures: 0,
    last_success_at: null,
    last_error: null,
  },
  {
    id: 'gh-razorpay',
    source_type: 'greenhouse',
    name: 'Greenhouse · Razorpay',
    board_token: 'razorpaysoftwareprivatelimited',
    company_name: 'Razorpay',
    terms_url: 'https://www.greenhouse.io/legal',
    terms_approved: true,
    enabled: true,
    consecutive_failures: 0,
    last_success_at: null,
    last_error: null,
  },
  {
    id: 'gh-groww',
    source_type: 'greenhouse',
    name: 'Greenhouse · Groww',
    board_token: 'groww',
    company_name: 'Groww',
    terms_url: 'https://www.greenhouse.io/legal',
    terms_approved: true,
    enabled: true,
    consecutive_failures: 0,
    last_success_at: null,
    last_error: null,
  },
  {
    id: 'lever-cred',
    source_type: 'lever',
    name: 'Lever · CRED',
    board_token: 'cred',
    company_name: 'CRED',
    terms_url: 'https://www.lever.co/terms-of-service/',
    terms_approved: true,
    enabled: true,
    consecutive_failures: 0,
    last_success_at: null,
    last_error: null,
  },
  {
    id: 'lever-meesho',
    source_type: 'lever',
    name: 'Lever · Meesho',
    board_token: 'meesho',
    company_name: 'Meesho',
    terms_url: 'https://www.lever.co/terms-of-service/',
    terms_approved: true,
    enabled: false,
    consecutive_failures: 0,
    last_success_at: null,
    last_error: 'Timed out during live board check',
  },
  {
    id: 'lever-paytm',
    source_type: 'lever',
    name: 'Lever · Paytm',
    board_token: 'paytm',
    company_name: 'Paytm',
    terms_url: 'https://www.lever.co/terms-of-service/',
    terms_approved: true,
    enabled: false,
    consecutive_failures: 0,
    last_success_at: null,
    last_error: 'Timed out during live board check',
  },
  {
    id: 'gh-rubrik',
    source_type: 'greenhouse',
    name: 'Greenhouse · Rubrik',
    board_token: 'rubrik',
    company_name: 'Rubrik',
    terms_url: 'https://www.greenhouse.io/legal',
    terms_approved: true,
    enabled: true,
    consecutive_failures: 0,
    last_success_at: null,
    last_error: null,
  },
  {
    id: 'gh-stripe',
    source_type: 'greenhouse',
    name: 'Greenhouse · Stripe',
    board_token: 'stripe',
    company_name: 'Stripe',
    terms_url: 'https://www.greenhouse.io/legal',
    terms_approved: true,
    enabled: true,
    consecutive_failures: 0,
    last_success_at: null,
    last_error: null,
  },
  {
    id: 'gh-databricks',
    source_type: 'greenhouse',
    name: 'Greenhouse · Databricks',
    board_token: 'databricks',
    company_name: 'Databricks',
    terms_url: 'https://www.greenhouse.io/legal',
    terms_approved: true,
    enabled: true,
    consecutive_failures: 0,
    last_success_at: null,
    last_error: null,
  },
  {
    id: 'gh-gitlab',
    source_type: 'greenhouse',
    name: 'Greenhouse · GitLab',
    board_token: 'gitlab',
    company_name: 'GitLab',
    terms_url: 'https://www.greenhouse.io/legal',
    terms_approved: true,
    enabled: true,
    consecutive_failures: 0,
    last_success_at: null,
    last_error: null,
  },
  {
    id: 'gh-coinbase',
    source_type: 'greenhouse',
    name: 'Greenhouse · Coinbase',
    board_token: 'coinbase',
    company_name: 'Coinbase',
    terms_url: 'https://www.greenhouse.io/legal',
    terms_approved: true,
    enabled: true,
    consecutive_failures: 0,
    last_success_at: null,
    last_error: null,
  },
  {
    id: 'gh-figma',
    source_type: 'greenhouse',
    name: 'Greenhouse · Figma',
    board_token: 'figma',
    company_name: 'Figma',
    terms_url: 'https://www.greenhouse.io/legal',
    terms_approved: true,
    enabled: true,
    consecutive_failures: 0,
    last_success_at: null,
    last_error: null,
  },
  {
    id: 'ashby-ramp',
    source_type: 'ashby',
    name: 'Ashby · Ramp',
    board_token: 'ramp',
    company_name: 'Ramp',
    terms_url: 'https://www.ashbyhq.com/terms',
    terms_approved: true,
    enabled: true,
    consecutive_failures: 0,
    last_success_at: null,
    last_error: null,
  },
];

export function defaultUserBundle(userId: string, email: string): {
  profile: UserProfile;
  preferences: UserPreferences;
  settings: UserSettings;
} {
  const cleanEmail = email.trim();
  const inferredName =
    cleanEmail && cleanEmail.includes('@') && !cleanEmail.startsWith('guest-') && !cleanEmail.endsWith('.local')
      ? cleanEmail
          .split('@')[0]
          .replace(/[._-]/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase())
      : '';

  return {
    profile: {
      user_id: userId,
      email: cleanEmail,
      full_name: inferredName,
      headline: '',
      degree: null,
      branch: null,
      institution: null,
      grad_year: null,
      experience_years: 0,
      onboarding_step: 'welcome',
      onboarded_at: null,
      role: 'user',
    },
    preferences: {
      user_id: userId,
      source_types: ['greenhouse', 'lever', 'ashby'],
      roles: [],
      cities: [],
      work_modes: ['hybrid', 'remote', 'onsite'],
      relocate: false,
      employment_types: ['full_time', 'internship'],
      experience_band: 'fresher',
    },
    settings: {
      user_id: userId,
      discovery_enabled: true,
      auto_prepare_enabled: true,
      match_threshold: 70,
      daily_draft_limit: 5,
      recruiter_visible: false,
      email_digest: false,
      appearance: 'light',
      include_roles: [],
      exclude_roles: [],
      preferred_resume_id: null,
    },
  };
}

export interface CheckpointRow {
  thread_id: string;
  checkpoint_ns: string;
  checkpoint_id: string;
  parent_checkpoint_id: string | null;
  user_id: string | null;
  checkpoint_json: Record<string, unknown>;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export interface CareerRepository {
  readonly mode: 'supabase' | 'memory_dev' | 'unavailable';
  healthCheck(force?: boolean): Promise<{ ok: boolean; dbReady: boolean; detail?: string }>;

  // Users, Profiles, Consents, Preferences, Settings
  ensureUser(userId: string, email: string): Promise<UserProfile>;
  getProfile(userId: string): Promise<UserProfile | null>;
  updateProfile(userId: string, patch: Partial<UserProfile>): Promise<UserProfile>;
  setUserRole(userId: string, role: 'user' | 'admin'): Promise<void>;
  getConsents(userId: string): Promise<ConsentRecord[]>;
  grantConsent(userId: string, kind: ConsentRecord['kind'], version: string): Promise<ConsentRecord>;
  hasRequiredConsents(userId: string): Promise<boolean>;
  getPreferences(userId: string): Promise<UserPreferences>;
  updatePreferences(userId: string, patch: Partial<UserPreferences>): Promise<UserPreferences>;
  getSettings(userId: string): Promise<UserSettings>;
  updateSettings(userId: string, patch: Partial<UserSettings>): Promise<UserSettings>;
  updateOnboardingStep(userId: string, step: OnboardingStep): Promise<{ onboarding_step: OnboardingStep; onboarded: boolean }>;

  // Resumes, Skills, Entries, CandidateFacts
  listResumes(userId: string): Promise<ResumeRecord[]>;
  getResume(userId: string, resumeId: string): Promise<ResumeRecord | null>;
  createResume(record: ResumeRecord): Promise<ResumeRecord>;
  updateResume(userId: string, resumeId: string, patch: Partial<ResumeRecord>): Promise<ResumeRecord | null>;
  deleteResume(userId: string, resumeId: string): Promise<boolean>;
  confirmResume(
    userId: string,
    resumeId: string,
    payload: {
      skills: ResumeSkill[];
      entries: ResumeEntry[];
      profilePatch: Partial<UserProfile>;
    }
  ): Promise<{ profile: UserProfile; skills: ResumeSkill[]; entries: ResumeEntry[] }>;
  listConfirmedSkills(userId: string): Promise<ResumeSkill[]>;
  listConfirmedEntries(userId: string): Promise<ResumeEntry[]>;
  buildCandidateFacts(userId: string): Promise<CandidateFact[]>;

  // Job Sources, Jobs, Matches, Ingestion Runs
  listJobSources(): Promise<JobSourceRecord[]>;
  seedDefaultJobSources(): Promise<void>;
  upsertJobSource(source: JobSourceRecord): Promise<JobSourceRecord>;
  updateJobSourceHealth(
    sourceId: string,
    ok: boolean,
    error?: string | null,
    telemetry?: { yieldCount?: number; latencyMs?: number }
  ): Promise<void>;
  listActiveJobs(userId: string): Promise<JobRecord[]>;
  countPublicActiveJobs(): Promise<number>;
  getJob(userId: string, jobId: string): Promise<JobRecord | null>;
  createPastedJob(job: JobRecord): Promise<JobRecord>;
  updateJobLiveness(jobId: string, status: JobLivenessStatus, checkedAt: string): Promise<void>;
  upsertIngestedJobs(jobs: JobRecord[], sourceIdsChecked: string[]): Promise<{ inserted: number; updated: number; expired: number }>;
  saveMatch(match: MatchRecord): Promise<MatchRecord>;
  listMatches(userId: string): Promise<MatchRecord[]>;
  recordIngestionRun(run: IngestionRunRecord): Promise<void>;
  getLastIngestionAt(): Promise<string | null>;

  // Applications, Drafts, Events
  listApplications(userId: string, status?: string | null): Promise<ApplicationRecord[]>;
  getApplication(userId: string, appId: string): Promise<ApplicationRecord | null>;
  createOrGetApplication(userId: string, jobId: string): Promise<ApplicationRecord>;
  deleteSavedApplication(userId: string, appId: string): Promise<boolean>;
  listDrafts(userId: string, appId: string): Promise<ApplicationDraft[]>;
  createDraft(userId: string, draft: ApplicationDraft): Promise<ApplicationDraft>;
  updateApplication(userId: string, appId: string, patch: Partial<ApplicationRecord>): Promise<ApplicationRecord>;
  approveDraftAndApplication(userId: string, appId: string, draftId: string, approvedAt: string): Promise<void>;
  listApplicationEvents(userId: string, appId?: string): Promise<ApplicationEvent[]>;
  appendApplicationEvent(userId: string, event: ApplicationEvent): Promise<void>;

  // Contacts & Outreach
  listContacts(userId: string): Promise<RecruiterContact[]>;
  getContact(userId: string, contactId: string): Promise<RecruiterContact | null>;
  createContact(contact: RecruiterContact): Promise<RecruiterContact>;
  upsertExtractedContacts(contacts: RecruiterContact[]): Promise<{ inserted: number; total: number }>;
  updateContactStatus(contactId: string, verificationStatus: RecruiterContact['verification_status']): Promise<void>;
  listOutreach(userId: string): Promise<OutreachMessage[]>;
  getOutreach(userId: string, outreachId: string): Promise<OutreachMessage | null>;
  createOutreach(message: OutreachMessage): Promise<OutreachMessage>;
  updateOutreach(userId: string, outreachId: string, patch: Partial<OutreachMessage>): Promise<OutreachMessage>;
  appendOutreachEvent(event: OutreachEvent): Promise<void>;
  listOutreachEvents(userId: string, outreachId: string): Promise<OutreachEvent[]>;

  // V2 Job Intelligence, Tailored CVs, Follow-Ups, Interview Prep, STAR+R, Career Growth
  getJobEvaluation(userId: string, jobId: string): Promise<JobEvaluationRecord | null>;
  saveJobEvaluation(record: JobEvaluationRecord): Promise<JobEvaluationRecord>;
  listTailoredResumes(userId: string, applicationId: string): Promise<TailoredResumeVersion[]>;
  getTailoredResume(userId: string, versionId: string): Promise<TailoredResumeVersion | null>;
  createTailoredResume(record: TailoredResumeVersion): Promise<TailoredResumeVersion>;
  listFollowUps(userId: string, status?: string): Promise<FollowUpRecord[]>;
  upsertFollowUps(records: FollowUpRecord[]): Promise<FollowUpRecord[]>;
  updateFollowUp(userId: string, followUpId: string, patch: Partial<FollowUpRecord>): Promise<FollowUpRecord>;
  dismissFollowUpsForTarget(userId: string, targetKind: FollowUpRecord['target_kind'], targetId: string): Promise<void>;
  getInterviewPrepPack(userId: string, applicationId: string): Promise<InterviewPrepPack | null>;
  saveInterviewPrepPack(pack: InterviewPrepPack): Promise<InterviewPrepPack>;
  listStarStories(userId: string, applicationId?: string): Promise<StarStoryItem[]>;
  saveStarStory(story: StarStoryItem): Promise<StarStoryItem>;
  deleteStarStory(userId: string, storyId: string): Promise<boolean>;
  getLatestCareerRoadmap(userId: string): Promise<CareerRoadmap | null>;
  saveCareerRoadmap(roadmap: CareerRoadmap): Promise<CareerRoadmap>;

  // Quality Reports, Checks, Admin Moderation
  listReportsForUser(userId: string): Promise<QualityReport[]>;
  listAllReports(statusFilter?: string): Promise<QualityReport[]>;
  getReport(reportId: string): Promise<QualityReport | null>;
  createReport(report: QualityReport): Promise<QualityReport>;
  resolveReport(
    reportId: string,
    actorUserId: string,
    nextStatus: ReportStatus,
    note: string | null
  ): Promise<QualityReport>;
  listReportEvents(reportId: string): Promise<QualityReportEvent[]>;
  recordQualityCheck(check: QualityCheckRecord): Promise<void>;
  createPublicReport(record: { id: string; url: string; reason: string; created_at: string }): Promise<void>;

  // Rate Limits, Idempotency, AI Runs, Checkpoints
  checkAndIncrementRateLimit(bucketKey: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean; remaining: number; resetAt: string }>;
  getIdempotencyResponse(userId: string, route: string, key: string): Promise<{ statusCode: number; body: unknown } | null>;
  saveIdempotencyResponse(userId: string, route: string, key: string, statusCode: number, body: unknown): Promise<void>;
  recordAiRun(run: AiRunRecord): Promise<void>;
  getAiRunCountsToday(userId: string): Promise<{ userCount: number; globalCount: number }>;
  getCheckpoint(threadId: string, checkpointNs: string, checkpointId?: string): Promise<CheckpointRow | null>;
  listCheckpoints(threadId: string, checkpointNs: string, limit?: number): Promise<CheckpointRow[]>;
  putCheckpoint(row: CheckpointRow): Promise<void>;
  deleteCheckpointThread(threadId: string): Promise<void>;

  // GDPR Account Lifecycle
  exportUserData(userId: string): Promise<Record<string, unknown>>;
  deleteAccountData(userId: string, cfg: RuntimeConfig): Promise<{ deleted: boolean; storageDeleted: boolean; authDeleted: boolean }>;
}

function isSchemaMissingError(error: { message: string; code?: string }): boolean {
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    /could not find the table .* in the schema cache|relation .* does not exist/i.test(error.message)
  );
}

function isColumnMissingError(error: { message: string; code?: string }): boolean {
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    /column .* does not exist|could not find the .* column/i.test(error.message)
  );
}

function toRepositoryError(op: string, error: { message: string; code?: string }): RepositoryError {
  if (error.code === '23505') {
    return new RepositoryError(409, 'duplicate_record', `${op}: duplicate record.`);
  }
  if (isSchemaMissingError(error)) {
    const isV2 = /job_evaluations|tailored_resume_versions|follow_ups|interview_prep_packs|star_stories|career_roadmaps/i.test(
      `${op} ${error.message}`
    );
    return new RepositoryError(
      503,
      'schema_not_initialized',
      isV2
        ? 'CareerPilot V2 tables are not initialized yet. Run supabase/migrations/002_careerpilot_v2.sql in your Supabase SQL Editor and click Re-check Database.'
        : 'Supabase database tables are not initialized yet. Run supabase/schema.sql in your Supabase SQL Editor and click Re-check Database.'
    );
  }
  return new RepositoryError(503, 'database_error', `${op} failed: ${error.message}`);
}

function assertDb<T>(res: { data: T; error: { message: string; code?: string } | null }, op: string): T {
  if (res.error) {
    throw toRepositoryError(op, res.error);
  }
  return res.data;
}

export class SupabasePostgresRepository implements CareerRepository {
  readonly mode = 'supabase' as const;
  private sb: SupabaseClient;
  private cfg: RuntimeConfig;

  constructor(sb: SupabaseClient, cfg: RuntimeConfig) {
    this.sb = sb;
    this.cfg = cfg;
  }

  async healthCheck(force = false): Promise<{ ok: boolean; dbReady: boolean; detail?: string }> {
    const dbReady = await isSupabaseSchemaReady(force, this.cfg);
    return {
      ok: dbReady,
      dbReady,
      detail: dbReady ? undefined : 'Supabase Postgres schema is not initialized.',
    };
  }

  async ensureUser(userId: string, email: string): Promise<UserProfile> {
    const existing = await this.getProfile(userId);
    if (existing) return existing;

    const defaults = defaultUserBundle(userId, email);
    const now = new Date().toISOString();

    const pRes = await this.sb
      .from('profiles')
      .upsert({ ...defaults.profile, updated_at: now }, { onConflict: 'user_id' })
      .select('*')
      .single();
    if (pRes.error) {
      throw toRepositoryError('ensureUser profile', pRes.error);
    }
    await Promise.all([
      this.sb.from('preferences').upsert({ ...defaults.preferences, updated_at: now }, { onConflict: 'user_id' }),
      this.sb.from('user_settings').upsert({ ...defaults.settings, updated_at: now }, { onConflict: 'user_id' }),
    ]);

    return this.mapProfileRow(pRes.data);
  }

  private mapProfileRow(row: Record<string, unknown>): UserProfile {
    return {
      user_id: String(row.user_id),
      email: String(row.email ?? ''),
      full_name: String(row.full_name ?? ''),
      headline: String(row.headline ?? ''),
      degree: (row.degree as string | null) ?? null,
      branch: (row.branch as string | null) ?? null,
      institution: (row.institution as string | null) ?? null,
      grad_year: row.grad_year != null ? Number(row.grad_year) : null,
      experience_years: Number(row.experience_years ?? 0),
      onboarding_step: (row.onboarding_step as OnboardingStep) ?? 'welcome',
      onboarded_at: (row.onboarded_at as string | null) ?? null,
      role: row.role === 'admin' ? 'admin' : 'user',
    };
  }

  async getProfile(userId: string): Promise<UserProfile | null> {
    const res = await this.sb.from('profiles').select('*').eq('user_id', userId).maybeSingle();
    if (res.error) throw toRepositoryError('getProfile', res.error);
    return res.data ? this.mapProfileRow(res.data) : null;
  }

  async updateProfile(userId: string, patch: Partial<UserProfile>): Promise<UserProfile> {
    const current = await this.getProfile(userId);
    if (!current) throw new RepositoryError(404, 'not_found', 'Profile not found.');
    const next: UserProfile = {
      ...current,
      full_name: patch.full_name ?? current.full_name,
      headline: patch.headline ?? current.headline,
      degree: patch.degree !== undefined ? patch.degree : current.degree,
      branch: patch.branch !== undefined ? patch.branch : current.branch,
      institution: patch.institution !== undefined ? patch.institution : current.institution,
      grad_year: patch.grad_year !== undefined ? patch.grad_year : current.grad_year,
      experience_years: patch.experience_years !== undefined ? Number(patch.experience_years) : current.experience_years,
    };
    const res = await this.sb
      .from('profiles')
      .update({
        full_name: next.full_name,
        headline: next.headline,
        degree: next.degree,
        branch: next.branch,
        institution: next.institution,
        grad_year: next.grad_year,
        experience_years: next.experience_years,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .select('*')
      .single();
    return this.mapProfileRow(assertDb(res, 'updateProfile'));
  }

  async setUserRole(userId: string, role: 'user' | 'admin'): Promise<void> {
    const res = await this.sb
      .from('profiles')
      .update({ role, updated_at: new Date().toISOString() })
      .eq('user_id', userId);
    assertDb(res, 'setUserRole');
  }

  async getConsents(userId: string): Promise<ConsentRecord[]> {
    const res = await this.sb.from('consents').select('*').eq('user_id', userId);
    return (assertDb(res, 'getConsents') ?? []) as ConsentRecord[];
  }

  async grantConsent(userId: string, kind: ConsentRecord['kind'], version: string): Promise<ConsentRecord> {
    const existing = await this.getConsents(userId);
    const active = existing.find((c) => c.kind === kind && !c.revoked_at);
    if (active) return active;

    const record: ConsentRecord = {
      id: crypto.randomUUID(),
      user_id: userId,
      kind,
      version,
      granted_at: new Date().toISOString(),
      revoked_at: null,
    };
    const res = await this.sb.from('consents').insert(record).select('*').single();
    return assertDb(res, 'grantConsent') as ConsentRecord;
  }

  async hasRequiredConsents(userId: string): Promise<boolean> {
    const list = await this.getConsents(userId);
    return (
      list.some((c) => c.kind === 'age_18' && !c.revoked_at) &&
      list.some((c) => c.kind === 'resume_processing' && !c.revoked_at)
    );
  }

  async getPreferences(userId: string): Promise<UserPreferences> {
    const res = await this.sb.from('preferences').select('*').eq('user_id', userId).maybeSingle();
    if (res.error) throw toRepositoryError('getPreferences', res.error);
    if (res.data) return res.data as UserPreferences;
    const def = defaultUserBundle(userId, '').preferences;
    await this.sb.from('preferences').upsert({ ...def, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    return def;
  }

  async updatePreferences(userId: string, patch: Partial<UserPreferences>): Promise<UserPreferences> {
    const current = await this.getPreferences(userId);
    const next: UserPreferences = {
      ...current,
      source_types: patch.source_types ?? current.source_types,
      roles: patch.roles ?? current.roles,
      cities: patch.cities ?? current.cities,
      work_modes: patch.work_modes ?? current.work_modes,
      relocate: patch.relocate ?? current.relocate,
      employment_types: patch.employment_types ?? current.employment_types,
      experience_band: patch.experience_band ?? current.experience_band,
      user_id: userId,
    };
    const res = await this.sb
      .from('preferences')
      .upsert({ ...next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
      .select('*')
      .single();
    return assertDb(res, 'updatePreferences') as UserPreferences;
  }

  async getSettings(userId: string): Promise<UserSettings> {
    const res = await this.sb.from('user_settings').select('*').eq('user_id', userId).maybeSingle();
    if (res.error) throw toRepositoryError('getSettings', res.error);
    if (res.data) return res.data as UserSettings;
    const def = defaultUserBundle(userId, '').settings;
    await this.sb.from('user_settings').upsert({ ...def, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    return def;
  }

  async updateSettings(userId: string, patch: Partial<UserSettings>): Promise<UserSettings> {
    const current = await this.getSettings(userId);
    const next: UserSettings = {
      ...current,
      discovery_enabled: patch.discovery_enabled ?? current.discovery_enabled,
      auto_prepare_enabled: patch.auto_prepare_enabled ?? current.auto_prepare_enabled,
      match_threshold: patch.match_threshold ?? current.match_threshold,
      daily_draft_limit: patch.daily_draft_limit ?? current.daily_draft_limit,
      recruiter_visible: patch.recruiter_visible ?? current.recruiter_visible,
      email_digest: patch.email_digest ?? current.email_digest,
      appearance: patch.appearance ?? current.appearance,
      include_roles: patch.include_roles ?? current.include_roles,
      exclude_roles: patch.exclude_roles ?? current.exclude_roles,
      preferred_resume_id: patch.preferred_resume_id !== undefined ? patch.preferred_resume_id : current.preferred_resume_id,
      user_id: userId,
    };
    const res = await this.sb
      .from('user_settings')
      .upsert({ ...next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
      .select('*')
      .single();
    return assertDb(res, 'updateSettings') as UserSettings;
  }

  async updateOnboardingStep(userId: string, step: OnboardingStep): Promise<{ onboarding_step: OnboardingStep; onboarded: boolean }> {
    const current = await this.getProfile(userId);
    const onboardedAt = step === 'done' ? current?.onboarded_at || new Date().toISOString() : current?.onboarded_at ?? null;
    const res = await this.sb
      .from('profiles')
      .update({
        onboarding_step: step,
        onboarded_at: onboardedAt,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .select('onboarding_step, onboarded_at')
      .single();
    const data = assertDb(res, 'updateOnboardingStep') as { onboarding_step: OnboardingStep; onboarded_at: string | null };
    return { onboarding_step: data.onboarding_step, onboarded: Boolean(data.onboarded_at) };
  }

  private mapResumeRow(r: Record<string, unknown>): ResumeRecord {
    return {
      id: String(r.id),
      user_id: String(r.user_id),
      filename: String(r.filename),
      size_bytes: Number(r.size_bytes ?? 0),
      storage_path: (r.storage_path as string | null) ?? null,
      sha256: (r.sha256 as string | null) ?? null,
      page_count: r.page_count != null ? Number(r.page_count) : null,
      parse_status: r.parse_status as ResumeRecord['parse_status'],
      version: Number(r.version ?? 1),
      raw_text: String(r.raw_text ?? ''),
      parsed: (r.parsed_json as ResumeRecord['parsed']) ?? null,
      error_code: (r.error_code as string | null) ?? null,
      confirmed_at: (r.confirmed_at as string | null) ?? null,
      is_current: Boolean(r.is_current),
      created_at: String(r.created_at),
    };
  }

  async listResumes(userId: string): Promise<ResumeRecord[]> {
    const res = await this.sb
      .from('resumes')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    return (assertDb(res, 'listResumes') ?? []).map((r) => this.mapResumeRow(r));
  }

  async getResume(userId: string, resumeId: string): Promise<ResumeRecord | null> {
    const res = await this.sb
      .from('resumes')
      .select('*')
      .eq('user_id', userId)
      .eq('id', resumeId)
      .maybeSingle();
    if (res.error) throw toRepositoryError('getResume', res.error);
    return res.data ? this.mapResumeRow(res.data) : null;
  }

  async createResume(record: ResumeRecord): Promise<ResumeRecord> {
    const res = await this.sb
      .from('resumes')
      .insert({
        id: record.id,
        user_id: record.user_id,
        storage_path: record.storage_path ?? null,
        sha256: record.sha256 ?? null,
        page_count: record.page_count ?? null,
        filename: record.filename,
        size_bytes: record.size_bytes,
        parse_status: record.parse_status,
        version: record.version,
        raw_text: record.raw_text,
        parsed_json: record.parsed,
        error_code: record.error_code,
        confirmed_at: record.confirmed_at,
        is_current: record.is_current,
        created_at: record.created_at,
        updated_at: new Date().toISOString(),
      })
      .select('*')
      .single();
    if (res.error) {
      if (record.storage_path) {
        await deleteResumeObject(record.storage_path, this.cfg);
      }
      throw toRepositoryError('createResume', res.error);
    }
    return this.mapResumeRow(res.data);
  }

  async updateResume(userId: string, resumeId: string, patch: Partial<ResumeRecord>): Promise<ResumeRecord | null> {
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.parse_status !== undefined) dbPatch.parse_status = patch.parse_status;
    if (patch.raw_text !== undefined) dbPatch.raw_text = patch.raw_text;
    if (patch.parsed !== undefined) dbPatch.parsed_json = patch.parsed;
    if (patch.error_code !== undefined) dbPatch.error_code = patch.error_code;
    if (patch.confirmed_at !== undefined) dbPatch.confirmed_at = patch.confirmed_at;
    if (patch.is_current !== undefined) dbPatch.is_current = patch.is_current;
    if (patch.page_count !== undefined) dbPatch.page_count = patch.page_count;

    const res = await this.sb
      .from('resumes')
      .update(dbPatch)
      .eq('user_id', userId)
      .eq('id', resumeId)
      .select('*')
      .maybeSingle();
    if (res.error) throw toRepositoryError('updateResume', res.error);
    return res.data ? this.mapResumeRow(res.data) : null;
  }

  async deleteResume(userId: string, resumeId: string): Promise<boolean> {
    const existing = await this.getResume(userId, resumeId);
    if (!existing) return false;
    if (existing.storage_path) {
      await deleteResumeObject(existing.storage_path, this.cfg);
    }
    await this.sb.from('resume_skills').delete().eq('user_id', userId).eq('resume_id', resumeId);
    await this.sb.from('resume_entries').delete().eq('user_id', userId).eq('resume_id', resumeId);
    const res = await this.sb.from('resumes').delete().eq('user_id', userId).eq('id', resumeId);
    assertDb(res, 'deleteResume');
    return true;
  }

  async confirmResume(
    userId: string,
    resumeId: string,
    payload: { skills: ResumeSkill[]; entries: ResumeEntry[]; profilePatch: Partial<UserProfile> }
  ): Promise<{ profile: UserProfile; skills: ResumeSkill[]; entries: ResumeEntry[] }> {
    const now = new Date().toISOString();
    await this.sb.from('resumes').update({ is_current: false, updated_at: now }).eq('user_id', userId);
    await this.sb
      .from('resumes')
      .update({ parse_status: 'confirmed', confirmed_at: now, is_current: true, updated_at: now })
      .eq('user_id', userId)
      .eq('id', resumeId);

    await this.sb.from('resume_skills').delete().eq('user_id', userId);
    if (payload.skills.length > 0) {
      const sRes = await this.sb
        .from('resume_skills')
        .insert(payload.skills.map((s) => ({ ...s, user_id: userId, resume_id: resumeId })));
      assertDb(sRes, 'confirmResume skills');
    }

    await this.sb.from('resume_entries').delete().eq('user_id', userId);
    if (payload.entries.length > 0) {
      const eRes = await this.sb
        .from('resume_entries')
        .insert(payload.entries.map((e) => ({ ...e, user_id: userId, resume_id: resumeId })));
      assertDb(eRes, 'confirmResume entries');
    }

    const profile = await this.updateProfile(userId, payload.profilePatch);
    await this.updateSettings(userId, { preferred_resume_id: resumeId });
    return { profile, skills: payload.skills, entries: payload.entries };
  }

  async listConfirmedSkills(userId: string): Promise<ResumeSkill[]> {
    const res = await this.sb.from('resume_skills').select('*').eq('user_id', userId).eq('confirmed', true);
    return (assertDb(res, 'listConfirmedSkills') ?? []) as ResumeSkill[];
  }

  async listConfirmedEntries(userId: string): Promise<ResumeEntry[]> {
    const res = await this.sb.from('resume_entries').select('*').eq('user_id', userId).eq('confirmed', true);
    return (assertDb(res, 'listConfirmedEntries') ?? []) as ResumeEntry[];
  }

  async buildCandidateFacts(userId: string): Promise<CandidateFact[]> {
    const [profile, skills, entries] = await Promise.all([
      this.getProfile(userId),
      this.listConfirmedSkills(userId),
      this.listConfirmedEntries(userId),
    ]);
    return composeCandidateFacts(profile, skills, entries);
  }

  async listJobSources(): Promise<JobSourceRecord[]> {
    const res = await this.sb.from('job_sources').select('*').order('name', { ascending: true });
    let rows = (assertDb(res, 'listJobSources') ?? []) as JobSourceRecord[];
    const existingIds = new Set(rows.map((r) => r.id));
    const missingDefaults = DEFAULT_JOB_SOURCES.filter((d) => !existingIds.has(d.id));
    if (rows.length === 0 || missingDefaults.length > 0) {
      await this.sb
        .from('job_sources')
        .upsert(missingDefaults.length > 0 ? missingDefaults : DEFAULT_JOB_SOURCES, {
          onConflict: 'id',
          ignoreDuplicates: true,
        });
      const reload = await this.sb.from('job_sources').select('*').order('name', { ascending: true });
      rows = (assertDb(reload, 'listJobSources') ?? []) as JobSourceRecord[];
    }
    return rows.map((r) => ({
      ...r,
      last_yield_count: r.last_yield_count ?? 0,
      last_latency_ms: r.last_latency_ms ?? null,
      reliability_score: r.reliability_score ?? Math.max(0, 100 - (r.consecutive_failures ?? 0) * 10),
      paused_reason: r.paused_reason ?? null,
    }));
  }

  async seedDefaultJobSources(): Promise<void> {
    await this.sb
      .from('job_sources')
      .upsert(DEFAULT_JOB_SOURCES, { onConflict: 'id', ignoreDuplicates: true });
  }

  async upsertJobSource(source: JobSourceRecord): Promise<JobSourceRecord> {
    const v2Payload = { ...source, updated_at: new Date().toISOString() };
    const res = await this.sb.from('job_sources').upsert(v2Payload, { onConflict: 'id' }).select('*').single();
    if (res.error && isColumnMissingError(res.error)) {
      const { last_yield_count: _y, last_latency_ms: _l, reliability_score: _r, paused_reason: _p, ...v1Payload } = v2Payload;
      const fallback = await this.sb.from('job_sources').upsert(v1Payload, { onConflict: 'id' }).select('*').single();
      return assertDb(fallback, 'upsertJobSource') as JobSourceRecord;
    }
    return assertDb(res, 'upsertJobSource') as JobSourceRecord;
  }

  async updateJobSourceHealth(
    sourceId: string,
    ok: boolean,
    error: string | null = null,
    telemetry?: { yieldCount?: number; latencyMs?: number }
  ): Promise<void> {
    const res = await this.sb.from('job_sources').select('consecutive_failures').eq('id', sourceId).maybeSingle();
    const curFailures = Number((res.data as { consecutive_failures?: number } | null)?.consecutive_failures ?? 0);
    const nextFailures = ok ? 0 : curFailures + 1;
    const now = new Date().toISOString();
    const reliability = Math.max(0, 100 - nextFailures * 10);
    const pausedReason = nextFailures >= 10 ? `Auto-paused after ${nextFailures} consecutive failures` : null;

    const v2Update: Record<string, unknown> = {
      consecutive_failures: nextFailures,
      last_success_at: ok ? now : undefined,
      last_error: ok ? null : error,
      last_yield_count: telemetry?.yieldCount ?? 0,
      last_latency_ms: telemetry?.latencyMs ?? null,
      reliability_score: reliability,
      paused_reason: ok ? null : pausedReason,
      updated_at: now,
    };
    if (pausedReason && !ok) v2Update.enabled = false;

    const upRes = await this.sb.from('job_sources').update(v2Update).eq('id', sourceId);
    if (upRes.error && isColumnMissingError(upRes.error)) {
      await this.sb
        .from('job_sources')
        .update({
          consecutive_failures: nextFailures,
          last_success_at: ok ? now : undefined,
          last_error: ok ? null : error,
          updated_at: now,
        })
        .eq('id', sourceId);
    }
  }

  private mapJobRow(j: Record<string, unknown>): JobRecord {
    return {
      id: String(j.id),
      source_id: (j.source_id as string | null) ?? null,
      source_name: String(j.source_name),
      source_type: String(j.source_type),
      owner_user_id: (j.owner_user_id as string | null) ?? null,
      external_id: String(j.external_id),
      company: String(j.company),
      title: String(j.title),
      description: String(j.description),
      city: (j.city as string | null) ?? null,
      country: String(j.country ?? 'India'),
      work_mode: (j.work_mode as JobRecord['work_mode']) ?? 'unknown',
      employment_type: (j.employment_type as JobRecord['employment_type']) ?? 'unknown',
      min_exp: j.min_exp != null ? Number(j.min_exp) : null,
      max_exp: j.max_exp != null ? Number(j.max_exp) : null,
      grad_years: Array.isArray(j.grad_years) ? (j.grad_years as number[]) : [],
      degrees: Array.isArray(j.degrees) ? (j.degrees as string[]) : [],
      branches: Array.isArray(j.branches) ? (j.branches as string[]) : [],
      salary_text: (j.salary_text as string | null) ?? null,
      url: (j.url as string | null) ?? null,
      posted_at: (j.posted_at as string | null) ?? null,
      last_verified_at: (j.last_verified_at as string | null) ?? null,
      missed_cycles: Number(j.missed_cycles ?? 0),
      status: (j.status as JobRecord['status']) ?? 'active',
      skills: Array.isArray(j.skills_json) ? (j.skills_json as JobRecord['skills']) : [],
      canonical_fingerprint: (j.canonical_fingerprint as string | null) ?? null,
      first_seen_at: (j.first_seen_at as string | null) ?? null,
      liveness_status: (j.liveness_status as JobLivenessStatus | undefined) ?? 'unverified',
      liveness_checked_at: (j.liveness_checked_at as string | null) ?? null,
      requirements: Array.isArray(j.requirements_json) ? (j.requirements_json as JobRecord['requirements']) : undefined,
      legitimacy_signals: Array.isArray(j.legitimacy_signals_json)
        ? (j.legitimacy_signals_json as JobRecord['legitimacy_signals'])
        : undefined,
    };
  }

  async listActiveJobs(userId: string): Promise<JobRecord[]> {
    const res = await this.sb
      .from('jobs')
      .select('*')
      .eq('status', 'active')
      .or(`owner_user_id.is.null,owner_user_id.eq.${userId}`);
    return (assertDb(res, 'listActiveJobs') ?? []).map((j) => this.mapJobRow(j));
  }

  async countPublicActiveJobs(): Promise<number> {
    const res = await this.sb
      .from('jobs')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'active')
      .is('owner_user_id', null);
    if (res.error) return 0;
    return res.count ?? 0;
  }

  async getJob(userId: string, jobId: string): Promise<JobRecord | null> {
    const res = await this.sb.from('jobs').select('*').eq('id', jobId).maybeSingle();
    if (res.error) throw toRepositoryError('getJob', res.error);
    if (!res.data) return null;
    const job = this.mapJobRow(res.data);
    if (job.owner_user_id && job.owner_user_id !== userId) return null;
    return job;
  }

  async createPastedJob(job: JobRecord): Promise<JobRecord> {
    const v1Row = {
      id: job.id,
      source_id: job.source_id ?? null,
      source_name: job.source_name,
      source_type: job.source_type,
      owner_user_id: job.owner_user_id,
      external_id: job.external_id,
      company: job.company,
      title: job.title,
      description: job.description,
      city: job.city,
      country: job.country,
      work_mode: job.work_mode,
      employment_type: job.employment_type,
      min_exp: job.min_exp,
      max_exp: job.max_exp,
      grad_years: job.grad_years,
      degrees: job.degrees,
      branches: job.branches,
      salary_text: job.salary_text,
      url: job.url,
      posted_at: job.posted_at,
      last_verified_at: job.last_verified_at,
      missed_cycles: 0,
      status: job.status,
      skills_json: job.skills,
    };
    const v2Row = {
      ...v1Row,
      canonical_fingerprint: job.canonical_fingerprint ?? null,
      first_seen_at: job.first_seen_at ?? job.posted_at ?? new Date().toISOString(),
      liveness_status: job.liveness_status ?? 'unverified',
      liveness_checked_at: job.liveness_checked_at ?? null,
      requirements_json: job.requirements ?? [],
      legitimacy_signals_json: job.legitimacy_signals ?? [],
    };
    const res = await this.sb.from('jobs').insert(v2Row).select('*').single();
    if (res.error && isColumnMissingError(res.error)) {
      const fallback = await this.sb.from('jobs').insert(v1Row).select('*').single();
      return this.mapJobRow(assertDb(fallback, 'createPastedJob'));
    }
    return this.mapJobRow(assertDb(res, 'createPastedJob'));
  }

  async updateJobLiveness(jobId: string, status: JobLivenessStatus, checkedAt: string): Promise<void> {
    const patch: Record<string, unknown> = {
      liveness_status: status,
      liveness_checked_at: checkedAt,
      updated_at: checkedAt,
    };
    if (status === 'closed') patch.status = 'closed';
    const res = await this.sb.from('jobs').update(patch).eq('id', jobId);
    if (res.error && isColumnMissingError(res.error)) {
      if (status === 'closed') {
        await this.sb.from('jobs').update({ status: 'closed', updated_at: checkedAt }).eq('id', jobId);
      }
    }
  }

  async upsertIngestedJobs(
    jobs: JobRecord[],
    sourceIdsChecked: string[]
  ): Promise<{ inserted: number; updated: number; expired: number }> {
    const now = new Date().toISOString();
    let inserted = 0;
    let updated = 0;
    const seenIds = new Set(jobs.map((j) => j.id));

    if (jobs.length > 0) {
      const existingRes = await this.sb
        .from('jobs')
        .select('id')
        .in('id', jobs.map((j) => j.id));
      const existingIds = new Set((existingRes.data ?? []).map((r) => String(r.id)));
      inserted = jobs.filter((j) => !existingIds.has(j.id)).length;
      updated = jobs.length - inserted;

      const v1Rows = jobs.map((j) => ({
        id: j.id,
        source_id: j.source_id ?? null,
        source_name: j.source_name,
        source_type: j.source_type,
        owner_user_id: null,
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
        last_verified_at: now,
        missed_cycles: 0,
        status: 'active',
        skills_json: j.skills.map((s) => ({
          ...s,
          canonical_name: canonicalizeSkill(s.canonical_name || s.name),
        })),
        updated_at: now,
      }));
      const v2Rows = v1Rows.map((row, idx) => ({
        ...row,
        canonical_fingerprint: jobs[idx].canonical_fingerprint ?? null,
        first_seen_at: jobs[idx].first_seen_at ?? jobs[idx].posted_at ?? now,
        liveness_status: jobs[idx].liveness_status ?? 'unverified',
        requirements_json: jobs[idx].requirements ?? [],
        legitimacy_signals_json: jobs[idx].legitimacy_signals ?? [],
      }));

      const upRes = await this.sb.from('jobs').upsert(v2Rows, { onConflict: 'id' });
      if (upRes.error && isColumnMissingError(upRes.error)) {
        assertDb(await this.sb.from('jobs').upsert(v1Rows, { onConflict: 'id' }), 'upsertIngestedJobs');
      } else {
        assertDb(upRes, 'upsertIngestedJobs');
      }
    }

    // Two-consecutive-miss expiry for checked sources
    let expired = 0;
    if (sourceIdsChecked.length > 0) {
      const activeFromSources = await this.sb
        .from('jobs')
        .select('id, missed_cycles')
        .eq('status', 'active')
        .in('source_id', sourceIdsChecked);
      for (const row of activeFromSources.data ?? []) {
        const id = String(row.id);
        if (!seenIds.has(id)) {
          const nextMissed = Number(row.missed_cycles ?? 0) + 1;
          const nextStatus = nextMissed >= 2 ? 'expired' : 'active';
          if (nextStatus === 'expired') expired++;
          await this.sb
            .from('jobs')
            .update({ missed_cycles: nextMissed, status: nextStatus, updated_at: now })
            .eq('id', id);
        }
      }
    }

    return { inserted, updated, expired };
  }

  async saveMatch(match: MatchRecord): Promise<MatchRecord> {
    const res = await this.sb
      .from('matches')
      .upsert(
        {
          id: match.id,
          user_id: match.user_id,
          job_id: match.job_id,
          score: match.score,
          eligibility: match.eligibility,
          breakdown_json: match.breakdown,
          useful_vote: match.useful_vote,
          stale: match.stale,
          computed_at: match.computed_at,
        },
        { onConflict: 'user_id,job_id' }
      )
      .select('*')
      .single();
    const row = assertDb(res, 'saveMatch') as Record<string, unknown>;
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      job_id: String(row.job_id),
      score: row.score != null ? Number(row.score) : null,
      eligibility: row.eligibility as MatchRecord['eligibility'],
      breakdown: row.breakdown_json as MatchRecord['breakdown'],
      useful_vote: (row.useful_vote as boolean | null) ?? null,
      stale: Boolean(row.stale),
      computed_at: String(row.computed_at),
    };
  }

  async listMatches(userId: string): Promise<MatchRecord[]> {
    const res = await this.sb.from('matches').select('*').eq('user_id', userId);
    return (assertDb(res, 'listMatches') ?? []).map((row) => ({
      id: String(row.id),
      user_id: String(row.user_id),
      job_id: String(row.job_id),
      score: row.score != null ? Number(row.score) : null,
      eligibility: row.eligibility as MatchRecord['eligibility'],
      breakdown: row.breakdown_json as MatchRecord['breakdown'],
      useful_vote: (row.useful_vote as boolean | null) ?? null,
      stale: Boolean(row.stale),
      computed_at: String(row.computed_at),
    }));
  }

  async recordIngestionRun(run: IngestionRunRecord): Promise<void> {
    await this.sb.from('ingestion_runs').insert(run);
  }

  async getLastIngestionAt(): Promise<string | null> {
    const res = await this.sb
      .from('ingestion_runs')
      .select('finished_at')
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    return (res.data as { finished_at?: string | null } | null)?.finished_at ?? null;
  }

  async listApplications(userId: string, status?: string | null): Promise<ApplicationRecord[]> {
    let q = this.sb
      .from('applications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (status) q = q.eq('status', status);
    return (assertDb(await q, 'listApplications') ?? []) as ApplicationRecord[];
  }

  async getApplication(userId: string, appId: string): Promise<ApplicationRecord | null> {
    const res = await this.sb
      .from('applications')
      .select('*')
      .eq('user_id', userId)
      .eq('id', appId)
      .maybeSingle();
    if (res.error) throw toRepositoryError('getApplication', res.error);
    return (res.data as ApplicationRecord | null) ?? null;
  }

  async createOrGetApplication(userId: string, jobId: string): Promise<ApplicationRecord> {
    const existing = await this.sb
      .from('applications')
      .select('*')
      .eq('user_id', userId)
      .eq('job_id', jobId)
      .maybeSingle();
    if (existing.data) return existing.data as ApplicationRecord;

    const now = new Date().toISOString();
    const record: ApplicationRecord = {
      id: crypto.randomUUID(),
      user_id: userId,
      job_id: jobId,
      status: 'saved',
      notes: '',
      approved_at: null,
      applied_at: null,
      created_at: now,
      updated_at: now,
    };
    const res = await this.sb.from('applications').insert(record).select('*').single();
    const created = assertDb(res, 'createOrGetApplication') as ApplicationRecord;
    await this.appendApplicationEvent(userId, {
      id: crypto.randomUUID(),
      application_id: created.id,
      from_status: null,
      to_status: 'saved',
      note: 'Saved to tracker',
      created_at: now,
    });
    return created;
  }

  async deleteSavedApplication(userId: string, appId: string): Promise<boolean> {
    const res = await this.sb.from('applications').delete().eq('user_id', userId).eq('id', appId);
    assertDb(res, 'deleteSavedApplication');
    return true;
  }

  async listDrafts(userId: string, appId: string): Promise<ApplicationDraft[]> {
    const res = await this.sb
      .from('drafts')
      .select('*')
      .eq('user_id', userId)
      .eq('application_id', appId)
      .order('version', { ascending: false });
    return (assertDb(res, 'listDrafts') ?? []) as ApplicationDraft[];
  }

  async createDraft(userId: string, draft: ApplicationDraft): Promise<ApplicationDraft> {
    const res = await this.sb
      .from('drafts')
      .insert({
        id: draft.id,
        user_id: userId,
        application_id: draft.application_id,
        version: draft.version,
        provenance: draft.provenance ?? 'ai_generated',
        bullets: draft.bullets,
        cover_letter: draft.cover_letter,
        answers: draft.answers,
        questions: draft.questions,
        fact_check: draft.fact_check,
        approved_at: draft.approved_at,
        created_at: draft.created_at,
      })
      .select('*')
      .single();
    return assertDb(res, 'createDraft') as ApplicationDraft;
  }

  async updateApplication(
    userId: string,
    appId: string,
    patch: Partial<ApplicationRecord>
  ): Promise<ApplicationRecord> {
    const v1Update: Record<string, unknown> = {
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
      ...(patch.approved_at !== undefined ? { approved_at: patch.approved_at } : {}),
      ...(patch.applied_at !== undefined ? { applied_at: patch.applied_at } : {}),
      updated_at: new Date().toISOString(),
    };
    const v2Update: Record<string, unknown> = {
      ...v1Update,
      ...(patch.outcome_reason !== undefined ? { outcome_reason: patch.outcome_reason } : {}),
      ...(patch.outcome_stage !== undefined ? { outcome_stage: patch.outcome_stage } : {}),
      ...(patch.outcome_note !== undefined ? { outcome_note: patch.outcome_note } : {}),
      ...(patch.offer_ctc_lpa !== undefined ? { offer_ctc_lpa: patch.offer_ctc_lpa } : {}),
    };
    const res = await this.sb
      .from('applications')
      .update(v2Update)
      .eq('user_id', userId)
      .eq('id', appId)
      .select('*')
      .single();
    if (res.error && isColumnMissingError(res.error)) {
      const fallback = await this.sb
        .from('applications')
        .update(v1Update)
        .eq('user_id', userId)
        .eq('id', appId)
        .select('*')
        .single();
      return assertDb(fallback, 'updateApplication') as ApplicationRecord;
    }
    return assertDb(res, 'updateApplication') as ApplicationRecord;
  }

  async approveDraftAndApplication(
    userId: string,
    appId: string,
    draftId: string,
    approvedAt: string
  ): Promise<void> {
    await Promise.all([
      this.sb.from('drafts').update({ approved_at: approvedAt }).eq('user_id', userId).eq('id', draftId),
      this.sb
        .from('applications')
        .update({ status: 'approved', approved_at: approvedAt, updated_at: approvedAt })
        .eq('user_id', userId)
        .eq('id', appId),
    ]);
  }

  async listApplicationEvents(userId: string, appId?: string): Promise<ApplicationEvent[]> {
    let q = this.sb
      .from('application_events')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });
    if (appId) q = q.eq('application_id', appId);
    return (assertDb(await q, 'listApplicationEvents') ?? []) as ApplicationEvent[];
  }

  async appendApplicationEvent(userId: string, event: ApplicationEvent): Promise<void> {
    assertDb(await this.sb.from('application_events').insert({ ...event, user_id: userId }), 'appendApplicationEvent');
  }

  async listContacts(userId: string): Promise<RecruiterContact[]> {
    const res = await this.sb
      .from('recruiter_contacts')
      .select('*')
      .neq('verification_status', 'invalid')
      .or(`owner_user_id.is.null,owner_user_id.eq.${userId}`);
    return (assertDb(res, 'listContacts') ?? []) as RecruiterContact[];
  }

  async getContact(userId: string, contactId: string): Promise<RecruiterContact | null> {
    const res = await this.sb.from('recruiter_contacts').select('*').eq('id', contactId).maybeSingle();
    if (res.error) throw toRepositoryError('getContact', res.error);
    if (!res.data) return null;
    const contact = res.data as RecruiterContact;
    if (contact.owner_user_id && contact.owner_user_id !== userId) return null;
    return contact;
  }

  async createContact(contact: RecruiterContact): Promise<RecruiterContact> {
    const res = await this.sb.from('recruiter_contacts').insert(contact).select('*').single();
    return assertDb(res, 'createContact') as RecruiterContact;
  }

  async upsertExtractedContacts(contacts: RecruiterContact[]): Promise<{ inserted: number; total: number }> {
    if (contacts.length === 0) return { inserted: 0, total: 0 };

    const existingRes = await this.sb
      .from('recruiter_contacts')
      .select('id, owner_user_id, company, email, verification_status');
    const existingRows = (existingRes.data ?? []) as Pick<
      RecruiterContact,
      'id' | 'owner_user_id' | 'company' | 'email' | 'verification_status'
    >[];
    const existingMap = new Map<string, { id: string; verification_status: string }>();
    for (const row of existingRows) {
      const k = `${row.owner_user_id ?? 'public'}::${row.company.toLowerCase()}::${row.email.toLowerCase()}`;
      existingMap.set(k, { id: row.id, verification_status: row.verification_status });
    }

    let inserted = 0;
    const toInsert: RecruiterContact[] = [];
    const seenBatch = new Set<string>();

    for (const c of contacts) {
      const k = `${c.owner_user_id ?? 'public'}::${c.company.toLowerCase()}::${c.email.toLowerCase()}`;
      if (seenBatch.has(k)) continue;
      seenBatch.add(k);

      const cur = existingMap.get(k);
      if (cur) {
        if (cur.verification_status !== 'invalid') {
          await this.sb
            .from('recruiter_contacts')
            .update({
              last_checked_at: c.last_checked_at,
              source_url: c.source_url ?? undefined,
              updated_at: new Date().toISOString(),
            })
            .eq('id', cur.id);
        }
      } else {
        toInsert.push({ ...c, email: c.email.toLowerCase() });
      }
    }

    for (const item of toInsert) {
      const ins = await this.sb.from('recruiter_contacts').insert(item);
      if (!ins.error) {
        inserted++;
      } else if (ins.error.code !== '23505') {
        throw toRepositoryError('upsertExtractedContacts', ins.error);
      }
    }

    return { inserted, total: seenBatch.size };
  }

  async updateContactStatus(
    contactId: string,
    verificationStatus: RecruiterContact['verification_status']
  ): Promise<void> {
    await this.sb
      .from('recruiter_contacts')
      .update({ verification_status: verificationStatus, updated_at: new Date().toISOString() })
      .eq('id', contactId);
  }

  async listOutreach(userId: string): Promise<OutreachMessage[]> {
    const res = await this.sb
      .from('outreach_messages')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    return (assertDb(res, 'listOutreach') ?? []) as OutreachMessage[];
  }

  async getOutreach(userId: string, outreachId: string): Promise<OutreachMessage | null> {
    const res = await this.sb
      .from('outreach_messages')
      .select('*')
      .eq('user_id', userId)
      .eq('id', outreachId)
      .maybeSingle();
    if (res.error) throw toRepositoryError('getOutreach', res.error);
    return (res.data as OutreachMessage | null) ?? null;
  }

  async createOutreach(message: OutreachMessage): Promise<OutreachMessage> {
    const res = await this.sb.from('outreach_messages').insert(message).select('*').single();
    if (res.error && isColumnMissingError(res.error)) {
      const { channel: _c, fact_check: _fc, ...v1Message } = message;
      const fallback = await this.sb.from('outreach_messages').insert(v1Message).select('*').single();
      return assertDb(fallback, 'createOutreach') as OutreachMessage;
    }
    return assertDb(res, 'createOutreach') as OutreachMessage;
  }

  async updateOutreach(
    userId: string,
    outreachId: string,
    patch: Partial<OutreachMessage>
  ): Promise<OutreachMessage> {
    const res = await this.sb
      .from('outreach_messages')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('id', outreachId)
      .select('*')
      .single();
    if (res.error && isColumnMissingError(res.error)) {
      const { channel: _c, fact_check: _fc, ...v1Patch } = patch;
      const fallback = await this.sb
        .from('outreach_messages')
        .update({ ...v1Patch, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('id', outreachId)
        .select('*')
        .single();
      return assertDb(fallback, 'updateOutreach') as OutreachMessage;
    }
    return assertDb(res, 'updateOutreach') as OutreachMessage;
  }

  async appendOutreachEvent(event: OutreachEvent): Promise<void> {
    await this.sb.from('outreach_events').insert(event);
  }

  async listOutreachEvents(userId: string, outreachId: string): Promise<OutreachEvent[]> {
    const res = await this.sb
      .from('outreach_events')
      .select('*')
      .eq('user_id', userId)
      .eq('outreach_id', outreachId)
      .order('created_at', { ascending: true });
    return (assertDb(res, 'listOutreachEvents') ?? []) as OutreachEvent[];
  }

  // CareerPilot V2 Tables (graceful empty/null on passive reads before 002 migration)
  private mapJobEvalRow(r: Record<string, unknown>): JobEvaluationRecord {
    return {
      id: String(r.id),
      user_id: String(r.user_id),
      job_id: String(r.job_id),
      resume_id: (r.resume_id as string | null) ?? null,
      provenance: (r.provenance as JobEvaluationRecord['provenance']) ?? 'ai_generated',
      grade_1_to_5: Number(r.grade_1_to_5 ?? 3),
      verdict: r.verdict as JobEvaluationRecord['verdict'],
      confidence: (r.confidence as JobEvaluationRecord['confidence']) ?? 'medium',
      blocks: r.blocks_json as JobEvaluationRecord['blocks'],
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    };
  }

  async getJobEvaluation(userId: string, jobId: string): Promise<JobEvaluationRecord | null> {
    const res = await this.sb.from('job_evaluations').select('*').eq('user_id', userId).eq('job_id', jobId).maybeSingle();
    if (res.error) {
      if (isSchemaMissingError(res.error)) return null;
      throw toRepositoryError('getJobEvaluation', res.error);
    }
    return res.data ? this.mapJobEvalRow(res.data) : null;
  }

  async saveJobEvaluation(record: JobEvaluationRecord): Promise<JobEvaluationRecord> {
    const res = await this.sb
      .from('job_evaluations')
      .upsert(
        {
          id: record.id,
          user_id: record.user_id,
          job_id: record.job_id,
          resume_id: record.resume_id,
          provenance: record.provenance,
          grade_1_to_5: record.grade_1_to_5,
          verdict: record.verdict,
          confidence: record.confidence,
          blocks_json: record.blocks,
          created_at: record.created_at,
          updated_at: record.updated_at,
        },
        { onConflict: 'user_id,job_id' }
      )
      .select('*')
      .single();
    return this.mapJobEvalRow(assertDb(res, 'saveJobEvaluation job_evaluations'));
  }

  private mapTailoredResumeRow(r: Record<string, unknown>): TailoredResumeVersion {
    return {
      id: String(r.id),
      user_id: String(r.user_id),
      application_id: String(r.application_id),
      job_id: String(r.job_id),
      base_resume_id: (r.base_resume_id as string | null) ?? null,
      version: Number(r.version ?? 1),
      provenance: (r.provenance as TailoredResumeVersion['provenance']) ?? 'ai_generated',
      target_headline: String(r.target_headline ?? ''),
      summary: r.summary_json as TailoredResumeVersion['summary'],
      skills_highlighted: Array.isArray(r.skills_highlighted) ? (r.skills_highlighted as string[]) : [],
      bullets: Array.isArray(r.bullets_json) ? (r.bullets_json as TailoredResumeVersion['bullets']) : [],
      fact_check: r.fact_check as TailoredResumeVersion['fact_check'],
      ats_score: r.ats_score != null ? Number(r.ats_score) : null,
      created_at: String(r.created_at),
    };
  }

  async listTailoredResumes(userId: string, applicationId: string): Promise<TailoredResumeVersion[]> {
    const res = await this.sb
      .from('tailored_resume_versions')
      .select('*')
      .eq('user_id', userId)
      .eq('application_id', applicationId)
      .order('version', { ascending: false });
    if (res.error) {
      if (isSchemaMissingError(res.error)) return [];
      throw toRepositoryError('listTailoredResumes', res.error);
    }
    return (res.data ?? []).map((r) => this.mapTailoredResumeRow(r));
  }

  async getTailoredResume(userId: string, versionId: string): Promise<TailoredResumeVersion | null> {
    const res = await this.sb
      .from('tailored_resume_versions')
      .select('*')
      .eq('user_id', userId)
      .eq('id', versionId)
      .maybeSingle();
    if (res.error) {
      if (isSchemaMissingError(res.error)) return null;
      throw toRepositoryError('getTailoredResume', res.error);
    }
    return res.data ? this.mapTailoredResumeRow(res.data) : null;
  }

  async createTailoredResume(record: TailoredResumeVersion): Promise<TailoredResumeVersion> {
    const res = await this.sb
      .from('tailored_resume_versions')
      .insert({
        id: record.id,
        user_id: record.user_id,
        application_id: record.application_id,
        job_id: record.job_id,
        base_resume_id: record.base_resume_id,
        version: record.version,
        provenance: record.provenance,
        target_headline: record.target_headline,
        summary_json: record.summary,
        skills_highlighted: record.skills_highlighted,
        bullets_json: record.bullets,
        fact_check: record.fact_check,
        ats_score: record.ats_score,
        created_at: record.created_at,
      })
      .select('*')
      .single();
    return this.mapTailoredResumeRow(assertDb(res, 'createTailoredResume tailored_resume_versions'));
  }

  async listFollowUps(userId: string, status?: string): Promise<FollowUpRecord[]> {
    let q = this.sb.from('follow_ups').select('*').eq('user_id', userId).order('due_at', { ascending: true });
    if (status) q = q.eq('status', status);
    const res = await q;
    if (res.error) {
      if (isSchemaMissingError(res.error)) return [];
      throw toRepositoryError('listFollowUps', res.error);
    }
    return (res.data ?? []) as FollowUpRecord[];
  }

  async upsertFollowUps(records: FollowUpRecord[]): Promise<FollowUpRecord[]> {
    if (records.length === 0) return [];
    const res = await this.sb.from('follow_ups').upsert(records, { onConflict: 'id' }).select('*');
    if (res.error) {
      if (isSchemaMissingError(res.error)) {
        throw toRepositoryError('upsertFollowUps follow_ups', res.error);
      }
      throw toRepositoryError('upsertFollowUps', res.error);
    }
    return (res.data ?? []) as FollowUpRecord[];
  }

  async updateFollowUp(userId: string, followUpId: string, patch: Partial<FollowUpRecord>): Promise<FollowUpRecord> {
    const res = await this.sb
      .from('follow_ups')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('id', followUpId)
      .select('*')
      .single();
    return assertDb(res, 'updateFollowUp follow_ups') as FollowUpRecord;
  }

  async dismissFollowUpsForTarget(
    userId: string,
    targetKind: FollowUpRecord['target_kind'],
    targetId: string
  ): Promise<void> {
    const res = await this.sb
      .from('follow_ups')
      .update({ status: 'dismissed', updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('target_kind', targetKind)
      .eq('target_id', targetId)
      .in('status', ['pending', 'snoozed']);
    if (res.error && !isSchemaMissingError(res.error)) {
      throw toRepositoryError('dismissFollowUpsForTarget', res.error);
    }
  }

  private mapPrepRow(r: Record<string, unknown>): InterviewPrepPack {
    return {
      id: String(r.id),
      user_id: String(r.user_id),
      application_id: String(r.application_id),
      job_id: String(r.job_id),
      provenance: (r.provenance as InterviewPrepPack['provenance']) ?? 'ai_generated',
      company_overview: String(r.company_overview ?? ''),
      likely_rounds: Array.isArray(r.likely_rounds_json) ? (r.likely_rounds_json as InterviewPrepPack['likely_rounds']) : [],
      questions: Array.isArray(r.questions_json) ? (r.questions_json as InterviewPrepPack['questions']) : [],
      study_checklist: Array.isArray(r.study_checklist_json)
        ? (r.study_checklist_json as InterviewPrepPack['study_checklist'])
        : [],
      comp_consistency_note: (r.comp_consistency_note as string | null) ?? null,
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    };
  }

  async getInterviewPrepPack(userId: string, applicationId: string): Promise<InterviewPrepPack | null> {
    const res = await this.sb
      .from('interview_prep_packs')
      .select('*')
      .eq('user_id', userId)
      .eq('application_id', applicationId)
      .maybeSingle();
    if (res.error) {
      if (isSchemaMissingError(res.error)) return null;
      throw toRepositoryError('getInterviewPrepPack', res.error);
    }
    return res.data ? this.mapPrepRow(res.data) : null;
  }

  async saveInterviewPrepPack(pack: InterviewPrepPack): Promise<InterviewPrepPack> {
    const res = await this.sb
      .from('interview_prep_packs')
      .upsert(
        {
          id: pack.id,
          user_id: pack.user_id,
          application_id: pack.application_id,
          job_id: pack.job_id,
          provenance: pack.provenance,
          company_overview: pack.company_overview,
          likely_rounds_json: pack.likely_rounds,
          questions_json: pack.questions,
          study_checklist_json: pack.study_checklist,
          comp_consistency_note: pack.comp_consistency_note,
          created_at: pack.created_at,
          updated_at: pack.updated_at,
        },
        { onConflict: 'user_id,application_id' }
      )
      .select('*')
      .single();
    return this.mapPrepRow(assertDb(res, 'saveInterviewPrepPack interview_prep_packs'));
  }

  async listStarStories(userId: string, applicationId?: string): Promise<StarStoryItem[]> {
    let q = this.sb.from('star_stories').select('*').eq('user_id', userId).order('updated_at', { ascending: false });
    if (applicationId) q = q.eq('application_id', applicationId);
    const res = await q;
    if (res.error) {
      if (isSchemaMissingError(res.error)) return [];
      throw toRepositoryError('listStarStories', res.error);
    }
    return (res.data ?? []) as StarStoryItem[];
  }

  async saveStarStory(story: StarStoryItem): Promise<StarStoryItem> {
    const res = await this.sb.from('star_stories').upsert(story, { onConflict: 'id' }).select('*').single();
    return assertDb(res, 'saveStarStory star_stories') as StarStoryItem;
  }

  async deleteStarStory(userId: string, storyId: string): Promise<boolean> {
    const res = await this.sb.from('star_stories').delete().eq('user_id', userId).eq('id', storyId);
    if (res.error && isSchemaMissingError(res.error)) return false;
    assertDb(res, 'deleteStarStory');
    return true;
  }

  private mapRoadmapRow(r: Record<string, unknown>): CareerRoadmap {
    return {
      id: String(r.id),
      user_id: String(r.user_id),
      provenance: (r.provenance as CareerRoadmap['provenance']) ?? 'ai_generated',
      focus_skills: Array.isArray(r.focus_skills) ? (r.focus_skills as string[]) : [],
      learning_modules: Array.isArray(r.learning_modules_json)
        ? (r.learning_modules_json as CareerRoadmap['learning_modules'])
        : [],
      project_recommendations: Array.isArray(r.project_recommendations_json)
        ? (r.project_recommendations_json as CareerRoadmap['project_recommendations'])
        : [],
      milestones_30_60_90: Array.isArray(r.milestones_json)
        ? (r.milestones_json as CareerRoadmap['milestones_30_60_90'])
        : [],
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    };
  }

  async getLatestCareerRoadmap(userId: string): Promise<CareerRoadmap | null> {
    const res = await this.sb
      .from('career_roadmaps')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (res.error) {
      if (isSchemaMissingError(res.error)) return null;
      throw toRepositoryError('getLatestCareerRoadmap', res.error);
    }
    return res.data ? this.mapRoadmapRow(res.data) : null;
  }

  async saveCareerRoadmap(roadmap: CareerRoadmap): Promise<CareerRoadmap> {
    const res = await this.sb
      .from('career_roadmaps')
      .insert({
        id: roadmap.id,
        user_id: roadmap.user_id,
        provenance: roadmap.provenance,
        focus_skills: roadmap.focus_skills,
        learning_modules_json: roadmap.learning_modules,
        project_recommendations_json: roadmap.project_recommendations,
        milestones_json: roadmap.milestones_30_60_90,
        created_at: roadmap.created_at,
        updated_at: roadmap.updated_at,
      })
      .select('*')
      .single();
    return this.mapRoadmapRow(assertDb(res, 'saveCareerRoadmap career_roadmaps'));
  }

  async listReportsForUser(userId: string): Promise<QualityReport[]> {
    const res = await this.sb
      .from('quality_reports')
      .select('*')
      .eq('reporter_user_id', userId)
      .order('created_at', { ascending: false });
    return (assertDb(res, 'listReportsForUser') ?? []) as QualityReport[];
  }

  async listAllReports(statusFilter?: string): Promise<QualityReport[]> {
    let q = this.sb.from('quality_reports').select('*').order('created_at', { ascending: false });
    if (statusFilter) q = q.eq('status', statusFilter);
    const rows = (assertDb(await q, 'listAllReports') ?? []) as QualityReport[];
    const counts = new Map<string, number>();
    for (const r of rows) {
      const k = r.duplicate_group_key || `${r.target_type}:${r.target_id}:${r.category}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return rows.map((r) => ({
      ...r,
      duplicate_count: counts.get(r.duplicate_group_key || `${r.target_type}:${r.target_id}:${r.category}`) ?? 1,
    }));
  }

  async getReport(reportId: string): Promise<QualityReport | null> {
    const res = await this.sb.from('quality_reports').select('*').eq('id', reportId).maybeSingle();
    if (res.error) throw toRepositoryError('getReport', res.error);
    return (res.data as QualityReport | null) ?? null;
  }

  async createReport(report: QualityReport): Promise<QualityReport> {
    const groupKey = `${report.target_type}:${report.target_id}:${report.category}`;
    const res = await this.sb
      .from('quality_reports')
      .insert({ ...report, duplicate_group_key: groupKey })
      .select('*')
      .single();
    const created = assertDb(res, 'createReport') as QualityReport;
    await this.sb.from('quality_report_events').insert({
      id: crypto.randomUUID(),
      report_id: created.id,
      actor_user_id: report.reporter_user_id,
      from_status: null,
      to_status: created.status,
      note: 'Report submitted',
      created_at: created.created_at,
    });
    return created;
  }

  async resolveReport(
    reportId: string,
    actorUserId: string,
    nextStatus: ReportStatus,
    note: string | null
  ): Promise<QualityReport> {
    const existing = await this.getReport(reportId);
    if (!existing) throw new RepositoryError(404, 'not_found', 'Report not found.');
    const res = await this.sb
      .from('quality_reports')
      .update({ status: nextStatus, resolution_note: note, updated_at: new Date().toISOString() })
      .eq('id', reportId)
      .select('*')
      .single();
    const updated = assertDb(res, 'resolveReport') as QualityReport;
    await this.sb.from('quality_report_events').insert({
      id: crypto.randomUUID(),
      report_id: reportId,
      actor_user_id: actorUserId,
      from_status: existing.status,
      to_status: nextStatus,
      note,
      created_at: new Date().toISOString(),
    });
    return updated;
  }

  async listReportEvents(reportId: string): Promise<QualityReportEvent[]> {
    const res = await this.sb
      .from('quality_report_events')
      .select('*')
      .eq('report_id', reportId)
      .order('created_at', { ascending: true });
    return (assertDb(res, 'listReportEvents') ?? []) as QualityReportEvent[];
  }

  async recordQualityCheck(check: QualityCheckRecord): Promise<void> {
    await this.sb.from('quality_checks').insert(check);
  }

  async createPublicReport(record: { id: string; url: string; reason: string; created_at: string }): Promise<void> {
    assertDb(await this.sb.from('public_reports').insert(record), 'createPublicReport');
  }

  async checkAndIncrementRateLimit(
    bucketKey: string,
    limit: number,
    windowSeconds: number
  ): Promise<{ allowed: boolean; remaining: number; resetAt: string }> {
    const now = new Date();
    const res = await this.sb.from('rate_limits').select('*').eq('bucket_key', bucketKey).maybeSingle();
    if (res.error) throw toRepositoryError('rate_limits', res.error);
    const existing = res.data as { count: number; reset_at: string } | null;

    if (!existing || new Date(existing.reset_at) <= now) {
      const resetAt = new Date(now.getTime() + windowSeconds * 1000).toISOString();
      await this.sb.from('rate_limits').upsert({ bucket_key: bucketKey, count: 1, reset_at: resetAt }, { onConflict: 'bucket_key' });
      return { allowed: true, remaining: Math.max(0, limit - 1), resetAt };
    }

    if (existing.count >= limit) {
      return { allowed: false, remaining: 0, resetAt: existing.reset_at };
    }

    const nextCount = existing.count + 1;
    await this.sb.from('rate_limits').update({ count: nextCount }).eq('bucket_key', bucketKey);
    return { allowed: true, remaining: Math.max(0, limit - nextCount), resetAt: existing.reset_at };
  }

  async getIdempotencyResponse(userId: string, route: string, key: string): Promise<{ statusCode: number; body: unknown } | null> {
    const res = await this.sb
      .from('idempotency_keys')
      .select('status_code, response_json')
      .eq('user_id', userId)
      .eq('route', route)
      .eq('key', key)
      .maybeSingle();
    if (!res.data) return null;
    return { statusCode: Number(res.data.status_code), body: res.data.response_json };
  }

  async saveIdempotencyResponse(userId: string, route: string, key: string, statusCode: number, body: unknown): Promise<void> {
    await this.sb.from('idempotency_keys').upsert(
      { user_id: userId, route, key, status_code: statusCode, response_json: body as Record<string, unknown> },
      { onConflict: 'user_id,route,key' }
    );
  }

  async recordAiRun(run: AiRunRecord): Promise<void> {
    await this.sb.from('ai_runs').insert(run);
  }

  async getAiRunCountsToday(userId: string): Promise<{ userCount: number; globalCount: number }> {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const iso = startOfDay.toISOString();
    const [uRes, gRes] = await Promise.all([
      this.sb.from('ai_runs').select('id', { count: 'exact', head: true }).eq('user_id', userId).gte('created_at', iso),
      this.sb.from('ai_runs').select('id', { count: 'exact', head: true }).gte('created_at', iso),
    ]);
    return { userCount: uRes.count ?? 0, globalCount: gRes.count ?? 0 };
  }

  async getCheckpoint(threadId: string, checkpointNs: string, checkpointId?: string): Promise<CheckpointRow | null> {
    let q = this.sb
      .from('langgraph_checkpoints')
      .select('*')
      .eq('thread_id', threadId)
      .eq('checkpoint_ns', checkpointNs);
    if (checkpointId) q = q.eq('checkpoint_id', checkpointId);
    const res = await q.order('created_at', { ascending: false }).limit(1).maybeSingle();
    return (res.data as CheckpointRow | null) ?? null;
  }

  async listCheckpoints(threadId: string, checkpointNs: string, limit = 10): Promise<CheckpointRow[]> {
    const res = await this.sb
      .from('langgraph_checkpoints')
      .select('*')
      .eq('thread_id', threadId)
      .eq('checkpoint_ns', checkpointNs)
      .order('created_at', { ascending: false })
      .limit(limit);
    return (res.data ?? []) as CheckpointRow[];
  }

  async putCheckpoint(row: CheckpointRow): Promise<void> {
    await this.sb.from('langgraph_checkpoints').upsert(row, {
      onConflict: 'thread_id,checkpoint_ns,checkpoint_id',
    });
  }

  async deleteCheckpointThread(threadId: string): Promise<void> {
    await this.sb.from('langgraph_checkpoints').delete().eq('thread_id', threadId);
  }

  async exportUserData(userId: string): Promise<Record<string, unknown>> {
    const [profile, consents, preferences, settings, resumes, skills, entries, apps, outreach, reports, followUps, starStories, roadmap] =
      await Promise.all([
        this.getProfile(userId),
        this.getConsents(userId),
        this.getPreferences(userId),
        this.getSettings(userId),
        this.listResumes(userId),
        this.listConfirmedSkills(userId),
        this.listConfirmedEntries(userId),
        this.listApplications(userId),
        this.listOutreach(userId),
        this.listReportsForUser(userId),
        this.listFollowUps(userId),
        this.listStarStories(userId),
        this.getLatestCareerRoadmap(userId),
      ]);
    return {
      exported_at: new Date().toISOString(),
      profile,
      consents,
      preferences,
      settings,
      resumes,
      confirmed_skills: skills,
      confirmed_entries: entries,
      applications: apps,
      outreach,
      reports,
      follow_ups: followUps,
      star_stories: starStories,
      career_roadmap: roadmap,
    };
  }

  async deleteAccountData(
    userId: string,
    cfg: RuntimeConfig
  ): Promise<{ deleted: boolean; storageDeleted: boolean; authDeleted: boolean }> {
    const storageDeleted = await deleteUserStorageFolder(userId, cfg);
    const localResumeDir = path.resolve(process.cwd(), 'data', 'resumes', userId);
    if (fs.existsSync(localResumeDir)) {
      fs.rmSync(localResumeDir, { recursive: true, force: true });
    }

    await Promise.all([
      this.sb.from('career_roadmaps').delete().eq('user_id', userId),
      this.sb.from('star_stories').delete().eq('user_id', userId),
      this.sb.from('interview_prep_packs').delete().eq('user_id', userId),
      this.sb.from('follow_ups').delete().eq('user_id', userId),
      this.sb.from('tailored_resume_versions').delete().eq('user_id', userId),
      this.sb.from('job_evaluations').delete().eq('user_id', userId),
      this.sb.from('idempotency_keys').delete().eq('user_id', userId),
      this.sb.from('langgraph_checkpoints').delete().eq('user_id', userId),
      this.sb.from('outreach_events').delete().eq('user_id', userId),
      this.sb.from('outreach_messages').delete().eq('user_id', userId),
      this.sb.from('recruiter_contacts').delete().eq('owner_user_id', userId),
      this.sb.from('quality_reports').delete().eq('reporter_user_id', userId),
      this.sb.from('drafts').delete().eq('user_id', userId),
      this.sb.from('application_events').delete().eq('user_id', userId),
      this.sb.from('applications').delete().eq('user_id', userId),
      this.sb.from('matches').delete().eq('user_id', userId),
      this.sb.from('jobs').delete().eq('owner_user_id', userId),
      this.sb.from('resume_entries').delete().eq('user_id', userId),
      this.sb.from('resume_skills').delete().eq('user_id', userId),
      this.sb.from('resumes').delete().eq('user_id', userId),
      this.sb.from('user_settings').delete().eq('user_id', userId),
      this.sb.from('preferences').delete().eq('user_id', userId),
      this.sb.from('consents').delete().eq('user_id', userId),
      this.sb.from('profiles').delete().eq('user_id', userId),
    ]);

    const authDeleted = await deleteSupabaseAuthUser(userId, cfg);
    const userIdHash = crypto.createHash('sha256').update(userId).digest('hex');
    await this.sb.from('deletion_audit_log').insert({
      id: crypto.randomUUID(),
      user_id_hash: userIdHash,
      storage_deleted: storageDeleted,
      auth_user_deleted: authDeleted,
      deleted_at: new Date().toISOString(),
    });

    return { deleted: true, storageDeleted, authDeleted };
  }
}

export class IsolatedDevMemoryRepository implements CareerRepository {
  readonly mode = 'memory_dev' as const;

  private profiles = new Map<string, UserProfile>();
  private consents = new Map<string, ConsentRecord[]>();
  private preferences = new Map<string, UserPreferences>();
  private settings = new Map<string, UserSettings>();
  private resumes = new Map<string, ResumeRecord[]>();
  private skills = new Map<string, ResumeSkill[]>();
  private entries = new Map<string, ResumeEntry[]>();
  private jobSources: JobSourceRecord[] = DEFAULT_JOB_SOURCES.map((s) => ({ ...s }));
  private jobs: JobRecord[] = [];
  private matches = new Map<string, MatchRecord[]>();
  private applications = new Map<string, ApplicationRecord[]>();
  private drafts = new Map<string, ApplicationDraft[]>();
  private appEvents = new Map<string, ApplicationEvent[]>();
  private contacts: RecruiterContact[] = [];
  private outreach = new Map<string, OutreachMessage[]>();
  private outreachEvents = new Map<string, OutreachEvent[]>();
  private reports: QualityReport[] = [];
  private reportEvents = new Map<string, QualityReportEvent[]>();
  private qualityChecks: QualityCheckRecord[] = [];
  private ingestionRuns: IngestionRunRecord[] = [];
  private publicReports: { id: string; url: string; reason: string; created_at: string }[] = [];
  private rateLimits = new Map<string, { count: number; resetAtMs: number }>();
  private idempotency = new Map<string, { statusCode: number; body: unknown }>();
  private aiRuns: AiRunRecord[] = [];
  private checkpoints = new Map<string, CheckpointRow>();
  private pdfBuffers = new Map<string, Buffer>();
  private jobEvaluations = new Map<string, JobEvaluationRecord>();
  private tailoredResumes = new Map<string, TailoredResumeVersion[]>();
  private followUps = new Map<string, FollowUpRecord[]>();
  private interviewPreps = new Map<string, InterviewPrepPack>();
  private starStories = new Map<string, StarStoryItem[]>();
  private roadmaps = new Map<string, CareerRoadmap[]>();

  storeDevPdf(storagePath: string, buf: Buffer): void {
    this.pdfBuffers.set(storagePath, buf);
  }
  hasDevPdf(storagePath: string): boolean {
    return this.pdfBuffers.has(storagePath);
  }

  async healthCheck(): Promise<{ ok: boolean; dbReady: boolean; detail?: string }> {
    return {
      ok: true,
      dbReady: false,
      detail: 'Running in non-persistent local dev/test memory mode (configure SUPABASE_URL & SUPABASE_SECRET_KEY for Postgres).',
    };
  }

  async ensureUser(userId: string, email: string): Promise<UserProfile> {
    const existing = this.profiles.get(userId);
    if (existing) return existing;
    const bundle = defaultUserBundle(userId, email);
    this.profiles.set(userId, bundle.profile);
    this.consents.set(userId, []);
    this.preferences.set(userId, bundle.preferences);
    this.settings.set(userId, bundle.settings);
    this.resumes.set(userId, []);
    this.skills.set(userId, []);
    this.entries.set(userId, []);
    this.matches.set(userId, []);
    this.applications.set(userId, []);
    this.drafts.set(userId, []);
    this.appEvents.set(userId, []);
    this.outreach.set(userId, []);
    return bundle.profile;
  }

  async getProfile(userId: string): Promise<UserProfile | null> {
    return this.profiles.get(userId) ?? null;
  }

  async updateProfile(userId: string, patch: Partial<UserProfile>): Promise<UserProfile> {
    const current = this.profiles.get(userId);
    if (!current) throw new RepositoryError(404, 'not_found', 'Profile not found.');
    const next: UserProfile = {
      ...current,
      full_name: patch.full_name ?? current.full_name,
      headline: patch.headline ?? current.headline,
      degree: patch.degree !== undefined ? patch.degree : current.degree,
      branch: patch.branch !== undefined ? patch.branch : current.branch,
      institution: patch.institution !== undefined ? patch.institution : current.institution,
      grad_year: patch.grad_year !== undefined ? patch.grad_year : current.grad_year,
      experience_years: patch.experience_years !== undefined ? Number(patch.experience_years) : current.experience_years,
    };
    this.profiles.set(userId, next);
    return next;
  }

  async setUserRole(userId: string, role: 'user' | 'admin'): Promise<void> {
    const current = this.profiles.get(userId);
    if (current) {
      this.profiles.set(userId, { ...current, role });
    }
  }

  async getConsents(userId: string): Promise<ConsentRecord[]> {
    return this.consents.get(userId) ?? [];
  }

  async grantConsent(userId: string, kind: ConsentRecord['kind'], version: string): Promise<ConsentRecord> {
    const list = this.consents.get(userId) ?? [];
    const active = list.find((c) => c.kind === kind && !c.revoked_at);
    if (active) return active;
    const record: ConsentRecord = {
      id: crypto.randomUUID(),
      user_id: userId,
      kind,
      version,
      granted_at: new Date().toISOString(),
      revoked_at: null,
    };
    list.push(record);
    this.consents.set(userId, list);
    return record;
  }

  async hasRequiredConsents(userId: string): Promise<boolean> {
    const list = this.consents.get(userId) ?? [];
    return (
      list.some((c) => c.kind === 'age_18' && !c.revoked_at) &&
      list.some((c) => c.kind === 'resume_processing' && !c.revoked_at)
    );
  }

  async getPreferences(userId: string): Promise<UserPreferences> {
    return this.preferences.get(userId) ?? defaultUserBundle(userId, '').preferences;
  }

  async updatePreferences(userId: string, patch: Partial<UserPreferences>): Promise<UserPreferences> {
    const current = await this.getPreferences(userId);
    const next: UserPreferences = {
      ...current,
      source_types: patch.source_types ?? current.source_types,
      roles: patch.roles ?? current.roles,
      cities: patch.cities ?? current.cities,
      work_modes: patch.work_modes ?? current.work_modes,
      relocate: patch.relocate ?? current.relocate,
      employment_types: patch.employment_types ?? current.employment_types,
      experience_band: patch.experience_band ?? current.experience_band,
      user_id: userId,
    };
    this.preferences.set(userId, next);
    return next;
  }

  async getSettings(userId: string): Promise<UserSettings> {
    return this.settings.get(userId) ?? defaultUserBundle(userId, '').settings;
  }

  async updateSettings(userId: string, patch: Partial<UserSettings>): Promise<UserSettings> {
    const current = await this.getSettings(userId);
    const next: UserSettings = {
      ...current,
      discovery_enabled: patch.discovery_enabled ?? current.discovery_enabled,
      auto_prepare_enabled: patch.auto_prepare_enabled ?? current.auto_prepare_enabled,
      match_threshold: patch.match_threshold ?? current.match_threshold,
      daily_draft_limit: patch.daily_draft_limit ?? current.daily_draft_limit,
      recruiter_visible: patch.recruiter_visible ?? current.recruiter_visible,
      email_digest: patch.email_digest ?? current.email_digest,
      appearance: patch.appearance ?? current.appearance,
      include_roles: patch.include_roles ?? current.include_roles,
      exclude_roles: patch.exclude_roles ?? current.exclude_roles,
      preferred_resume_id: patch.preferred_resume_id !== undefined ? patch.preferred_resume_id : current.preferred_resume_id,
      user_id: userId,
    };
    this.settings.set(userId, next);
    return next;
  }

  async updateOnboardingStep(userId: string, step: OnboardingStep): Promise<{ onboarding_step: OnboardingStep; onboarded: boolean }> {
    const current = this.profiles.get(userId);
    if (!current) throw new RepositoryError(404, 'not_found', 'Profile not found.');
    const onboardedAt = step === 'done' ? current.onboarded_at || new Date().toISOString() : current.onboarded_at;
    this.profiles.set(userId, { ...current, onboarding_step: step, onboarded_at: onboardedAt });
    return { onboarding_step: step, onboarded: Boolean(onboardedAt) };
  }

  async listResumes(userId: string): Promise<ResumeRecord[]> {
    return this.resumes.get(userId) ?? [];
  }

  async getResume(userId: string, resumeId: string): Promise<ResumeRecord | null> {
    return (this.resumes.get(userId) ?? []).find((r) => r.id === resumeId) ?? null;
  }

  async createResume(record: ResumeRecord): Promise<ResumeRecord> {
    const list = this.resumes.get(record.user_id) ?? [];
    this.resumes.set(record.user_id, [record, ...list]);
    return record;
  }

  async updateResume(userId: string, resumeId: string, patch: Partial<ResumeRecord>): Promise<ResumeRecord | null> {
    const list = this.resumes.get(userId) ?? [];
    const idx = list.findIndex((r) => r.id === resumeId);
    if (idx < 0) return null;
    const updated = { ...list[idx], ...patch };
    list[idx] = updated;
    this.resumes.set(userId, list);
    return updated;
  }

  async deleteResume(userId: string, resumeId: string): Promise<boolean> {
    const list = this.resumes.get(userId) ?? [];
    const target = list.find((r) => r.id === resumeId);
    if (!target) return false;
    if (target.storage_path) this.pdfBuffers.delete(target.storage_path);
    this.resumes.set(userId, list.filter((r) => r.id !== resumeId));
    this.skills.set(userId, (this.skills.get(userId) ?? []).filter((s) => s.resume_id !== resumeId));
    this.entries.set(userId, (this.entries.get(userId) ?? []).filter((e) => e.resume_id !== resumeId));
    return true;
  }

  async confirmResume(
    userId: string,
    resumeId: string,
    payload: { skills: ResumeSkill[]; entries: ResumeEntry[]; profilePatch: Partial<UserProfile> }
  ): Promise<{ profile: UserProfile; skills: ResumeSkill[]; entries: ResumeEntry[] }> {
    const now = new Date().toISOString();
    const list = (this.resumes.get(userId) ?? []).map((r) =>
      r.id === resumeId ? { ...r, parse_status: 'confirmed' as const, confirmed_at: now, is_current: true } : { ...r, is_current: false }
    );
    this.resumes.set(userId, list);
    this.skills.set(userId, payload.skills);
    this.entries.set(userId, payload.entries);
    const profile = await this.updateProfile(userId, payload.profilePatch);
    await this.updateSettings(userId, { preferred_resume_id: resumeId });
    return { profile, skills: payload.skills, entries: payload.entries };
  }

  async listConfirmedSkills(userId: string): Promise<ResumeSkill[]> {
    return (this.skills.get(userId) ?? []).filter((s) => s.confirmed);
  }

  async listConfirmedEntries(userId: string): Promise<ResumeEntry[]> {
    return (this.entries.get(userId) ?? []).filter((e) => e.confirmed);
  }

  async buildCandidateFacts(userId: string): Promise<CandidateFact[]> {
    return composeCandidateFacts(
      this.profiles.get(userId) ?? null,
      await this.listConfirmedSkills(userId),
      await this.listConfirmedEntries(userId)
    );
  }

  async listJobSources(): Promise<JobSourceRecord[]> {
    return this.jobSources;
  }

  async seedDefaultJobSources(): Promise<void> {
    if (this.jobSources.length === 0) {
      this.jobSources = DEFAULT_JOB_SOURCES.map((s) => ({ ...s }));
    }
  }

  async upsertJobSource(source: JobSourceRecord): Promise<JobSourceRecord> {
    const idx = this.jobSources.findIndex((s) => s.id === source.id);
    if (idx >= 0) {
      this.jobSources[idx] = { ...this.jobSources[idx], ...source };
      return this.jobSources[idx];
    }
    this.jobSources.push(source);
    return source;
  }

  async updateJobSourceHealth(
    sourceId: string,
    ok: boolean,
    error: string | null = null,
    telemetry?: { yieldCount?: number; latencyMs?: number }
  ): Promise<void> {
    const src = this.jobSources.find((s) => s.id === sourceId);
    if (!src) return;
    src.consecutive_failures = ok ? 0 : src.consecutive_failures + 1;
    src.last_yield_count = telemetry?.yieldCount ?? src.last_yield_count ?? 0;
    src.last_latency_ms = telemetry?.latencyMs ?? src.last_latency_ms ?? null;
    src.reliability_score = Math.max(0, 100 - src.consecutive_failures * 10);
    if (ok) {
      src.last_success_at = new Date().toISOString();
      src.last_error = null;
      src.paused_reason = null;
    } else {
      src.last_error = error;
      if (src.consecutive_failures >= 10) {
        src.enabled = false;
        src.paused_reason = `Auto-paused after ${src.consecutive_failures} consecutive failures`;
      }
    }
  }

  async listActiveJobs(userId: string): Promise<JobRecord[]> {
    return this.jobs.filter((j) => j.status === 'active' && (j.owner_user_id === null || j.owner_user_id === userId));
  }

  async countPublicActiveJobs(): Promise<number> {
    return this.jobs.filter((j) => j.status === 'active' && j.owner_user_id === null).length;
  }

  async getJob(userId: string, jobId: string): Promise<JobRecord | null> {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job) return null;
    if (job.owner_user_id && job.owner_user_id !== userId) return null;
    return job;
  }

  async createPastedJob(job: JobRecord): Promise<JobRecord> {
    this.jobs.unshift(job);
    return job;
  }

  async updateJobLiveness(jobId: string, status: JobLivenessStatus, checkedAt: string): Promise<void> {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job) return;
    job.liveness_status = status;
    job.liveness_checked_at = checkedAt;
    if (status === 'closed') {
      job.status = 'closed';
    }
  }

  async upsertIngestedJobs(
    incoming: JobRecord[],
    sourceIdsChecked: string[]
  ): Promise<{ inserted: number; updated: number; expired: number }> {
    const now = new Date().toISOString();
    let inserted = 0;
    let updated = 0;
    const seenIds = new Set<string>();

    for (const job of incoming) {
      seenIds.add(job.id);
      const normalizedSkills = job.skills.map((s) => ({
        ...s,
        canonical_name: canonicalizeSkill(s.canonical_name || s.name),
      }));
      const idx = this.jobs.findIndex((j) => j.id === job.id);
      if (idx >= 0) {
        this.jobs[idx] = { ...this.jobs[idx], ...job, skills: normalizedSkills, missed_cycles: 0, status: 'active', last_verified_at: now };
        updated++;
      } else {
        this.jobs.unshift({ ...job, skills: normalizedSkills, missed_cycles: 0, last_verified_at: now });
        inserted++;
      }
    }

    let expired = 0;
    const checkedSet = new Set(sourceIdsChecked);
    for (const j of this.jobs) {
      if (j.status === 'active' && j.source_id && checkedSet.has(j.source_id) && !seenIds.has(j.id)) {
        const nextMissed = (j.missed_cycles ?? 0) + 1;
        j.missed_cycles = nextMissed;
        if (nextMissed >= 2) {
          j.status = 'expired';
          expired++;
        }
      }
    }

    return { inserted, updated, expired };
  }

  async saveMatch(match: MatchRecord): Promise<MatchRecord> {
    const list = (this.matches.get(match.user_id) ?? []).filter((m) => m.job_id !== match.job_id);
    list.unshift(match);
    this.matches.set(match.user_id, list);
    return match;
  }

  async listMatches(userId: string): Promise<MatchRecord[]> {
    return this.matches.get(userId) ?? [];
  }

  async recordIngestionRun(run: IngestionRunRecord): Promise<void> {
    this.ingestionRuns.unshift(run);
  }

  async getLastIngestionAt(): Promise<string | null> {
    return this.ingestionRuns[0]?.finished_at ?? null;
  }

  async listApplications(userId: string, status?: string | null): Promise<ApplicationRecord[]> {
    const list = this.applications.get(userId) ?? [];
    return status ? list.filter((a) => a.status === status) : list;
  }

  async getApplication(userId: string, appId: string): Promise<ApplicationRecord | null> {
    return (this.applications.get(userId) ?? []).find((a) => a.id === appId) ?? null;
  }

  async createOrGetApplication(userId: string, jobId: string): Promise<ApplicationRecord> {
    const list = this.applications.get(userId) ?? [];
    const existing = list.find((a) => a.job_id === jobId);
    if (existing) return existing;
    const now = new Date().toISOString();
    const record: ApplicationRecord = {
      id: crypto.randomUUID(),
      user_id: userId,
      job_id: jobId,
      status: 'saved',
      notes: '',
      approved_at: null,
      applied_at: null,
      created_at: now,
      updated_at: now,
    };
    list.unshift(record);
    this.applications.set(userId, list);
    await this.appendApplicationEvent(userId, {
      id: crypto.randomUUID(),
      application_id: record.id,
      from_status: null,
      to_status: 'saved',
      note: 'Saved to tracker',
      created_at: now,
    });
    return record;
  }

  async deleteSavedApplication(userId: string, appId: string): Promise<boolean> {
    const list = this.applications.get(userId) ?? [];
    this.applications.set(userId, list.filter((a) => a.id !== appId));
    return true;
  }

  async listDrafts(userId: string, appId: string): Promise<ApplicationDraft[]> {
    return (this.drafts.get(userId) ?? [])
      .filter((d) => d.application_id === appId)
      .sort((a, b) => b.version - a.version);
  }

  async createDraft(userId: string, draft: ApplicationDraft): Promise<ApplicationDraft> {
    const list = this.drafts.get(userId) ?? [];
    list.unshift(draft);
    this.drafts.set(userId, list);
    return draft;
  }

  async updateApplication(userId: string, appId: string, patch: Partial<ApplicationRecord>): Promise<ApplicationRecord> {
    const list = this.applications.get(userId) ?? [];
    const idx = list.findIndex((a) => a.id === appId);
    if (idx < 0) throw new RepositoryError(404, 'not_found', 'Application not found.');
    const updated = { ...list[idx], ...patch, updated_at: new Date().toISOString() };
    list[idx] = updated;
    this.applications.set(userId, list);
    return updated;
  }

  async approveDraftAndApplication(userId: string, appId: string, draftId: string, approvedAt: string): Promise<void> {
    const dList = this.drafts.get(userId) ?? [];
    const d = dList.find((x) => x.id === draftId);
    if (d) d.approved_at = approvedAt;
    await this.updateApplication(userId, appId, { status: 'approved', approved_at: approvedAt });
  }

  async listApplicationEvents(userId: string, appId?: string): Promise<ApplicationEvent[]> {
    const list = this.appEvents.get(userId) ?? [];
    return appId ? list.filter((e) => e.application_id === appId) : list;
  }

  async appendApplicationEvent(userId: string, event: ApplicationEvent): Promise<void> {
    const list = this.appEvents.get(userId) ?? [];
    list.push(event);
    this.appEvents.set(userId, list);
  }

  async listContacts(userId: string): Promise<RecruiterContact[]> {
    return this.contacts.filter(
      (c) => (c.owner_user_id === null || c.owner_user_id === userId) && c.verification_status !== 'invalid'
    );
  }

  async getContact(userId: string, contactId: string): Promise<RecruiterContact | null> {
    const c = this.contacts.find((x) => x.id === contactId);
    if (!c) return null;
    if (c.owner_user_id && c.owner_user_id !== userId) return null;
    return c;
  }

  async createContact(contact: RecruiterContact): Promise<RecruiterContact> {
    const dup = this.contacts.some(
      (c) =>
        (c.owner_user_id ?? 'public') === (contact.owner_user_id ?? 'public') &&
        c.company.toLowerCase() === contact.company.toLowerCase() &&
        c.email.toLowerCase() === contact.email.toLowerCase()
    );
    if (dup) {
      throw new RepositoryError(409, 'duplicate_record', 'Contact already exists for this company and email.');
    }
    this.contacts.unshift(contact);
    return contact;
  }

  async upsertExtractedContacts(contacts: RecruiterContact[]): Promise<{ inserted: number; total: number }> {
    let inserted = 0;
    const seenBatch = new Set<string>();
    for (const c of contacts) {
      const cleanEmail = c.email.toLowerCase();
      const key = `${c.owner_user_id ?? 'public'}::${c.company.toLowerCase()}::${cleanEmail}`;
      if (seenBatch.has(key)) continue;
      seenBatch.add(key);

      const existing = this.contacts.find(
        (cur) =>
          (cur.owner_user_id ?? 'public') === (c.owner_user_id ?? 'public') &&
          cur.company.toLowerCase() === c.company.toLowerCase() &&
          cur.email.toLowerCase() === cleanEmail
      );
      if (existing) {
        if (existing.verification_status !== 'invalid') {
          existing.last_checked_at = c.last_checked_at;
          if (c.source_url) existing.source_url = c.source_url;
        }
      } else {
        this.contacts.unshift({ ...c, email: cleanEmail });
        inserted++;
      }
    }
    return { inserted, total: seenBatch.size };
  }

  async updateContactStatus(
    contactId: string,
    verificationStatus: RecruiterContact['verification_status']
  ): Promise<void> {
    const c = this.contacts.find((x) => x.id === contactId);
    if (c) c.verification_status = verificationStatus;
  }

  async listOutreach(userId: string): Promise<OutreachMessage[]> {
    return this.outreach.get(userId) ?? [];
  }

  async getOutreach(userId: string, outreachId: string): Promise<OutreachMessage | null> {
    return (this.outreach.get(userId) ?? []).find((m) => m.id === outreachId) ?? null;
  }

  async createOutreach(message: OutreachMessage): Promise<OutreachMessage> {
    const list = this.outreach.get(message.user_id) ?? [];
    list.unshift(message);
    this.outreach.set(message.user_id, list);
    return message;
  }

  async updateOutreach(userId: string, outreachId: string, patch: Partial<OutreachMessage>): Promise<OutreachMessage> {
    const list = this.outreach.get(userId) ?? [];
    const idx = list.findIndex((m) => m.id === outreachId);
    if (idx < 0) throw new RepositoryError(404, 'not_found', 'Outreach draft not found.');
    const updated = { ...list[idx], ...patch, updated_at: new Date().toISOString() };
    list[idx] = updated;
    this.outreach.set(userId, list);
    return updated;
  }

  async appendOutreachEvent(event: OutreachEvent): Promise<void> {
    const list = this.outreachEvents.get(event.outreach_id) ?? [];
    list.push(event);
    this.outreachEvents.set(event.outreach_id, list);
  }

  async listOutreachEvents(_userId: string, outreachId: string): Promise<OutreachEvent[]> {
    return this.outreachEvents.get(outreachId) ?? [];
  }

  async getJobEvaluation(userId: string, jobId: string): Promise<JobEvaluationRecord | null> {
    return this.jobEvaluations.get(`${userId}::${jobId}`) ?? null;
  }

  async saveJobEvaluation(record: JobEvaluationRecord): Promise<JobEvaluationRecord> {
    this.jobEvaluations.set(`${record.user_id}::${record.job_id}`, record);
    return record;
  }

  async listTailoredResumes(userId: string, applicationId: string): Promise<TailoredResumeVersion[]> {
    return (this.tailoredResumes.get(userId) ?? [])
      .filter((r) => r.application_id === applicationId)
      .sort((a, b) => b.version - a.version);
  }

  async getTailoredResume(userId: string, versionId: string): Promise<TailoredResumeVersion | null> {
    return (this.tailoredResumes.get(userId) ?? []).find((r) => r.id === versionId) ?? null;
  }

  async createTailoredResume(record: TailoredResumeVersion): Promise<TailoredResumeVersion> {
    const list = this.tailoredResumes.get(record.user_id) ?? [];
    list.unshift(record);
    this.tailoredResumes.set(record.user_id, list);
    return record;
  }

  async listFollowUps(userId: string, status?: string): Promise<FollowUpRecord[]> {
    const list = (this.followUps.get(userId) ?? []).slice().sort((a, b) => a.due_at.localeCompare(b.due_at));
    return status ? list.filter((f) => f.status === status) : list;
  }

  async upsertFollowUps(records: FollowUpRecord[]): Promise<FollowUpRecord[]> {
    if (records.length === 0) return [];
    for (const rec of records) {
      const list = this.followUps.get(rec.user_id) ?? [];
      const idx = list.findIndex((x) => x.id === rec.id);
      if (idx >= 0) list[idx] = rec;
      else list.push(rec);
      this.followUps.set(rec.user_id, list);
    }
    return records;
  }

  async updateFollowUp(userId: string, followUpId: string, patch: Partial<FollowUpRecord>): Promise<FollowUpRecord> {
    const list = this.followUps.get(userId) ?? [];
    const idx = list.findIndex((f) => f.id === followUpId);
    if (idx < 0) throw new RepositoryError(404, 'not_found', 'Follow-up reminder not found.');
    const updated = { ...list[idx], ...patch, updated_at: new Date().toISOString() };
    list[idx] = updated;
    this.followUps.set(userId, list);
    return updated;
  }

  async dismissFollowUpsForTarget(
    userId: string,
    targetKind: FollowUpRecord['target_kind'],
    targetId: string
  ): Promise<void> {
    const list = this.followUps.get(userId) ?? [];
    const now = new Date().toISOString();
    for (const item of list) {
      if (item.target_kind === targetKind && item.target_id === targetId && (item.status === 'pending' || item.status === 'snoozed')) {
        item.status = 'dismissed';
        item.updated_at = now;
      }
    }
    this.followUps.set(userId, list);
  }

  async getInterviewPrepPack(userId: string, applicationId: string): Promise<InterviewPrepPack | null> {
    return this.interviewPreps.get(`${userId}::${applicationId}`) ?? null;
  }

  async saveInterviewPrepPack(pack: InterviewPrepPack): Promise<InterviewPrepPack> {
    this.interviewPreps.set(`${pack.user_id}::${pack.application_id}`, pack);
    return pack;
  }

  async listStarStories(userId: string, applicationId?: string): Promise<StarStoryItem[]> {
    const list = this.starStories.get(userId) ?? [];
    return applicationId ? list.filter((s) => s.application_id === applicationId || s.application_id === null) : list;
  }

  async saveStarStory(story: StarStoryItem): Promise<StarStoryItem> {
    const list = this.starStories.get(story.user_id) ?? [];
    const idx = list.findIndex((s) => s.id === story.id);
    if (idx >= 0) list[idx] = story;
    else list.unshift(story);
    this.starStories.set(story.user_id, list);
    return story;
  }

  async deleteStarStory(userId: string, storyId: string): Promise<boolean> {
    const list = this.starStories.get(userId) ?? [];
    const next = list.filter((s) => s.id !== storyId);
    this.starStories.set(userId, next);
    return next.length < list.length;
  }

  async getLatestCareerRoadmap(userId: string): Promise<CareerRoadmap | null> {
    return (this.roadmaps.get(userId) ?? [])[0] ?? null;
  }

  async saveCareerRoadmap(roadmap: CareerRoadmap): Promise<CareerRoadmap> {
    const list = this.roadmaps.get(roadmap.user_id) ?? [];
    list.unshift(roadmap);
    this.roadmaps.set(roadmap.user_id, list);
    return roadmap;
  }

  async listReportsForUser(userId: string): Promise<QualityReport[]> {
    return this.reports.filter((r) => r.reporter_user_id === userId);
  }

  async listAllReports(statusFilter?: string): Promise<QualityReport[]> {
    const filtered = statusFilter ? this.reports.filter((r) => r.status === statusFilter) : this.reports;
    const counts = new Map<string, number>();
    for (const r of this.reports) {
      const k = r.duplicate_group_key || `${r.target_type}:${r.target_id}:${r.category}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return filtered.map((r) => ({
      ...r,
      duplicate_count: counts.get(r.duplicate_group_key || `${r.target_type}:${r.target_id}:${r.category}`) ?? 1,
    }));
  }

  async getReport(reportId: string): Promise<QualityReport | null> {
    return this.reports.find((r) => r.id === reportId) ?? null;
  }

  async createReport(report: QualityReport): Promise<QualityReport> {
    const groupKey = `${report.target_type}:${report.target_id}:${report.category}`;
    const stored: QualityReport = { ...report, duplicate_group_key: groupKey };
    this.reports.unshift(stored);
    const evList = this.reportEvents.get(stored.id) ?? [];
    evList.push({
      id: crypto.randomUUID(),
      report_id: stored.id,
      actor_user_id: report.reporter_user_id,
      from_status: null,
      to_status: stored.status,
      note: 'Report submitted',
      created_at: stored.created_at,
    });
    this.reportEvents.set(stored.id, evList);
    return stored;
  }

  async resolveReport(
    reportId: string,
    actorUserId: string,
    nextStatus: ReportStatus,
    note: string | null
  ): Promise<QualityReport> {
    const target = this.reports.find((r) => r.id === reportId);
    if (!target) throw new RepositoryError(404, 'not_found', 'Report not found.');
    const prevStatus = target.status;
    target.status = nextStatus;
    target.resolution_note = note;
    const evList = this.reportEvents.get(reportId) ?? [];
    evList.push({
      id: crypto.randomUUID(),
      report_id: reportId,
      actor_user_id: actorUserId,
      from_status: prevStatus,
      to_status: nextStatus,
      note,
      created_at: new Date().toISOString(),
    });
    this.reportEvents.set(reportId, evList);
    return target;
  }

  async listReportEvents(reportId: string): Promise<QualityReportEvent[]> {
    return this.reportEvents.get(reportId) ?? [];
  }

  async recordQualityCheck(check: QualityCheckRecord): Promise<void> {
    this.qualityChecks.unshift(check);
  }

  async createPublicReport(record: { id: string; url: string; reason: string; created_at: string }): Promise<void> {
    this.publicReports.push(record);
  }

  async checkAndIncrementRateLimit(
    bucketKey: string,
    limit: number,
    windowSeconds: number
  ): Promise<{ allowed: boolean; remaining: number; resetAt: string }> {
    const now = Date.now();
    const cur = this.rateLimits.get(bucketKey);
    if (!cur || cur.resetAtMs <= now) {
      const resetAtMs = now + windowSeconds * 1000;
      this.rateLimits.set(bucketKey, { count: 1, resetAtMs });
      return { allowed: true, remaining: Math.max(0, limit - 1), resetAt: new Date(resetAtMs).toISOString() };
    }
    if (cur.count >= limit) {
      return { allowed: false, remaining: 0, resetAt: new Date(cur.resetAtMs).toISOString() };
    }
    cur.count += 1;
    return { allowed: true, remaining: Math.max(0, limit - cur.count), resetAt: new Date(cur.resetAtMs).toISOString() };
  }

  async getIdempotencyResponse(userId: string, route: string, key: string): Promise<{ statusCode: number; body: unknown } | null> {
    return this.idempotency.get(`${userId}::${route}::${key}`) ?? null;
  }

  async saveIdempotencyResponse(userId: string, route: string, key: string, statusCode: number, body: unknown): Promise<void> {
    this.idempotency.set(`${userId}::${route}::${key}`, { statusCode, body });
  }

  async recordAiRun(run: AiRunRecord): Promise<void> {
    this.aiRuns.unshift(run);
  }

  async getAiRunCountsToday(userId: string): Promise<{ userCount: number; globalCount: number }> {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const todayRuns = this.aiRuns.filter((r) => r.created_at.startsWith(todayPrefix));
    return {
      userCount: todayRuns.filter((r) => r.user_id === userId).length,
      globalCount: todayRuns.length,
    };
  }

  async getCheckpoint(threadId: string, checkpointNs: string, checkpointId?: string): Promise<CheckpointRow | null> {
    if (checkpointId) {
      return this.checkpoints.get(`${threadId}::${checkpointNs}::${checkpointId}`) ?? null;
    }
    const matches = Array.from(this.checkpoints.values())
      .filter((c) => c.thread_id === threadId && c.checkpoint_ns === checkpointNs)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return matches[0] ?? null;
  }

  async listCheckpoints(threadId: string, checkpointNs: string, limit = 10): Promise<CheckpointRow[]> {
    return Array.from(this.checkpoints.values())
      .filter((c) => c.thread_id === threadId && c.checkpoint_ns === checkpointNs)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }

  async putCheckpoint(row: CheckpointRow): Promise<void> {
    this.checkpoints.set(`${row.thread_id}::${row.checkpoint_ns}::${row.checkpoint_id}`, row);
  }

  async deleteCheckpointThread(threadId: string): Promise<void> {
    for (const [k, v] of this.checkpoints.entries()) {
      if (v.thread_id === threadId) this.checkpoints.delete(k);
    }
  }

  async exportUserData(userId: string): Promise<Record<string, unknown>> {
    return {
      exported_at: new Date().toISOString(),
      profile: this.profiles.get(userId) ?? null,
      consents: this.consents.get(userId) ?? [],
      preferences: this.preferences.get(userId) ?? null,
      settings: this.settings.get(userId) ?? null,
      resumes: this.resumes.get(userId) ?? [],
      confirmed_skills: await this.listConfirmedSkills(userId),
      confirmed_entries: await this.listConfirmedEntries(userId),
      applications: this.applications.get(userId) ?? [],
      outreach: this.outreach.get(userId) ?? [],
      reports: await this.listReportsForUser(userId),
      follow_ups: await this.listFollowUps(userId),
      star_stories: await this.listStarStories(userId),
      career_roadmap: await this.getLatestCareerRoadmap(userId),
    };
  }

  async deleteAccountData(userId: string): Promise<{ deleted: boolean; storageDeleted: boolean; authDeleted: boolean }> {
    for (const k of Array.from(this.pdfBuffers.keys())) {
      if (k.startsWith(`${userId}/`)) this.pdfBuffers.delete(k);
    }
    this.profiles.delete(userId);
    this.consents.delete(userId);
    this.preferences.delete(userId);
    this.settings.delete(userId);
    this.resumes.delete(userId);
    this.skills.delete(userId);
    this.entries.delete(userId);
    this.matches.delete(userId);
    this.applications.delete(userId);
    this.drafts.delete(userId);
    this.appEvents.delete(userId);
    this.outreach.delete(userId);
    this.tailoredResumes.delete(userId);
    this.followUps.delete(userId);
    this.starStories.delete(userId);
    this.roadmaps.delete(userId);
    for (const k of Array.from(this.jobEvaluations.keys())) {
      if (k.startsWith(`${userId}::`)) this.jobEvaluations.delete(k);
    }
    for (const k of Array.from(this.interviewPreps.keys())) {
      if (k.startsWith(`${userId}::`)) this.interviewPreps.delete(k);
    }
    this.jobs = this.jobs.filter((j) => j.owner_user_id !== userId);
    this.contacts = this.contacts.filter((c) => c.owner_user_id !== userId);
    this.reports = this.reports.filter((r) => r.reporter_user_id !== userId);
    for (const [k, v] of this.checkpoints.entries()) {
      if (v.user_id === userId) this.checkpoints.delete(k);
    }
    return { deleted: true, storageDeleted: true, authDeleted: true };
  }
}

export class UnavailableRepository implements CareerRepository {
  readonly mode = 'unavailable' as const;
  private fail(): never {
    throw new RepositoryError(
      503,
      'database_unavailable',
      'Supabase PostgreSQL is required in production and is not configured.'
    );
  }
  async healthCheck() {
    return { ok: false, dbReady: false, detail: 'Supabase PostgreSQL credentials missing in production.' };
  }
  async ensureUser(): Promise<UserProfile> { return this.fail(); }
  async getProfile(): Promise<UserProfile | null> { return this.fail(); }
  async updateProfile(): Promise<UserProfile> { return this.fail(); }
  async setUserRole(): Promise<void> { return this.fail(); }
  async getConsents(): Promise<ConsentRecord[]> { return this.fail(); }
  async grantConsent(): Promise<ConsentRecord> { return this.fail(); }
  async hasRequiredConsents(): Promise<boolean> { return this.fail(); }
  async getPreferences(): Promise<UserPreferences> { return this.fail(); }
  async updatePreferences(): Promise<UserPreferences> { return this.fail(); }
  async getSettings(): Promise<UserSettings> { return this.fail(); }
  async updateSettings(): Promise<UserSettings> { return this.fail(); }
  async updateOnboardingStep() { return this.fail(); }
  async listResumes(): Promise<ResumeRecord[]> { return this.fail(); }
  async getResume(): Promise<ResumeRecord | null> { return this.fail(); }
  async createResume(): Promise<ResumeRecord> { return this.fail(); }
  async updateResume(): Promise<ResumeRecord | null> { return this.fail(); }
  async deleteResume(): Promise<boolean> { return this.fail(); }
  async confirmResume() { return this.fail(); }
  async listConfirmedSkills(): Promise<ResumeSkill[]> { return this.fail(); }
  async listConfirmedEntries(): Promise<ResumeEntry[]> { return this.fail(); }
  async buildCandidateFacts(): Promise<CandidateFact[]> { return this.fail(); }
  async listJobSources(): Promise<JobSourceRecord[]> { return this.fail(); }
  async seedDefaultJobSources(): Promise<void> { return this.fail(); }
  async upsertJobSource(): Promise<JobSourceRecord> { return this.fail(); }
  async updateJobSourceHealth(): Promise<void> { return this.fail(); }
  async listActiveJobs(): Promise<JobRecord[]> { return this.fail(); }
  async countPublicActiveJobs(): Promise<number> { return this.fail(); }
  async getJob(): Promise<JobRecord | null> { return this.fail(); }
  async createPastedJob(): Promise<JobRecord> { return this.fail(); }
  async updateJobLiveness(): Promise<void> { return this.fail(); }
  async upsertIngestedJobs() { return this.fail(); }
  async saveMatch(): Promise<MatchRecord> { return this.fail(); }
  async listMatches(): Promise<MatchRecord[]> { return this.fail(); }
  async recordIngestionRun(): Promise<void> { return this.fail(); }
  async getLastIngestionAt(): Promise<string | null> { return this.fail(); }
  async listApplications(): Promise<ApplicationRecord[]> { return this.fail(); }
  async getApplication(): Promise<ApplicationRecord | null> { return this.fail(); }
  async createOrGetApplication(): Promise<ApplicationRecord> { return this.fail(); }
  async deleteSavedApplication(): Promise<boolean> { return this.fail(); }
  async listDrafts(): Promise<ApplicationDraft[]> { return this.fail(); }
  async createDraft(): Promise<ApplicationDraft> { return this.fail(); }
  async updateApplication(): Promise<ApplicationRecord> { return this.fail(); }
  async approveDraftAndApplication(): Promise<void> { return this.fail(); }
  async listApplicationEvents(): Promise<ApplicationEvent[]> { return this.fail(); }
  async appendApplicationEvent(): Promise<void> { return this.fail(); }
  async listContacts(): Promise<RecruiterContact[]> { return this.fail(); }
  async getContact(): Promise<RecruiterContact | null> { return this.fail(); }
  async createContact(): Promise<RecruiterContact> { return this.fail(); }
  async upsertExtractedContacts(): Promise<{ inserted: number; total: number }> { return this.fail(); }
  async updateContactStatus(): Promise<void> { return this.fail(); }
  async listOutreach(): Promise<OutreachMessage[]> { return this.fail(); }
  async getOutreach(): Promise<OutreachMessage | null> { return this.fail(); }
  async createOutreach(): Promise<OutreachMessage> { return this.fail(); }
  async updateOutreach(): Promise<OutreachMessage> { return this.fail(); }
  async appendOutreachEvent(): Promise<void> { return this.fail(); }
  async listOutreachEvents(): Promise<OutreachEvent[]> { return this.fail(); }
  async getJobEvaluation(): Promise<JobEvaluationRecord | null> { return this.fail(); }
  async saveJobEvaluation(): Promise<JobEvaluationRecord> { return this.fail(); }
  async listTailoredResumes(): Promise<TailoredResumeVersion[]> { return this.fail(); }
  async getTailoredResume(): Promise<TailoredResumeVersion | null> { return this.fail(); }
  async createTailoredResume(): Promise<TailoredResumeVersion> { return this.fail(); }
  async listFollowUps(): Promise<FollowUpRecord[]> { return this.fail(); }
  async upsertFollowUps(): Promise<FollowUpRecord[]> { return this.fail(); }
  async updateFollowUp(): Promise<FollowUpRecord> { return this.fail(); }
  async dismissFollowUpsForTarget(): Promise<void> { return this.fail(); }
  async getInterviewPrepPack(): Promise<InterviewPrepPack | null> { return this.fail(); }
  async saveInterviewPrepPack(): Promise<InterviewPrepPack> { return this.fail(); }
  async listStarStories(): Promise<StarStoryItem[]> { return this.fail(); }
  async saveStarStory(): Promise<StarStoryItem> { return this.fail(); }
  async deleteStarStory(): Promise<boolean> { return this.fail(); }
  async getLatestCareerRoadmap(): Promise<CareerRoadmap | null> { return this.fail(); }
  async saveCareerRoadmap(): Promise<CareerRoadmap> { return this.fail(); }
  async listReportsForUser(): Promise<QualityReport[]> { return this.fail(); }
  async listAllReports(): Promise<QualityReport[]> { return this.fail(); }
  async getReport(): Promise<QualityReport | null> { return this.fail(); }
  async createReport(): Promise<QualityReport> { return this.fail(); }
  async resolveReport(): Promise<QualityReport> { return this.fail(); }
  async listReportEvents(): Promise<QualityReportEvent[]> { return this.fail(); }
  async recordQualityCheck(): Promise<void> { return this.fail(); }
  async createPublicReport(): Promise<void> { return this.fail(); }
  async checkAndIncrementRateLimit() { return this.fail(); }
  async getIdempotencyResponse() { return this.fail(); }
  async saveIdempotencyResponse(): Promise<void> { return this.fail(); }
  async recordAiRun(): Promise<void> { return this.fail(); }
  async getAiRunCountsToday() { return this.fail(); }
  async getCheckpoint(): Promise<CheckpointRow | null> { return this.fail(); }
  async listCheckpoints(): Promise<CheckpointRow[]> { return this.fail(); }
  async putCheckpoint(): Promise<void> { return this.fail(); }
  async deleteCheckpointThread(): Promise<void> { return this.fail(); }
  async exportUserData(): Promise<Record<string, unknown>> { return this.fail(); }
  async deleteAccountData() { return this.fail(); }
}

export function composeCandidateFacts(
  profile: UserProfile | null,
  skills: ResumeSkill[],
  entries: ResumeEntry[]
): CandidateFact[] {
  const facts: CandidateFact[] = [];
  if (profile) {
    facts.push({
      id: 'fact-profile',
      type: 'profile',
      text: `${profile.full_name || 'Candidate'} · ${profile.degree ?? 'Degree not set'} ${profile.branch ?? ''} (${profile.institution ?? 'Institution not set'}, ${profile.grad_year ?? 'Year not set'}), ${profile.experience_years} yrs experience.`,
    });
  }
  for (const sk of skills) {
    facts.push({
      id: `fact-skill-${sk.id}`,
      type: 'skill',
      text: `${sk.name} (${sk.category}) — Resume quote: "${sk.evidence}"`,
    });
  }
  for (const ent of entries) {
    facts.push({
      id: `fact-entry-${ent.id}`,
      type: ent.kind,
      text: `${ent.title}${ent.organisation ? ` at ${ent.organisation}` : ''}: ${ent.description} (Tech: ${ent.technologies.join(', ') || 'none'})`,
    });
  }
  return facts;
}

export function createRepository(cfg: RuntimeConfig = getRuntimeConfig()): CareerRepository {
  const admin = getSupabaseAdmin(cfg);
  if (admin) {
    return new SupabasePostgresRepository(admin, cfg);
  }
  if (cfg.isProd) {
    return new UnavailableRepository();
  }
  return new IsolatedDevMemoryRepository();
}
