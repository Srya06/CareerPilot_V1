import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { extractText, getDocumentProxy } from 'unpdf';
import { z } from 'zod';
import type {
  ApplicationDraft,
  ApplicationRecord,
  CareerRoadmap,
  FollowUpRecord,
  InterviewPrepPack,
  JobCardView,
  JobEvaluationRecord,
  JobRecord,
  OutreachMessage,
  QualityReport,
  RecruiterContact,
  ResumeEntry,
  ResumeRecord,
  ResumeSkill,
  StarStoryItem,
  TailoredResumeVersion,
} from '../src/types.ts';
import { auditResumeForAts } from '../src/lib/atsAudit.ts';
import { computeCareerGrowthAnalytics } from '../src/lib/careerAnalytics.ts';
import {
  collapseDuplicateJobs,
  computeJobFreshness,
  computePostingLegitimacySignals,
  evaluateJobConstraints,
  extractStructuredRequirements,
  mapRequirementsToCandidateFacts,
} from '../src/lib/jobIntelligence.ts';
import { canonicalizeSkill, computeMatch, normalizeCity } from '../src/lib/matching.ts';
import {
  MAX_RESUME_BYTES,
  validatePdfBuffer,
  validatePdfPageCount,
  verifyKitClaimsDeterministic,
  verifyOutreachClaims,
  verifyStarStoryClaims,
} from '../src/lib/resumeGuard.ts';
import {
  validateApplicationTransition,
  validateOutreachTransition,
} from '../src/lib/stateMachines.ts';
import { safeExternalHref } from '../src/lib/urlSafety.ts';
import { createAuthMiddlewares, signDemoToken, type AuthenticatedRequest } from './auth.ts';
import { getRuntimeConfig, type RuntimeConfig } from './config.ts';
import { correlationMiddleware, logEvent } from './logger.ts';
import {
  AIBudgetExceededError,
  AIPrivacyViolationError,
  AIUnavailableError,
  evaluateJobDeepViaWorkflow,
  extractJobDetailsViaProvider,
  generateCareerRoadmapViaWorkflow,
  generateInterviewPrepViaWorkflow,
  generateKitViaWorkflow,
  generateOutreachViaProvider,
  generateTailoredResumeViaWorkflow,
  inferCandidateNameFromText,
  parseResumeViaWorkflow,
} from './gemini.ts';
import type { LLMProvider } from './ai/provider.ts';
import {
  discoverLiveHrContactsFromJobs,
  ensureLiveJobsWarmup,
  extractSkillsFromDescription,
  probeAtsBoardSource,
  runIngestionCycle,
  verifyJobUrlLiveness,
} from './ingestion.ts';
import { generateTailoredResumePdf } from './pdfGenerator.ts';
import {
  IsolatedDevMemoryRepository,
  RepositoryError,
  createRepository,
  type CareerRepository,
} from './repository.ts';
import {
  corsAllowlistMiddleware,
  rateLimitMiddleware,
  runWithIdempotency,
  securityHeadersMiddleware,
} from './securityMiddleware.ts';
import {
  createResumeSignedUrl,
  getPublicSupabaseConfig,
  isSupabaseEnvConfigured,
  uploadResumePdfStrict,
} from './supabaseSync.ts';
import { createV2OsRouter } from './v2OsRouter.ts';
import {
  AdminResolveReportSchema,
  AdminSourceCreateSchema,
  AdminSourcePatchSchema,
  ApplicationCreateSchema,
  ApplicationStatusSchema,
  ApproveKitSchema,
  ConsentSchema,
  ContactCreateSchema,
  DraftPatchSchema,
  FollowUpCreateSchema,
  FollowUpUpdateSchema,
  OnboardingStepSchema,
  OutreachGmailSentSchema,
  OutreachMarkSentSchema,
  OutreachPatchSchema,
  OutreachPrepareSchema,
  PasteExtractSchema,
  PasteJobCreateSchema,
  PreferencesUpdateSchema,
  PrepareKitSchema,
  ProfileUpdateSchema,
  PublicReportSchema,
  ReportCreateSchema,
  ResumeConfirmSchema,
  SettingsUpdateSchema,
  StarStoryCreateSchema,
  TailoredResumeCreateSchema,
} from './validation.ts';

export interface AppDependencies {
  config?: RuntimeConfig;
  repo?: CareerRepository;
  provider?: LLMProvider;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_RESUME_BYTES + 1024 },
});

function parseBody<T>(
  schema: z.ZodType<T>,
  body: unknown,
  res: Response
): T | null {
  const result = schema.safeParse(body);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    res.status(422).json({
      detail: firstIssue ? `${firstIssue.path.join('.') || 'body'}: ${firstIssue.message}` : 'Validation error.',
      code: 'validation_error',
    });
    return null;
  }
  return result.data;
}

function asyncHandler(
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req as AuthenticatedRequest, res, next)).catch(next);
  };
}

export function createApiRouter(deps: AppDependencies = {}): express.Router {
  const getConfig = () => deps.config ?? getRuntimeConfig();
  const singletonRepo = deps.repo ?? createRepository(getConfig());
  const getRepo = () => singletonRepo;
  const { requireAuth, requireAdmin, requireInternalSecret } = createAuthMiddlewares(getRepo, getConfig);

  const router = express.Router();
  router.use(express.json({ limit: '2mb' }));

  // Health Check
  router.get(
    '/health',
    asyncHandler(async (req, res) => {
      const cfg = getConfig();
      const repo = getRepo();
      const force = req.query.refresh === '1';
      const health = await repo.healthCheck(force);
      const [jobsCount, lastIngestionAt] = health.ok
        ? await Promise.all([repo.countPublicActiveJobs(), repo.getLastIngestionAt()])
        : [0, null];

      const status = health.ok ? 'ok' : 'degraded';
      res.status(health.ok ? 200 : 503).json({
        status,
        version: '1.0.0',
        storage_mode: repo.mode,
        gemini_configured: cfg.geminiConfigured,
        supabase_configured: isSupabaseEnvConfigured(cfg),
        supabase_schema_ready: health.dbReady,
        jobs_count: jobsCount,
        last_ingestion_at: lastIngestionAt,
        detail: health.detail,
      });
    })
  );

  // Read-only static DDL helper for initial Supabase SQL setup (contains zero secrets/PII)
  router.get('/setup/schema-sql', (_req, res) => {
    const schemaPath = path.resolve(process.cwd(), 'supabase/schema.sql');
    if (!fs.existsSync(schemaPath)) {
      res.status(404).json({ detail: 'Schema SQL file not found.', code: 'not_found' });
      return;
    }
    const sql = fs.readFileSync(schemaPath, 'utf8');
    const v2Path = path.resolve(process.cwd(), 'supabase/migrations/002_careerpilot_v2.sql');
    const v2Sql = fs.existsSync(v2Path) ? fs.readFileSync(v2Path, 'utf8') : null;
    res.json({
      path: 'supabase/schema.sql',
      sql,
      v2_path: v2Sql ? 'supabase/migrations/002_careerpilot_v2.sql' : null,
      v2_sql: v2Sql,
    });
  });

  // Public Supabase client config + Demo flag
  let cachedGoogleEnabled: { value: boolean | null; expiresAt: number } | null = null;
  router.get('/auth/config', async (_req, res) => {
    const cfg = getConfig();
    const pub = getPublicSupabaseConfig(cfg);
    let googleOauthEnabled: boolean | null = null;

    if (pub.supabaseUrl && pub.supabasePublishableKey) {
      const now = Date.now();
      if (cachedGoogleEnabled && cachedGoogleEnabled.expiresAt > now) {
        googleOauthEnabled = cachedGoogleEnabled.value;
      } else {
        try {
          const settingsRes = await fetch(`${pub.supabaseUrl.replace(/\/$/, '')}/auth/v1/settings`, {
            headers: { apikey: pub.supabasePublishableKey },
            signal: AbortSignal.timeout(2000),
          });
          if (settingsRes.ok) {
            const json = (await settingsRes.json()) as { external?: Record<string, unknown> };
            googleOauthEnabled = Boolean(json.external?.google);
          }
        } catch {
          googleOauthEnabled = null;
        }
        cachedGoogleEnabled = { value: googleOauthEnabled, expiresAt: now + 60_000 };
      }
    }

    res.json({
      supabase_configured: Boolean(pub.supabaseUrl && pub.supabasePublishableKey),
      supabase_url: pub.supabaseUrl,
      supabase_publishable_key: pub.supabasePublishableKey,
      demo_auth_enabled: cfg.demoAuthEnabled && !cfg.isProd,
      google_oauth_enabled: googleOauthEnabled,
      feature_flags: cfg.featureFlags,
    });
  });

  // Public report form endpoint (rate limited 20/day per IP)
  router.post(
    '/public-reports',
    rateLimitMiddleware(getRepo, { prefix: 'public_reports', limit: 20, windowSeconds: 86400, scope: 'ip' }),
    asyncHandler(async (req, res) => {
      const data = parseBody(PublicReportSchema, req.body, res);
      if (!data) return;
      const safeUrl = safeExternalHref(data.url);
      if (!safeUrl) {
        res.status(422).json({ detail: 'Invalid listing URL.', code: 'validation_error' });
        return;
      }
      const record = {
        id: crypto.randomUUID(),
        url: safeUrl.slice(0, 500),
        reason: data.reason.slice(0, 1000),
        created_at: new Date().toISOString(),
      };
      await getRepo().createPublicReport(record);
      res.status(202).json({ id: record.id, status: 'submitted' });
    })
  );

  // Dev/Test Demo Auth ONLY — hard-blocked (404) in production or when ENABLE_DEMO_AUTH=false
  router.post(
    '/auth/demo',
    rateLimitMiddleware(getRepo, { prefix: 'auth_demo', limit: 10, windowSeconds: 3600, scope: 'ip' }),
    asyncHandler(async (req, res) => {
      const cfg = getConfig();
      if (cfg.isProd || !cfg.demoAuthEnabled) {
        res.status(404).json({ detail: 'Not found.', code: 'not_found' });
        return;
      }
      const emailRaw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const cleanEmail = emailRaw || `guest-${crypto.randomUUID().slice(0, 6)}@guest.local`;
      const userId = crypto.randomUUID();
      await getRepo().ensureUser(userId, cleanEmail);
      const token = signDemoToken(userId, cleanEmail, cfg);
      res.json({ token, user_id: userId, email: cleanEmail, onboarded: false });
    })
  );

  // Internal Scheduled Ingestion endpoint (authenticated with timing-safe X-Internal-Secret)
  router.post(
    '/internal/ingest',
    requireInternalSecret,
    asyncHandler(async (_req, res) => {
      const summary = await runIngestionCycle(getRepo(), 'scheduled_internal');
      res.json(summary);
    })
  );

  // User Session Info
  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId, email } = req.user!;
      const repo = getRepo();
      const [profile, consents] = await Promise.all([repo.ensureUser(userId, email), repo.getConsents(userId)]);
      res.json({
        user_id: userId,
        email: profile.email,
        onboarded: Boolean(profile.onboarded_at),
        onboarding_step: profile.onboarding_step,
        role: profile.role,
        consents,
      });
    })
  );

  router.post(
    '/consents',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = parseBody(ConsentSchema, req.body, res);
      if (!data) return;
      const record = await getRepo().grantConsent(req.user!.userId, data.kind, data.version ?? '2026-12');
      res.status(201).json(record);
    })
  );

  router.get(
    '/profile',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId, email } = req.user!;
      const repo = getRepo();
      const profile = await repo.ensureUser(userId, email);
      const [preferences, settings, skills, entries, resumes] = await Promise.all([
        repo.getPreferences(userId),
        repo.getSettings(userId),
        repo.listConfirmedSkills(userId),
        repo.listConfirmedEntries(userId),
        repo.listResumes(userId),
      ]);
      res.json({ profile, preferences, settings, skills, entries, resumes });
    })
  );

  router.put(
    '/profile',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = parseBody(ProfileUpdateSchema, req.body, res);
      if (!data) return;
      const updated = await getRepo().updateProfile(req.user!.userId, data);
      res.json(updated);
    })
  );

  router.put(
    '/preferences',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = parseBody(PreferencesUpdateSchema, req.body, res);
      if (!data) return;
      const updated = await getRepo().updatePreferences(req.user!.userId, data);
      res.json(updated);
    })
  );

  router.put(
    '/onboarding',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = parseBody(OnboardingStepSchema, req.body, res);
      if (!data) return;
      const out = await getRepo().updateOnboardingStep(req.user!.userId, data.step);
      res.json(out);
    })
  );

  router.get(
    '/settings',
    requireAuth,
    asyncHandler(async (req, res) => {
      const settings = await getRepo().getSettings(req.user!.userId);
      res.json(settings);
    })
  );

  router.put(
    '/settings',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = parseBody(SettingsUpdateSchema, req.body, res);
      if (!data) return;
      const updated = await getRepo().updateSettings(req.user!.userId, data);
      res.json(updated);
    })
  );

  // Resumes (M04): PDF / Text -> Private Storage + LangGraph Workflow Parsing + Signed URLs
  router.get(
    '/resumes',
    requireAuth,
    asyncHandler(async (req, res) => {
      const items = await getRepo().listResumes(req.user!.userId);
      res.json({ items });
    })
  );

  router.get(
    '/resumes/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const r = await getRepo().getResume(req.user!.userId, req.params.id);
      if (!r) {
        res.status(404).json({ detail: 'Resume not found.', code: 'not_found' });
        return;
      }
      res.json(r);
    })
  );

  router.get(
    '/resumes/:id/signed-url',
    requireAuth,
    asyncHandler(async (req, res) => {
      const cfg = getConfig();
      const r = await getRepo().getResume(req.user!.userId, req.params.id);
      if (!r) {
        res.status(404).json({ detail: 'Resume not found.', code: 'not_found' });
        return;
      }
      if (!r.storage_path) {
        res.status(404).json({ detail: 'No stored PDF binary exists for this resume.', code: 'not_found' });
        return;
      }
      const signedUrl = await createResumeSignedUrl(r.storage_path, 300, cfg);
      if (!signedUrl) {
        res.status(503).json({ detail: 'Unable to mint short-lived signed download URL.', code: 'storage_unavailable' });
        return;
      }
      res.json({ signed_url: signedUrl, expires_in_seconds: 300 });
    })
  );

  router.get(
    '/resumes/:id/ats-audit',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      const resume = await repo.getResume(userId, req.params.id);
      if (!resume) {
        res.status(404).json({ detail: 'Resume not found.', code: 'not_found' });
        return;
      }
      const jobId = typeof req.query.job_id === 'string' ? req.query.job_id : null;
      const [skills, entries, targetJob] = await Promise.all([
        repo.listConfirmedSkills(userId),
        repo.listConfirmedEntries(userId),
        jobId ? repo.getJob(userId, jobId) : Promise.resolve(null),
      ]);
      const audit = auditResumeForAts({
        resume,
        skills,
        entries,
        targetJobSkills: targetJob?.skills ?? [],
      });
      res.json(audit);
    })
  );

  router.delete(
    '/resumes/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const ok = await getRepo().deleteResume(req.user!.userId, req.params.id);
      if (!ok) {
        res.status(404).json({ detail: 'Resume not found.', code: 'not_found' });
        return;
      }
      res.status(204).end();
    })
  );

  const handleResumeUploadMiddleware: express.RequestHandler = (req, res, next) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({ detail: 'Resume file exceeds the 5 MB limit.', code: 'file_too_large' });
          return;
        }
        res.status(422).json({
          detail: err instanceof Error ? err.message : 'Unable to receive uploaded file.',
          code: 'validation_error',
        });
        return;
      }
      next();
    });
  };

  router.post(
    '/resumes',
    requireAuth,
    rateLimitMiddleware(getRepo, { prefix: 'resumes_upload', limit: 5, windowSeconds: 3600, scope: 'user' }),
    handleResumeUploadMiddleware,
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      const cfg = getConfig();

      if (!(await repo.hasRequiredConsents(userId))) {
        res.status(403).json({
          detail: '18+ age and resume processing consents are required before uploading a resume.',
          code: 'consent_required',
        });
        return;
      }

      const file = req.file;
      let rawTextInput = typeof req.body?.raw_text === 'string' ? req.body.raw_text.trim() : '';
      if (!file && !rawTextInput) {
        res.status(422).json({ detail: 'Upload a PDF file (<= 5 MB, <= 10 pages) or paste resume text.', code: 'validation_error' });
        return;
      }

      let pdfBase64: string | undefined;
      let filename = 'Pasted_Resume.txt';
      let sizeBytes = Buffer.byteLength(rawTextInput, 'utf8');
      let pageCount: number | null = null;
      let sha256: string | null = rawTextInput ? crypto.createHash('sha256').update(rawTextInput).digest('hex') : null;

      if (file) {
        const check = validatePdfBuffer(new Uint8Array(file.buffer), file.originalname);
        if (!check.ok) {
          const status = check.code === 'file_too_large' ? 413 : check.code === 'unsupported_file' ? 415 : 422;
          res.status(status).json({ detail: check.detail, code: check.code });
          return;
        }
        filename = file.originalname;
        sizeBytes = file.size;
        sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');

        try {
          const pdfDoc = await getDocumentProxy(new Uint8Array(file.buffer));
          pageCount = pdfDoc.numPages ?? null;
          const pageCheck = validatePdfPageCount(pageCount ?? 1);
          if (!pageCheck.ok) {
            res.status(422).json({ detail: pageCheck.detail, code: pageCheck.code });
            return;
          }
          if (!rawTextInput) {
            const { text } = await extractText(pdfDoc, { mergePages: true });
            const extracted = Array.isArray(text) ? text.join('\n') : String(text ?? '');
            if (extracted.trim().length > 0) rawTextInput = extracted.trim();
          }
        } catch {
          // Malformed text table or scanned image PDF without text layer
        }
        pdfBase64 = file.buffer.toString('base64');
      }

      const existingList = await repo.listResumes(userId);
      const resumeId = crypto.randomUUID();
      const now = new Date().toISOString();
      let storagePath: string | null = null;
      let signedUrl: string | null = null;

      if (file) {
        if (repo.mode === 'supabase') {
          const up = await uploadResumePdfStrict(userId, resumeId, file.buffer, cfg);
          if (!up.ok) {
            res.status(503).json({
              detail: 'Private resume storage upload failed; metadata write aborted.',
              code: 'storage_upload_failed',
            });
            return;
          }
          storagePath = up.storagePath;
          signedUrl = up.signedUrl;
        } else if (repo instanceof IsolatedDevMemoryRepository) {
          storagePath = `${userId}/${resumeId}.pdf`;
          repo.storeDevPdf(storagePath, file.buffer);
        }
      }

      try {
        const workflowOut = await parseResumeViaWorkflow({
          repo,
          cfg,
          provider: deps.provider,
          userId,
          resumeId,
          rawText: rawTextInput,
          pdfBase64,
        });

        const extractedName = rawTextInput ? inferCandidateNameFromText(rawTextInput) : null;
        const profile = await repo.getProfile(userId);
        if (extractedName && profile && !profile.full_name) {
          await repo.updateProfile(userId, { full_name: extractedName });
        }

        const record: ResumeRecord = {
          id: resumeId,
          user_id: userId,
          filename,
          size_bytes: sizeBytes,
          storage_path: storagePath,
          sha256,
          page_count: pageCount,
          signed_url: signedUrl,
          parse_status: 'needs_review',
          version: existingList.length + 1,
          raw_text: rawTextInput,
          parsed: workflowOut.payload,
          error_code: null,
          confirmed_at: null,
          is_current: false,
          provenance: workflowOut.provenance,
          created_at: now,
        };
        await repo.createResume(record);
        res.status(202).json({ ...record, extracted_name: extractedName });
      } catch (err) {
        const errorCode =
          err instanceof AIPrivacyViolationError ||
          err instanceof AIBudgetExceededError ||
          err instanceof AIUnavailableError
            ? err.code
            : 'parse_failed';
        const status =
          err instanceof AIPrivacyViolationError
            ? 403
            : err instanceof AIBudgetExceededError
            ? 429
            : file && !rawTextInput
            ? 422
            : err instanceof AIUnavailableError
            ? 503
            : 422;

        const failedRecord: ResumeRecord = {
          id: resumeId,
          user_id: userId,
          filename,
          size_bytes: sizeBytes,
          storage_path: storagePath,
          sha256,
          page_count: pageCount,
          parse_status: 'failed',
          version: existingList.length + 1,
          raw_text: rawTextInput,
          parsed: null,
          error_code: errorCode,
          confirmed_at: null,
          is_current: false,
          created_at: now,
        };
        await repo.createResume(failedRecord);
        res.status(status).json({
          detail: err instanceof Error ? err.message : 'Unable to parse resume.',
          code: errorCode,
          resume: failedRecord,
        });
      }
    })
  );

  router.post(
    '/resumes/:id/retry',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      const cfg = getConfig();
      const target = await repo.getResume(userId, req.params.id);
      if (!target) {
        res.status(404).json({ detail: 'Resume not found.', code: 'not_found' });
        return;
      }
      const workflowOut = await parseResumeViaWorkflow({
        repo,
        cfg,
        provider: deps.provider,
        userId,
        resumeId: target.id,
        rawText: target.raw_text,
      });
      const updated = await repo.updateResume(userId, target.id, {
        parse_status: 'needs_review',
        parsed: workflowOut.payload,
        error_code: null,
        provenance: workflowOut.provenance,
      });
      res.json(updated);
    })
  );

  router.post(
    '/resumes/:id/confirm',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      const target = await repo.getResume(userId, req.params.id);
      if (!target) {
        res.status(404).json({ detail: 'Resume not found.', code: 'not_found' });
        return;
      }
      const data = parseBody(ResumeConfirmSchema, req.body, res);
      if (!data) return;

      const confirmedSkills: ResumeSkill[] = (data.skills ?? []).map((sk) => ({
        id: crypto.randomUUID(),
        resume_id: target.id,
        name: sk.name.trim(),
        canonical_name: canonicalizeSkill(sk.name),
        category: sk.category || 'Technical',
        evidence: sk.evidence || 'User-confirmed skill',
        confidence: sk.confidence ?? 1,
        confirmed: true,
      }));

      const confirmedEntries: ResumeEntry[] = [
        ...(data.education ?? []).map((ed) => ({
          id: crypto.randomUUID(),
          resume_id: target.id,
          kind: 'education' as const,
          title: [ed.degree, ed.branch].filter(Boolean).join(' in ') || 'Education',
          organisation: ed.institution ?? null,
          description: ed.grad_year ? `Graduation year: ${ed.grad_year}` : '',
          technologies: [],
          start_date: null,
          end_date: ed.grad_year ? String(ed.grad_year) : null,
          evidence: ed.evidence || 'User-confirmed education',
          confidence: ed.confidence ?? 1,
          confirmed: true,
        })),
        ...(data.projects ?? []).map((pr) => ({
          id: crypto.randomUUID(),
          resume_id: target.id,
          kind: 'project' as const,
          title: pr.title,
          organisation: null,
          description: pr.description,
          technologies: (pr.technologies ?? []).map(canonicalizeSkill),
          start_date: null,
          end_date: null,
          evidence: pr.evidence || pr.description.slice(0, 120),
          confidence: pr.confidence ?? 1,
          confirmed: true,
        })),
        ...(data.experience ?? []).map((ex) => ({
          id: crypto.randomUUID(),
          resume_id: target.id,
          kind: 'experience' as const,
          title: ex.title,
          organisation: ex.organisation ?? null,
          description: ex.description,
          technologies: (ex.technologies ?? []).map(canonicalizeSkill),
          start_date: ex.start_date ?? null,
          end_date: ex.end_date ?? null,
          evidence: ex.evidence || ex.description.slice(0, 120),
          confidence: ex.confidence ?? 1,
          confirmed: true,
        })),
        ...(data.certifications ?? []).map((ce) => ({
          id: crypto.randomUUID(),
          resume_id: target.id,
          kind: 'certification' as const,
          title: ce.title,
          organisation: ce.issuer ?? null,
          description: ce.issuer ? `Issued by ${ce.issuer}` : '',
          technologies: [],
          start_date: null,
          end_date: null,
          evidence: ce.evidence || ce.title,
          confidence: ce.confidence ?? 1,
          confirmed: true,
        })),
      ];

      const firstEdu = (data.education ?? [])[0];
      const out = await repo.confirmResume(userId, target.id, {
        skills: confirmedSkills,
        entries: confirmedEntries,
        profilePatch: {
          full_name: data.full_name,
          degree: data.degree !== undefined ? data.degree : firstEdu?.degree ?? undefined,
          branch: data.branch !== undefined ? data.branch : firstEdu?.branch ?? undefined,
          institution: data.institution !== undefined ? data.institution : firstEdu?.institution ?? undefined,
          grad_year: data.grad_year !== undefined ? data.grad_year : firstEdu?.grad_year ?? undefined,
          experience_years: data.experience_years,
        },
      });
      res.json(out);
    })
  );

  router.post(
    '/resumes/manual-confirm',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      const data = parseBody(ResumeConfirmSchema, req.body, res);
      if (!data) return;

      const existing = await repo.listResumes(userId);
      const now = new Date().toISOString();
      const resumeId = crypto.randomUUID();
      await repo.createResume({
        id: resumeId,
        user_id: userId,
        filename: 'Manual_Confirmed_Profile.txt',
        size_bytes: 0,
        parse_status: 'confirmed',
        version: existing.length + 1,
        raw_text: '',
        parsed: null,
        error_code: null,
        confirmed_at: now,
        is_current: true,
        provenance: 'user_edited',
        created_at: now,
      });

      const confirmedSkills: ResumeSkill[] = (data.skills ?? []).map((sk) => ({
        id: crypto.randomUUID(),
        resume_id: resumeId,
        name: sk.name.trim(),
        canonical_name: canonicalizeSkill(sk.name),
        category: sk.category || 'Technical',
        evidence: sk.evidence || 'User-entered skill',
        confidence: 1,
        confirmed: true,
      }));
      const confirmedEntries: ResumeEntry[] = [
        ...(data.projects ?? []).map((pr) => ({
          id: crypto.randomUUID(),
          resume_id: resumeId,
          kind: 'project' as const,
          title: pr.title,
          organisation: null,
          description: pr.description,
          technologies: (pr.technologies ?? []).map(canonicalizeSkill),
          start_date: null,
          end_date: null,
          evidence: pr.description.slice(0, 120),
          confidence: 1,
          confirmed: true,
        })),
        ...(data.experience ?? []).map((ex) => ({
          id: crypto.randomUUID(),
          resume_id: resumeId,
          kind: 'experience' as const,
          title: ex.title,
          organisation: ex.organisation ?? null,
          description: ex.description,
          technologies: (ex.technologies ?? []).map(canonicalizeSkill),
          start_date: ex.start_date ?? null,
          end_date: ex.end_date ?? null,
          evidence: ex.description.slice(0, 120),
          confidence: 1,
          confirmed: true,
        })),
      ];

      const out = await repo.confirmResume(userId, resumeId, {
        skills: confirmedSkills,
        entries: confirmedEntries,
        profilePatch: {
          full_name: data.full_name,
          degree: data.degree ?? undefined,
          branch: data.branch ?? undefined,
          institution: data.institution ?? undefined,
          grad_year: data.grad_year ?? undefined,
          experience_years: data.experience_years,
        },
      });
      res.status(201).json(out);
    })
  );

  // Jobs Feed + Pagination (<= 50/page) + Deterministic Match Scoring
  router.get(
    '/jobs',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId, email } = req.user!;
      const repo = getRepo();
      const profile = await repo.ensureUser(userId, email);

      let activeJobsRaw = await repo.listActiveJobs(userId);
      if (activeJobsRaw.length === 0 && getConfig().nodeEnv !== 'test') {
        await ensureLiveJobsWarmup(repo);
        activeJobsRaw = await repo.listActiveJobs(userId);
      }

      const [prefs, skills, entries, apps] = await Promise.all([
        repo.getPreferences(userId),
        repo.listConfirmedSkills(userId),
        repo.listConfirmedEntries(userId),
        repo.listApplications(userId),
      ]);

      const q = String(req.query.q ?? '').trim().toLowerCase();
      const city = String(req.query.city ?? '').trim();
      const workMode = String(req.query.work_mode ?? '').trim();
      const empType = String(req.query.employment_type ?? '').trim();
      const source = String(req.query.source ?? '').trim();
      const dedup = req.query.dedup === '1' || req.query.dedup === 'true';
      const maxAgeDaysRaw = req.query.max_age_days ? Number(req.query.max_age_days) : null;
      const minScoreRaw = req.query.min_score ? Number(req.query.min_score) : null;
      const sort = String(req.query.sort ?? 'match');
      const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
      const pageSize = Math.min(50, Math.max(1, Number.parseInt(String(req.query.page_size ?? '20'), 10) || 20));

      const baseJobs = dedup ? collapseDuplicateJobs(activeJobsRaw) : activeJobsRaw;

      const prefRoles = (prefs.roles ?? []).map((r) => r.toLowerCase());
      const wantsManagerOrLead = prefRoles.some((r) => /\b(manager|lead|product)\b/i.test(r));

      const computeRankWeight = (job: JobCardView): number => {
        const base = job.score ?? 0;
        const titleLower = job.title.toLowerCase();
        const descLower = job.description.toLowerCase();
        let roleBoost = 0;
        for (const r of prefRoles) {
          const tokens = r.split(/[\s/&]+/).filter((t) => t.length >= 2);
          const matched = tokens.filter((t) =>
            new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(titleLower)
          ).length;
          if (tokens.length > 0 && matched === tokens.length) roleBoost = Math.max(roleBoost, 55);
          else if (matched > 0) roleBoost = Math.max(roleBoost, 28);
          else if (tokens.some((t) => descLower.includes(t))) roleBoost = Math.max(roleBoost, 10);
        }
        const isSenior =
          /\b(manager|senior|sr\.?|staff|lead|architect|director|vp|principal|head|iii|iv|ii)\b/i.test(titleLower) &&
          !/\b(intern|fresher|junior|trainee|graduate)\b/i.test(titleLower);
        const seniorityPenalty = !wantsManagerOrLead && isSenior ? -45 : 0;
        const earlyCareerBoost = /\b(intern|internship|fresher|junior|associate|sde[- ]?1|graduate|entry)\b/i.test(titleLower) ? 18 : 0;
        return base + roleBoost + earlyCareerBoost + seniorityPenalty;
      };

      let items: JobCardView[] = baseJobs.map((job) => {
        const match = computeMatch({
          profile,
          preferences: prefs,
          confirmedSkills: skills,
          confirmedEntries: entries,
          job,
        });
        const app = apps.find((a) => a.job_id === job.id);
        const freshness = computeJobFreshness(job.posted_at, job.first_seen_at);
        const requirements = job.requirements?.length
          ? job.requirements
          : extractStructuredRequirements(job.description, job.skills);
        const legitimacy =
          job.legitimacy_signals?.length
            ? job.legitimacy_signals
            : computePostingLegitimacySignals(job).signals;

        return {
          ...job,
          freshness_band: freshness.band,
          freshness_age_days: freshness.ageDays,
          requirements,
          legitimacy_signals: legitimacy,
          score: match.score,
          eligibility: match.eligibility,
          reasons: match.reasons,
          application_status: app?.status ?? null,
          application_id: app?.id ?? null,
          match,
        };
      });

      if (q) {
        items = items.filter(
          (j) =>
            j.title.toLowerCase().includes(q) ||
            j.company.toLowerCase().includes(q) ||
            j.description.toLowerCase().includes(q) ||
            j.skills.some((s) => s.name.toLowerCase().includes(q))
        );
      }
      if (city) {
        const targetCity = normalizeCity(city);
        items = items.filter((j) => normalizeCity(j.city) === targetCity);
      }
      if (workMode) items = items.filter((j) => j.work_mode === workMode);
      if (empType) items = items.filter((j) => j.employment_type === empType);
      if (source) items = items.filter((j) => j.source_type === source);
      if (minScoreRaw !== null && !Number.isNaN(minScoreRaw)) {
        items = items.filter((j) => (j.score ?? -1) >= minScoreRaw);
      }
      if (maxAgeDaysRaw !== null && !Number.isNaN(maxAgeDaysRaw) && maxAgeDaysRaw > 0) {
        items = items.filter(
          (j) => j.freshness_age_days != null && j.freshness_age_days <= maxAgeDaysRaw
        );
      }

      if (sort === 'recent') {
        items.sort((a, b) => (b.posted_at ?? '').localeCompare(a.posted_at ?? ''));
      } else {
        items.sort((a, b) => computeRankWeight(b) - computeRankWeight(a));
      }

      const total = items.length;
      const start = (page - 1) * pageSize;
      const paged = items.slice(start, start + pageSize);

      res.json({
        items: paged,
        total,
        page,
        page_size: pageSize,
        has_more: start + pageSize < total,
      });
    })
  );

  router.post(
    '/jobs/ingest',
    requireAuth,
    rateLimitMiddleware(getRepo, { prefix: 'manual_ingest', limit: 6, windowSeconds: 3600, scope: 'user' }),
    asyncHandler(async (_req, res) => {
      const summary = await runIngestionCycle(getRepo(), 'manual');
      res.json({
        ...summary,
        fetched_count: summary.fetched,
        inserted_count: summary.inserted,
        updated_count: summary.updated,
        expired_count: summary.expired,
        sources_json: summary.sources_checked,
      });
    })
  );

  router.post(
    '/jobs/paste/extract',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = parseBody(PasteExtractSchema, req.body, res);
      if (!data) return;
      try {
        const extracted = await extractJobDetailsViaProvider({
          repo: getRepo(),
          cfg: getConfig(),
          provider: deps.provider,
          userId: req.user!.userId,
          ...data,
        });
        res.json({ extracted, method: 'gemini' });
      } catch (err) {
        const fallbackSkills = extractSkillsFromDescription(data.description);
        res.json({
          extracted: {
            skills: fallbackSkills.map((s) => ({ name: s.name, required: s.required })),
            grad_years: [],
            degrees: [],
            branches: [],
            min_exp: null,
            max_exp: null,
            work_mode: 'unknown',
            employment_type: 'unknown',
          },
          method: 'heuristic_fallback',
          warning: err instanceof Error ? err.message : 'AI extraction unavailable',
        });
      }
    })
  );

  router.post(
    '/jobs/paste',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId, email } = req.user!;
      const repo = getRepo();
      const data = parseBody(PasteJobCreateSchema, req.body, res);
      if (!data) return;

      const profile = await repo.ensureUser(userId, email);
      const now = new Date().toISOString();
      const job: JobRecord = {
        id: `pasted-${crypto.randomUUID()}`,
        source_id: null,
        source_name: 'Added by you',
        source_type: 'pasted',
        owner_user_id: userId,
        external_id: crypto.randomUUID(),
        company: data.company,
        title: data.title,
        description: data.description,
        city: data.city || null,
        country: 'India',
        work_mode: data.work_mode ?? 'unknown',
        employment_type: data.employment_type ?? 'unknown',
        min_exp: data.min_exp ?? null,
        max_exp: null,
        grad_years: data.grad_years ?? [],
        degrees: data.degrees ?? [],
        branches: data.branches ?? [],
        salary_text: null,
        url: data.url ? safeExternalHref(data.url) : null,
        posted_at: now,
        last_verified_at: now,
        missed_cycles: 0,
        status: 'active',
        skills: (data.skills ?? []).map((s) => ({
          name: s.name.trim(),
          canonical_name: canonicalizeSkill(s.name),
          required: Boolean(s.required),
        })),
      };
      await repo.createPastedJob(job);

      const [prefs, skills, entries] = await Promise.all([
        repo.getPreferences(userId),
        repo.listConfirmedSkills(userId),
        repo.listConfirmedEntries(userId),
      ]);
      const match = computeMatch({ profile, preferences: prefs, confirmedSkills: skills, confirmedEntries: entries, job });
      res.status(201).json({ job, match });
    })
  );

  router.get(
    '/jobs/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId, email } = req.user!;
      const repo = getRepo();
      const job = await repo.getJob(userId, req.params.id);
      if (!job) {
        res.status(404).json({ detail: 'Job not found.', code: 'not_found' });
        return;
      }
      const [profile, prefs, skills, entries, apps, facts, evaluation] = await Promise.all([
        repo.ensureUser(userId, email),
        repo.getPreferences(userId),
        repo.listConfirmedSkills(userId),
        repo.listConfirmedEntries(userId),
        repo.listApplications(userId),
        repo.buildCandidateFacts(userId),
        repo.getJobEvaluation(userId, job.id),
      ]);
      const match = computeMatch({ profile, preferences: prefs, confirmedSkills: skills, confirmedEntries: entries, job });
      const app = apps.find((a) => a.job_id === job.id);
      const freshness = computeJobFreshness(job.posted_at, job.first_seen_at);
      const requirements = job.requirements?.length
        ? job.requirements
        : extractStructuredRequirements(job.description, job.skills);
      const requirementProofs = mapRequirementsToCandidateFacts(
        requirements,
        facts,
        skills.map((s) => s.canonical_name)
      );
      const legitimacy = computePostingLegitimacySignals(job);
      const constraints = evaluateJobConstraints(profile, job);

      res.json({
        ...job,
        freshness_band: freshness.band,
        freshness_age_days: freshness.ageDays,
        requirements,
        legitimacy_signals: legitimacy.signals,
        requirement_proofs: requirementProofs,
        advisories: constraints.advisories,
        evaluation_confidence: constraints.evaluationConfidence,
        evaluation,
        score: match.score,
        eligibility: match.eligibility,
        reasons: match.reasons,
        match,
        application_status: app?.status ?? null,
        application_id: app?.id ?? null,
      });
    })
  );

  router.post(
    '/jobs/:id/verify-liveness',
    requireAuth,
    rateLimitMiddleware(getRepo, { prefix: 'job_liveness', limit: 30, windowSeconds: 3600, scope: 'user' }),
    asyncHandler(async (req, res) => {
      const repo = getRepo();
      const job = await repo.getJob(req.user!.userId, req.params.id);
      if (!job) {
        res.status(404).json({ detail: 'Job not found.', code: 'not_found' });
        return;
      }
      if (!job.url) {
        res.status(422).json({ detail: 'No external apply URL to verify.', code: 'validation_error' });
        return;
      }
      const check = await verifyJobUrlLiveness(job.url);
      await repo.updateJobLiveness(job.id, check.status, check.checked_at);
      res.json({
        ...check,
        job: { ...job, liveness_status: check.status, liveness_checked_at: check.checked_at },
      });
    })
  );

  router.get(
    '/jobs/:id/evaluation',
    requireAuth,
    asyncHandler(async (req, res) => {
      const evalRec = await getRepo().getJobEvaluation(req.user!.userId, req.params.id);
      res.json({ evaluation: evalRec });
    })
  );

  router.post(
    '/jobs/:id/evaluation',
    requireAuth,
    rateLimitMiddleware(getRepo, { prefix: 'job_eval', limit: 25, windowSeconds: 86400, scope: 'user' }),
    asyncHandler(async (req, res) => {
      const { userId, email } = req.user!;
      const repo = getRepo();
      const cfg = getConfig();
      const job = await repo.getJob(userId, req.params.id);
      if (!job) {
        res.status(404).json({ detail: 'Job not found.', code: 'not_found' });
        return;
      }
      const [profile, prefs, skills, entries, facts, settings] = await Promise.all([
        repo.ensureUser(userId, email),
        repo.getPreferences(userId),
        repo.listConfirmedSkills(userId),
        repo.listConfirmedEntries(userId),
        repo.buildCandidateFacts(userId),
        repo.getSettings(userId),
      ]);
      const match = computeMatch({ profile, preferences: prefs, confirmedSkills: skills, confirmedEntries: entries, job });
      const evalOut = await evaluateJobDeepViaWorkflow({
        repo,
        cfg,
        provider: deps.provider,
        userId,
        job,
        profile,
        match,
        facts,
        confirmedSkillCanonicals: skills.map((s) => s.canonical_name),
      });
      const now = new Date().toISOString();
      const evalCandidate: JobEvaluationRecord = {
        id: crypto.randomUUID(),
        user_id: userId,
        job_id: job.id,
        resume_id: settings.preferred_resume_id,
        provenance: evalOut.provenance,
        grade_1_to_5: evalOut.grade_1_to_5,
        verdict: evalOut.verdict,
        confidence: evalOut.confidence,
        blocks: evalOut.blocks,
        created_at: now,
        updated_at: now,
      };
      try {
        const saved = await repo.saveJobEvaluation(evalCandidate);
        res.json({ evaluation: saved, persisted: true });
      } catch (err) {
        if (err instanceof RepositoryError && err.code === 'schema_not_initialized') {
          res.json({ evaluation: evalCandidate, persisted: false });
          return;
        }
        throw err;
      }
    })
  );

  router.post(
    '/jobs/:id/match',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId, email } = req.user!;
      const repo = getRepo();
      const job = await repo.getJob(userId, req.params.id);
      if (!job) {
        res.status(404).json({ detail: 'Job not found.', code: 'not_found' });
        return;
      }
      const [profile, prefs, skills, entries] = await Promise.all([
        repo.ensureUser(userId, email),
        repo.getPreferences(userId),
        repo.listConfirmedSkills(userId),
        repo.listConfirmedEntries(userId),
      ]);
      const match = computeMatch({ profile, preferences: prefs, confirmedSkills: skills, confirmedEntries: entries, job });
      const saved = await repo.saveMatch({
        id: crypto.randomUUID(),
        user_id: userId,
        job_id: job.id,
        score: match.score,
        eligibility: match.eligibility,
        breakdown: match,
        useful_vote: null,
        stale: false,
        computed_at: new Date().toISOString(),
      });
      res.json({ match: saved });
    })
  );

  // Applications & Drafts (M09 + M10)
  router.get(
    '/applications',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId, email } = req.user!;
      const repo = getRepo();
      const profile = await repo.ensureUser(userId, email);
      const statusFilter = req.query.status ? String(req.query.status) : null;
      const [apps, prefs, skills, entries, allEvents] = await Promise.all([
        repo.listApplications(userId, statusFilter),
        repo.getPreferences(userId),
        repo.listConfirmedSkills(userId),
        repo.listConfirmedEntries(userId),
        repo.listApplicationEvents(userId),
      ]);

      const enriched = await Promise.all(
        apps.map(async (app) => {
          const [job, drafts] = await Promise.all([
            repo.getJob(userId, app.job_id),
            repo.listDrafts(userId, app.id),
          ]);
          const match = job
            ? computeMatch({ profile, preferences: prefs, confirmedSkills: skills, confirmedEntries: entries, job })
            : undefined;
          return {
            ...app,
            job: job ?? undefined,
            match,
            latest_draft: drafts[0] ?? null,
            events: allEvents.filter((e) => e.application_id === app.id),
          };
        })
      );
      res.json({ items: enriched, total: enriched.length });
    })
  );

  router.post(
    '/applications',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = parseBody(ApplicationCreateSchema, req.body, res);
      if (!data) return;
      const repo = getRepo();
      const job = await repo.getJob(req.user!.userId, data.job_id);
      if (!job) {
        res.status(404).json({ detail: 'Job not found.', code: 'not_found' });
        return;
      }
      const app = await repo.createOrGetApplication(req.user!.userId, data.job_id);
      res.status(201).json(app);
    })
  );

  router.get(
    '/applications/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId, email } = req.user!;
      const repo = getRepo();
      const app = await repo.getApplication(userId, req.params.id);
      if (!app) {
        res.status(404).json({ detail: 'Application not found.', code: 'not_found' });
        return;
      }
      const [profile, job, drafts, events, facts, prefs, skills, entries, tailoredVersions] = await Promise.all([
        repo.ensureUser(userId, email),
        repo.getJob(userId, app.job_id),
        repo.listDrafts(userId, app.id),
        repo.listApplicationEvents(userId, app.id),
        repo.buildCandidateFacts(userId),
        repo.getPreferences(userId),
        repo.listConfirmedSkills(userId),
        repo.listConfirmedEntries(userId),
        repo.listTailoredResumes(userId, app.id),
      ]);
      const match = job
        ? computeMatch({ profile, preferences: prefs, confirmedSkills: skills, confirmedEntries: entries, job })
        : undefined;
      res.json({
        ...app,
        job: job ?? undefined,
        match,
        latest_draft: drafts[0] ?? null,
        events,
        facts,
        tailored_versions: tailoredVersions,
      });
    })
  );

  router.get(
    '/applications/:id/tailored-cv',
    requireAuth,
    asyncHandler(async (req, res) => {
      const app = await getRepo().getApplication(req.user!.userId, req.params.id);
      if (!app) {
        res.status(404).json({ detail: 'Application not found.', code: 'not_found' });
        return;
      }
      const items = await getRepo().listTailoredResumes(req.user!.userId, app.id);
      res.json({ items });
    })
  );

  router.post(
    '/applications/:id/tailored-cv',
    requireAuth,
    rateLimitMiddleware(getRepo, { prefix: 'tailored_cv', limit: 15, windowSeconds: 86400, scope: 'user' }),
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      const cfg = getConfig();
      const data = parseBody(TailoredResumeCreateSchema, req.body ?? {}, res);
      if (!data) return;

      const app = await repo.getApplication(userId, req.params.id);
      if (!app) {
        res.status(404).json({ detail: 'Application not found.', code: 'not_found' });
        return;
      }
      const job = await repo.getJob(userId, app.job_id);
      if (!job) {
        res.status(404).json({ detail: 'Associated job not found.', code: 'not_found' });
        return;
      }

      const [profile, prefs, skills, entries, facts, resumes, settings, existingVersions] = await Promise.all([
        repo.getProfile(userId),
        repo.getPreferences(userId),
        repo.listConfirmedSkills(userId),
        repo.listConfirmedEntries(userId),
        repo.buildCandidateFacts(userId),
        repo.listResumes(userId),
        repo.getSettings(userId),
        repo.listTailoredResumes(userId, app.id),
      ]);

      if (facts.length <= 1) {
        res.status(422).json({
          detail: 'Confirm skills or projects in your profile before tailoring a resume.',
          code: 'validation_error',
        });
        return;
      }

      const baseResume: ResumeRecord | null =
        (data.resume_id ? resumes.find((r) => r.id === data.resume_id) : null) ??
        resumes.find((r) => r.id === settings.preferred_resume_id) ??
        resumes.find((r) => r.is_current) ??
        resumes[0] ??
        null;

      const match = profile
        ? computeMatch({ profile, preferences: prefs, confirmedSkills: skills, confirmedEntries: entries, job })
        : null;

      const workflowOut = await generateTailoredResumeViaWorkflow({
        repo,
        cfg,
        provider: deps.provider,
        userId,
        applicationId: app.id,
        job,
        facts,
        resume: baseResume,
        skills,
        entries,
        missingSkills: match?.missing_skills ?? [],
      });

      const versionRecord: TailoredResumeVersion = {
        id: crypto.randomUUID(),
        user_id: userId,
        application_id: app.id,
        job_id: job.id,
        base_resume_id: baseResume?.id ?? null,
        version: existingVersions.length + 1,
        provenance: workflowOut.provenance,
        target_headline: workflowOut.draft.target_headline,
        summary: workflowOut.draft.summary,
        skills_highlighted: workflowOut.draft.skills_highlighted,
        bullets: workflowOut.draft.bullets,
        fact_check: workflowOut.factCheck,
        ats_score: workflowOut.atsScore,
        created_at: new Date().toISOString(),
      };
      const saved = await repo.createTailoredResume(versionRecord);
      res.status(201).json(saved);
    })
  );

  router.get(
    '/applications/:id/tailored-cv/:vid/pdf',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId, email } = req.user!;
      const repo = getRepo();
      const app = await repo.getApplication(userId, req.params.id);
      if (!app) {
        res.status(404).json({ detail: 'Application not found.', code: 'not_found' });
        return;
      }
      const tailored = await repo.getTailoredResume(userId, req.params.vid);
      if (!tailored || tailored.application_id !== app.id) {
        res.status(404).json({ detail: 'Tailored resume version not found.', code: 'not_found' });
        return;
      }
      if (!tailored.fact_check.passed) {
        res.status(422).json({
          detail: 'Cannot export PDF with unverified resume claims. Regenerate or fix flagged bullets.',
          code: 'fact_check_failed',
        });
        return;
      }
      const [profile, job, skills, entries] = await Promise.all([
        repo.ensureUser(userId, email),
        repo.getJob(userId, app.job_id),
        repo.listConfirmedSkills(userId),
        repo.listConfirmedEntries(userId),
      ]);
      const pdfBuffer = await generateTailoredResumePdf({
        profile,
        tailored,
        skills,
        entries,
        jobTitle: job?.title ?? 'Role',
        company: job?.company ?? 'Company',
      });
      const safeName = `${(job?.company ?? 'resume').replace(/[^a-zA-Z0-9_-]/g, '_')}-v${tailored.version}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.send(pdfBuffer);
    })
  );

  router.get(
    '/applications/:id/interview-prep',
    requireAuth,
    asyncHandler(async (req, res) => {
      const app = await getRepo().getApplication(req.user!.userId, req.params.id);
      if (!app) {
        res.status(404).json({ detail: 'Application not found.', code: 'not_found' });
        return;
      }
      const pack = await getRepo().getInterviewPrepPack(req.user!.userId, app.id);
      res.json({ pack });
    })
  );

  router.post(
    '/applications/:id/interview-prep',
    requireAuth,
    rateLimitMiddleware(getRepo, { prefix: 'interview_prep', limit: 15, windowSeconds: 86400, scope: 'user' }),
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      const cfg = getConfig();
      const app = await repo.getApplication(userId, req.params.id);
      if (!app) {
        res.status(404).json({ detail: 'Application not found.', code: 'not_found' });
        return;
      }
      const job = await repo.getJob(userId, app.job_id);
      if (!job) {
        res.status(404).json({ detail: 'Associated job not found.', code: 'not_found' });
        return;
      }
      const facts = await repo.buildCandidateFacts(userId);
      const out = await generateInterviewPrepViaWorkflow({
        repo,
        cfg,
        provider: deps.provider,
        userId,
        applicationId: app.id,
        job,
        facts,
      });
      const now = new Date().toISOString();
      const packCandidate: InterviewPrepPack = {
        id: crypto.randomUUID(),
        user_id: userId,
        application_id: app.id,
        job_id: job.id,
        provenance: out.provenance,
        company_overview: out.payload.company_overview,
        likely_rounds: out.payload.likely_rounds,
        questions: out.payload.questions,
        study_checklist: out.payload.study_checklist,
        comp_consistency_note: out.payload.comp_consistency_note,
        created_at: now,
        updated_at: now,
      };
      try {
        const saved = await repo.saveInterviewPrepPack(packCandidate);
        res.json({ pack: saved, persisted: true });
      } catch (err) {
        if (err instanceof RepositoryError && err.code === 'schema_not_initialized') {
          res.json({ pack: packCandidate, persisted: false });
          return;
        }
        throw err;
      }
    })
  );

  router.delete(
    '/applications/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const repo = getRepo();
      const app = await repo.getApplication(req.user!.userId, req.params.id);
      if (!app) {
        res.status(404).json({ detail: 'Application not found.', code: 'not_found' });
        return;
      }
      if (app.status !== 'saved') {
        res.status(409).json({ detail: 'Only saved applications can be deleted; withdraw active ones.', code: 'invalid_transition' });
        return;
      }
      await repo.deleteSavedApplication(req.user!.userId, app.id);
      res.status(204).end();
    })
  );

  router.post(
    '/applications/prepare',
    requireAuth,
    rateLimitMiddleware(getRepo, { prefix: 'apps_prepare', limit: 10, windowSeconds: 86400, scope: 'user' }),
    asyncHandler(async (req, res) => {
      const data = parseBody(PrepareKitSchema, req.body, res);
      if (!data) return;
      const repo = getRepo();
      const cfg = getConfig();
      const { userId } = req.user!;

      await runWithIdempotency(req, res, repo, 'applications_prepare', async () => {
        const job = await repo.getJob(userId, data.job_id);
        if (!job) {
          return { statusCode: 404, body: { detail: 'Job not found.', code: 'not_found' } };
        }
        const facts = await repo.buildCandidateFacts(userId);
        if (facts.length <= 1) {
          return {
            statusCode: 422,
            body: { detail: 'Confirm at least your skills or projects before preparing an application kit.', code: 'validation_error' },
          };
        }

        const app = await repo.createOrGetApplication(userId, data.job_id);
        const existingDrafts = await repo.listDrafts(userId, app.id);
        const nextVersion = existingDrafts.length + 1;

        const workflowOut = await generateKitViaWorkflow({
          repo,
          cfg,
          provider: deps.provider,
          userId,
          applicationId: app.id,
          facts,
          jobTitle: job.title,
          company: job.company,
          jobDescription: job.description,
          questions: data.questions ?? [],
        });

        const now = new Date().toISOString();
        const draft: ApplicationDraft = {
          id: crypto.randomUUID(),
          application_id: app.id,
          version: nextVersion,
          provenance: workflowOut.provenance,
          bullets: workflowOut.kit.bullets,
          cover_letter: workflowOut.kit.cover_letter,
          answers: workflowOut.kit.answers,
          questions: workflowOut.kit.questions,
          fact_check: workflowOut.factCheck,
          approved_at: null,
          created_at: now,
        };
        await repo.createDraft(userId, draft);

        let updatedApp = app;
        if (app.status === 'saved' || app.status === 'approved' || app.status === 'draft') {
          const prevStatus = app.status;
          updatedApp = await repo.updateApplication(userId, app.id, { status: 'ready_for_review', approved_at: null });
          await repo.appendApplicationEvent(userId, {
            id: crypto.randomUUID(),
            application_id: app.id,
            from_status: prevStatus,
            to_status: 'ready_for_review',
            note: `Draft v${nextVersion} prepared and fact-checked (${workflowOut.provenance})`,
            created_at: now,
          });
        }
        return { statusCode: 202, body: { ...updatedApp, latest_draft: draft, job } };
      });
    })
  );

  router.patch(
    '/applications/:id/draft',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      const app = await repo.getApplication(userId, req.params.id);
      if (!app) {
        res.status(404).json({ detail: 'Application not found.', code: 'not_found' });
        return;
      }
      const data = parseBody(DraftPatchSchema, req.body, res);
      if (!data) return;

      const drafts = await repo.listDrafts(userId, app.id);
      const current = drafts[0];
      if (current && data.version !== undefined && data.version !== current.version) {
        res.status(409).json({ detail: 'Draft version conflict. Reload latest draft.', code: 'version_conflict' });
        return;
      }

      const facts = await repo.buildCandidateFacts(userId);
      const nextBullets = data.bullets ?? current?.bullets ?? [];
      const nextCover = data.cover_letter ?? current?.cover_letter ?? { paragraphs: [] };
      const nextAnswers = data.answers ?? current?.answers ?? [];
      const allClaims = [
        ...nextBullets,
        ...nextCover.paragraphs,
        ...nextAnswers.map((a) => ({ text: a.text, fact_ids: a.fact_ids })),
      ];
      const factCheck = verifyKitClaimsDeterministic(allClaims, facts);
      const now = new Date().toISOString();
      const newVersion = (current?.version ?? 0) + 1;

      const newDraft = await repo.createDraft(userId, {
        id: crypto.randomUUID(),
        application_id: app.id,
        version: newVersion,
        provenance: 'user_edited',
        bullets: nextBullets,
        cover_letter: nextCover,
        answers: nextAnswers,
        questions: current?.questions ?? [],
        fact_check: factCheck,
        approved_at: null,
        created_at: now,
      });

      let updatedApp = app;
      if (app.status === 'approved' || app.status === 'saved') {
        const prev = app.status;
        updatedApp = await repo.updateApplication(userId, app.id, { status: 'draft', approved_at: null });
        await repo.appendApplicationEvent(userId, {
          id: crypto.randomUUID(),
          application_id: app.id,
          from_status: prev,
          to_status: 'draft',
          note: `Edited draft v${newVersion} (approval cleared)`,
          created_at: now,
        });
      }
      res.json({ draft: newDraft, application: updatedApp });
    })
  );

  router.post(
    '/applications/:id/approve',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      await runWithIdempotency(req, res, repo, `approve:${req.params.id}`, async () => {
        const app = await repo.getApplication(userId, req.params.id);
        if (!app) return { statusCode: 404, body: { detail: 'Application not found.', code: 'not_found' } };

        const drafts = await repo.listDrafts(userId, app.id);
        const latest = drafts[0];
        if (!latest) return { statusCode: 422, body: { detail: 'Prepare or save a draft before approving.', code: 'validation_error' } };

        const parsed = ApproveKitSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          return { statusCode: 422, body: { detail: 'Unverified claims cannot be bypassed; fix flagged items first.', code: 'validation_error' } };
        }
        if (parsed.data.version !== undefined && parsed.data.version !== latest.version) {
          return { statusCode: 409, body: { detail: 'Draft version conflict.', code: 'version_conflict' } };
        }
        if (!latest.fact_check.passed) {
          return {
            statusCode: 422,
            body: { detail: 'Fact check flagged unverified sentences. Edit flagged sentences to match confirmed resume facts before approving.', code: 'fact_check_failed' },
          };
        }

        const now = new Date().toISOString();
        const prevStatus = app.status;
        if (prevStatus === 'draft') {
          const step1 = validateApplicationTransition('draft', 'ready_for_review');
          if (!step1.ok) return { statusCode: 409, body: { detail: step1.detail, code: step1.code } };
          await repo.updateApplication(userId, app.id, { status: 'ready_for_review' });
          await repo.appendApplicationEvent(userId, {
            id: crypto.randomUUID(),
            application_id: app.id,
            from_status: 'draft',
            to_status: 'ready_for_review',
            note: `Prepared edited draft v${latest.version} for review`,
            created_at: now,
          });
        } else {
          const check = validateApplicationTransition(prevStatus, 'approved');
          if (!check.ok) return { statusCode: 409, body: { detail: check.detail, code: check.code } };
        }

        await repo.approveDraftAndApplication(userId, app.id, latest.id, now);
        await repo.appendApplicationEvent(userId, {
          id: crypto.randomUUID(),
          application_id: app.id,
          from_status: prevStatus === 'draft' ? 'ready_for_review' : prevStatus,
          to_status: 'approved',
          note: `User approved draft v${latest.version}`,
          created_at: now,
        });
        const refreshed = await repo.getApplication(userId, app.id);
        return { statusCode: 200, body: { ...refreshed, latest_draft: { ...latest, approved_at: now } } };
      });
    })
  );

  router.patch(
    '/applications/:id/status',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      const app = await repo.getApplication(userId, req.params.id);
      if (!app) {
        res.status(404).json({ detail: 'Application not found.', code: 'not_found' });
        return;
      }
      const data = parseBody(ApplicationStatusSchema, req.body, res);
      if (!data) return;

      const check = validateApplicationTransition(app.status, data.status, { confirmed_by_user: data.confirmed_by_user });
      if (!check.ok) {
        res.status(check.code === 'invalid_transition' ? 409 : 422).json({ detail: check.detail, code: check.code });
        return;
      }
      const now = new Date().toISOString();
      const updated = await repo.updateApplication(userId, app.id, {
        status: data.status,
        applied_at: data.status === 'applied' ? now : app.applied_at,
        notes: data.note !== undefined ? data.note : app.notes,
        outcome_reason: data.outcome_reason !== undefined ? data.outcome_reason : app.outcome_reason,
        outcome_stage: data.outcome_stage !== undefined ? data.outcome_stage : app.outcome_stage,
        outcome_note: data.outcome_note !== undefined ? data.outcome_note : app.outcome_note,
        offer_ctc_lpa: data.offer_ctc_lpa !== undefined ? data.offer_ctc_lpa : app.offer_ctc_lpa,
      });
      await repo.appendApplicationEvent(userId, {
        id: crypto.randomUUID(),
        application_id: app.id,
        from_status: app.status,
        to_status: data.status,
        note:
          data.note ||
          data.outcome_note ||
          (data.status === 'applied' ? 'Confirmed by user after submitting on company site' : null),
        created_at: now,
      });

      // Cadence follow-ups (+3d, +7d) on Applied; auto-dismiss on terminal outcome
      try {
        if (data.status === 'applied') {
          const job = await repo.getJob(userId, app.job_id);
          const d3 = new Date(Date.now() + 3 * 86400_000).toISOString();
          const d7 = new Date(Date.now() + 7 * 86400_000).toISOString();
          await repo.upsertFollowUps([
            {
              id: crypto.randomUUID(),
              user_id: userId,
              target_kind: 'application',
              target_id: app.id,
              company: job?.company ?? 'Target Company',
              role_title: job?.title ?? null,
              cadence_step: 1,
              due_at: d3,
              status: 'pending',
              suggested_note: `Send a brief 3-day check-in or connect with engineering recruiter at ${job?.company ?? 'the company'}.`,
              completed_at: null,
              created_at: now,
              updated_at: now,
            },
            {
              id: crypto.randomUUID(),
              user_id: userId,
              target_kind: 'application',
              target_id: app.id,
              company: job?.company ?? 'Target Company',
              role_title: job?.title ?? null,
              cadence_step: 2,
              due_at: d7,
              status: 'pending',
              suggested_note: `7-day status follow-up for ${job?.title ?? 'your application'}.`,
              completed_at: null,
              created_at: now,
              updated_at: now,
            },
          ]);
        } else if (['rejected', 'withdrawn', 'offer', 'closed'].includes(data.status)) {
          await repo.dismissFollowUpsForTarget(userId, 'application', app.id);
        }
      } catch (err) {
        if (!(err instanceof RepositoryError && err.code === 'schema_not_initialized')) {
          throw err;
        }
      }

      res.json(updated);
    })
  );

  // Contacts & Outreach (M11 + M12 — strictly Bengaluru MVP)
  router.get(
    '/contacts',
    requireAuth,
    asyncHandler(async (req, res) => {
      const items = await getRepo().listContacts(req.user!.userId);
      res.json({ items });
    })
  );

  router.post(
    '/contacts',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = parseBody(ContactCreateSchema, req.body, res);
      if (!data) return;

      const contact: RecruiterContact = {
        id: crypto.randomUUID(),
        owner_user_id: req.user!.userId,
        company: data.company,
        name: data.name || null,
        role_title: data.role_title || null,
        email: data.email.toLowerCase(),
        city: 'Bengaluru',
        state: 'Karnataka',
        country: 'India',
        source_type: 'user_provided',
        source_url: data.source_url ? safeExternalHref(data.source_url) : null,
        verification_status: 'user_provided',
        last_checked_at: new Date().toISOString(),
      };
      const saved = await getRepo().createContact(contact);
      res.status(201).json(saved);
    })
  );

  router.post(
    '/contacts/discover-live',
    requireAuth,
    rateLimitMiddleware(getRepo, { prefix: 'contacts_discover_live', limit: 10, windowSeconds: 3600, scope: 'user' }),
    asyncHandler(async (req, res) => {
      const { userId, email } = req.user!;
      const repo = getRepo();
      const cfg = getConfig();
      const profile = await repo.ensureUser(userId, email);

      let activeJobs = await repo.listActiveJobs(userId);
      if (activeJobs.length === 0 && cfg.nodeEnv !== 'test') {
        await ensureLiveJobsWarmup(repo);
        activeJobs = await repo.listActiveJobs(userId);
      }

      const [prefs, skills, entries] = await Promise.all([
        repo.getPreferences(userId),
        repo.listConfirmedSkills(userId),
        repo.listConfirmedEntries(userId),
      ]);

      // Prioritize jobs most relevant to candidate's confirmed profile when discovering hiring emails
      const prioritizedJobs = [...activeJobs].sort((a, b) => {
        const ma = computeMatch({ profile, preferences: prefs, confirmedSkills: skills, confirmedEntries: entries, job: a }).score ?? 0;
        const mb = computeMatch({ profile, preferences: prefs, confirmedSkills: skills, confirmedEntries: entries, job: b }).score ?? 0;
        return mb - ma;
      });

      const discovery = await discoverLiveHrContactsFromJobs(prioritizedJobs);
      let contactsAdded = 0;
      if (discovery.contacts.length > 0) {
        const upserted = await repo.upsertExtractedContacts(discovery.contacts);
        contactsAdded = upserted.inserted;
      }
      const items = await repo.listContacts(userId);
      res.json({
        discovered_count: discovery.contacts.length,
        contacts_added: contactsAdded,
        checked_jobs: discovery.checkedJobs,
        scanned_urls: discovery.scannedUrls,
        items,
      });
    })
  );

  router.get(
    '/outreach',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      const [messages, contacts] = await Promise.all([repo.listOutreach(userId), repo.listContacts(userId)]);
      const enriched = await Promise.all(
        messages.map(async (m) => ({
          ...m,
          contact: contacts.find((c) => c.id === m.contact_id),
          job: m.job_id ? (await repo.getJob(userId, m.job_id)) ?? undefined : undefined,
        }))
      );
      res.json({ items: enriched });
    })
  );

  router.get(
    '/outreach/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      const msg = await repo.getOutreach(userId, req.params.id);
      if (!msg) {
        res.status(404).json({ detail: 'Outreach message not found.', code: 'not_found' });
        return;
      }
      const [contact, job, events] = await Promise.all([
        repo.getContact(userId, msg.contact_id),
        msg.job_id ? repo.getJob(userId, msg.job_id) : Promise.resolve(null),
        repo.listOutreachEvents(userId, msg.id),
      ]);
      res.json({ ...msg, contact: contact ?? undefined, job: job ?? undefined, events });
    })
  );

  router.post(
    '/outreach/prepare',
    requireAuth,
    rateLimitMiddleware(getRepo, { prefix: 'outreach_prepare', limit: 20, windowSeconds: 86400, scope: 'user' }),
    asyncHandler(async (req, res) => {
      const data = parseBody(OutreachPrepareSchema, req.body, res);
      if (!data) return;
      const repo = getRepo();
      const cfg = getConfig();
      const { userId } = req.user!;

      await runWithIdempotency(req, res, repo, 'outreach_prepare', async () => {
        const contact = await repo.getContact(userId, data.contact_id);
        if (!contact || contact.verification_status === 'invalid') {
          return { statusCode: 404, body: { detail: 'Valid recruiter contact not found.', code: 'not_found' } };
        }
        const job = data.job_id ? await repo.getJob(userId, data.job_id) : null;
        const facts = await repo.buildCandidateFacts(userId);
        if (facts.length <= 1) {
          return {
            statusCode: 422,
            body: { detail: 'Confirm your skills or projects before drafting outreach.', code: 'validation_error' },
          };
        }

        const channel = data.channel ?? 'email';
        const drafted = await generateOutreachViaProvider({
          repo,
          cfg,
          provider: deps.provider,
          userId,
          facts,
          contact,
          jobTitle: job?.title,
          company: job?.company ?? contact.company,
          channel,
        });

        const factCheck = verifyOutreachClaims(drafted.body, drafted.subject, drafted.claims, facts);
        const settings = await repo.getSettings(userId);
        const now = new Date().toISOString();
        const message = await repo.createOutreach({
          id: crypto.randomUUID(),
          user_id: userId,
          contact_id: contact.id,
          job_id: job?.id ?? null,
          version: 1,
          provenance: drafted.provenance,
          channel,
          status: 'needs_review',
          recipient: contact.email,
          subject: drafted.subject,
          body: channel === 'linkedin_note' ? drafted.body.slice(0, 300) : drafted.body,
          resume_id: settings.preferred_resume_id,
          claims: drafted.claims,
          fact_check: factCheck,
          missing_info: drafted.missing_info,
          contact_source_url: contact.source_url,
          verification_status: contact.verification_status,
          approved_at: null,
          sent_at: null,
          user_reported_sent: false,
          created_at: now,
          updated_at: now,
        });

        await repo.appendOutreachEvent({
          id: crypto.randomUUID(),
          user_id: userId,
          outreach_id: message.id,
          event_type: 'prepared',
          detail: `Outreach v1 drafted (${drafted.provenance}, ${channel})`,
          created_at: now,
        });

        return { statusCode: 201, body: { ...message, contact, job: job ?? undefined } };
      });
    })
  );

  router.patch(
    '/outreach/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      const msg = await repo.getOutreach(userId, req.params.id);
      if (!msg) {
        res.status(404).json({ detail: 'Outreach draft not found.', code: 'not_found' });
        return;
      }
      const data = parseBody(OutreachPatchSchema, req.body, res);
      if (!data) return;

      if (data.version !== undefined && data.version !== msg.version) {
        res.status(409).json({ detail: 'Outreach draft version conflict.', code: 'version_conflict' });
        return;
      }
      const nextChannel = data.channel ?? msg.channel ?? 'email';
      const nextSubject = (data.subject ?? msg.subject).slice(0, 80);
      const nextBody = data.body ?? msg.body;

      if (nextChannel === 'linkedin_note' && nextBody.length > 300) {
        res.status(422).json({
          detail: `LinkedIn connection note exceeds 300 characters (${nextBody.length}/300).`,
          code: 'validation_error',
        });
        return;
      }

      const facts = await repo.buildCandidateFacts(userId);
      const factCheck = verifyOutreachClaims(nextBody, nextSubject, [], facts);

      const updated = await repo.updateOutreach(userId, msg.id, {
        channel: nextChannel,
        recipient: data.recipient ?? msg.recipient,
        subject: nextSubject,
        body: nextBody,
        fact_check: factCheck,
        provenance: 'user_edited',
        version: msg.version + 1,
      });
      res.json(updated);
    })
  );

  router.post(
    '/outreach/:id/mark-opened',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      const msg = await repo.getOutreach(userId, req.params.id);
      if (!msg) {
        res.status(404).json({ detail: 'Outreach draft not found.', code: 'not_found' });
        return;
      }
      const check = validateOutreachTransition(msg.status, 'opened_externally');
      if (!check.ok) {
        res.status(409).json({ detail: check.detail, code: check.code });
        return;
      }
      if ((msg.channel ?? 'email') === 'linkedin_note' && msg.body.length > 300) {
        res.status(422).json({
          detail: 'LinkedIn connection note exceeds 300 characters. Shorten before opening.',
          code: 'validation_error',
        });
        return;
      }
      const facts = await repo.buildCandidateFacts(userId);
      const claimGuard = verifyOutreachClaims(msg.body, msg.subject, msg.claims, facts);
      if (!claimGuard.passed) {
        await repo.updateOutreach(userId, msg.id, { fact_check: claimGuard });
        res.status(422).json({
          detail: `Fact check blocked outreach (${claimGuard.verdicts.find((v) => v.verdict !== 'supported')?.reason ?? 'unverified claim'}). Edit message to match confirmed profile facts.`,
          code: 'fact_check_failed',
          fact_check: claimGuard,
        });
        return;
      }

      const now = new Date().toISOString();
      const updated = await repo.updateOutreach(userId, msg.id, {
        status: 'opened_externally',
        fact_check: claimGuard,
        approved_at: now,
      });
      await repo.appendOutreachEvent({
        id: crypto.randomUUID(),
        user_id: userId,
        outreach_id: msg.id,
        event_type: 'opened_externally',
        detail: 'User opened message externally',
        created_at: now,
      });
      res.json(updated);
    })
  );

  router.post(
    '/outreach/:id/mark-sent',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      await runWithIdempotency(req, res, repo, `outreach_sent:${req.params.id}`, async () => {
        const msg = await repo.getOutreach(userId, req.params.id);
        if (!msg) return { statusCode: 404, body: { detail: 'Outreach draft not found.', code: 'not_found' } };

        const parsed = OutreachMarkSentSchema.safeParse(req.body ?? {});
        if (!parsed.success) return { statusCode: 422, body: { detail: 'Invalid request body.', code: 'validation_error' } };

        const check = validateOutreachTransition(msg.status, 'sent', { confirmed_by_user: parsed.data.confirmed_by_user });
        if (!check.ok) {
          return {
            statusCode: check.code === 'invalid_transition' ? 409 : 422,
            body: { detail: check.detail, code: check.code },
          };
        }

        const facts = await repo.buildCandidateFacts(userId);
        const claimGuard = verifyOutreachClaims(msg.body, msg.subject, msg.claims, facts);
        if (!claimGuard.passed) {
          await repo.updateOutreach(userId, msg.id, { fact_check: claimGuard });
          return {
            statusCode: 422,
            body: {
              detail: 'Cannot confirm outreach with unverified profile claims. Fix flagged text first.',
              code: 'fact_check_failed',
              fact_check: claimGuard,
            },
          };
        }

        const now = new Date().toISOString();
        const updated = await repo.updateOutreach(userId, msg.id, {
          status: 'sent',
          fact_check: claimGuard,
          user_reported_sent: true,
          sent_at: now,
        });
        await repo.appendOutreachEvent({
          id: crypto.randomUUID(),
          user_id: userId,
          outreach_id: msg.id,
          event_type: 'sent',
          detail: 'User confirmed message sent externally',
          created_at: now,
        });

        try {
          const contact = await repo.getContact(userId, msg.contact_id);
          await repo.upsertFollowUps([
            {
              id: crypto.randomUUID(),
              user_id: userId,
              target_kind: 'outreach',
              target_id: msg.id,
              company: contact?.company ?? 'Target Company',
              role_title: msg.subject.slice(0, 60),
              cadence_step: 1,
              due_at: new Date(Date.now() + 5 * 86400_000).toISOString(),
              status: 'pending',
              suggested_note: `5-day polite follow-up with ${contact?.name || contact?.email || 'recruiter'}`,
              completed_at: null,
              created_at: now,
              updated_at: now,
            },
          ]);
        } catch (err) {
          if (!(err instanceof RepositoryError && err.code === 'schema_not_initialized')) {
            throw err;
          }
        }

        return { statusCode: 200, body: updated };
      });
    })
  );

  router.post(
    '/outreach/:id/mark-sent-gmail',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      await runWithIdempotency(req, res, repo, `outreach_gmail_sent:${req.params.id}`, async () => {
        const msg = await repo.getOutreach(userId, req.params.id);
        if (!msg) return { statusCode: 404, body: { detail: 'Outreach draft not found.', code: 'not_found' } };

        const parsed = OutreachGmailSentSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          return {
            statusCode: 422,
            body: {
              detail: 'Gmail delivery confirmation requires confirmed_by_user=true and a valid gmail_message_id.',
              code: 'validation_error',
            },
          };
        }

        // Walk existing state machine steps safely without bypassing transitions
        if (msg.status === 'needs_review') {
          const s1 = validateOutreachTransition('needs_review', 'approved_to_send');
          const s2 = validateOutreachTransition('approved_to_send', 'sending');
          const s3 = validateOutreachTransition('sending', 'sent');
          if (!s1.ok || !s2.ok || !s3.ok) {
            return { statusCode: 409, body: { detail: s1.detail || s2.detail || s3.detail || 'Invalid transition.', code: 'invalid_transition' } };
          }
        } else if (msg.status === 'approved_to_send') {
          const s1 = validateOutreachTransition('approved_to_send', 'sending');
          const s2 = validateOutreachTransition('sending', 'sent');
          if (!s1.ok || !s2.ok) {
            return { statusCode: 409, body: { detail: s1.detail || s2.detail || 'Invalid transition.', code: 'invalid_transition' } };
          }
        } else if (msg.status === 'opened_externally') {
          const check = validateOutreachTransition('opened_externally', 'sent', { confirmed_by_user: true });
          if (!check.ok) return { statusCode: 409, body: { detail: check.detail, code: check.code } };
        } else {
          const check = validateOutreachTransition(msg.status, 'sent', { confirmed_by_user: true });
          if (!check.ok) {
            return { statusCode: 409, body: { detail: check.detail, code: check.code } };
          }
        }

        const facts = await repo.buildCandidateFacts(userId);
        const claimGuard = verifyOutreachClaims(msg.body, msg.subject, msg.claims, facts);
        if (!claimGuard.passed) {
          await repo.updateOutreach(userId, msg.id, { fact_check: claimGuard });
          return {
            statusCode: 422,
            body: {
              detail: 'Cannot record Gmail send with unverified profile claims. Fix flagged text first.',
              code: 'fact_check_failed',
              fact_check: claimGuard,
            },
          };
        }

        const now = new Date().toISOString();
        const updated = await repo.updateOutreach(userId, msg.id, {
          status: 'sent',
          fact_check: claimGuard,
          recipient: parsed.data.recipient ?? msg.recipient,
          approved_at: msg.approved_at ?? now,
          user_reported_sent: false,
          sent_at: now,
        });
        await repo.appendOutreachEvent({
          id: crypto.randomUUID(),
          user_id: userId,
          outreach_id: msg.id,
          event_type: 'sent_gmail',
          detail: `Sent via connected Gmail (message_id: ${parsed.data.gmail_message_id})`,
          created_at: now,
        });

        try {
          const contact = await repo.getContact(userId, msg.contact_id);
          await repo.upsertFollowUps([
            {
              id: crypto.randomUUID(),
              user_id: userId,
              target_kind: 'outreach',
              target_id: msg.id,
              company: contact?.company ?? 'Target Company',
              role_title: msg.subject.slice(0, 60),
              cadence_step: 1,
              due_at: new Date(Date.now() + 5 * 86400_000).toISOString(),
              status: 'pending',
              suggested_note: `5-day polite follow-up with ${contact?.name || contact?.email || 'recruiter'}`,
              completed_at: null,
              created_at: now,
              updated_at: now,
            },
          ]);
        } catch (err) {
          if (!(err instanceof RepositoryError && err.code === 'schema_not_initialized')) {
            throw err;
          }
        }

        return { statusCode: 200, body: updated };
      });
    })
  );

  router.post(
    '/outreach/:id/discard',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId } = req.user!;
      const repo = getRepo();
      const msg = await repo.getOutreach(userId, req.params.id);
      if (!msg) {
        res.status(404).json({ detail: 'Outreach draft not found.', code: 'not_found' });
        return;
      }
      const check = validateOutreachTransition(msg.status, 'discarded');
      if (!check.ok) {
        res.status(409).json({ detail: check.detail, code: check.code });
        return;
      }
      const updated = await repo.updateOutreach(userId, msg.id, { status: 'discarded' });
      try {
        await repo.dismissFollowUpsForTarget(userId, 'outreach', msg.id);
      } catch (err) {
        if (!(err instanceof RepositoryError && err.code === 'schema_not_initialized')) {
          throw err;
        }
      }
      res.json(updated);
    })
  );

  // Follow-ups Planner (D2), STAR+R Stories (D4), Career Growth Analytics & 30/60/90 Roadmap (E1-E5)
  router.get(
    '/follow-ups',
    requireAuth,
    asyncHandler(async (req, res) => {
      const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
      const items = await getRepo().listFollowUps(req.user!.userId, statusFilter);
      res.json({ items });
    })
  );

  router.post(
    '/follow-ups',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = parseBody(FollowUpCreateSchema, req.body, res);
      if (!data) return;
      const now = new Date().toISOString();
      const dueAt = new Date(Date.now() + (data.due_days ?? 3) * 86400_000).toISOString();
      const record: FollowUpRecord = {
        id: crypto.randomUUID(),
        user_id: req.user!.userId,
        target_kind: data.target_kind,
        target_id: data.target_id,
        company: data.company,
        role_title: data.role_title ?? null,
        cadence_step: 1,
        due_at: dueAt,
        status: 'pending',
        suggested_note: data.suggested_note,
        completed_at: null,
        created_at: now,
        updated_at: now,
      };
      const saved = await getRepo().upsertFollowUps([record]);
      res.status(201).json(saved[0] ?? record);
    })
  );

  router.patch(
    '/follow-ups/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = parseBody(FollowUpUpdateSchema, req.body, res);
      if (!data) return;
      const now = new Date().toISOString();
      const patch: Partial<FollowUpRecord> = { updated_at: now };
      if (data.status) patch.status = data.status;
      if (data.status === 'completed') patch.completed_at = now;
      if (data.snooze_days) {
        patch.status = 'snoozed';
        patch.due_at = new Date(Date.now() + data.snooze_days * 86400_000).toISOString();
      }
      if (data.suggested_note !== undefined) patch.suggested_note = data.suggested_note;
      const updated = await getRepo().updateFollowUp(req.user!.userId, req.params.id, patch);
      res.json(updated);
    })
  );

  router.get(
    '/star-stories',
    requireAuth,
    asyncHandler(async (req, res) => {
      const applicationId = typeof req.query.application_id === 'string' ? req.query.application_id : undefined;
      const items = await getRepo().listStarStories(req.user!.userId, applicationId);
      res.json({ items });
    })
  );

  router.post(
    '/star-stories',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = parseBody(StarStoryCreateSchema, req.body, res);
      if (!data) return;
      const repo = getRepo();
      const facts = await repo.buildCandidateFacts(req.user!.userId);
      const check = verifyStarStoryClaims(
        {
          situation: data.situation,
          task: data.task,
          action: data.action,
          result: data.result,
          reflection: data.reflection ?? '',
          fact_ids: data.fact_ids,
        },
        facts
      );
      const now = new Date().toISOString();
      const story: StarStoryItem = {
        id: data.id || crypto.randomUUID(),
        user_id: req.user!.userId,
        application_id: data.application_id ?? null,
        title: data.title,
        competency: data.competency,
        situation: data.situation,
        task: data.task,
        action: data.action,
        result: data.result,
        reflection: data.reflection ?? '',
        fact_ids: data.fact_ids,
        fact_check_passed: check.passed,
        created_at: now,
        updated_at: now,
      };
      const saved = await repo.saveStarStory(story);
      res.status(201).json({ story: saved, fact_check: check });
    })
  );

  router.delete(
    '/star-stories/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const ok = await getRepo().deleteStarStory(req.user!.userId, req.params.id);
      if (!ok) {
        res.status(404).json({ detail: 'STAR story not found.', code: 'not_found' });
        return;
      }
      res.status(204).end();
    })
  );

  router.get(
    '/analytics/career-growth',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { userId, email } = req.user!;
      const repo = getRepo();
      const profile = await repo.ensureUser(userId, email);
      const [apps, events, matches, skills, entries, prefs] = await Promise.all([
        repo.listApplications(userId),
        repo.listApplicationEvents(userId),
        repo.listMatches(userId),
        repo.listConfirmedSkills(userId),
        repo.listConfirmedEntries(userId),
        repo.getPreferences(userId),
      ]);
      const enrichedApps: ApplicationRecord[] = await Promise.all(
        apps.map(async (app) => {
          const job = await repo.getJob(userId, app.job_id);
          const match = job
            ? computeMatch({ profile, preferences: prefs, confirmedSkills: skills, confirmedEntries: entries, job })
            : undefined;
          return { ...app, job: job ?? undefined, match };
        })
      );
      const analytics = computeCareerGrowthAnalytics({
        applications: enrichedApps,
        events,
        matches,
        confirmedSkills: skills.map((s) => s.canonical_name),
      });
      res.json(analytics);
    })
  );

  router.get(
    '/analytics/roadmap',
    requireAuth,
    asyncHandler(async (req, res) => {
      const roadmap = await getRepo().getLatestCareerRoadmap(req.user!.userId);
      res.json({ roadmap });
    })
  );

  router.post(
    '/analytics/roadmap',
    requireAuth,
    rateLimitMiddleware(getRepo, { prefix: 'career_roadmap', limit: 10, windowSeconds: 86400, scope: 'user' }),
    asyncHandler(async (req, res) => {
      const { userId, email } = req.user!;
      const repo = getRepo();
      const cfg = getConfig();
      const profile = await repo.ensureUser(userId, email);
      const [apps, events, matches, skills, entries, prefs, facts] = await Promise.all([
        repo.listApplications(userId),
        repo.listApplicationEvents(userId),
        repo.listMatches(userId),
        repo.listConfirmedSkills(userId),
        repo.listConfirmedEntries(userId),
        repo.getPreferences(userId),
        repo.buildCandidateFacts(userId),
      ]);
      const enrichedApps: ApplicationRecord[] = await Promise.all(
        apps.map(async (app) => {
          const job = await repo.getJob(userId, app.job_id);
          const match = job
            ? computeMatch({ profile, preferences: prefs, confirmedSkills: skills, confirmedEntries: entries, job })
            : undefined;
          return { ...app, job: job ?? undefined, match };
        })
      );
      const analytics = computeCareerGrowthAnalytics({
        applications: enrichedApps,
        events,
        matches,
        confirmedSkills: skills.map((s) => s.canonical_name),
      });
      const focusSkills = analytics.top_missing_skills.slice(0, 5).map((s) => s.display_name);
      const rejectionReasons = analytics.rejection_by_reason.map((r) => `${r.reason} (${r.count})`);
      const out = await generateCareerRoadmapViaWorkflow({
        repo,
        cfg,
        provider: deps.provider,
        userId,
        facts,
        focusSkills,
        rejectionReasons,
      });
      const now = new Date().toISOString();
      const roadmapCandidate: CareerRoadmap = {
        id: crypto.randomUUID(),
        user_id: userId,
        provenance: out.provenance,
        focus_skills: out.payload.focus_skills,
        learning_modules: out.payload.learning_modules,
        project_recommendations: out.payload.project_recommendations,
        milestones_30_60_90: out.payload.milestones_30_60_90,
        created_at: now,
        updated_at: now,
      };
      try {
        const saved = await repo.saveCareerRoadmap(roadmapCandidate);
        res.json({ roadmap: saved, persisted: true });
      } catch (err) {
        if (err instanceof RepositoryError && err.code === 'schema_not_initialized') {
          res.json({ roadmap: roadmapCandidate, persisted: false });
          return;
        }
        throw err;
      }
    })
  );

  // Quality Reports (M13) & Admin Moderation (404 to non-admins)
  router.get(
    '/reports',
    requireAuth,
    asyncHandler(async (req, res) => {
      const items = await getRepo().listReportsForUser(req.user!.userId);
      res.json({ items });
    })
  );

  router.get(
    '/reports/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const report = await getRepo().getReport(req.params.id);
      if (!report || (report.reporter_user_id !== req.user!.userId && req.user!.role !== 'admin')) {
        res.status(404).json({ detail: 'Report not found.', code: 'not_found' });
        return;
      }
      const events = await getRepo().listReportEvents(report.id);
      res.json({ ...report, events });
    })
  );

  router.post(
    '/reports',
    requireAuth,
    rateLimitMiddleware(getRepo, { prefix: 'user_reports', limit: 20, windowSeconds: 86400, scope: 'user' }),
    asyncHandler(async (req, res) => {
      const data = parseBody(ReportCreateSchema, req.body, res);
      if (!data) return;
      const report: QualityReport = {
        id: crypto.randomUUID(),
        reporter_user_id: req.user!.userId,
        target_type: data.target_type,
        target_id: data.target_id,
        category: data.category,
        description: data.description || null,
        evidence_url: data.evidence_url ? safeExternalHref(data.evidence_url) : null,
        status: 'submitted',
        resolution_note: null,
        created_at: new Date().toISOString(),
      };
      const saved = await getRepo().createReport(report);
      res.status(201).json(saved);
    })
  );

  router.get(
    '/admin/reports',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const items = await getRepo().listAllReports(status);
      res.json({ items });
    })
  );

  router.post(
    '/admin/reports/:id/resolve',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const data = parseBody(AdminResolveReportSchema, req.body, res);
      if (!data) return;
      const repo = getRepo();
      const updated = await repo.resolveReport(
        req.params.id,
        req.user!.userId,
        data.status,
        data.resolution_note ?? null
      );
      if (data.invalidate_target_contact && updated.target_type === 'recruiter_contact') {
        await repo.updateContactStatus(updated.target_id, 'invalid');
      }
      res.json(updated);
    })
  );

  router.get(
    '/admin/sources',
    requireAuth,
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const items = await getRepo().listJobSources();
      res.json({ items });
    })
  );

  router.post(
    '/admin/sources',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const data = parseBody(AdminSourceCreateSchema, req.body, res);
      if (!data) return;
      if (!data.terms_approved && !data.probe_only) {
        res.status(422).json({
          detail: 'Confirm terms_approved=true before saving a new external ATS board.',
          code: 'validation_error',
        });
        return;
      }
      const probe = await probeAtsBoardSource({
        source_type: data.source_type,
        board_token: data.board_token,
        company_name: data.company_name,
      });
      if (data.probe_only) {
        res.json({ probe });
        return;
      }
      if (!probe.ok) {
        res.status(422).json({
          detail: probe.error || 'ATS board probe failed; source not saved.',
          code: 'source_probe_failed',
          probe,
        });
        return;
      }
      const source = await getRepo().upsertJobSource({
        id: `${data.source_type}-${data.board_token}`,
        source_type: data.source_type,
        name: `${data.source_type === 'greenhouse' ? 'Greenhouse' : data.source_type === 'lever' ? 'Lever' : 'Ashby'} · ${data.company_name}`,
        board_token: data.board_token,
        company_name: data.company_name,
        terms_url:
          data.source_type === 'greenhouse'
            ? 'https://www.greenhouse.io/legal'
            : data.source_type === 'lever'
              ? 'https://www.lever.co/terms-of-service/'
              : 'https://www.ashbyhq.com/terms',
        terms_approved: true,
        enabled: true,
        consecutive_failures: 0,
        last_success_at: new Date().toISOString(),
        last_error: null,
        last_yield_count: probe.india_jobs_count,
        last_latency_ms: null,
        reliability_score: 100,
        paused_reason: null,
      });
      res.status(201).json({ source, probe });
    })
  );

  router.patch(
    '/admin/sources/:id',
    requireAuth,
    requireAdmin,
    asyncHandler(async (req, res) => {
      const data = parseBody(AdminSourcePatchSchema, req.body, res);
      if (!data) return;
      const repo = getRepo();
      const sources = await repo.listJobSources();
      const target = sources.find((s) => s.id === req.params.id);
      if (!target) {
        res.status(404).json({ detail: 'Job source not found.', code: 'not_found' });
        return;
      }
      const updated = await repo.upsertJobSource({
        ...target,
        enabled: data.enabled !== undefined ? data.enabled : target.enabled,
        consecutive_failures: data.reset_circuit_breaker ? 0 : target.consecutive_failures,
        last_error: data.reset_circuit_breaker ? null : target.last_error,
        paused_reason: data.reset_circuit_breaker ? null : target.paused_reason,
      });
      res.json({ source: updated });
    })
  );

  // Account Export & Delete (M14)
  router.get(
    '/account/export',
    requireAuth,
    asyncHandler(async (req, res) => {
      const payload = await getRepo().exportUserData(req.user!.userId);
      res.setHeader('Content-Disposition', 'attachment; filename="careerpilot-account-export.json"');
      res.json(payload);
    })
  );

  router.delete(
    '/account',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { confirm } = (req.body ?? {}) as { confirm?: string };
      if (confirm !== 'DELETE') {
        res.status(422).json({ detail: 'Type DELETE to confirm permanent account removal.', code: 'validation_error' });
        return;
      }
      const outcome = await getRepo().deleteAccountData(req.user!.userId, getConfig());
      res.status(202).json(outcome);
    })
  );

  // CareerPilot OS V2 additive innovation routes (feature-flag gated, zero impact on V1)
  router.use(
    '/v2',
    createV2OsRouter({
      getRepo,
      getFlags: () => getConfig().featureFlags,
      requireAuth,
      requireAdmin,
    })
  );

  // Structured Error Handler (zero stack traces / PII leakage)
  router.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const requestId = (req as { requestId?: string }).requestId;
    if (err instanceof RepositoryError) {
      res.status(err.status).json({ detail: err.message, code: err.code, request_id: requestId });
      return;
    }
    if (
      err instanceof AIBudgetExceededError ||
      err instanceof AIPrivacyViolationError ||
      err instanceof AIUnavailableError
    ) {
      res.status(err.status).json({ detail: err.message, code: err.code, request_id: requestId });
      return;
    }
    logEvent('error', 'unhandled_api_error', {
      request_id: requestId,
      path: req.path,
      error: err instanceof Error ? err.message : 'unknown_error',
    });
    res.status(500).json({ detail: 'Internal server error.', code: 'internal_error', request_id: requestId });
  });

  return router;
}

export function createExpressApp(deps: AppDependencies = {}): express.Express {
  const getConfig = () => deps.config ?? getRuntimeConfig();
  const singletonRepo = deps.repo ?? createRepository(getConfig());
  const resolvedDeps: AppDependencies = { ...deps, repo: singletonRepo };

  const app = express();
  app.set('trust proxy', 1);
  app.use(correlationMiddleware);
  app.use(securityHeadersMiddleware);
  app.use(corsAllowlistMiddleware(getConfig));

  // Unprefixed health endpoint alias in addition to /api/health
  app.get('/health', async (req, res, next) => {
    try {
      const health = await singletonRepo.healthCheck(req.query.refresh === '1');
      res.status(health.ok ? 200 : 503).json({
        status: health.ok ? 'ok' : 'degraded',
        storage_mode: singletonRepo.mode,
        supabase_schema_ready: health.dbReady,
      });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api', createApiRouter(resolvedDeps));

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const requestId = (req as { requestId?: string }).requestId;
    if (err instanceof RepositoryError) {
      res.status(err.status).json({ detail: err.message, code: err.code, request_id: requestId });
      return;
    }
    logEvent('error', 'unhandled_root_error', {
      request_id: requestId,
      path: req.path,
      error: err instanceof Error ? err.message : 'unknown_error',
    });
    res.status(500).json({ detail: 'Internal server error.', code: 'internal_error', request_id: requestId });
  });

  return app;
}
