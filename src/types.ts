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
export type JobStatus = 'active' | 'needs_review' | 'expired' | 'closed' | 'hidden';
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

export type ContentProvenance =
  | 'ai_generated'
  | 'deterministic_fallback'
  | 'fake_mock'
  | 'user_edited';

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
  storage_path?: string | null;
  sha256?: string | null;
  page_count?: number | null;
  signed_url?: string | null;
  parse_status: ResumeParseStatus;
  version: number;
  raw_text: string;
  parsed: ParsedResumePayload | null;
  error_code: string | null;
  confirmed_at: string | null;
  is_current: boolean;
  provenance?: ContentProvenance;
  created_at: string;
}

export interface JobSkill {
  name: string;
  canonical_name: string;
  required: boolean;
}

export type JobLivenessStatus = 'unverified' | 'live' | 'closed' | 'unreachable';
export type JobFreshnessBand = 'fresh_7d' | 'recent_14d' | 'aging_30d' | 'stale_gt_30d' | 'unknown';

export interface JobRequirementItem {
  id: string;
  text: string;
  kind: 'must_have' | 'nice_to_have';
  skills: string[];
}

export interface PostingLegitimacySignal {
  code: string;
  severity: 'info' | 'warning' | 'risk';
  label: string;
  detail: string;
}

export interface JobSourceRecord {
  id: string;
  source_type: 'greenhouse' | 'lever' | 'ashby' | 'adzuna' | 'pasted';
  name: string;
  board_token: string;
  company_name: string;
  terms_url: string;
  terms_approved: boolean;
  enabled: boolean;
  consecutive_failures: number;
  last_success_at: string | null;
  last_error: string | null;
  last_yield_count?: number;
  last_latency_ms?: number | null;
  reliability_score?: number;
  paused_reason?: string | null;
}

export interface JobRecord {
  id: string;
  source_id?: string | null;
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
  missed_cycles?: number;
  status: JobStatus;
  skills: JobSkill[];
  // V2 Job Discovery & Intelligence fields
  canonical_fingerprint?: string | null;
  first_seen_at?: string | null;
  liveness_status?: JobLivenessStatus;
  liveness_checked_at?: string | null;
  requirements?: JobRequirementItem[];
  legitimacy_signals?: PostingLegitimacySignal[];
  freshness_band?: JobFreshnessBand;
  freshness_age_days?: number | null;
  alternate_sources?: { id: string; source_name: string; source_type: string; url: string | null }[];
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

export interface MatchRecord {
  id: string;
  user_id: string;
  job_id: string;
  score: number | null;
  eligibility: EligibilityStatus;
  breakdown: MatchResult;
  useful_vote: boolean | null;
  stale: boolean;
  computed_at: string;
}

export interface RequirementProofItem {
  requirement: JobRequirementItem;
  status: 'met' | 'partial' | 'gap';
  matched_facts: { id: string; text: string }[];
  missing_skills: string[];
}

export interface ConstraintAdvisoryItem {
  code: string;
  severity: 'info' | 'warning';
  message: string;
}

export interface JobCardView extends JobRecord {
  score: number | null;
  eligibility: EligibilityStatus;
  reasons: string[];
  application_status: ApplicationStatus | null;
  application_id: string | null;
  match?: MatchResult;
  requirement_proofs?: RequirementProofItem[];
  advisories?: ConstraintAdvisoryItem[];
  evaluation_confidence?: 'high' | 'medium' | 'low';
  evaluation?: JobEvaluationRecord | null;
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
  provenance?: ContentProvenance;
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

export type OutcomeReason =
  | 'resume_screen'
  | 'oa_cutoff'
  | 'technical_round'
  | 'system_design'
  | 'culture_fit'
  | 'role_closed'
  | 'compensation_mismatch'
  | 'withdrawn_by_candidate'
  | 'other';

export type OutcomeStage =
  | 'applied_no_reply'
  | 'online_assessment'
  | 'phone_screen'
  | 'technical_interview'
  | 'final_round'
  | 'offer_stage';

export interface ApplicationRecord {
  id: string;
  user_id: string;
  job_id: string;
  status: ApplicationStatus;
  notes: string;
  approved_at: string | null;
  applied_at: string | null;
  outcome_reason?: OutcomeReason | null;
  outcome_stage?: OutcomeStage | null;
  outcome_note?: string | null;
  offer_ctc_lpa?: number | null;
  created_at: string;
  updated_at: string;
  job?: JobRecord;
  match?: MatchResult;
  latest_draft?: ApplicationDraft | null;
  events?: ApplicationEvent[];
  tailored_versions?: TailoredResumeVersion[];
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

export type OutreachChannel = 'email' | 'linkedin_note';

export interface OutreachMessage {
  id: string;
  user_id: string;
  contact_id: string;
  job_id: string | null;
  version: number;
  provenance?: ContentProvenance;
  channel?: OutreachChannel;
  status: OutreachStatus;
  recipient: string;
  subject: string;
  body: string;
  resume_id: string | null;
  claims: FactCitedText[];
  fact_check?: {
    passed: boolean;
    verdicts: FactCheckVerdict[];
    flagged_sentences: string[];
  };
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

export interface OutreachEvent {
  id: string;
  user_id: string;
  outreach_id: string;
  event_type: string;
  detail: string | null;
  created_at: string;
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
  duplicate_group_key?: string | null;
  duplicate_count?: number;
  created_at: string;
}

export interface QualityReportEvent {
  id: string;
  report_id: string;
  actor_user_id: string | null;
  from_status: string | null;
  to_status: ReportStatus;
  note: string | null;
  created_at: string;
}

export interface QualityCheckRecord {
  id: string;
  target_type: string;
  target_id: string;
  check_name: string;
  passed: boolean;
  detail: string | null;
  checked_at: string;
}

export interface IngestionRunRecord {
  id: string;
  trigger_mode: 'manual' | 'scheduled_internal';
  fetched_count: number;
  inserted_count: number;
  updated_count: number;
  expired_count: number;
  sources_json: {
    id: string;
    name: string;
    status: 'ok' | 'error' | 'empty';
    count: number;
    error?: string;
  }[];
  started_at: string;
  finished_at: string | null;
}

export interface AiRunRecord {
  id: string;
  user_id: string | null;
  workflow:
    | 'resume_parse'
    | 'job_extract'
    | 'kit_draft'
    | 'fact_check'
    | 'outreach_draft'
    | 'job_evaluate'
    | 'tailor_resume'
    | 'interview_prep'
    | 'career_roadmap';
  provider: 'gemini' | 'fake_mock' | 'deterministic_fallback';
  model_id: string;
  provenance: ContentProvenance;
  pii_redacted: boolean;
  latency_ms: number;
  success: boolean;
  error_code: string | null;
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

// CareerPilot V2 Contracts

export interface JobEvaluationBlocks {
  block_a_role_summary: {
    archetype: string;
    domain: string;
    seniority_alignment: string;
    tldr: string;
  };
  block_b_cv_match: {
    strengths: { requirement: string; evidence_quote: string; fact_id: string | null }[];
    gaps: { missing_skill: string; severity: 'critical' | 'moderate' | 'minor'; mitigation: string }[];
  };
  block_c_level_strategy: {
    role_level: string;
    positioning_advice: string;
    risks: string[];
  };
  block_d_comp_research: {
    compensation_text: string;
    provenance: 'jd_stated' | 'market_estimate_unverified';
    notes: string;
  };
  block_e_cv_personalization: {
    summary_angle: string;
    keywords_to_highlight: string[];
    bullet_focus: string[];
  };
  block_f_interview_preview: {
    likely_rounds: string[];
    focus_topics: string[];
  };
  block_g_legitimacy_audit: {
    risk_level: 'low' | 'caution' | 'high';
    signals: PostingLegitimacySignal[];
    liveness_note: string;
  };
  block_h_draft_gate: {
    recommended_action: 'pursue_strong' | 'pursue_selective' | 'skip_or_upskill';
    draft_kit_eligible: boolean;
    rationale: string;
  };
}

export interface JobEvaluationRecord {
  id: string;
  user_id: string;
  job_id: string;
  resume_id: string | null;
  provenance: ContentProvenance;
  grade_1_to_5: number;
  verdict: 'strong_apply' | 'worth_applying' | 'stretch' | 'skip';
  confidence: 'high' | 'medium' | 'low';
  blocks: JobEvaluationBlocks;
  created_at: string;
  updated_at: string;
}

export interface AtsAuditIssue {
  severity: 'critical' | 'warning' | 'info';
  code: string;
  message: string;
  recommendation: string;
}

export interface AtsAuditResult {
  overall_score: number;
  word_count: number;
  page_count: number | null;
  sections_detected: string[];
  missing_sections: string[];
  quantified_entries_count: number;
  total_entries_checked: number;
  keyword_coverage_pct: number;
  matched_keywords: string[];
  missing_keywords: string[];
  issues: AtsAuditIssue[];
}

export interface TailoredResumeVersion {
  id: string;
  user_id: string;
  application_id: string;
  job_id: string;
  base_resume_id: string | null;
  version: number;
  provenance: ContentProvenance;
  target_headline: string;
  summary: FactCitedText;
  skills_highlighted: string[];
  bullets: FactCitedText[];
  fact_check: {
    passed: boolean;
    verdicts: FactCheckVerdict[];
    flagged_sentences: string[];
  };
  ats_score: number | null;
  created_at: string;
}

export type FollowUpTargetKind = 'application' | 'outreach';
export type FollowUpStatus = 'pending' | 'snoozed' | 'completed' | 'dismissed';

export interface FollowUpRecord {
  id: string;
  user_id: string;
  target_kind: FollowUpTargetKind;
  target_id: string;
  company: string;
  role_title: string | null;
  cadence_step: number;
  due_at: string;
  status: FollowUpStatus;
  suggested_note: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface InterviewQuestionItem {
  id: string;
  category: 'technical' | 'behavioral' | 'system_design' | 'company_fit';
  question: string;
  why_asked: string;
  provenance: 'jd_derived' | 'ai_role_derived';
  prep_hint: string;
}

export interface StarStoryItem {
  id: string;
  user_id: string;
  application_id: string | null;
  title: string;
  competency: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  reflection: string;
  fact_ids: string[];
  fact_check_passed: boolean;
  created_at: string;
  updated_at: string;
}

export interface InterviewPrepPack {
  id: string;
  user_id: string;
  application_id: string;
  job_id: string;
  provenance: ContentProvenance;
  company_overview: string;
  likely_rounds: { name: string; duration: string; focus: string }[];
  questions: InterviewQuestionItem[];
  study_checklist: { topic: string; priority: 'high' | 'medium'; reason: string }[];
  comp_consistency_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface SkillGapAggregate {
  canonical_name: string;
  display_name: string;
  jobs_count: number;
  rejected_jobs_count: number;
  priority_score: number;
}

export interface CareerGrowthAnalytics {
  total_tracked: number;
  total_applied: number;
  total_interviews: number;
  total_offers: number;
  total_rejected: number;
  interview_rate_pct: number;
  offer_rate_pct: number;
  stage_counts: {
    saved_or_draft: number;
    ready_or_approved: number;
    applied: number;
    interview: number;
    offer: number;
    rejected: number;
    withdrawn_or_closed: number;
  };
  rejection_by_reason: { reason: string; count: number }[];
  rejection_by_stage: { stage: string; count: number }[];
  top_missing_skills: SkillGapAggregate[];
}

export interface CareerRoadmap {
  id: string;
  user_id: string;
  provenance: ContentProvenance;
  focus_skills: string[];
  learning_modules: {
    skill: string;
    why_needed: string;
    study_goal: string;
    resource_hint: string;
    provenance: 'ai_guidance_unverified';
    estimated_hours: number;
  }[];
  project_recommendations: {
    title: string;
    target_skills: string[];
    problem_statement: string;
    deliverables: string[];
    estimated_days: number;
  }[];
  milestones_30_60_90: {
    phase: '30_days' | '60_days' | '90_days';
    objective: string;
    actions: string[];
  }[];
  created_at: string;
  updated_at: string;
}
