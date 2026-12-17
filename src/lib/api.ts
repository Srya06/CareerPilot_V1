import type {
  ApplicationDraft,
  ApplicationRecord,
  ChatTurn,
  ConsentRecord,
  JobCardView,
  JobRecord,
  MatchResult,
  OnboardingStep,
  OutreachMessage,
  ParsedResumePayload,
  QualityReport,
  RecruiterContact,
  ReportTargetType,
  ResumeEntry,
  ResumeRecord,
  ResumeSkill,
  UserPreferences,
  UserProfile,
  UserSettings,
} from '../types.ts';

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
  gemini_configured: boolean;
  supabase_configured: boolean;
  supabase_schema_ready: boolean;
  jobs_count: number;
  last_ingestion_at: string | null;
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
  health: () => apiFetch<HealthResponse>('/health'),

  authConfig: () =>
    apiFetch<{
      supabase_configured: boolean;
      supabase_url: string | null;
      supabase_publishable_key: string | null;
    }>('/auth/config'),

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

  listJobs: (params: {
    q?: string;
    city?: string;
    work_mode?: string;
    employment_type?: string;
    source?: string;
    min_score?: string;
    sort?: string;
  }) => {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) sp.set(k, v);
    });
    const qs = sp.toString();
    return apiFetch<{ items: JobCardView[]; total: number }>(`/jobs${qs ? `?${qs}` : ''}`);
  },

  ingestLiveJobs: () =>
    apiFetch<{
      fetched: number;
      inserted: number;
      updated: number;
      sources_checked: { name: string; status: string; count: number }[];
      ran_at: string;
    }>('/jobs/ingest', { method: 'POST' }),

  getChatHistory: () => apiFetch<{ turns: ChatTurn[] }>('/chat'),

  sendCompanionMessage: (message: string) =>
    apiFetch<{ turns: ChatTurn[]; action: string; job_ids: string[] }>('/companion/chat', {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),

  getJob: (id: string) => apiFetch<JobCardView>(`/jobs/${encodeURIComponent(id)}`),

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

  approveKit: (appId: string, version: number, override_fact_check = false) =>
    apiFetch<ApplicationRecord>(`/applications/${encodeURIComponent(appId)}/approve`, {
      method: 'POST',
      body: JSON.stringify({ version, override_fact_check }),
    }),

  updateApplicationStatus: (
    appId: string,
    status: string,
    opts?: { note?: string; confirmed_by_user?: boolean }
  ) =>
    apiFetch<ApplicationRecord>(`/applications/${encodeURIComponent(appId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...opts }),
    }),

  listContacts: () => apiFetch<{ items: RecruiterContact[] }>('/contacts'),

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

  prepareOutreach: (contact_id: string, job_id?: string) =>
    apiFetch<OutreachMessage>('/outreach/prepare', {
      method: 'POST',
      body: JSON.stringify({ contact_id, job_id }),
    }),

  updateOutreach: (
    id: string,
    payload: { version: number; recipient: string; subject: string; body: string }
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
      body: JSON.stringify({ confirmed_by_user: true }),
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

  submitPublicReport: (url: string, reason: string) =>
    apiFetch<{ id: string; status: string }>('/public-reports', {
      method: 'POST',
      body: JSON.stringify({ url, reason }),
    }),

  exportAccount: () => apiFetch<Record<string, unknown>>('/account/export'),

  getSupabaseSchemaSql: () => apiFetch<{ sql: string }>('/supabase/schema'),

  recheckSupabaseSchema: () =>
    apiFetch<{ supabase_schema_ready: boolean }>('/supabase/recheck', {
      method: 'POST',
    }),

  deleteAccount: () =>
    apiFetch<{ deleted: boolean }>('/account', {
      method: 'DELETE',
      body: JSON.stringify({ confirm: 'DELETE' }),
    }),
};
