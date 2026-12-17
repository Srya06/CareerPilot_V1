import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { extractText, getDocumentProxy } from 'unpdf';
import type {
  ApplicationDraft,
  ApplicationRecord,
  ApplicationStatus,
  JobCardView,
  JobRecord,
  OnboardingStep,
  OutreachMessage,
  ParsedResumePayload,
  QualityReport,
  RecruiterContact,
  ReportTargetType,
  ResumeEntry,
  ResumeSkill,
} from '../src/types.ts';
import { canonicalizeSkill, computeMatch, normalizeCity } from '../src/lib/matching.ts';
import {
  validateApplicationTransition,
  validateOutreachTransition,
} from '../src/lib/stateMachines.ts';
import {
  MAX_RESUME_BYTES,
  filterParsedResumeByEvidence,
  validateHeaderSafety,
  validatePdfBuffer,
  verifyKitClaimsDeterministic,
} from '../src/lib/resumeGuard.ts';
import { requireAuth, signDemoToken, type AuthenticatedRequest } from './auth.ts';
import {
  AIUnavailableError,
  companionRespondWithAI,
  extractJobDetailsWithAI,
  factCheckKitWithAI,
  generateApplicationKitWithAI,
  generateOutreachDraftWithAI,
  inferCandidateNameFromText,
  parseResumeWithAI,
  searchJobsOnWebWithAI,
} from './gemini.ts';
import {
  extractSkillsFromDescription,
  runLiveInternetScrape,
} from './ingestion.ts';
import {
  buildCandidateFacts,
  ensureUserRecord,
  getStore,
  hasRequiredConsents,
  initializeCleanUser,
  saveStore,
  syncUserToCloud,
  upsertIngestedJobs,
} from './store.ts';
import {
  deleteUserFromSupabase,
  getPublicSupabaseConfig,
  isSupabaseEnvConfigured,
  isSupabaseSchemaReady,
  uploadPdfToSupabase,
} from './supabaseSync.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_RESUME_BYTES + 1024 },
});

export function createApiRouter(): express.Router {
  const router = express.Router();
  router.use(express.json({ limit: '2mb' }));

  // Public health endpoint
  router.get('/health', async (_req, res) => {
    const store = getStore();
    const supabaseConfigured = isSupabaseEnvConfigured();
    const supabaseSchemaReady = supabaseConfigured ? await isSupabaseSchemaReady() : false;
    res.json({
      status: 'ok',
      version: '1.0.0',
      gemini_configured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      supabase_configured: supabaseConfigured,
      supabase_schema_ready: supabaseSchemaReady,
      jobs_count: store.jobs.filter((j) => !j.owner_user_id && j.status === 'active').length,
      last_ingestion_at: store.lastIngestionAt,
    });
  });

  // Public Supabase client config (returns URL + publishable key only; never exposes secret keys)
  router.get('/auth/config', (_req, res) => {
    const cfg = getPublicSupabaseConfig();
    res.json({
      supabase_configured: Boolean(cfg.supabaseUrl && cfg.supabasePublishableKey),
      supabase_url: cfg.supabaseUrl,
      supabase_publishable_key: cfg.supabasePublishableKey,
    });
  });

  // Public report form endpoint (Blueprint §10)
  router.post('/public-reports', (req, res) => {
    const { url, reason } = req.body as { url?: string; reason?: string };
    if (!url || !reason || reason.trim().length < 5) {
      res.status(422).json({ detail: 'Both listing URL and reason (min 5 chars) are required.', code: 'validation_error' });
      return;
    }
    const store = getStore();
    const record = {
      id: crypto.randomUUID(),
      url: url.trim().slice(0, 500),
      reason: reason.trim().slice(0, 1000),
      created_at: new Date().toISOString(),
    };
    store.publicReports.push(record);
    saveStore();
    res.status(202).json({ id: record.id, status: 'submitted' });
  });

  // Instant guest/session minting — always starts cleanly without synthetic profiles
  router.post('/auth/demo', (req, res) => {
    const { email } = req.body as { mode?: 'seeded' | 'fresh'; email?: string };
    const store = getStore();
    const cleanEmail = (email || `guest-${crypto.randomUUID().slice(0, 6)}@guest.local`).trim().toLowerCase();
    const userId = crypto.randomUUID();
    initializeCleanUser(store, userId, cleanEmail);
    saveStore();
    const token = signDemoToken(userId, cleanEmail);
    res.json({ token, user_id: userId, email: cleanEmail, onboarded: false });
  });

  // All endpoints below require verified Bearer token
  router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    const profile = ensureUserRecord(userId, email);
    const store = getStore();
    res.json({
      user_id: userId,
      email: profile.email,
      onboarded: Boolean(profile.onboarded_at),
      onboarding_step: profile.onboarding_step,
      role: profile.role,
      consents: store.consents[userId] ?? [],
    });
  });

  router.post('/consents', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    ensureUserRecord(userId, email);
    const { kind, version } = req.body as { kind?: 'age_18' | 'resume_processing' | 'terms'; version?: string };
    if (!kind || !['age_18', 'resume_processing', 'terms'].includes(kind)) {
      res.status(422).json({ detail: 'Invalid consent kind.', code: 'validation_error' });
      return;
    }
    const store = getStore();
    const list = store.consents[userId] ?? [];
    const existing = list.find((c) => c.kind === kind && !c.revoked_at);
    if (existing) {
      res.status(201).json(existing);
      return;
    }
    const record = {
      id: crypto.randomUUID(),
      user_id: userId,
      kind,
      version: version || '2026-12',
      granted_at: new Date().toISOString(),
      revoked_at: null,
    };
    list.push(record);
    store.consents[userId] = list;
    saveStore();
    syncUserToCloud(userId);
    res.status(201).json(record);
  });

  router.get('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    const profile = ensureUserRecord(userId, email);
    const store = getStore();
    res.json({
      profile,
      preferences: store.preferences[userId],
      settings: store.settings[userId],
      skills: (store.resumeSkills[userId] ?? []).filter((s) => s.confirmed),
      entries: (store.resumeEntries[userId] ?? []).filter((e) => e.confirmed),
      resumes: store.resumes[userId] ?? [],
    });
  });

  router.put('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    const profile = ensureUserRecord(userId, email);
    const body = req.body as Partial<typeof profile>;

    if (body.grad_year !== undefined && body.grad_year !== null) {
      if (body.grad_year < 2000 || body.grad_year > 2035) {
        res.status(422).json({ detail: 'Graduation year must be between 2000 and 2035.', code: 'validation_error' });
        return;
      }
    }

    const store = getStore();
    store.profiles[userId] = {
      ...profile,
      full_name: body.full_name ?? profile.full_name,
      headline: body.headline ?? profile.headline,
      degree: body.degree !== undefined ? body.degree : profile.degree,
      branch: body.branch !== undefined ? body.branch : profile.branch,
      institution: body.institution !== undefined ? body.institution : profile.institution,
      grad_year: body.grad_year !== undefined ? body.grad_year : profile.grad_year,
      experience_years: body.experience_years !== undefined ? Number(body.experience_years) : profile.experience_years,
    };
    saveStore();
    syncUserToCloud(userId);
    res.json(store.profiles[userId]);
  });

  router.put('/preferences', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    ensureUserRecord(userId, email);
    const store = getStore();
    const current = store.preferences[userId];
    const body = req.body as Partial<typeof current>;

    if (body.roles && (body.roles.length < 1 || body.roles.length > 8)) {
      res.status(422).json({ detail: 'Select between 1 and 8 target roles.', code: 'validation_error' });
      return;
    }

    store.preferences[userId] = {
      ...current,
      ...body,
      user_id: userId,
    };
    saveStore();
    syncUserToCloud(userId);
    res.json(store.preferences[userId]);
  });

  router.put('/onboarding', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    const profile = ensureUserRecord(userId, email);
    const { step } = req.body as { step?: OnboardingStep };
    const validSteps: OnboardingStep[] = [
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
    ];
    if (!step || !validSteps.includes(step)) {
      res.status(422).json({ detail: 'Invalid onboarding step.', code: 'validation_error' });
      return;
    }
    const store = getStore();
    store.profiles[userId] = {
      ...profile,
      onboarding_step: step,
      onboarded_at: step === 'done' ? profile.onboarded_at || new Date().toISOString() : profile.onboarded_at,
    };
    saveStore();
    syncUserToCloud(userId);
    res.json({ onboarding_step: step, onboarded: Boolean(store.profiles[userId].onboarded_at) });
  });

  router.get('/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    ensureUserRecord(userId, email);
    const store = getStore();
    res.json(store.settings[userId]);
  });

  router.put('/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    ensureUserRecord(userId, email);
    const store = getStore();
    const current = store.settings[userId];
    const body = req.body as Partial<typeof current>;
    const threshold = body.match_threshold ?? current.match_threshold;
    const limit = body.daily_draft_limit ?? current.daily_draft_limit;

    if (threshold < 0 || threshold > 100 || limit < 1 || limit > 10) {
      res.status(422).json({ detail: 'Match threshold must be 0-100 and daily limit 1-10.', code: 'validation_error' });
      return;
    }

    store.settings[userId] = {
      ...current,
      ...body,
      user_id: userId,
    };
    saveStore();
    syncUserToCloud(userId);
    res.json(store.settings[userId]);
  });

  // Resumes (M04): PDF upload or text paste -> Gemini AI parsing with strict evidence check
  router.get('/resumes', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    ensureUserRecord(userId, email);
    const store = getStore();
    res.json({ items: store.resumes[userId] ?? [] });
  });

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

  router.post('/resumes', requireAuth, handleResumeUploadMiddleware, async (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    ensureUserRecord(userId, email);

    if (!hasRequiredConsents(userId)) {
      res.status(403).json({
        detail: '18+ age and resume processing consents are required before uploading a resume.',
        code: 'consent_required',
      });
      return;
    }

    const file = req.file;
    let rawTextInput = typeof req.body?.raw_text === 'string' ? req.body.raw_text.trim() : '';

    if (!file && !rawTextInput) {
      res.status(422).json({ detail: 'Upload a PDF file (<= 5 MB) or paste resume text.', code: 'validation_error' });
      return;
    }

    let pdfBase64: string | undefined;
    let filename = 'Pasted_Resume.txt';
    let sizeBytes = Buffer.byteLength(rawTextInput, 'utf8');

    if (file) {
      const check = validatePdfBuffer(new Uint8Array(file.buffer), file.originalname);
      if (!check.ok) {
        const status = check.code === 'file_too_large' ? 413 : check.code === 'unsupported_file' ? 415 : 422;
        res.status(status).json({ detail: check.detail, code: check.code });
        return;
      }
      filename = file.originalname;
      sizeBytes = file.size;
      pdfBase64 = file.buffer.toString('base64');

      // Extract selectable text directly from the PDF so parsing works reliably and evidence quotes stay verbatim
      if (!rawTextInput) {
        try {
          const pdfDoc = await getDocumentProxy(new Uint8Array(file.buffer));
          const { text } = await extractText(pdfDoc, { mergePages: true });
          const extracted = Array.isArray(text) ? text.join('\n') : String(text ?? '');
          if (extracted.trim().length > 0) {
            rawTextInput = extracted.trim();
          }
        } catch {
          // Image-only or malformed text table; fall back to multimodal Gemini PDF parsing below
        }
      }
    }

    const store = getStore();
    const resumeId = crypto.randomUUID();
    const now = new Date().toISOString();
    const existingList = store.resumes[userId] ?? [];

    try {
      if (file) {
        void uploadPdfToSupabase(userId, resumeId, file.buffer);
        try {
          const baseDir = process.env.VERCEL ? path.join(os.tmpdir(), 'resumes', userId) : path.join(process.cwd(), 'data', 'resumes', userId);
          fs.mkdirSync(baseDir, { recursive: true });
          fs.writeFileSync(path.join(baseDir, `${resumeId}.pdf`), file.buffer);
        } catch {
          // Non-fatal on ephemeral/read-only filesystems
        }
      }

      const parsed = await parseResumeWithAI({
        rawText: rawTextInput || undefined,
        pdfBase64,
      });

      const extractedName = rawTextInput ? inferCandidateNameFromText(rawTextInput) : null;
      const profile = store.profiles[userId];
      if (extractedName && profile && !profile.full_name) {
        profile.full_name = extractedName;
      }

      const record = {
        id: resumeId,
        user_id: userId,
        filename,
        size_bytes: sizeBytes,
        parse_status: 'needs_review' as const,
        version: existingList.length + 1,
        raw_text: rawTextInput,
        parsed,
        error_code: null,
        confirmed_at: null,
        is_current: false,
        created_at: now,
      };
      store.resumes[userId] = [record, ...existingList];
      saveStore();
      syncUserToCloud(userId);
      res.status(202).json({ ...record, extracted_name: extractedName });
    } catch (err) {
      const errorCode = err instanceof AIUnavailableError ? err.code : 'parse_failed';
      const detail =
        file && !rawTextInput
          ? 'Could not extract selectable text from this PDF (it may be an image-only scan) and AI vision is busy. Please paste your resume text or enter details manually.'
          : err instanceof Error
          ? err.message
          : 'Unable to parse resume.';
      const failedRecord = {
        id: resumeId,
        user_id: userId,
        filename,
        size_bytes: sizeBytes,
        parse_status: 'failed' as const,
        version: existingList.length + 1,
        raw_text: rawTextInput,
        parsed: null,
        error_code: errorCode,
        confirmed_at: null,
        is_current: false,
        created_at: now,
      };
      store.resumes[userId] = [failedRecord, ...existingList];
      saveStore();
      const status = file && !rawTextInput ? 422 : err instanceof AIUnavailableError ? 503 : 422;
      res.status(status).json({ detail, code: errorCode, resume: failedRecord });
    }
  });

  router.post('/resumes/:id/confirm', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    const profile = ensureUserRecord(userId, email);
    const store = getStore();
    const resumes = store.resumes[userId] ?? [];
    const target = resumes.find((r) => r.id === req.params.id);

    if (!target) {
      res.status(404).json({ detail: 'Resume not found.', code: 'not_found' });
      return;
    }

    const body = req.body as Partial<ParsedResumePayload> & {
      full_name?: string;
      degree?: string | null;
      branch?: string | null;
      institution?: string | null;
      grad_year?: number | null;
      experience_years?: number;
    };

    if (body.grad_year !== undefined && body.grad_year !== null && (body.grad_year < 2000 || body.grad_year > 2035)) {
      res.status(422).json({ detail: 'Graduation year must be between 2000 and 2035.', code: 'validation_error' });
      return;
    }

    const now = new Date().toISOString();

    // Mark all previous resumes non-current and confirm this one
    store.resumes[userId] = resumes.map((r) =>
      r.id === target.id
        ? { ...r, parse_status: 'confirmed', confirmed_at: now, is_current: true }
        : { ...r, is_current: false }
    );

    const confirmedSkills: ResumeSkill[] = (body.skills ?? []).map((sk) => ({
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
      ...(body.education ?? []).map((ed) => ({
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
      ...(body.projects ?? []).map((pr) => ({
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
      ...(body.experience ?? []).map((ex) => ({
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
      ...(body.certifications ?? []).map((ce) => ({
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

    // If user confirmed without uploading a real PDF (manual fallback), create or update virtual confirmed resume
    store.resumeSkills[userId] = confirmedSkills;
    store.resumeEntries[userId] = confirmedEntries;

    const firstEdu = (body.education ?? [])[0];
    store.profiles[userId] = {
      ...profile,
      full_name: body.full_name ?? profile.full_name,
      degree: body.degree !== undefined ? body.degree : (firstEdu?.degree ?? profile.degree),
      branch: body.branch !== undefined ? body.branch : (firstEdu?.branch ?? profile.branch),
      institution: body.institution !== undefined ? body.institution : (firstEdu?.institution ?? profile.institution),
      grad_year: body.grad_year !== undefined ? body.grad_year : (firstEdu?.grad_year ?? profile.grad_year),
      experience_years: body.experience_years ?? profile.experience_years,
    };

    if (store.settings[userId]) {
      store.settings[userId].preferred_resume_id = target.id;
    }

    saveStore();
    syncUserToCloud(userId);
    res.json({
      profile: store.profiles[userId],
      skills: confirmedSkills,
      entries: confirmedEntries,
    });
  });

  // Manual profile/skills confirmation when user skips PDF upload or AI is offline
  router.post('/resumes/manual-confirm', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    const profile = ensureUserRecord(userId, email);
    const body = req.body as Partial<ParsedResumePayload> & {
      full_name?: string;
      degree?: string | null;
      branch?: string | null;
      institution?: string | null;
      grad_year?: number | null;
      experience_years?: number;
    };

    if (body.grad_year !== undefined && body.grad_year !== null && (body.grad_year < 2000 || body.grad_year > 2035)) {
      res.status(422).json({ detail: 'Graduation year must be between 2000 and 2035.', code: 'validation_error' });
      return;
    }

    const store = getStore();
    const now = new Date().toISOString();
    const resumeId = crypto.randomUUID();
    const manualRecord = {
      id: resumeId,
      user_id: userId,
      filename: 'Manual_Confirmed_Profile.txt',
      size_bytes: 0,
      parse_status: 'confirmed' as const,
      version: (store.resumes[userId] ?? []).length + 1,
      raw_text: '',
      parsed: null,
      error_code: null,
      confirmed_at: now,
      is_current: true,
      created_at: now,
    };

    store.resumes[userId] = [
      manualRecord,
      ...(store.resumes[userId] ?? []).map((r) => ({ ...r, is_current: false })),
    ];

    const confirmedSkills: ResumeSkill[] = (body.skills ?? []).map((sk) => ({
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
      ...(body.projects ?? []).map((pr) => ({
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
      ...(body.experience ?? []).map((ex) => ({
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

    store.resumeSkills[userId] = confirmedSkills;
    store.resumeEntries[userId] = confirmedEntries;
    store.profiles[userId] = {
      ...profile,
      full_name: body.full_name ?? profile.full_name,
      degree: body.degree ?? profile.degree,
      branch: body.branch ?? profile.branch,
      institution: body.institution ?? profile.institution,
      grad_year: body.grad_year ?? profile.grad_year,
      experience_years: body.experience_years ?? profile.experience_years,
    };
    if (store.settings[userId]) {
      store.settings[userId].preferred_resume_id = resumeId;
    }
    saveStore();
    syncUserToCloud(userId);
    res.status(201).json({
      profile: store.profiles[userId],
      skills: confirmedSkills,
      entries: confirmedEntries,
    });
  });

  // Jobs feed + live auto-scrape + deterministic match-1.0 scoring & role alignment
  router.get('/jobs', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    const profile = ensureUserRecord(userId, email);
    const store = getStore();

    // Auto-populate real internet jobs if store has none yet
    if (store.jobs.filter((j) => !j.owner_user_id && j.status === 'active').length === 0) {
      try {
        const { jobs } = await runLiveInternetScrape();
        if (jobs.length > 0) {
          upsertIngestedJobs(jobs);
        }
      } catch {
        // Non-blocking fallback
      }
    }

    const prefs = store.preferences[userId];
    const skills = store.resumeSkills[userId] ?? [];
    const entries = store.resumeEntries[userId] ?? [];
    const apps = store.applications[userId] ?? [];

    const q = String(req.query.q ?? '').trim().toLowerCase();
    const city = String(req.query.city ?? '').trim();
    const workMode = String(req.query.work_mode ?? '').trim();
    const empType = String(req.query.employment_type ?? '').trim();
    const source = String(req.query.source ?? '').trim();
    const minScoreRaw = req.query.min_score ? Number(req.query.min_score) : null;
    const sort = String(req.query.sort ?? 'match');

    const prefRoles = (prefs?.roles ?? []).map((r) => r.toLowerCase());
    const wantsManagerOrLead = prefRoles.some((r) => /\b(manager|lead|product)\b/i.test(r));

    const computeRankWeight = (job: JobCardView): number => {
      const base = job.score ?? 0;
      const titleLower = job.title.toLowerCase();
      const descLower = job.description.toLowerCase();

      let roleBoost = 0;
      for (const r of prefRoles) {
        const tokens = r.split(/[\s/&]+/).filter((t) => t.length >= 2);
        const titleMatchedCount = tokens.filter((t) =>
          new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(titleLower)
        ).length;
        if (tokens.length > 0 && titleMatchedCount === tokens.length) {
          roleBoost = Math.max(roleBoost, 55);
        } else if (titleMatchedCount > 0) {
          roleBoost = Math.max(roleBoost, 28);
        } else if (
          tokens.some((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(descLower))
        ) {
          roleBoost = Math.max(roleBoost, 10);
        }
      }

      // Penalize senior / managerial titles for early-career / fresher profiles unless explicitly sought
      const isSeniorOrManager =
        /\b(manager|senior|sr\.?|staff|lead|architect|director|vp|principal|head|iii|iv|ii)\b/i.test(
          titleLower
        ) && !/\b(intern|fresher|junior|trainee|graduate)\b/i.test(titleLower);
      const seniorityPenalty = !wantsManagerOrLead && isSeniorOrManager ? -45 : 0;

      // Slight boost for explicit early-career titles
      const earlyCareerBoost = /\b(intern|internship|fresher|junior|associate|sde[- ]?1|graduate|entry)\b/i.test(
        titleLower
      )
        ? 18
        : 0;

      // Prevent unrelated 1-keyword jobs from outranking multi-skill engineering roles
      const lowSkillPenalty = job.skills.length < 2 && roleBoost === 0 ? -30 : 0;
      return base + roleBoost + earlyCareerBoost + seniorityPenalty + lowSkillPenalty;
    };

    let items: JobCardView[] = store.jobs
      .filter((j) => j.status === 'active' && (j.owner_user_id === null || j.owner_user_id === userId))
      .map((job) => {
        const match = computeMatch({
          profile,
          preferences: prefs,
          confirmedSkills: skills,
          confirmedEntries: entries,
          job,
        });
        const app = apps.find((a) => a.job_id === job.id);
        return {
          ...job,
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
    if (workMode) {
      items = items.filter((j) => j.work_mode === workMode);
    }
    if (empType) {
      items = items.filter((j) => j.employment_type === empType);
    }
    if (source) {
      items = items.filter((j) => j.source_type === source);
    }
    if (minScoreRaw !== null && !Number.isNaN(minScoreRaw)) {
      items = items.filter((j) => (j.score ?? -1) >= minScoreRaw);
    }

    if (sort === 'recent') {
      items.sort((a, b) => (b.posted_at ?? '').localeCompare(a.posted_at ?? ''));
    } else {
      items.sort((a, b) => computeRankWeight(b) - computeRankWeight(a));
    }

    res.json({ items, total: items.length });
  });

  // Live internet scrape + optional web search grounding
  router.post('/jobs/ingest', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    ensureUserRecord(userId, email);
    const store = getStore();
    const prefs = store.preferences[userId];

    const liveScrapePromise = runLiveInternetScrape();
    const webSearchPromise = Promise.race<JobRecord[]>([
      searchJobsOnWebWithAI({
        roles: prefs?.roles ?? ['AI Engineer', 'Software Engineer'],
        cities: prefs?.cities ?? ['Bengaluru'],
        employmentTypes: prefs?.employment_types ?? ['full_time', 'internship'],
      }),
      new Promise<JobRecord[]>((resolve) => setTimeout(() => resolve([]), 4500)),
    ]);

    const [{ jobs, sources_checked }, webJobs] = await Promise.all([liveScrapePromise, webSearchPromise]);
    const collected = [...jobs, ...webJobs];
    if (webJobs.length > 0) {
      sources_checked.push({ name: 'Gemini Web Search', status: 'ok', count: webJobs.length });
    }

    const { inserted, updated } = upsertIngestedJobs(collected);
    res.json({
      fetched: collected.length,
      inserted,
      updated,
      sources_checked,
      ran_at: new Date().toISOString(),
    });
  });

  // Conversational Companion timeline & AI chat handler
  router.get('/chat', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    ensureUserRecord(userId, email);
    const store = getStore();
    const turns = store.chatHistory[userId] ?? [];
    res.json({ turns });
  });

  router.post('/companion/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    const profile = ensureUserRecord(userId, email);
    const { message } = req.body as { message?: string };

    if (!message || !message.trim()) {
      res.status(422).json({ detail: 'Message cannot be empty.', code: 'validation_error' });
      return;
    }

    const store = getStore();
    const history = store.chatHistory[userId] ?? [];
    const now = new Date().toISOString();
    const userTurn = {
      id: crypto.randomUUID(),
      role: 'user' as const,
      text: message.trim().slice(0, 1000),
      created_at: now,
    };
    history.push(userTurn);

    const prefs = store.preferences[userId];
    const skills = (store.resumeSkills[userId] ?? []).filter((s) => s.confirmed);
    const entries = store.resumeEntries[userId] ?? [];

    const existingJobs = store.jobs
      .filter((j) => j.status === 'active' && (j.owner_user_id === null || j.owner_user_id === userId))
      .slice(0, 12)
      .map((j) => `${j.title} at ${j.company} (${j.city || 'Remote'})`);

    const aiReply = await companionRespondWithAI({
      message: userTurn.text,
      profile,
      preferences: prefs,
      confirmedSkillNames: skills.map((s) => s.name),
      matchedJobsSummary: existingJobs.join('; ') || 'No scraped jobs cached yet',
    });

    if (aiReply.extracted_roles.length > 0) {
      prefs.roles = Array.from(new Set([...aiReply.extracted_roles, ...prefs.roles])).slice(0, 6);
    }
    if (aiReply.extracted_cities.length > 0) {
      prefs.cities = Array.from(new Set([...aiReply.extracted_cities, ...prefs.cities])).slice(0, 6);
    }

    let matchedJobIds: string[] | undefined;
    if (aiReply.action === 'scrape_jobs' || store.jobs.filter((j) => !j.owner_user_id).length === 0) {
      try {
        const [{ jobs }, webJobs] = await Promise.all([
          runLiveInternetScrape(),
          Promise.race<JobRecord[]>([
            searchJobsOnWebWithAI({
              roles: prefs.roles.length ? prefs.roles : ['Software Engineer'],
              cities: prefs.cities.length ? prefs.cities : ['Bengaluru'],
              employmentTypes: prefs.employment_types,
            }),
            new Promise<JobRecord[]>((resolve) => setTimeout(() => resolve([]), 3500)),
          ]),
        ]);
        upsertIngestedJobs([...jobs, ...webJobs]);
      } catch {
        // Use latest scraped jobs already in store
      }
      const prefRolesLower = prefs.roles.map((r) => r.toLowerCase());
      const ranked = store.jobs
        .filter((j) => j.status === 'active' && (j.owner_user_id === null || j.owner_user_id === userId))
        .map((job) => {
          const match = computeMatch({
            profile,
            preferences: prefs,
            confirmedSkills: skills,
            confirmedEntries: entries,
            job,
          });
          const titleLower = job.title.toLowerCase();
          const roleHit = prefRolesLower.some((r) =>
            r.split(/[\s/&]+/).some((t) => t.length >= 2 && titleLower.includes(t))
          );
          return { id: job.id, rank: (match.score ?? 0) + (roleHit ? 35 : 0) };
        })
        .sort((a, b) => b.rank - a.rank)
        .slice(0, 8)
        .map((x) => x.id);
      matchedJobIds = ranked;
    }

    const assistantTurn = {
      id: crypto.randomUUID(),
      role: 'assistant' as const,
      text: aiReply.reply,
      created_at: new Date().toISOString(),
      job_ids: matchedJobIds,
    };
    history.push(assistantTurn);
    store.chatHistory[userId] = history.slice(-60);
    saveStore();
    syncUserToCloud(userId);

    res.json({
      turns: store.chatHistory[userId],
      action: aiReply.action,
      job_ids: matchedJobIds ?? [],
    });
  });

  // Paste-job AI extraction preview (M08)
  router.post('/jobs/paste/extract', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { title, company, description } = req.body as {
      title?: string;
      company?: string;
      description?: string;
    };

    if (!title || !company || !description || description.trim().length < 200 || description.trim().length > 20000) {
      res.status(422).json({
        detail: 'Provide job title, company, and description between 200 and 20,000 characters.',
        code: 'validation_error',
      });
      return;
    }

    try {
      const extracted = await extractJobDetailsWithAI({ title, company, description });
      res.json({ extracted, method: 'gemini' });
    } catch (err) {
      // Fallback deterministic extraction so paste-job remains useful if AI key isn't set,
      // while reporting method: 'heuristic' transparently.
      const fallbackSkills = extractSkillsFromDescription(description);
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
  });

  // Save confirmed pasted job (private to owner_user_id per M08-A3)
  router.post('/jobs/paste', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    const profile = ensureUserRecord(userId, email);
    const body = req.body as {
      title?: string;
      company?: string;
      description?: string;
      url?: string;
      city?: string;
      work_mode?: JobRecord['work_mode'];
      employment_type?: JobRecord['employment_type'];
      skills?: { name: string; required: boolean }[];
      grad_years?: number[];
      degrees?: string[];
      branches?: string[];
      min_exp?: number | null;
    };

    if (!body.title || !body.company || !body.description || body.description.trim().length < 200) {
      res.status(422).json({
        detail: 'Title, company, and description (200-20,000 chars) are required.',
        code: 'validation_error',
      });
      return;
    }

    const now = new Date().toISOString();
    const job: JobRecord = {
      id: `pasted-${crypto.randomUUID()}`,
      source_name: 'Added by you',
      source_type: 'pasted',
      owner_user_id: userId,
      external_id: crypto.randomUUID(),
      company: body.company.trim(),
      title: body.title.trim(),
      description: body.description.trim(),
      city: body.city?.trim() || null,
      country: 'India',
      work_mode: body.work_mode ?? 'unknown',
      employment_type: body.employment_type ?? 'unknown',
      min_exp: body.min_exp ?? null,
      max_exp: null,
      grad_years: body.grad_years ?? [],
      degrees: body.degrees ?? [],
      branches: body.branches ?? [],
      salary_text: null,
      url: body.url?.trim() || null,
      posted_at: now,
      last_verified_at: now,
      status: 'active',
      skills: (body.skills ?? []).map((s) => ({
        name: s.name.trim(),
        canonical_name: canonicalizeSkill(s.name),
        required: Boolean(s.required),
      })),
    };

    const store = getStore();
    store.jobs.unshift(job);
    saveStore();
    syncUserToCloud(userId);

    const match = computeMatch({
      profile,
      preferences: store.preferences[userId],
      confirmedSkills: store.resumeSkills[userId] ?? [],
      confirmedEntries: store.resumeEntries[userId] ?? [],
      job,
    });

    res.status(201).json({ job, match });
  });

  router.get('/jobs/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    const profile = ensureUserRecord(userId, email);
    const store = getStore();
    const job = store.jobs.find((j) => j.id === req.params.id);

    if (!job || (job.owner_user_id !== null && job.owner_user_id !== userId)) {
      res.status(404).json({ detail: 'Job not found.', code: 'not_found' });
      return;
    }

    const match = computeMatch({
      profile,
      preferences: store.preferences[userId],
      confirmedSkills: store.resumeSkills[userId] ?? [],
      confirmedEntries: store.resumeEntries[userId] ?? [],
      job,
    });
    const app = (store.applications[userId] ?? []).find((a) => a.job_id === job.id);

    res.json({
      ...job,
      score: match.score,
      eligibility: match.eligibility,
      reasons: match.reasons,
      match,
      application_status: app?.status ?? null,
      application_id: app?.id ?? null,
    });
  });

  // Applications & Kit Editor (M09 + M10)
  router.get('/applications', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    const profile = ensureUserRecord(userId, email);
    const store = getStore();
    const statusFilter = req.query.status ? String(req.query.status) : null;

    const list = (store.applications[userId] ?? [])
      .filter((a) => !statusFilter || a.status === statusFilter)
      .map((app) => {
        const job = store.jobs.find((j) => j.id === app.job_id);
        const appDrafts = (store.drafts[userId] ?? []).filter((d) => d.application_id === app.id);
        const latestDraft = appDrafts.sort((a, b) => b.version - a.version)[0] ?? null;
        const events = (store.applicationEvents[userId] ?? []).filter((e) => e.application_id === app.id);
        const match = job
          ? computeMatch({
              profile,
              preferences: store.preferences[userId],
              confirmedSkills: store.resumeSkills[userId] ?? [],
              confirmedEntries: store.resumeEntries[userId] ?? [],
              job,
            })
          : undefined;
        return { ...app, job, match, latest_draft: latestDraft, events };
      });

    res.json({ items: list, total: list.length });
  });

  router.post('/applications', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    ensureUserRecord(userId, email);
    const { job_id } = req.body as { job_id?: string };
    if (!job_id) {
      res.status(422).json({ detail: 'job_id is required.', code: 'validation_error' });
      return;
    }

    const store = getStore();
    const job = store.jobs.find((j) => j.id === job_id);
    if (!job || (job.owner_user_id !== null && job.owner_user_id !== userId)) {
      res.status(404).json({ detail: 'Job not found.', code: 'not_found' });
      return;
    }

    const list = store.applications[userId] ?? [];
    const existing = list.find((a) => a.job_id === job_id);
    if (existing) {
      res.status(201).json(existing);
      return;
    }

    const now = new Date().toISOString();
    const app: ApplicationRecord = {
      id: crypto.randomUUID(),
      user_id: userId,
      job_id,
      status: 'saved',
      notes: '',
      approved_at: null,
      applied_at: null,
      created_at: now,
      updated_at: now,
    };
    list.unshift(app);
    store.applications[userId] = list;
    store.applicationEvents[userId] = [
      ...(store.applicationEvents[userId] ?? []),
      {
        id: crypto.randomUUID(),
        application_id: app.id,
        from_status: null,
        to_status: 'saved',
        note: 'Saved to tracker',
        created_at: now,
      },
    ];
    saveStore();
    syncUserToCloud(userId);
    res.status(201).json(app);
  });

  router.get('/applications/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    const profile = ensureUserRecord(userId, email);
    const store = getStore();
    const app = (store.applications[userId] ?? []).find((a) => a.id === req.params.id);
    if (!app) {
      res.status(404).json({ detail: 'Application not found.', code: 'not_found' });
      return;
    }
    const job = store.jobs.find((j) => j.id === app.job_id);
    const drafts = (store.drafts[userId] ?? [])
      .filter((d) => d.application_id === app.id)
      .sort((a, b) => b.version - a.version);
    const events = (store.applicationEvents[userId] ?? []).filter((e) => e.application_id === app.id);
    const match = job
      ? computeMatch({
          profile,
          preferences: store.preferences[userId],
          confirmedSkills: store.resumeSkills[userId] ?? [],
          confirmedEntries: store.resumeEntries[userId] ?? [],
          job,
        })
      : undefined;

    res.json({
      ...app,
      job,
      match,
      latest_draft: drafts[0] ?? null,
      events,
      facts: buildCandidateFacts(userId),
    });
  });

  router.delete('/applications/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId } = req.user!;
    const store = getStore();
    const list = store.applications[userId] ?? [];
    const app = list.find((a) => a.id === req.params.id);
    if (!app) {
      res.status(404).json({ detail: 'Application not found.', code: 'not_found' });
      return;
    }
    if (app.status !== 'saved') {
      res.status(409).json({ detail: 'Only saved applications can be deleted; withdraw active ones.', code: 'invalid_transition' });
      return;
    }
    store.applications[userId] = list.filter((a) => a.id !== app.id);
    saveStore();
    syncUserToCloud(userId);
    res.status(204).end();
  });

  // Prepare Application Kit via Gemini + Fact Checker (M09)
  router.post('/applications/prepare', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    ensureUserRecord(userId, email);
    const { job_id, questions } = req.body as { job_id?: string; questions?: string[] };

    if (!job_id) {
      res.status(422).json({ detail: 'job_id is required.', code: 'validation_error' });
      return;
    }

    const store = getStore();
    const job = store.jobs.find((j) => j.id === job_id);
    if (!job || (job.owner_user_id !== null && job.owner_user_id !== userId)) {
      res.status(404).json({ detail: 'Job not found.', code: 'not_found' });
      return;
    }

    const facts = buildCandidateFacts(userId);
    if (facts.length <= 1) {
      res.status(422).json({
        detail: 'Confirm at least your skills or projects in your profile before drafting an application kit.',
        code: 'validation_error',
      });
      return;
    }

    const apps = store.applications[userId] ?? [];
    let app = apps.find((a) => a.job_id === job_id);
    const now = new Date().toISOString();

    if (!app) {
      app = {
        id: crypto.randomUUID(),
        user_id: userId,
        job_id,
        status: 'saved',
        notes: '',
        approved_at: null,
        applied_at: null,
        created_at: now,
        updated_at: now,
      };
      apps.unshift(app);
      store.applications[userId] = apps;
      store.applicationEvents[userId] = [
        ...(store.applicationEvents[userId] ?? []),
        { id: crypto.randomUUID(), application_id: app.id, from_status: null, to_status: 'saved', note: 'Created for kit preparation', created_at: now },
      ];
    }

    try {
      const generated = await generateApplicationKitWithAI({
        facts,
        jobTitle: job.title,
        company: job.company,
        jobDescription: job.description,
        questions: questions ?? [],
      });

      const allClaims = [
        ...generated.bullets,
        ...generated.cover_letter.paragraphs,
        ...generated.answers.map((a) => ({ text: a.text, fact_ids: a.fact_ids })),
      ];

      const aiVerdicts = await factCheckKitWithAI({ claims: allClaims, facts });
      const factCheck = verifyKitClaimsDeterministic(allClaims, facts, aiVerdicts);

      const existingDrafts = (store.drafts[userId] ?? []).filter((d) => d.application_id === app.id);
      const nextVersion = existingDrafts.length + 1;

      const draft: ApplicationDraft = {
        id: crypto.randomUUID(),
        application_id: app.id,
        version: nextVersion,
        bullets: generated.bullets,
        cover_letter: generated.cover_letter,
        answers: generated.answers,
        questions: generated.questions,
        fact_check: factCheck,
        approved_at: null,
        created_at: now,
      };

      store.drafts[userId] = [draft, ...(store.drafts[userId] ?? [])];

      const prevStatus = app.status;
      if (prevStatus === 'saved' || prevStatus === 'approved' || prevStatus === 'draft') {
        app.status = 'ready_for_review';
        app.approved_at = null;
        app.updated_at = now;
        store.applicationEvents[userId] = [
          ...(store.applicationEvents[userId] ?? []),
          {
            id: crypto.randomUUID(),
            application_id: app.id,
            from_status: prevStatus,
            to_status: 'ready_for_review',
            note: `Draft v${nextVersion} prepared and fact-checked`,
            created_at: now,
          },
        ];
      }
      saveStore();
      syncUserToCloud(userId);
      res.status(202).json({ ...app, latest_draft: draft, job });
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'AI kit generation failed.';
      res.status(503).json({ detail, code: 'ai_unavailable', application_id: app.id });
    }
  });

  // Edit draft -> creates new version & resets approved -> draft (Blueprint §9 & M09-A3)
  router.patch('/applications/:id/draft', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { userId } = req.user!;
    const store = getStore();
    const app = (store.applications[userId] ?? []).find((a) => a.id === req.params.id);
    if (!app) {
      res.status(404).json({ detail: 'Application not found.', code: 'not_found' });
      return;
    }

    const body = req.body as {
      version?: number;
      bullets?: ApplicationDraft['bullets'];
      cover_letter?: ApplicationDraft['cover_letter'];
      answers?: ApplicationDraft['answers'];
    };

    const existingDrafts = (store.drafts[userId] ?? [])
      .filter((d) => d.application_id === app.id)
      .sort((a, b) => b.version - a.version);
    const current = existingDrafts[0];
    if (current && body.version !== undefined && body.version !== current.version) {
      res.status(409).json({ detail: 'Draft version conflict. Reload latest draft.', code: 'version_conflict' });
      return;
    }

    const facts = buildCandidateFacts(userId);
    const nextBullets = body.bullets ?? current?.bullets ?? [];
    const nextCover = body.cover_letter ?? current?.cover_letter ?? { paragraphs: [] };
    const nextAnswers = body.answers ?? current?.answers ?? [];

    const allClaims = [
      ...nextBullets,
      ...nextCover.paragraphs,
      ...nextAnswers.map((a) => ({ text: a.text, fact_ids: a.fact_ids })),
    ];

    const factCheck = verifyKitClaimsDeterministic(allClaims, facts);
    const now = new Date().toISOString();
    const newVersion = (current?.version ?? 0) + 1;

    const newDraft: ApplicationDraft = {
      id: crypto.randomUUID(),
      application_id: app.id,
      version: newVersion,
      bullets: nextBullets,
      cover_letter: nextCover,
      answers: nextAnswers,
      questions: current?.questions ?? [],
      fact_check: factCheck,
      approved_at: null,
      created_at: now,
    };

    store.drafts[userId] = [newDraft, ...(store.drafts[userId] ?? [])];

    const prevStatus = app.status;
    if (prevStatus === 'approved' || prevStatus === 'saved') {
      app.status = 'draft';
      app.approved_at = null;
      app.updated_at = now;
      store.applicationEvents[userId] = [
        ...(store.applicationEvents[userId] ?? []),
        {
          id: crypto.randomUUID(),
          application_id: app.id,
          from_status: prevStatus,
          to_status: 'draft',
          note: `Edited draft v${newVersion} (approval cleared)`,
          created_at: now,
        },
      ];
    } else if (prevStatus === 'draft') {
      app.status = 'ready_for_review';
      app.updated_at = now;
    }

    saveStore();
    syncUserToCloud(userId);
    res.json({ draft: newDraft, application: app });
  });

  router.post('/applications/:id/approve', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId } = req.user!;
    const store = getStore();
    const app = (store.applications[userId] ?? []).find((a) => a.id === req.params.id);
    if (!app) {
      res.status(404).json({ detail: 'Application not found.', code: 'not_found' });
      return;
    }

    const drafts = (store.drafts[userId] ?? [])
      .filter((d) => d.application_id === app.id)
      .sort((a, b) => b.version - a.version);
    const latest = drafts[0];
    if (!latest) {
      res.status(422).json({ detail: 'Prepare or save a draft before approving.', code: 'validation_error' });
      return;
    }

    const { version, override_fact_check } = req.body as { version?: number; override_fact_check?: boolean };
    if (version !== undefined && version !== latest.version) {
      res.status(409).json({ detail: 'Draft version conflict.', code: 'version_conflict' });
      return;
    }

    if (!latest.fact_check.passed && !override_fact_check) {
      res.status(422).json({
        detail: 'Fact check flagged unverified sentences. Edit or confirm them before approving.',
        code: 'validation_error',
      });
      return;
    }

    const now = new Date().toISOString();
    const prevStatus = app.status;
    if (prevStatus === 'draft') {
      // Transition draft -> ready_for_review -> approved cleanly
      app.status = 'approved';
    } else {
      const check = validateApplicationTransition(prevStatus, 'approved');
      if (!check.ok) {
        res.status(409).json({ detail: check.detail, code: check.code });
        return;
      }
      app.status = 'approved';
    }
    latest.approved_at = now;
    app.approved_at = now;
    app.updated_at = now;

    store.applicationEvents[userId] = [
      ...(store.applicationEvents[userId] ?? []),
      {
        id: crypto.randomUUID(),
        application_id: app.id,
        from_status: prevStatus,
        to_status: 'approved',
        note: `User approved draft v${latest.version}`,
        created_at: now,
      },
    ];
    saveStore();
    syncUserToCloud(userId);
    res.json({ ...app, latest_draft: latest });
  });

  router.patch('/applications/:id/status', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId } = req.user!;
    const store = getStore();
    const app = (store.applications[userId] ?? []).find((a) => a.id === req.params.id);
    if (!app) {
      res.status(404).json({ detail: 'Application not found.', code: 'not_found' });
      return;
    }

    const { status, note, confirmed_by_user } = req.body as {
      status?: ApplicationStatus;
      note?: string;
      confirmed_by_user?: boolean;
    };

    if (!status) {
      res.status(422).json({ detail: 'Target status is required.', code: 'validation_error' });
      return;
    }

    const check = validateApplicationTransition(app.status, status, { confirmed_by_user });
    if (!check.ok) {
      res.status(check.code === 'invalid_transition' ? 409 : 422).json({ detail: check.detail, code: check.code });
      return;
    }

    const now = new Date().toISOString();
    const prev = app.status;
    app.status = status;
    app.updated_at = now;
    if (status === 'applied') {
      app.applied_at = now;
    }
    if (note !== undefined) {
      app.notes = note;
    }

    store.applicationEvents[userId] = [
      ...(store.applicationEvents[userId] ?? []),
      {
        id: crypto.randomUUID(),
        application_id: app.id,
        from_status: prev,
        to_status: status,
        note: note || (status === 'applied' ? 'Confirmed by user after submitting on company site' : null),
        created_at: now,
      },
    ];
    saveStore();
    syncUserToCloud(userId);
    res.json(app);
  });

  // Recruiter Contacts & Outreach (M11 + M12 — Bengaluru MVP)
  router.get('/contacts', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId } = req.user!;
    const store = getStore();
    const items = store.contacts.filter(
      (c) =>
        (c.owner_user_id === null || c.owner_user_id === userId) &&
        c.verification_status !== 'invalid'
    );
    res.json({ items });
  });

  router.post('/contacts', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId } = req.user!;
    const { company, email, name, role_title, source_url, city } = req.body as {
      company?: string;
      email?: string;
      name?: string;
      role_title?: string;
      source_url?: string;
      city?: string;
    };

    if (!company || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(422).json({ detail: 'Valid company name and email address are required.', code: 'validation_error' });
      return;
    }
    if (!validateHeaderSafety(email) || (name && !validateHeaderSafety(name))) {
      res.status(422).json({ detail: 'Invalid characters in contact fields.', code: 'validation_error' });
      return;
    }

    const normalizedCity = city?.trim() || 'Bengaluru';
    const contact: RecruiterContact = {
      id: crypto.randomUUID(),
      owner_user_id: userId,
      company: company.trim(),
      name: name?.trim() || null,
      role_title: role_title?.trim() || null,
      email: email.trim().toLowerCase(),
      city: normalizedCity.toLowerCase() === 'bangalore' ? 'Bengaluru' : normalizedCity,
      state: 'Karnataka',
      country: 'India',
      source_type: 'user_provided',
      source_url: source_url?.trim() || null,
      verification_status: 'user_provided',
      last_checked_at: new Date().toISOString(),
    };

    const store = getStore();
    store.contacts.unshift(contact);
    saveStore();
    syncUserToCloud(userId);
    res.status(201).json(contact);
  });

  router.get('/outreach', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId } = req.user!;
    const store = getStore();
    const list = (store.outreach[userId] ?? []).map((msg) => ({
      ...msg,
      contact: store.contacts.find((c) => c.id === msg.contact_id),
      job: msg.job_id ? store.jobs.find((j) => j.id === msg.job_id) : undefined,
    }));
    res.json({ items: list });
  });

  router.post('/outreach/prepare', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    ensureUserRecord(userId, email);
    const { contact_id, job_id } = req.body as { contact_id?: string; job_id?: string };

    if (!contact_id) {
      res.status(422).json({ detail: 'contact_id is required.', code: 'validation_error' });
      return;
    }

    const store = getStore();
    const contact = store.contacts.find((c) => c.id === contact_id);
    if (
      !contact ||
      (contact.owner_user_id !== null && contact.owner_user_id !== userId) ||
      contact.verification_status === 'invalid'
    ) {
      res.status(404).json({ detail: 'Valid recruiter contact not found.', code: 'not_found' });
      return;
    }

    const job = job_id ? store.jobs.find((j) => j.id === job_id) : undefined;
    const facts = buildCandidateFacts(userId);
    if (facts.length <= 1) {
      res.status(422).json({
        detail: 'Confirm your skills or projects in your profile before drafting recruiter outreach.',
        code: 'validation_error',
      });
      return;
    }

    try {
      const drafted = await generateOutreachDraftWithAI({
        facts,
        contact,
        jobTitle: job?.title,
        company: job?.company ?? contact.company,
      });

      const now = new Date().toISOString();
      const message: OutreachMessage = {
        id: crypto.randomUUID(),
        user_id: userId,
        contact_id: contact.id,
        job_id: job?.id ?? null,
        version: 1,
        status: 'needs_review',
        recipient: contact.email,
        subject: drafted.subject,
        body: drafted.body,
        resume_id: store.settings[userId]?.preferred_resume_id ?? null,
        claims: drafted.claims,
        missing_info: drafted.missing_info,
        contact_source_url: contact.source_url,
        verification_status: contact.verification_status,
        approved_at: null,
        sent_at: null,
        user_reported_sent: false,
        created_at: now,
        updated_at: now,
      };

      store.outreach[userId] = [message, ...(store.outreach[userId] ?? [])];
      saveStore();
      syncUserToCloud(userId);
      res.status(201).json({ ...message, contact, job });
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Outreach generation failed.';
      res.status(503).json({ detail, code: 'ai_unavailable' });
    }
  });

  router.patch('/outreach/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId } = req.user!;
    const store = getStore();
    const list = store.outreach[userId] ?? [];
    const msg = list.find((m) => m.id === req.params.id);
    if (!msg) {
      res.status(404).json({ detail: 'Outreach draft not found.', code: 'not_found' });
      return;
    }

    const { version, recipient, subject, body } = req.body as {
      version?: number;
      recipient?: string;
      subject?: string;
      body?: string;
    };

    if (version !== undefined && version !== msg.version) {
      res.status(409).json({ detail: 'Outreach draft version conflict.', code: 'version_conflict' });
      return;
    }
    if ((subject && !validateHeaderSafety(subject)) || (recipient && !validateHeaderSafety(recipient))) {
      res.status(422).json({ detail: 'Newlines are not allowed in email headers.', code: 'validation_error' });
      return;
    }

    msg.recipient = recipient?.trim() ?? msg.recipient;
    msg.subject = (subject?.trim() ?? msg.subject).slice(0, 80);
    msg.body = body ?? msg.body;
    msg.version += 1;
    msg.updated_at = new Date().toISOString();
    saveStore();
    syncUserToCloud(userId);
    res.json(msg);
  });

  router.post('/outreach/:id/mark-opened', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId } = req.user!;
    const store = getStore();
    const msg = (store.outreach[userId] ?? []).find((m) => m.id === req.params.id);
    if (!msg) {
      res.status(404).json({ detail: 'Outreach draft not found.', code: 'not_found' });
      return;
    }

    const check = validateOutreachTransition(msg.status, 'opened_externally');
    if (!check.ok) {
      res.status(409).json({ detail: check.detail, code: check.code });
      return;
    }

    msg.status = 'opened_externally';
    msg.approved_at = new Date().toISOString();
    msg.updated_at = new Date().toISOString();
    saveStore();
    syncUserToCloud(userId);
    res.json(msg);
  });

  router.post('/outreach/:id/mark-sent', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId } = req.user!;
    const store = getStore();
    const msg = (store.outreach[userId] ?? []).find((m) => m.id === req.params.id);
    if (!msg) {
      res.status(404).json({ detail: 'Outreach draft not found.', code: 'not_found' });
      return;
    }

    const { confirmed_by_user } = req.body as { confirmed_by_user?: boolean };
    const check = validateOutreachTransition(msg.status, 'sent', { confirmed_by_user });
    if (!check.ok) {
      res.status(check.code === 'invalid_transition' ? 409 : 422).json({ detail: check.detail, code: check.code });
      return;
    }

    msg.status = 'sent';
    msg.user_reported_sent = true;
    msg.sent_at = new Date().toISOString();
    msg.updated_at = msg.sent_at;
    saveStore();
    syncUserToCloud(userId);
    res.json(msg);
  });

  router.post('/outreach/:id/discard', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId } = req.user!;
    const store = getStore();
    const msg = (store.outreach[userId] ?? []).find((m) => m.id === req.params.id);
    if (!msg) {
      res.status(404).json({ detail: 'Outreach draft not found.', code: 'not_found' });
      return;
    }
    const check = validateOutreachTransition(msg.status, 'discarded');
    if (!check.ok) {
      res.status(409).json({ detail: check.detail, code: check.code });
      return;
    }
    msg.status = 'discarded';
    msg.updated_at = new Date().toISOString();
    saveStore();
    syncUserToCloud(userId);
    res.json(msg);
  });

  // Quality Reports (M13)
  router.get('/reports', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId } = req.user!;
    const store = getStore();
    const items = store.reports.filter((r) => r.reporter_user_id === userId);
    res.json({ items });
  });

  router.post('/reports', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId } = req.user!;
    const { target_type, target_id, category, description, evidence_url } = req.body as {
      target_type?: ReportTargetType;
      target_id?: string;
      category?: string;
      description?: string;
      evidence_url?: string;
    };

    if (!target_type || !target_id || !category) {
      res.status(422).json({ detail: 'target_type, target_id, and category are required.', code: 'validation_error' });
      return;
    }

    const report: QualityReport = {
      id: crypto.randomUUID(),
      reporter_user_id: userId,
      target_type,
      target_id,
      category,
      description: description?.trim() || null,
      evidence_url: evidence_url?.trim() || null,
      status: 'submitted',
      resolution_note: null,
      created_at: new Date().toISOString(),
    };

    const store = getStore();
    store.reports.unshift(report);
    saveStore();
    syncUserToCloud(userId);
    res.status(201).json(report);
  });

  // Account Export & Delete (M14)
  router.get('/account/export', requireAuth, (req: AuthenticatedRequest, res) => {
    const { userId, email } = req.user!;
    ensureUserRecord(userId, email);
    const store = getStore();
    const exportPayload = {
      exported_at: new Date().toISOString(),
      profile: store.profiles[userId],
      consents: store.consents[userId] ?? [],
      preferences: store.preferences[userId],
      settings: store.settings[userId],
      resumes: store.resumes[userId] ?? [],
      confirmed_skills: store.resumeSkills[userId] ?? [],
      confirmed_entries: store.resumeEntries[userId] ?? [],
      applications: store.applications[userId] ?? [],
      drafts: store.drafts[userId] ?? [],
      outreach: store.outreach[userId] ?? [],
      reports: store.reports.filter((r) => r.reporter_user_id === userId),
    };
    res.setHeader('Content-Disposition', 'attachment; filename="ai-career-companion-export.json"');
    res.json(exportPayload);
  });

  // Supabase setup helper endpoints (return static schema SQL & test connection)
  router.get('/supabase/schema', requireAuth, (_req, res) => {
    const schemaPath = path.resolve(process.cwd(), 'supabase', 'schema.sql');
    try {
      const sql = fs.readFileSync(schemaPath, 'utf8');
      res.json({ sql });
    } catch {
      res.status(404).json({ detail: 'Schema file not found.', code: 'not_found' });
    }
  });

  router.post('/supabase/recheck', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { userId } = req.user!;
    const ready = await isSupabaseSchemaReady(true);
    if (ready) {
      syncUserToCloud(userId);
    }
    res.json({ supabase_schema_ready: ready });
  });

  router.delete('/account', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { userId } = req.user!;
    const { confirm } = req.body as { confirm?: string };
    if (confirm !== 'DELETE') {
      res.status(422).json({ detail: 'Type DELETE to confirm permanent account removal.', code: 'validation_error' });
      return;
    }

    const store = getStore();
    delete store.profiles[userId];
    delete store.consents[userId];
    delete store.preferences[userId];
    delete store.settings[userId];
    delete store.resumes[userId];
    delete store.resumeSkills[userId];
    delete store.resumeEntries[userId];
    delete store.applications[userId];
    delete store.drafts[userId];
    delete store.applicationEvents[userId];
    delete store.outreach[userId];
    store.jobs = store.jobs.filter((j) => j.owner_user_id !== userId);
    store.contacts = store.contacts.filter((c) => c.owner_user_id !== userId);
    store.reports = store.reports.filter((r) => r.reporter_user_id !== userId);
    saveStore();
    await deleteUserFromSupabase(userId);
    res.status(202).json({ deleted: true });
  });

  return router;
}

export function createExpressApp(): express.Express {
  const app = express();
  app.use('/api', createApiRouter());
  return app;
}
