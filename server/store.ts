import type {
  ApplicationDraft,
  ApplicationEvent,
  ApplicationRecord,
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

/**
 * Legacy JSON store type retained solely for read-only migration script
 * (`scripts/migrate_store_to_postgres.ts`). Runtime code uses CareerRepository.
 */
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
