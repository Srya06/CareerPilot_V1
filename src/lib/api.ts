import type {
  ApplicationDraft,
  ApplicationRecord,
  AtsAuditResult,
  CareerGrowthAnalytics,
  CareerRoadmap,
  ConsentRecord,
  FollowUpRecord,
  FollowUpStatus,
  FollowUpTargetKind,
  InterviewPrepPack,
  JobCardView,
  JobEvaluationRecord,
  JobLivenessStatus,
  JobRecord,
  JobSourceRecord,
  MatchRecord,
  MatchResult,
  OnboardingStep,
  OutcomeReason,
  OutcomeStage,
  OutreachChannel,
  OutreachMessage,
  ParsedResumePayload,
  QualityReport,
  RecruiterContact,
  ReportStatus,
  ReportTargetType,
  ResumeEntry,
  ResumeRecord,
  ResumeSkill,
  StarStoryItem,
  TailoredResumeVersion,
  UserPreferences,
  UserProfile,
  UserSettings,
} from '../types.ts';
import type { ApplicationIntelligenceReport } from './applicationIntelligence.ts';
import type { CareerDigitalTwin, SkillGraphSnapshot } from './careerTwin.ts';
import type {
  InterviewAnswerEvaluation,
  InterviewDifficulty,
  InterviewLabSession,
} from './interviewLab.ts';
import type { JobTrustScore, SharedIntelligenceNetworkSummary } from './jobTrust.ts';

// Hold Bearer token strictly in JS memory (per security policy)
let memoryAccessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  memoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, detail: string) {
    super(detail);
    this.status = status;
    this.code = code;
  }
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (memoryAccessToken) {
    headers.set('Authorization', `Bearer ${memoryAccessToken}`);
  }
  if (!(init.body instanceof FormData) && init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`/api${path}`, { ...init, headers });
  if (res.status === 204) {
    return undefined as T;
  }
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = { detail: text };
  }
  if (!res.ok) {
    throw new ApiError(
      res.status,
      String(json.code ?? 'error'),
      String(json.detail ?? `Request failed (${res.status})`)
    );
  }
  return json as unknown as T;
}

export interface HealthResponse {
  status: string;
  version: string;
  storage_mode?: 'supabase' | 'memory' | 'unavailable';
  gemini_configured: boolean;
  supabase_configured: boolean;
  supabase_schema_ready: boolean;
  jobs_count: number;
  last_ingestion_at: string | null;
  detail?: string;
}

export interface FeatureFlagsMap {
  CAREERPILOT_V2_ENABLED: boolean;
  CAREER_TWIN_ENABLED: boolean;
  CAREER_AUTOPILOT_ENABLED: boolean;
  SKILL_GRAPH_ENABLED: boolean;
  INTERVIEW_LAB_ENABLED: boolean;
  JOB_TRUST_INDEX_ENABLED: boolean;
  SHARED_INTELLIGENCE_ENABLED: boolean;
}

export interface AuthConfigResponse {
  supabase_configured: boolean;
  supabase_url: string | null;
  supabase_publishable_key: string | null;
  demo_auth_enabled: boolean;
  google_oauth_enabled?: boolean | null;
  feature_flags?: FeatureFlagsMap;
}

export interface ProviderRegistryItem {
  id: string;
  display_name: string;
  category: 'ats_api' | 'public_feed';
  status: 'live_active' | 'planned_investigation';
  official_api: boolean;
  requires_auth: boolean;
  terms_note: string;
  host: string | null;
  supports_incremental: boolean;
  supports_liveness: boolean;
}

export interface JobTrustDirectoryItem {
  job_id: string;
  company: string;
  title: string;
  city: string | null;
  source_type: string;
  url: string | null;
  posted_at: string | null;
  liveness_status: string;
  trust: JobTrustScore;
}

export interface AutopilotRuleDTO {
  rule_key: string;
  title: string;
  description: string;
  enabled: boolean;
  cadence: 'daily' | 'weekly' | 'on_event';
  threshold: number | null;
  requires_approval_for_external: true;
  external_scope_note?: string;
  last_run_at: string | null;
  last_status: 'idle' | 'succeeded' | 'skipped_locked' | 'dead_letter';
}

export interface AutopilotExecutionLogDTO {
  id: string;
  user_id: string;
  rule_key: string;
  run_key: string;
  status: 'succeeded' | 'skipped_duplicate' | 'skipped_paused' | 'failed' | 'dead_letter';
  attempts: number;
  summary: string;
  notifications_created: number;
  created_at: string;
}

export interface CareerNotificationDTO {
  id: string;
  user_id: string;
  rule_key: string;
  severity: 'info' | 'action_needed' | 'warning';
  title: string;
  body: string;
  action_href?: string;
  read: boolean;
  dismissed: boolean;
  created_at: string;
}

export interface MeResponse {
  user_id: string;
  email: string;
  onboarded: boolean;
  onboarding_step: OnboardingStep;
  role: 'user' | 'admin';
  consents: ConsentRecord[];
}

export interface ProfileBundle {
  profile: UserProfile;
  preferences: UserPreferences;
  settings: UserSettings;
  skills: ResumeSkill[];
  entries: ResumeEntry[];
  resumes: ResumeRecord[];
}

export const api = {
  health: async (refresh = false): Promise<HealthResponse> => {
    const res = await fetch(`/api/health${refresh ? '?refresh=1' : ''}`);
    const text = await res.text();
    try {
      return (text ? JSON.parse(text) : {}) as HealthResponse;
    } catch {
      throw new ApiError(res.status, 'error', text || `Health check failed (${res.status})`);
    }
  },

  setupSchemaSql: () =>
    apiFetch<{ path: string; sql: string; v2_path?: string | null; v2_sql?: string | null }>(
      '/setup/schema-sql'
    ),

  authConfig: () => apiFetch<AuthConfigResponse>('/auth/config'),

  demoAuth: async (mode: 'seeded' | 'fresh', email?: string) => {
    const res = await apiFetch<{ token: string; user_id: string; email: string; onboarded: boolean }>(
      '/auth/demo',
      {
        method: 'POST',
        body: JSON.stringify({ mode, email }),
      }
    );
    setAccessToken(res.token);
    return res;
  },

  me: () => apiFetch<MeResponse>('/me'),

  grantConsent: (kind: 'age_18' | 'resume_processing' | 'terms', version = '2026-12') =>
    apiFetch<ConsentRecord>('/consents', {
      method: 'POST',
      body: JSON.stringify({ kind, version }),
    }),

  getProfile: () => apiFetch<ProfileBundle>('/profile'),

  updateProfile: (patch: Partial<UserProfile>) =>
    apiFetch<UserProfile>('/profile', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  updatePreferences: (patch: Partial<UserPreferences>) =>
    apiFetch<UserPreferences>('/preferences', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  updateOnboardingStep: (step: OnboardingStep) =>
    apiFetch<{ onboarding_step: OnboardingStep; onboarded: boolean }>('/onboarding', {
      method: 'PUT',
      body: JSON.stringify({ step }),
    }),

  updateSettings: (patch: Partial<UserSettings>) =>
    apiFetch<UserSettings>('/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  uploadResume: (payload: { file?: File; rawText?: string }) => {
    if (payload.file) {
      const form = new FormData();
      form.append('file', payload.file);
      return apiFetch<ResumeRecord>('/resumes', { method: 'POST', body: form });
    }
    return apiFetch<ResumeRecord>('/resumes', {
      method: 'POST',
      body: JSON.stringify({ raw_text: payload.rawText ?? '' }),
    });
  },

  retryResume: (resumeId: string) =>
    apiFetch<ResumeRecord>(`/resumes/${encodeURIComponent(resumeId)}/retry`, {
      method: 'POST',
    }),

  getResumeSignedUrl: (resumeId: string) =>
    apiFetch<{ signed_url: string; expires_in_seconds: number }>(
      `/resumes/${encodeURIComponent(resumeId)}/signed-url`
    ),

  deleteResume: (resumeId: string) =>
    apiFetch<void>(`/resumes/${encodeURIComponent(resumeId)}`, { method: 'DELETE' }),

  confirmResume: (
    resumeId: string,
    payload: Partial<ParsedResumePayload> & {
      full_name?: string;
      degree?: string | null;
      branch?: string | null;
      institution?: string | null;
      grad_year?: number | null;
      experience_years?: number;
    }
  ) =>
    apiFetch<{ profile: UserProfile; skills: ResumeSkill[]; entries: ResumeEntry[] }>(
      `/resumes/${encodeURIComponent(resumeId)}/confirm`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  manualConfirmProfile: (
    payload: Partial<ParsedResumePayload> & {
      full_name?: string;
      degree?: string | null;
      branch?: string | null;
      institution?: string | null;
      grad_year?: number | null;
      experience_years?: number;
    }
  ) =>
    apiFetch<{ profile: UserProfile; skills: ResumeSkill[]; entries: ResumeEntry[] }>(
      '/resumes/manual-confirm',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getResumeAtsAudit: (resumeId: string, jobId?: string) =>
    apiFetch<AtsAuditResult>(
      `/resumes/${encodeURIComponent(resumeId)}/ats-audit${jobId ? `?job_id=${encodeURIComponent(jobId)}` : ''}`
    ),

  listJobs: (params: {
    q?: string;
    city?: string;
    work_mode?: string;
    employment_type?: string;
    source?: string;
    min_score?: string;
    dedup?: boolean | string;
    max_age_days?: number | string;
    sort?: string;
    page?: number | string;
    page_size?: number | string;
  }) => {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v) !== '' && v !== false) {
        sp.set(k, v === true ? '1' : String(v));
      }
    });
    const qs = sp.toString();
    return apiFetch<{
      items: JobCardView[];
      total: number;
      page: number;
      page_size: number;
      has_more: boolean;
    }>(`/jobs${qs ? `?${qs}` : ''}`);
  },

  ingestLiveJobs: () =>
    apiFetch<{
      fetched: number;
      inserted: number;
      updated: number;
      expired: number;
      contacts_discovered?: number;
      sources_checked: { id: string; name: string; status: string; count: number; error?: string }[];
      ran_at: string;
      fetched_count: number;
      inserted_count: number;
      updated_count: number;
      expired_count: number;
      sources_json: { id: string; name: string; status: string; count: number; error?: string }[];
    }>('/jobs/ingest', { method: 'POST' }),

  getJob: (id: string) => apiFetch<JobCardView>(`/jobs/${encodeURIComponent(id)}`),

  verifyJobLiveness: (id: string) =>
    apiFetch<{ status: JobLivenessStatus; http_status: number | null; detail: string; checked_at: string; job: JobRecord }>(
      `/jobs/${encodeURIComponent(id)}/verify-liveness`,
      { method: 'POST' }
    ),

  getJobEvaluation: (id: string) =>
    apiFetch<{ evaluation: JobEvaluationRecord | null }>(`/jobs/${encodeURIComponent(id)}/evaluation`),

  evaluateJobDeep: (id: string) =>
    apiFetch<{ evaluation: JobEvaluationRecord; persisted?: boolean }>(`/jobs/${encodeURIComponent(id)}/evaluation`, {
      method: 'POST',
    }),

  computeAndSaveMatch: (jobId: string) =>
    apiFetch<{ match: MatchRecord }>(`/jobs/${encodeURIComponent(jobId)}/match`, {
      method: 'POST',
    }),

  extractPastedJob: (payload: { title: string; company: string; description: string }) =>
    apiFetch<{
      extracted: {
        skills: { name: string; required: boolean }[];
        grad_years: number[];
        degrees: string[];
        branches: string[];
        min_exp: number | null;
        max_exp: number | null;
        work_mode: JobRecord['work_mode'];
        employment_type: JobRecord['employment_type'];
      };
      method: string;
      warning?: string;
    }>('/jobs/paste/extract', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  savePastedJob: (payload: {
    title: string;
    company: string;
    description: string;
    url?: string;
    city?: string;
    work_mode: JobRecord['work_mode'];
    employment_type: JobRecord['employment_type'];
    skills: { name: string; required: boolean }[];
    grad_years?: number[];
    degrees?: string[];
    branches?: string[];
    min_exp?: number | null;
  }) =>
    apiFetch<{ job: JobRecord; match: MatchResult }>('/jobs/paste', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listApplications: (status?: string) =>
    apiFetch<{ items: ApplicationRecord[]; total: number }>(
      `/applications${status ? `?status=${encodeURIComponent(status)}` : ''}`
    ),

  saveApplication: (job_id: string) =>
    apiFetch<ApplicationRecord>('/applications', {
      method: 'POST',
      body: JSON.stringify({ job_id }),
    }),

  getApplication: (id: string) =>
    apiFetch<ApplicationRecord & { facts: { id: string; type: string; text: string }[] }>(
      `/applications/${encodeURIComponent(id)}`
    ),

  deleteSavedApplication: (id: string) =>
    apiFetch<void>(`/applications/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  prepareKit: (job_id: string, questions: string[] = []) =>
    apiFetch<ApplicationRecord>('/applications/prepare', {
      method: 'POST',
      headers: { 'Idempotency-Key': makeIdempotencyKey() },
      body: JSON.stringify({ job_id, questions }),
    }),

  updateDraft: (
    appId: string,
    payload: {
      version: number;
      bullets: ApplicationDraft['bullets'];
      cover_letter: ApplicationDraft['cover_letter'];
      answers: ApplicationDraft['answers'];
    }
  ) =>
    apiFetch<{ draft: ApplicationDraft; application: ApplicationRecord }>(
      `/applications/${encodeURIComponent(appId)}/draft`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  approveKit: (appId: string, version: number) =>
    apiFetch<ApplicationRecord>(`/applications/${encodeURIComponent(appId)}/approve`, {
      method: 'POST',
      headers: { 'Idempotency-Key': makeIdempotencyKey() },
      body: JSON.stringify({ version }),
    }),

  updateApplicationStatus: (
    appId: string,
    status: string,
    opts?: {
      note?: string;
      confirmed_by_user?: boolean;
      outcome_reason?: OutcomeReason;
      outcome_stage?: OutcomeStage;
      outcome_note?: string;
      offer_ctc_lpa?: number;
    }
  ) =>
    apiFetch<ApplicationRecord>(`/applications/${encodeURIComponent(appId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...opts }),
    }),

  listTailoredCvs: (appId: string) =>
    apiFetch<{ items: TailoredResumeVersion[] }>(`/applications/${encodeURIComponent(appId)}/tailored-cv`),

  generateTailoredCv: (appId: string, resumeId?: string) =>
    apiFetch<TailoredResumeVersion>(`/applications/${encodeURIComponent(appId)}/tailored-cv`, {
      method: 'POST',
      body: JSON.stringify(resumeId ? { resume_id: resumeId } : {}),
    }),

  downloadTailoredCvPdf: async (appId: string, versionId: string, filename: string): Promise<void> => {
    const headers = new Headers();
    if (memoryAccessToken) {
      headers.set('Authorization', `Bearer ${memoryAccessToken}`);
    }
    const res = await fetch(
      `/api/applications/${encodeURIComponent(appId)}/tailored-cv/${encodeURIComponent(versionId)}/pdf`,
      { headers }
    );
    if (!res.ok) {
      const txt = await res.text();
      let detail = `Failed to download PDF (${res.status})`;
      let code = 'error';
      try {
        const parsed = JSON.parse(txt) as { detail?: string; code?: string };
        if (parsed.detail) detail = parsed.detail;
        if (parsed.code) code = parsed.code;
      } catch {
        // leave default
      }
      throw new ApiError(res.status, code, detail);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  getInterviewPrep: (appId: string) =>
    apiFetch<{ pack: InterviewPrepPack | null }>(`/applications/${encodeURIComponent(appId)}/interview-prep`),

  generateInterviewPrep: (appId: string) =>
    apiFetch<{ pack: InterviewPrepPack; persisted?: boolean }>(`/applications/${encodeURIComponent(appId)}/interview-prep`, {
      method: 'POST',
    }),

  listFollowUps: (status?: FollowUpStatus) =>
    apiFetch<{ items: FollowUpRecord[] }>(`/follow-ups${status ? `?status=${encodeURIComponent(status)}` : ''}`),

  createFollowUp: (payload: {
    target_kind: FollowUpTargetKind;
    target_id: string;
    company: string;
    role_title?: string;
    due_days?: number;
    suggested_note: string;
  }) =>
    apiFetch<FollowUpRecord>('/follow-ups', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateFollowUp: (
    id: string,
    patch: { status?: FollowUpStatus; snooze_days?: number; suggested_note?: string }
  ) =>
    apiFetch<FollowUpRecord>(`/follow-ups/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  listStarStories: (applicationId?: string) =>
    apiFetch<{ items: StarStoryItem[] }>(
      `/star-stories${applicationId ? `?application_id=${encodeURIComponent(applicationId)}` : ''}`
    ),

  saveStarStory: (payload: {
    id?: string;
    application_id?: string;
    title: string;
    competency: string;
    situation: string;
    task: string;
    action: string;
    result: string;
    reflection?: string;
    fact_ids: string[];
  }) =>
    apiFetch<{
      story: StarStoryItem;
      fact_check: { passed: boolean; verdicts: unknown[]; flagged_sentences: string[] };
    }>('/star-stories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteStarStory: (id: string) =>
    apiFetch<void>(`/star-stories/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getCareerGrowthAnalytics: () => apiFetch<CareerGrowthAnalytics>('/analytics/career-growth'),

  getCareerRoadmap: () => apiFetch<{ roadmap: CareerRoadmap | null }>('/analytics/roadmap'),

  generateCareerRoadmap: () =>
    apiFetch<{ roadmap: CareerRoadmap; persisted?: boolean }>('/analytics/roadmap', { method: 'POST' }),

  listContacts: () => apiFetch<{ items: RecruiterContact[] }>('/contacts'),

  discoverLiveContacts: () =>
    apiFetch<{
      discovered_count: number;
      contacts_added: number;
      checked_jobs: number;
      scanned_urls: number;
      items: RecruiterContact[];
    }>('/contacts/discover-live', { method: 'POST' }),

  createContact: (payload: {
    company: string;
    email: string;
    name?: string;
    role_title?: string;
    source_url?: string;
    city?: string;
  }) =>
    apiFetch<RecruiterContact>('/contacts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listOutreach: () => apiFetch<{ items: OutreachMessage[] }>('/outreach'),

  prepareOutreach: (contact_id: string, job_id?: string, channel: OutreachChannel = 'email') =>
    apiFetch<OutreachMessage>('/outreach/prepare', {
      method: 'POST',
      headers: { 'Idempotency-Key': makeIdempotencyKey() },
      body: JSON.stringify({ contact_id, job_id, channel }),
    }),

  updateOutreach: (
    id: string,
    payload: { version: number; recipient: string; subject: string; body: string; channel?: OutreachChannel }
  ) =>
    apiFetch<OutreachMessage>(`/outreach/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  markOutreachOpened: (id: string) =>
    apiFetch<OutreachMessage>(`/outreach/${encodeURIComponent(id)}/mark-opened`, {
      method: 'POST',
    }),

  markOutreachSent: (id: string) =>
    apiFetch<OutreachMessage>(`/outreach/${encodeURIComponent(id)}/mark-sent`, {
      method: 'POST',
      headers: { 'Idempotency-Key': makeIdempotencyKey() },
      body: JSON.stringify({ confirmed_by_user: true }),
    }),

  markOutreachSentViaGmail: (id: string, gmail_message_id: string, recipient?: string) =>
    apiFetch<OutreachMessage>(`/outreach/${encodeURIComponent(id)}/mark-sent-gmail`, {
      method: 'POST',
      headers: { 'Idempotency-Key': makeIdempotencyKey() },
      body: JSON.stringify({
        confirmed_by_user: true,
        gmail_message_id,
        ...(recipient ? { recipient } : {}),
      }),
    }),

  discardOutreach: (id: string) =>
    apiFetch<OutreachMessage>(`/outreach/${encodeURIComponent(id)}/discard`, {
      method: 'POST',
    }),

  listReports: () => apiFetch<{ items: QualityReport[] }>('/reports'),

  submitReport: (payload: {
    target_type: ReportTargetType;
    target_id: string;
    category: string;
    description?: string;
    evidence_url?: string;
  }) =>
    apiFetch<QualityReport>('/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminListReports: (status?: string) =>
    apiFetch<{ items: QualityReport[] }>(
      `/admin/reports${status ? `?status=${encodeURIComponent(status)}` : ''}`
    ),

  adminResolveReport: (
    id: string,
    payload: {
      status: ReportStatus;
      resolution_note?: string;
      hide_target_job?: boolean;
      invalidate_target_contact?: boolean;
    }
  ) =>
    apiFetch<QualityReport>(`/admin/reports/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminListSources: () => apiFetch<{ items: JobSourceRecord[] }>('/admin/sources'),

  adminAddOrProbeSource: (payload: {
    source_type: 'greenhouse' | 'lever' | 'ashby';
    board_token: string;
    company_name: string;
    terms_approved: boolean;
    probe_only?: boolean;
  }) =>
    apiFetch<{
      source?: JobSourceRecord;
      probe: { ok: boolean; raw_count: number; india_jobs_count: number; sample_titles: string[]; error?: string };
    }>('/admin/sources', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminPatchSource: (id: string, patch: { enabled?: boolean; reset_circuit_breaker?: boolean }) =>
    apiFetch<{ source: JobSourceRecord }>(`/admin/sources/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  submitPublicReport: (url: string, reason: string) =>
    apiFetch<{ id: string; status: string }>('/public-reports', {
      method: 'POST',
      body: JSON.stringify({ url, reason }),
    }),

  exportAccount: () => apiFetch<Record<string, unknown>>('/account/export'),

  deleteAccount: () =>
    apiFetch<{ deleted: boolean }>('/account', {
      method: 'DELETE',
      body: JSON.stringify({ confirm: 'DELETE' }),
    }),

  // --- CareerPilot OS V2 Additive Endpoints ---
  getV2Flags: () => apiFetch<{ feature_flags: FeatureFlagsMap }>('/v2/flags'),

  getProviderRegistry: () =>
    apiFetch<{
      providers: ProviderRegistryItem[];
      configured_boards_count: number;
      active_boards_count: number;
    }>('/v2/providers'),

  getCareerTwin: () => apiFetch<{ twin: CareerDigitalTwin }>('/v2/twin'),

  getSkillGraph: () => apiFetch<{ graph: SkillGraphSnapshot }>('/v2/skill-graph'),

  getJobTrustIndex: () =>
    apiFetch<{ items: JobTrustDirectoryItem[]; total: number }>('/v2/jobs/trust-index'),

  getJobTrust: (jobId: string) =>
    apiFetch<{ trust: JobTrustScore }>(`/v2/jobs/${encodeURIComponent(jobId)}/trust`),

  getSharedIntelligenceNetwork: () =>
    apiFetch<{ network: SharedIntelligenceNetworkSummary }>('/v2/intelligence/network'),

  getApplicationIntelligence: () =>
    apiFetch<{ report: ApplicationIntelligenceReport }>('/v2/analytics/application-intelligence'),

  getAutopilot: () =>
    apiFetch<{
      rules: AutopilotRuleDTO[];
      logs: AutopilotExecutionLogDTO[];
      notifications: CareerNotificationDTO[];
      unread_count: number;
    }>('/v2/autopilot'),

  patchAutopilotRule: (
    ruleKey: string,
    patch: { enabled?: boolean; cadence?: 'daily' | 'weekly' | 'on_event'; threshold?: number | null }
  ) =>
    apiFetch<{ rule: AutopilotRuleDTO }>(`/v2/autopilot/${encodeURIComponent(ruleKey)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  runAutopilotRule: (ruleKey: string, runKey?: string) =>
    apiFetch<{
      log: AutopilotExecutionLogDTO;
      notifications: CareerNotificationDTO[];
      rule: AutopilotRuleDTO;
    }>(`/v2/autopilot/${encodeURIComponent(ruleKey)}/run`, {
      method: 'POST',
      body: JSON.stringify(runKey ? { run_key: runKey } : {}),
    }),

  getNotifications: () =>
    apiFetch<{ items: CareerNotificationDTO[]; unread_count: number }>('/v2/notifications'),

  patchNotification: (id: string, patch: { read?: boolean; dismissed?: boolean }) =>
    apiFetch<{ notification: CareerNotificationDTO }>(`/v2/notifications/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  listInterviewLabSessions: () =>
    apiFetch<{ items: InterviewLabSession[] }>('/v2/interview-lab/sessions'),

  createInterviewLabSession: (payload: {
    job_id?: string;
    role_title?: string;
    company?: string;
    difficulty?: InterviewDifficulty;
  }) =>
    apiFetch<{ session: InterviewLabSession }>('/v2/interview-lab/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitInterviewLabAnswer: (sessionId: string, question_id: string, answer: string) =>
    apiFetch<{ evaluation: InterviewAnswerEvaluation; session: InterviewLabSession }>(
      `/v2/interview-lab/sessions/${encodeURIComponent(sessionId)}/answer`,
      {
        method: 'POST',
        body: JSON.stringify({ question_id, answer }),
      }
    ),
};
