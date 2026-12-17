export type OnboardingStep =
  | 'welcome'
  | 'consent'
  | 'sources'
  | 'roles'
  | 'locations'
  | 'employment'
  | 'resume_upload'
  | 'parsing'
  | 'review'
  | 'done';

export type WorkMode = 'remote' | 'hybrid' | 'onsite' | 'unknown';
export type EmploymentType = 'internship' | 'full_time' | 'unknown';
export type JobStatus = 'active' | 'needs_review' | 'expired';
export type EligibilityStatus = 'eligible' | 'not_eligible' | 'unknown';

export type ApplicationStatus =
  | 'saved'
  | 'draft'
  | 'ready_for_review'
  | 'approved'
  | 'applied'
  | 'interview'
  | 'offer'
  | 'rejected'
  | 'withdrawn'
  | 'closed';

export type ResumeParseStatus = 'uploaded' | 'parsing' | 'needs_review' | 'confirmed' | 'failed';

export type OutreachStatus =
  | 'draft'
  | 'needs_review'
  | 'approved_to_send'
  | 'sending'
  | 'sent'
  | 'send_failed'
  | 'send_unknown'
  | 'opened_externally'
  | 'discarded';

export type ReportTargetType = 'job' | 'recruiter_contact' | 'match' | 'outreach';
export type ReportStatus =
  | 'submitted'
  | 'triaged'
  | 'checking'
  | 'needs_admin_review'
  | 'confirmed'
  | 'rejected'
  | 'resolved'
  | 'closed';

export interface ConsentRecord {
  id: string;
  user_id: string;
  kind: 'age_18' | 'resume_processing' | 'terms';
  version: string;
  granted_at: string;
  revoked_at: string | null;
}

export interface UserProfile {
  user_id: string;
  email: string;
  full_name: string;
  headline: string;
  degree: string | null;
  branch: string | null;
  institution: string | null;
  grad_year: number | null;
  experience_years: number;
  onboarding_step: OnboardingStep;
  onboarded_at: string | null;
  role: 'user' | 'admin';
}

export interface UserPreferences {
  user_id: string;
  source_types: string[];
  roles: string[];
  cities: string[];
  work_modes: WorkMode[];
  relocate: boolean;
  employment_types: EmploymentType[];
  experience_band: 'fresher' | '0_1_years' | '1_2_years';
}

export interface UserSettings {
  user_id: string;
  discovery_enabled: boolean;
  auto_prepare_enabled: boolean;
  match_threshold: number;
  daily_draft_limit: number;
  recruiter_visible: boolean;
  email_digest: boolean;
  appearance: 'light' | 'dark' | 'system';
  include_roles: string[];
  exclude_roles: string[];
  preferred_resume_id: string | null;
}

export interface ResumeSkill {
  id: string;
  resume_id: string;
  name: string;
  canonical_name: string;
  category: string;
  evidence: string;
  confidence: number;
  confirmed: boolean;
}

export interface ResumeEntry {
  id: string;
  resume_id: string;
  kind: 'education' | 'project' | 'experience' | 'certification';
  title: string;
  organisation: string | null;
  description: string;
  technologies: string[];
  start_date: string | null;
  end_date: string | null;
  evidence: string;
  confidence: number;
  confirmed: boolean;
}

export interface ParsedResumeEducation {
  degree: string | null;
  branch: string | null;
  institution: string | null;
  grad_year: number | null;
  evidence: string;
  confidence: number;
}

export interface ParsedResumeSkill {
  name: string;
  category: string;
  evidence: string;
  confidence: number;
}

export interface ParsedResumeProject {
  title: string;
  description: string;
  technologies: string[];
  evidence: string;
  confidence: number;
}

export interface ParsedResumeExperience {
  title: string;
  organisation: string | null;
  start_date: string | null;
  end_date: string | null;
  description: string;
  technologies: string[];
  evidence: string;
  confidence: number;
}

export interface ParsedResumeCertification {
  title: string;
  issuer: string | null;
  evidence: string;
  confidence: number;
}

export interface ParsedResumePayload {
  education: ParsedResumeEducation[];
  skills: ParsedResumeSkill[];
  projects: ParsedResumeProject[];
  experience: ParsedResumeExperience[];
  certifications: ParsedResumeCertification[];
}

export interface ResumeRecord {
  id: string;
  user_id: string;
  filename: string;
  size_bytes: number;
  parse_status: ResumeParseStatus;
  version: number;
  raw_text: string;
  parsed: ParsedResumePayload | null;
  error_code: string | null;
  confirmed_at: string | null;
  is_current: boolean;
  created_at: string;
}

export interface JobSkill {
  name: string;
  canonical_name: string;
  required: boolean;
}

export interface JobRecord {
  id: string;
  source_name: string;
  source_type: string;
  owner_user_id: string | null;
  external_id: string;
  company: string;
  title: string;
  description: string;
  city: string | null;
  country: string;
  work_mode: WorkMode;
  employment_type: EmploymentType;
  min_exp: number | null;
  max_exp: number | null;
  grad_years: number[];
  degrees: string[];
  branches: string[];
  salary_text: string | null;
  url: string | null;
  posted_at: string | null;
  last_verified_at: string | null;
  status: JobStatus;
  skills: JobSkill[];
}

export interface MatchBreakdownItem {
  dimension: 'required_skills' | 'projects_experience' | 'education' | 'preferred_skills' | 'location';
  weight: number;
  ratio: number;
  points: number;
}

export interface MatchEvidence {
  skill: string;
  source: string;
  entry_id: string;
  quote: string;
}

export interface MatchResult {
  score: number | null;
  eligibility: EligibilityStatus;
  reasons: string[];
  breakdown: MatchBreakdownItem[];
  matched_skills: string[];
  missing_skills: string[];
  evidence: MatchEvidence[];
  algorithm_version: 'match-1.0';
}

export interface JobCardView extends JobRecord {
  score: number | null;
  eligibility: EligibilityStatus;
  reasons: string[];
  application_status: ApplicationStatus | null;
  application_id: string | null;
  match?: MatchResult;
}

export interface FactCitedText {
  text: string;
  fact_ids: string[];
}

export interface QuestionAnswerItem {
  question: string;
  text: string;
  fact_ids: string[];
}

export interface FactCheckVerdict {
  claim_index: number;
  claim_text: string;
  verdict: 'supported' | 'partial' | 'unsupported';
  reason: string;
}

export interface ApplicationDraft {
  id: string;
  application_id: string;
  version: number;
  bullets: FactCitedText[];
  cover_letter: {
    paragraphs: FactCitedText[];
  };
  answers: QuestionAnswerItem[];
  questions: string[];
  fact_check: {
    passed: boolean;
    verdicts: FactCheckVerdict[];
    flagged_sentences: string[];
  };
  approved_at: string | null;
  created_at: string;
}

export interface ApplicationEvent {
  id: string;
  application_id: string;
  from_status: ApplicationStatus | null;
  to_status: ApplicationStatus;
  note: string | null;
  created_at: string;
}

export interface ApplicationRecord {
  id: string;
  user_id: string;
  job_id: string;
  status: ApplicationStatus;
  notes: string;
  approved_at: string | null;
  applied_at: string | null;
  created_at: string;
  updated_at: string;
  job?: JobRecord;
  match?: MatchResult;
  latest_draft?: ApplicationDraft | null;
  events?: ApplicationEvent[];
}

export interface RecruiterContact {
  id: string;
  owner_user_id: string | null;
  company: string;
  name: string | null;
  role_title: string | null;
  email: string;
  city: string;
  state: string;
  country: string;
  source_type: 'user_provided' | 'curated_official';
  source_url: string | null;
  verification_status: 'verified_source' | 'unverified_source' | 'user_provided' | 'stale' | 'invalid';
  last_checked_at: string;
}

export interface OutreachMessage {
  id: string;
  user_id: string;
  contact_id: string;
  job_id: string | null;
  version: number;
  status: OutreachStatus;
  recipient: string;
  subject: string;
  body: string;
  resume_id: string | null;
  claims: FactCitedText[];
  missing_info: string[];
  contact_source_url: string | null;
  verification_status: string;
  approved_at: string | null;
  sent_at: string | null;
  user_reported_sent: boolean;
  created_at: string;
  updated_at: string;
  contact?: RecruiterContact;
  job?: JobRecord;
}

export interface QualityReport {
  id: string;
  reporter_user_id: string;
  target_type: ReportTargetType;
  target_id: string;
  category: string;
  description: string | null;
  evidence_url: string | null;
  status: ReportStatus;
  resolution_note: string | null;
  created_at: string;
}

export interface CandidateFact {
  id: string;
  type: 'profile' | 'skill' | 'education' | 'project' | 'experience' | 'certification';
  text: string;
}

export interface ChatTurn {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  created_at: string;
  attachment?: {
    kind: 'pdf' | 'text';
    filename: string;
  };
  job_ids?: string[];
}
