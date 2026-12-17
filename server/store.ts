import fs from 'node:fs';
import path from 'node:path';
import type {
  ApplicationDraft,
  ApplicationEvent,
  ApplicationRecord,
  CandidateFact,
  ChatTurn,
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
import { canonicalizeSkill } from '../src/lib/matching.ts';
import {
  hydrateUserFromSupabase,
  syncJobsToSupabase,
  syncUserDataToSupabase,
} from './supabaseSync.ts';

export const STORE_SCHEMA_VERSION = 2;

export interface StoreState {
  schema_version?: number;
  profiles: Record<string, UserProfile>;
  consents: Record<string, ConsentRecord[]>;
  preferences: Record<string, UserPreferences>;
  settings: Record<string, UserSettings>;
  resumes: Record<string, ResumeRecord[]>;
  resumeSkills: Record<string, ResumeSkill[]>;
  resumeEntries: Record<string, ResumeEntry[]>;
  chatHistory: Record<string, ChatTurn[]>;
  jobs: JobRecord[];
  applications: Record<string, ApplicationRecord[]>;
  drafts: Record<string, ApplicationDraft[]>;
  applicationEvents: Record<string, ApplicationEvent[]>;
  contacts: RecruiterContact[];
  outreach: Record<string, OutreachMessage[]>;
  reports: QualityReport[];
  publicReports: { id: string; url: string; reason: string; created_at: string }[];
  lastIngestionAt: string | null;
}

function createEmptyStore(): StoreState {
  return {
    schema_version: STORE_SCHEMA_VERSION,
    profiles: {},
    consents: {},
    preferences: {},
    settings: {},
    resumes: {},
    resumeSkills: {},
    resumeEntries: {},
    chatHistory: {},
    jobs: [],
    applications: {},
    drafts: {},
    applicationEvents: {},
    contacts: [],
    outreach: {},
    reports: [],
    publicReports: [],
    lastIngestionAt: null,
  };
}

export function initializeCleanUser(store: StoreState, userId: string, email: string): void {
  const cleanEmail = email.trim();
  const inferredName = cleanEmail && cleanEmail.includes('@') && !cleanEmail.startsWith('guest-')
    ? cleanEmail
        .split('@')[0]
        .replace(/[._-]/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase())
    : '';

  store.profiles[userId] = {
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
  };
  store.consents[userId] = [];
  store.preferences[userId] = {
    user_id: userId,
    source_types: ['greenhouse', 'lever', 'ashby', 'remotive', 'arbeitnow', 'himalayas', 'web_search'],
    roles: [],
    cities: [],
    work_modes: ['hybrid', 'remote', 'onsite'],
    relocate: false,
    employment_types: ['full_time', 'internship'],
    experience_band: 'fresher',
  };
  store.settings[userId] = {
    user_id: userId,
    discovery_enabled: true,
    auto_prepare_enabled: true,
    match_threshold: 65,
    daily_draft_limit: 5,
    recruiter_visible: false,
    email_digest: false,
    appearance: 'light',
    include_roles: [],
    exclude_roles: [],
    preferred_resume_id: null,
  };
  store.resumes[userId] = [];
  store.resumeSkills[userId] = [];
  store.resumeEntries[userId] = [];
  store.chatHistory[userId] = [];
  store.applications[userId] = [];
  store.applicationEvents[userId] = [];
  store.drafts[userId] = [];
  store.outreach[userId] = [];
}

function resolveStorePath(): string {
  const localDataDir = path.resolve(process.cwd(), 'data');
  try {
    if (!fs.existsSync(localDataDir)) {
      fs.mkdirSync(localDataDir, { recursive: true });
    }
    return path.join(localDataDir, 'store.json');
  } catch {
    return path.join('/tmp', 'career-companion-store.json');
  }
}

const STORE_FILE = resolveStorePath();
let cachedStore: StoreState | null = null;

function sanitizeLegacySyntheticData(store: StoreState): StoreState {
  // Always strip legacy synthetic seed jobs, example.in contacts, and demo-user-1
  const cleanJobs = (store.jobs ?? []).filter(
    (j) =>
      !j.id.startsWith('job-razorpay-') &&
      !j.id.startsWith('job-postman-') &&
      !j.id.startsWith('job-browserstack-') &&
      !j.id.startsWith('job-groww-') &&
      !j.id.startsWith('job-cred-') &&
      !j.id.startsWith('job-generic-') &&
      !j.source_name.startsWith('Curated Sample') &&
      !(j.url ?? '').includes('example.in')
  );
  const cleanContacts = (store.contacts ?? []).filter(
    (c) => !c.email.endsWith('.example.in') && c.source_type !== 'curated_official'
  );

  const migrated: StoreState = {
    schema_version: STORE_SCHEMA_VERSION,
    profiles: { ...(store.profiles ?? {}) },
    consents: { ...(store.consents ?? {}) },
    preferences: { ...(store.preferences ?? {}) },
    settings: { ...(store.settings ?? {}) },
    resumes: { ...(store.resumes ?? {}) },
    resumeSkills: { ...(store.resumeSkills ?? {}) },
    resumeEntries: { ...(store.resumeEntries ?? {}) },
    chatHistory: { ...(store.chatHistory ?? {}) },
    jobs: cleanJobs,
    applications: { ...(store.applications ?? {}) },
    drafts: { ...(store.drafts ?? {}) },
    applicationEvents: { ...(store.applicationEvents ?? {}) },
    contacts: cleanContacts,
    outreach: { ...(store.outreach ?? {}) },
    reports: store.reports ?? [],
    publicReports: store.publicReports ?? [],
    lastIngestionAt: cleanJobs.length > 0 ? store.lastIngestionAt ?? null : null,
  };

  delete migrated.profiles['demo-user-1'];
  delete migrated.consents['demo-user-1'];
  delete migrated.preferences['demo-user-1'];
  delete migrated.settings['demo-user-1'];
  delete migrated.resumes['demo-user-1'];
  delete migrated.resumeSkills['demo-user-1'];
  delete migrated.resumeEntries['demo-user-1'];
  delete migrated.chatHistory['demo-user-1'];
  delete migrated.applications['demo-user-1'];
  delete migrated.drafts['demo-user-1'];
  delete migrated.applicationEvents['demo-user-1'];
  delete migrated.outreach['demo-user-1'];

  return migrated;
}

export function getStore(): StoreState {
  if (cachedStore) return cachedStore;
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as StoreState;
      if (parsed.schema_version !== STORE_SCHEMA_VERSION) {
        cachedStore = sanitizeLegacySyntheticData(parsed);
        saveStore();
      } else {
        cachedStore = {
          ...parsed,
          chatHistory: parsed.chatHistory ?? {},
        };
      }
      return cachedStore;
    }
  } catch {
    // Fall back to clean store
  }
  cachedStore = createEmptyStore();
  saveStore();
  return cachedStore;
}

export function saveStore(): void {
  if (!cachedStore) return;
  try {
    fs.writeFileSync(STORE_FILE, JSON.stringify(cachedStore, null, 2), 'utf8');
  } catch {
    // Ignore write failure on strictly ephemeral mounts
  }
}

const hydratedUsers = new Set<string>();

export async function hydrateUserIfNeeded(userId: string, email: string): Promise<void> {
  if (hydratedUsers.has(userId)) return;
  hydratedUsers.add(userId);
  const store = getStore();
  if (store.profiles[userId]) return;
  const cloud = await hydrateUserFromSupabase(userId);
  if (!cloud) return;

  store.profiles[userId] = cloud.profile;
  store.consents[userId] = cloud.consents;
  if (cloud.preferences) store.preferences[userId] = cloud.preferences;
  if (cloud.settings) store.settings[userId] = cloud.settings;
  store.resumes[userId] = cloud.resumes;
  store.resumeSkills[userId] = cloud.skills;
  store.resumeEntries[userId] = cloud.entries;
  if (!store.chatHistory[userId]) store.chatHistory[userId] = [];
  store.applications[userId] = cloud.applications;
  store.applicationEvents[userId] = cloud.events;
  store.drafts[userId] = cloud.drafts;
  store.outreach[userId] = cloud.outreach;
  for (const job of cloud.userJobs) {
    if (!store.jobs.some((j) => j.id === job.id)) {
      store.jobs.unshift(job);
    }
  }
  for (const contact of cloud.userContacts) {
    if (!store.contacts.some((c) => c.id === contact.id)) {
      store.contacts.unshift(contact);
    }
  }
  for (const report of cloud.reports) {
    if (!store.reports.some((r) => r.id === report.id)) {
      store.reports.unshift(report);
    }
  }
  saveStore();
  void email;
}

export function syncUserToCloud(userId: string): void {
  const store = getStore();
  if (!store.profiles[userId]) return;
  void syncUserDataToSupabase(userId, {
    profile: store.profiles[userId],
    consents: store.consents[userId] ?? [],
    preferences: store.preferences[userId],
    settings: store.settings[userId],
    resumes: store.resumes[userId] ?? [],
    skills: store.resumeSkills[userId] ?? [],
    entries: store.resumeEntries[userId] ?? [],
    applications: store.applications[userId] ?? [],
    drafts: store.drafts[userId] ?? [],
    events: store.applicationEvents[userId] ?? [],
    outreach: store.outreach[userId] ?? [],
    reports: store.reports.filter((r) => r.reporter_user_id === userId),
    userJobs: store.jobs.filter((j) => j.owner_user_id === userId),
    userContacts: store.contacts.filter((c) => c.owner_user_id === userId),
  });
}

export function ensureUserRecord(userId: string, email: string): UserProfile {
  const store = getStore();
  if (!store.profiles[userId]) {
    initializeCleanUser(store, userId, email);
    saveStore();
    syncUserToCloud(userId);
  }
  return store.profiles[userId];
}

export function hasRequiredConsents(userId: string): boolean {
  const store = getStore();
  const list = store.consents[userId] ?? [];
  const hasAge = list.some((c) => c.kind === 'age_18' && !c.revoked_at);
  const hasResume = list.some((c) => c.kind === 'resume_processing' && !c.revoked_at);
  return hasAge && hasResume;
}

export function buildCandidateFacts(userId: string): CandidateFact[] {
  const store = getStore();
  const profile = store.profiles[userId];
  const skills = (store.resumeSkills[userId] ?? []).filter((s) => s.confirmed);
  const entries = (store.resumeEntries[userId] ?? []).filter((e) => e.confirmed);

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

export function upsertIngestedJobs(incoming: JobRecord[]): { inserted: number; updated: number } {
  const store = getStore();
  let inserted = 0;
  let updated = 0;

  for (const job of incoming) {
    const existingIdx = store.jobs.findIndex(
      (j) =>
        (j.source_type === job.source_type && j.external_id === job.external_id) ||
        (job.url && j.url && j.url === job.url) ||
        (j.company.toLowerCase() === job.company.toLowerCase() &&
          j.title.toLowerCase() === job.title.toLowerCase() &&
          (j.city ?? '').toLowerCase() === (job.city ?? '').toLowerCase())
    );

    const normalizedSkills = job.skills.map((s) => ({
      ...s,
      canonical_name: canonicalizeSkill(s.canonical_name || s.name),
    }));

    if (existingIdx >= 0) {
      store.jobs[existingIdx] = {
        ...store.jobs[existingIdx],
        ...job,
        id: store.jobs[existingIdx].id,
        skills: normalizedSkills,
        last_verified_at: new Date().toISOString(),
      };
      updated++;
    } else {
      store.jobs.unshift({ ...job, skills: normalizedSkills });
      inserted++;
    }
  }
  store.lastIngestionAt = new Date().toISOString();
  saveStore();
  if (incoming.length > 0) {
    void syncJobsToSupabase(
      incoming.map((j) => ({
        ...j,
        skills: j.skills.map((s) => ({
          ...s,
          canonical_name: canonicalizeSkill(s.canonical_name || s.name),
        })),
      }))
    );
  }
  return { inserted, updated };
}
