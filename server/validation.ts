import { z } from 'zod';
import { normalizeCity } from '../src/lib/matching.ts';
import { validateHeaderSafety } from '../src/lib/resumeGuard.ts';
import { safeExternalHref } from '../src/lib/urlSafety.ts';

export const ConsentSchema = z.object({
  kind: z.enum(['age_18', 'resume_processing', 'terms']),
  version: z.string().trim().min(1).max(32).optional(),
});

export const ProfileUpdateSchema = z
  .object({
    full_name: z.string().trim().max(120).optional(),
    headline: z.string().trim().max(240).optional(),
    degree: z.string().trim().max(80).nullable().optional(),
    branch: z.string().trim().max(120).nullable().optional(),
    institution: z.string().trim().max(160).nullable().optional(),
    grad_year: z.number().int().min(2000).max(2035).nullable().optional(),
    experience_years: z.number().int().min(0).max(40).optional(),
  })
  .strict();

export const PreferencesUpdateSchema = z
  .object({
    source_types: z.array(z.enum(['greenhouse', 'lever', 'ashby', 'remotive', 'arbeitnow', 'adzuna', 'pasted'])).max(10).optional(),
    roles: z.array(z.string().trim().min(1).max(80)).min(1).max(8).optional(),
    cities: z.array(z.string().trim().min(1).max(60)).max(12).optional(),
    work_modes: z.array(z.enum(['remote', 'hybrid', 'onsite', 'unknown'])).max(4).optional(),
    relocate: z.boolean().optional(),
    employment_types: z.array(z.enum(['internship', 'full_time', 'unknown'])).max(3).optional(),
    experience_band: z.enum(['fresher', '0_1_years', '1_2_years']).optional(),
  })
  .strict();

export const SettingsUpdateSchema = z
  .object({
    discovery_enabled: z.boolean().optional(),
    auto_prepare_enabled: z.boolean().optional(),
    match_threshold: z.number().int().min(0).max(100).optional(),
    daily_draft_limit: z.number().int().min(1).max(10).optional(),
    recruiter_visible: z.boolean().optional(),
    email_digest: z.boolean().optional(),
    appearance: z.enum(['light', 'dark', 'system']).optional(),
    include_roles: z.array(z.string().trim().min(1).max(80)).max(15).optional(),
    exclude_roles: z.array(z.string().trim().min(1).max(80)).max(15).optional(),
    preferred_resume_id: z.string().uuid().nullable().optional(),
  })
  .strict();

export const OnboardingStepSchema = z
  .object({
    step: z.enum([
      'welcome',
      'consent',
      'sources',
      'roles',
      'locations',
      'employment',
      'resume_upload',
      'parsing',
      'review',
      'done',
    ]),
  })
  .strict();

export const ResumeConfirmSchema = z
  .object({
    full_name: z.string().trim().max(120).optional(),
    degree: z.string().trim().max(80).nullable().optional(),
    branch: z.string().trim().max(120).nullable().optional(),
    institution: z.string().trim().max(160).nullable().optional(),
    grad_year: z.number().int().min(2000).max(2035).nullable().optional(),
    experience_years: z.number().int().min(0).max(40).optional(),
    skills: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(80),
          category: z.string().trim().max(60).optional(),
          evidence: z.string().trim().max(240).optional(),
          confidence: z.number().min(0).max(1).optional(),
        })
      )
      .max(60)
      .optional(),
    education: z
      .array(
        z.object({
          degree: z.string().nullable().optional(),
          branch: z.string().nullable().optional(),
          institution: z.string().nullable().optional(),
          grad_year: z.number().int().min(2000).max(2035).nullable().optional(),
          evidence: z.string().max(240).optional(),
          confidence: z.number().min(0).max(1).optional(),
        })
      )
      .max(10)
      .optional(),
    projects: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(140),
          description: z.string().trim().max(1000),
          technologies: z.array(z.string().trim().max(60)).max(20).optional(),
          evidence: z.string().max(240).optional(),
          confidence: z.number().min(0).max(1).optional(),
        })
      )
      .max(20)
      .optional(),
    experience: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(140),
          organisation: z.string().trim().max(140).nullable().optional(),
          start_date: z.string().max(40).nullable().optional(),
          end_date: z.string().max(40).nullable().optional(),
          description: z.string().trim().max(1000),
          technologies: z.array(z.string().trim().max(60)).max(20).optional(),
          evidence: z.string().max(240).optional(),
          confidence: z.number().min(0).max(1).optional(),
        })
      )
      .max(20)
      .optional(),
    certifications: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(140),
          issuer: z.string().trim().max(140).nullable().optional(),
          evidence: z.string().max(240).optional(),
          confidence: z.number().min(0).max(1).optional(),
        })
      )
      .max(20)
      .optional(),
  })
  .strict();

export const PasteExtractSchema = z
  .object({
    title: z.string().trim().min(2).max(140),
    company: z.string().trim().min(2).max(120),
    description: z.string().trim().min(200).max(20000),
  })
  .strict();

export const PasteJobCreateSchema = z
  .object({
    title: z.string().trim().min(2).max(140),
    company: z.string().trim().min(2).max(120),
    description: z.string().trim().min(200).max(20000),
    url: z
      .string()
      .trim()
      .max(500)
      .optional()
      .refine((v) => !v || safeExternalHref(v) !== null, {
        message: 'Listing URL must start with http:// or https://',
      }),
    city: z.string().trim().max(80).optional(),
    work_mode: z.enum(['remote', 'hybrid', 'onsite', 'unknown']).optional(),
    employment_type: z.enum(['internship', 'full_time', 'unknown']).optional(),
    skills: z.array(z.object({ name: z.string().trim().min(1).max(80), required: z.boolean() })).max(40).optional(),
    grad_years: z.array(z.number().int().min(2000).max(2035)).max(10).optional(),
    degrees: z.array(z.string().trim().max(60)).max(10).optional(),
    branches: z.array(z.string().trim().max(80)).max(10).optional(),
    min_exp: z.number().min(0).max(30).nullable().optional(),
  })
  .strict();

export const ApplicationCreateSchema = z.object({ job_id: z.string().trim().min(1).max(160) }).strict();

export const PrepareKitSchema = z
  .object({
    job_id: z.string().trim().min(1).max(160),
    questions: z.array(z.string().trim().min(1).max(300)).max(8).optional(),
  })
  .strict();

const FactCitedItemSchema = z.object({
  text: z.string().trim().min(1).max(1200),
  fact_ids: z.array(z.string().trim().min(1).max(120)).max(20),
});

export const DraftPatchSchema = z
  .object({
    version: z.number().int().min(1).optional(),
    bullets: z.array(FactCitedItemSchema).max(12).optional(),
    cover_letter: z.object({ paragraphs: z.array(FactCitedItemSchema).max(8) }).optional(),
    answers: z
      .array(
        z.object({
          question: z.string().trim().min(1).max(300),
          text: z.string().trim().min(1).max(1500),
          fact_ids: z.array(z.string().trim().min(1).max(120)).max(20),
        })
      )
      .max(10)
      .optional(),
  })
  .strict();

// Note: override_fact_check intentionally REMOVED per SEC remediation; fact_check.passed must be true.
export const ApproveKitSchema = z
  .object({
    version: z.number().int().min(1).optional(),
  })
  .strict();

export const ApplicationStatusSchema = z
  .object({
    status: z.enum([
      'saved',
      'draft',
      'ready_for_review',
      'approved',
      'applied',
      'interview',
      'offer',
      'rejected',
      'withdrawn',
      'closed',
    ]),
    note: z.string().trim().max(500).optional(),
    confirmed_by_user: z.boolean().optional(),
    outcome_reason: z
      .enum([
        'resume_screen',
        'oa_cutoff',
        'technical_round',
        'system_design',
        'culture_fit',
        'role_closed',
        'compensation_mismatch',
        'withdrawn_by_candidate',
        'other',
      ])
      .nullable()
      .optional(),
    outcome_stage: z
      .enum([
        'applied_no_reply',
        'online_assessment',
        'phone_screen',
        'technical_interview',
        'final_round',
        'offer_stage',
      ])
      .nullable()
      .optional(),
    outcome_note: z.string().trim().max(500).nullable().optional(),
    offer_ctc_lpa: z.number().min(0).max(500).nullable().optional(),
  })
  .strict();

export const ContactCreateSchema = z
  .object({
    company: z.string().trim().min(2).max(120),
    email: z
      .string()
      .trim()
      .email()
      .max(180)
      .refine((v) => validateHeaderSafety(v), { message: 'Invalid characters in email address.' }),
    name: z
      .string()
      .trim()
      .max(120)
      .optional()
      .refine((v) => !v || validateHeaderSafety(v), { message: 'Invalid characters in name.' }),
    role_title: z.string().trim().max(120).optional(),
    source_url: z
      .string()
      .trim()
      .max(500)
      .optional()
      .refine((v) => !v || safeExternalHref(v) !== null, {
        message: 'Source URL must start with http:// or https://',
      }),
    city: z
      .string()
      .trim()
      .max(60)
      .optional()
      .refine((v) => !v || normalizeCity(v) === 'bengaluru', {
        message: 'Recruiter outreach is currently limited to Bengaluru contacts only.',
      }),
  })
  .strict();

export const OutreachPrepareSchema = z
  .object({
    contact_id: z.string().trim().min(1).max(160),
    job_id: z.string().trim().min(1).max(160).optional(),
    channel: z.enum(['email', 'linkedin_note']).optional(),
  })
  .strict();

export const OutreachPatchSchema = z
  .object({
    version: z.number().int().min(1).optional(),
    channel: z.enum(['email', 'linkedin_note']).optional(),
    recipient: z
      .string()
      .trim()
      .email()
      .max(180)
      .refine((v) => validateHeaderSafety(v), { message: 'Newlines prohibited in recipient header.' })
      .optional(),
    subject: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .refine((v) => validateHeaderSafety(v), { message: 'Newlines prohibited in subject header.' })
      .optional(),
    body: z.string().trim().min(1).max(4000).optional(),
  })
  .strict();

export const OutreachMarkSentSchema = z
  .object({
    confirmed_by_user: z.boolean().optional(),
  })
  .strict();

export const OutreachGmailSentSchema = z
  .object({
    confirmed_by_user: z.literal(true),
    gmail_message_id: z.string().trim().min(1).max(200),
    recipient: z
      .string()
      .trim()
      .email()
      .max(180)
      .refine((v) => validateHeaderSafety(v), { message: 'Newlines prohibited in recipient header.' })
      .optional(),
  })
  .strict();

export const ReportCreateSchema = z
  .object({
    target_type: z.enum(['job', 'recruiter_contact', 'match', 'outreach']),
    target_id: z.string().trim().min(1).max(160),
    category: z.string().trim().min(2).max(60),
    description: z.string().trim().max(1500).optional(),
    evidence_url: z
      .string()
      .trim()
      .max(500)
      .optional()
      .refine((v) => !v || safeExternalHref(v) !== null, {
        message: 'Evidence URL must start with http:// or https://',
      }),
  })
  .strict();

export const PublicReportSchema = z
  .object({
    url: z
      .string()
      .trim()
      .min(8)
      .max(500)
      .refine((v) => safeExternalHref(v) !== null, {
        message: 'Listing URL must be a valid http:// or https:// URL.',
      }),
    reason: z.string().trim().min(5).max(1000),
  })
  .strict();

export const AdminResolveReportSchema = z
  .object({
    status: z.enum(['triaged', 'checking', 'needs_admin_review', 'confirmed', 'rejected', 'resolved', 'closed']),
    resolution_note: z.string().trim().max(1000).optional(),
    hide_target_job: z.boolean().optional(),
    invalidate_target_contact: z.boolean().optional(),
  })
  .strict();

export const FollowUpCreateSchema = z
  .object({
    target_kind: z.enum(['application', 'outreach']),
    target_id: z.string().trim().min(1).max(160),
    company: z.string().trim().min(1).max(120),
    role_title: z.string().trim().max(120).nullable().optional(),
    due_days: z.number().int().min(0).max(60).optional(),
    suggested_note: z.string().trim().min(1).max(400),
  })
  .strict();

export const FollowUpUpdateSchema = z
  .object({
    status: z.enum(['pending', 'snoozed', 'completed', 'dismissed']).optional(),
    snooze_days: z.number().int().min(1).max(30).optional(),
    suggested_note: z.string().trim().min(1).max(400).optional(),
  })
  .strict();

export const TailoredResumeCreateSchema = z
  .object({
    resume_id: z.string().uuid().optional(),
  })
  .strict();

export const StarStoryCreateSchema = z
  .object({
    id: z.string().trim().max(120).optional(),
    application_id: z.string().trim().max(160).nullable().optional(),
    title: z.string().trim().min(2).max(140),
    competency: z.string().trim().min(2).max(80),
    situation: z.string().trim().min(5).max(800),
    task: z.string().trim().min(5).max(800),
    action: z.string().trim().min(5).max(1200),
    result: z.string().trim().min(5).max(800),
    reflection: z.string().trim().max(800).optional().default(''),
    fact_ids: z.array(z.string().trim().min(1).max(120)).max(20),
  })
  .strict();

export const AdminSourceCreateSchema = z
  .object({
    source_type: z.enum(['greenhouse', 'lever', 'ashby']),
    board_token: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[a-zA-Z0-9._-]+$/, 'Invalid ATS board token format.'),
    company_name: z.string().trim().min(2).max(120),
    terms_approved: z.boolean(),
    probe_only: z.boolean().optional(),
  })
  .strict();

export const AdminSourcePatchSchema = z
  .object({
    enabled: z.boolean().optional(),
    reset_circuit_breaker: z.boolean().optional(),
  })
  .strict();
