import crypto from 'node:crypto';
import express, { type NextFunction, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import { computeApplicationIntelligence } from '../src/lib/applicationIntelligence.ts';
import { buildCareerDigitalTwin, buildEvidenceSkillGraph } from '../src/lib/careerTwin.ts';
import {
  evaluateInterviewAnswer,
  generateInterviewLabQuestions,
  type InterviewLabSession,
} from '../src/lib/interviewLab.ts';
import { buildSharedIntelligenceSummary, computeJobTrustIndex } from '../src/lib/jobTrust.ts';
import type { AuthenticatedRequest } from './auth.ts';
import {
  executeAutopilotRule,
  getAutopilotLogs,
  getOrInitAutopilotRules,
  getUserNotifications,
  patchUserNotification,
  updateAutopilotRule,
  type AutopilotRuleKey,
} from './autopilot.ts';
import { requireFeatureFlag, type CareerPilotFeatureFlags } from './featureFlags.ts';
import { JOB_PROVIDER_REGISTRY, listRecentCareerEvents } from './providerRegistry.ts';
import type { CareerRepository } from './repository.ts';

function asyncHandler(
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req as AuthenticatedRequest, res, next)).catch(next);
  };
}

const VALID_AUTOPILOT_KEYS = new Set<AutopilotRuleKey>([
  'daily_job_discovery',
  'high_match_alerts',
  'job_expiry_alerts',
  'application_follow_ups',
  'resume_improvement_tips',
  'interview_prep_reminders',
  'weekly_career_report',
  'skill_development_reminders',
  'status_reconciliation',
  'recruiter_reply_check',
]);

const AutopilotPatchSchema = z
  .object({
    enabled: z.boolean().optional(),
    cadence: z.enum(['daily', 'weekly', 'on_event']).optional(),
    threshold: z.number().int().min(0).max(100).nullable().optional(),
  })
  .strict();

const AutopilotRunSchema = z
  .object({
    run_key: z.string().min(1).max(120).optional(),
  })
  .strict();

const NotificationPatchSchema = z
  .object({
    read: z.boolean().optional(),
    dismissed: z.boolean().optional(),
  })
  .strict();

const InterviewLabCreateSchema = z
  .object({
    job_id: z.string().max(180).optional(),
    role_title: z.string().min(2).max(140).optional(),
    company: z.string().min(1).max(120).optional(),
    difficulty: z.enum(['foundation', 'standard', 'stretch']).optional(),
  })
  .strict();

const InterviewLabAnswerSchema = z
  .object({
    question_id: z.string().min(1).max(80),
    answer: z.string().min(1).max(5000),
  })
  .strict();

// Owner-scoped in-memory session storage for Interview Intelligence Lab (mirrors additive migration 004)
const labSessionsByUser = new Map<string, InterviewLabSession[]>();

export function createV2OsRouter(deps: {
  getRepo: () => CareerRepository;
  getFlags: () => CareerPilotFeatureFlags;
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
}): express.Router {
  const { getRepo, getFlags, requireAuth, requireAdmin } = deps;
  const router = express.Router();

  // Read-only active feature flag summary (no secrets)
  router.get('/flags', (_req, res) => {
    res.json({ feature_flags: getFlags() });
  });

  // Typed Provider & Integration Registry
  router.get(
    '/providers',
    requireFeatureFlag('CAREERPILOT_V2_ENABLED', getFlags),
    requireAuth,
    asyncHandler(async (_req, res) => {
      const repo = getRepo();
      const sources = await repo.listJobSources().catch(() => []);
      res.json({
        providers: JOB_PROVIDER_REGISTRY,
        configured_boards_count: sources.length,
        active_boards_count: sources.filter((s) => s.enabled).length,
      });
    })
  );

  // Admin-only recent internal event bus log
  router.get(
    '/ecosystem/events',
    requireFeatureFlag('CAREERPILOT_V2_ENABLED', getFlags),
    requireAuth,
    requireAdmin,
    asyncHandler(async (_req, res) => {
      res.json({ events: listRecentCareerEvents(40) });
    })
  );

  // Career Digital Twin
  router.get(
    '/twin',
    requireFeatureFlag('CAREER_TWIN_ENABLED', getFlags),
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.user!.userId;
      const repo = getRepo();
      const [profile, preferences, skills, entries, jobs, matches, applications, facts] =
        await Promise.all([
          repo.ensureUser(userId, req.user!.email),
          repo.getPreferences(userId),
          repo.listConfirmedSkills(userId),
          repo.listConfirmedEntries(userId),
          repo.listActiveJobs(userId),
          repo.listMatches(userId),
          repo.listApplications(userId),
          repo.buildCandidateFacts(userId),
        ]);
      const twin = buildCareerDigitalTwin({
        profile,
        preferences,
        skills,
        entries,
        jobs,
        matches,
        applications,
        candidateFacts: facts,
      });
      res.json({ twin });
    })
  );

  // Evidence-Based Skill Graph
  router.get(
    '/skill-graph',
    requireFeatureFlag('SKILL_GRAPH_ENABLED', getFlags),
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.user!.userId;
      const repo = getRepo();
      const [profile, skills, entries, jobs] = await Promise.all([
        repo.ensureUser(userId, req.user!.email),
        repo.listConfirmedSkills(userId),
        repo.listConfirmedEntries(userId),
        repo.listActiveJobs(userId),
      ]);
      const graph = buildEvidenceSkillGraph({
        candidateName: profile.full_name,
        skills,
        entries,
        jobs,
      });
      res.json({ graph });
    })
  );

  // Job Trust Index directory (separates verified facts from inferred signals)
  router.get(
    '/jobs/trust-index',
    requireFeatureFlag('JOB_TRUST_INDEX_ENABLED', getFlags),
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.user!.userId;
      const repo = getRepo();
      const [jobs, sources, reports] = await Promise.all([
        repo.listActiveJobs(userId),
        repo.listJobSources().catch(() => []),
        repo.listAllReports().catch(() => []),
      ]);
      const relBySourceId: Record<string, number> = {};
      for (const s of sources) {
        relBySourceId[s.id] = s.reliability_score ?? 85;
      }
      const fpCounts = new Map<string, number>();
      for (const j of jobs) {
        const fp = j.canonical_fingerprint || `${j.company.toLowerCase()}|${j.title.toLowerCase()}`;
        fpCounts.set(fp, (fpCounts.get(fp) ?? 0) + 1);
      }
      const reportCounts = new Map<string, number>();
      for (const r of reports) {
        if (r.target_type === 'job') {
          reportCounts.set(r.target_id, (reportCounts.get(r.target_id) ?? 0) + 1);
        }
      }

      const items = jobs.slice(0, 60).map((job) => {
        const fp = job.canonical_fingerprint || `${job.company.toLowerCase()}|${job.title.toLowerCase()}`;
        const trust = computeJobTrustIndex({
          job,
          sourceReliabilityScore: job.source_id ? relBySourceId[job.source_id] : undefined,
          duplicateSourcesCount: fpCounts.get(fp) ?? 1,
          communityReportCount: reportCounts.get(job.id) ?? 0,
        });
        return {
          job_id: job.id,
          company: job.company,
          title: job.title,
          city: job.city,
          source_type: job.source_type,
          url: job.url,
          posted_at: job.posted_at,
          liveness_status: job.liveness_status ?? 'unverified',
          trust,
        };
      });
      items.sort((a, b) => b.trust.score - a.trust.score);
      res.json({ items, total: items.length });
    })
  );

  // Single-job Trust Card
  router.get(
    '/jobs/:id/trust',
    requireFeatureFlag('JOB_TRUST_INDEX_ENABLED', getFlags),
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.user!.userId;
      const repo = getRepo();
      const job = await repo.getJob(userId, req.params.id);
      if (!job) {
        res.status(404).json({ detail: 'Job not found.', code: 'not_found' });
        return;
      }
      const [allJobs, sources, reports] = await Promise.all([
        repo.listActiveJobs(userId),
        repo.listJobSources().catch(() => []),
        repo.listAllReports().catch(() => []),
      ]);
      const source = sources.find((s) => s.id === job.source_id);
      const fp = job.canonical_fingerprint || `${job.company.toLowerCase()}|${job.title.toLowerCase()}`;
      const dupSources = allJobs.filter(
        (j) => (j.canonical_fingerprint || `${j.company.toLowerCase()}|${j.title.toLowerCase()}`) === fp
      ).length;
      const reportCount = reports.filter((r) => r.target_type === 'job' && r.target_id === job.id).length;
      const trust = computeJobTrustIndex({
        job,
        sourceReliabilityScore: source?.reliability_score,
        duplicateSourcesCount: dupSources,
        communityReportCount: reportCount,
      });
      res.json({ trust });
    })
  );

  // Anonymized Shared Job Intelligence Network summary (strictly zero reporter PII)
  router.get(
    '/intelligence/network',
    requireFeatureFlag('SHARED_INTELLIGENCE_ENABLED', getFlags),
    requireAuth,
    asyncHandler(async (req, res) => {
      const repo = getRepo();
      const [jobs, sources, reports] = await Promise.all([
        repo.listActiveJobs(req.user!.userId),
        repo.listJobSources().catch(() => []),
        repo.listAllReports().catch(() => []),
      ]);
      const relById: Record<string, number> = {};
      for (const s of sources) relById[s.id] = s.reliability_score ?? 85;
      const network = buildSharedIntelligenceSummary({
        jobs,
        reports,
        sourceReliabilityById: relById,
      });
      res.json({ network });
    })
  );

  // Application Intelligence closed-loop analytics
  router.get(
    '/analytics/application-intelligence',
    requireFeatureFlag('CAREERPILOT_V2_ENABLED', getFlags),
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.user!.userId;
      const repo = getRepo();
      const [applications, jobs, matches, events] = await Promise.all([
        repo.listApplications(userId),
        repo.listActiveJobs(userId),
        repo.listMatches(userId),
        repo.listApplicationEvents(userId),
      ]);
      const jobsById = Object.fromEntries(jobs.map((j) => [j.id, j]));
      const matchesByJobId = Object.fromEntries(matches.map((m) => [m.job_id, m]));
      const tailoredLists = await Promise.all(
        applications.map((a) => repo.listTailoredResumes(userId, a.id).catch(() => []))
      );
      const report = computeApplicationIntelligence({
        applications,
        jobsById,
        matchesByJobId,
        events,
        tailoredResumes: tailoredLists.flat(),
      });
      res.json({ report });
    })
  );

  // Career Autopilot rules, logs & notifications
  router.get(
    '/autopilot',
    requireFeatureFlag('CAREER_AUTOPILOT_ENABLED', getFlags),
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.user!.userId;
      const rules = getOrInitAutopilotRules(userId);
      const logs = getAutopilotLogs(userId, 25);
      const notifications = getUserNotifications(userId);
      res.json({
        rules,
        logs,
        notifications,
        unread_count: notifications.filter((n) => !n.read).length,
      });
    })
  );

  router.patch(
    '/autopilot/:ruleKey',
    requireFeatureFlag('CAREER_AUTOPILOT_ENABLED', getFlags),
    requireAuth,
    asyncHandler(async (req, res) => {
      const ruleKey = req.params.ruleKey as AutopilotRuleKey;
      if (!VALID_AUTOPILOT_KEYS.has(ruleKey)) {
        res.status(404).json({ detail: 'Unknown autopilot rule.', code: 'not_found' });
        return;
      }
      const parsed = AutopilotPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({ detail: 'Invalid autopilot patch.', code: 'validation_error' });
        return;
      }
      const updated = updateAutopilotRule(req.user!.userId, ruleKey, parsed.data);
      res.json({ rule: updated });
    })
  );

  router.post(
    '/autopilot/:ruleKey/run',
    requireFeatureFlag('CAREER_AUTOPILOT_ENABLED', getFlags),
    requireAuth,
    asyncHandler(async (req, res) => {
      const ruleKey = req.params.ruleKey as AutopilotRuleKey;
      if (!VALID_AUTOPILOT_KEYS.has(ruleKey)) {
        res.status(404).json({ detail: 'Unknown autopilot rule.', code: 'not_found' });
        return;
      }
      const parsed = AutopilotRunSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(422).json({ detail: 'Invalid run request.', code: 'validation_error' });
        return;
      }
      const userId = req.user!.userId;
      const repo = getRepo();
      const [jobs, matches, applications, followUps] = await Promise.all([
        repo.listActiveJobs(userId),
        repo.listMatches(userId),
        repo.listApplications(userId),
        repo.listFollowUps(userId).catch(() => []),
      ]);
      const runKey = parsed.data.run_key || `${new Date().toISOString().slice(0, 16)}-${crypto.randomUUID().slice(0, 6)}`;
      const result = executeAutopilotRule({
        userId,
        ruleKey,
        runKey,
        jobs,
        matches,
        applications,
        followUps,
      });
      const updatedRule =
        getOrInitAutopilotRules(userId).find((r) => r.rule_key === ruleKey) ?? null;
      res.json({
        log: result.log,
        notifications: result.created,
        rule: updatedRule,
      });
    })
  );

  router.get(
    '/notifications',
    requireFeatureFlag('CAREER_AUTOPILOT_ENABLED', getFlags),
    requireAuth,
    asyncHandler(async (req, res) => {
      const notifications = getUserNotifications(req.user!.userId);
      res.json({
        items: notifications,
        unread_count: notifications.filter((n) => !n.read).length,
      });
    })
  );

  router.patch(
    '/notifications/:id',
    requireFeatureFlag('CAREER_AUTOPILOT_ENABLED', getFlags),
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = NotificationPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({ detail: 'Invalid notification update.', code: 'validation_error' });
        return;
      }
      const updated = patchUserNotification(req.user!.userId, req.params.id, parsed.data);
      if (!updated) {
        res.status(404).json({ detail: 'Notification not found.', code: 'not_found' });
        return;
      }
      res.json({ notification: updated });
    })
  );

  // Interview Intelligence Lab (grounded, non-repeating, non-penalizing)
  router.get(
    '/interview-lab/sessions',
    requireFeatureFlag('INTERVIEW_LAB_ENABLED', getFlags),
    requireAuth,
    asyncHandler(async (req, res) => {
      res.json({ items: labSessionsByUser.get(req.user!.userId) ?? [] });
    })
  );

  router.post(
    '/interview-lab/sessions',
    requireFeatureFlag('INTERVIEW_LAB_ENABLED', getFlags),
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = InterviewLabCreateSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(422).json({ detail: 'Invalid interview lab payload.', code: 'validation_error' });
        return;
      }
      const userId = req.user!.userId;
      const repo = getRepo();
      const job = parsed.data.job_id ? await repo.getJob(userId, parsed.data.job_id) : null;
      if (parsed.data.job_id && !job) {
        res.status(404).json({ detail: 'Job not found.', code: 'not_found' });
        return;
      }
      const facts = await repo.buildCandidateFacts(userId);
      const existing = labSessionsByUser.get(userId) ?? [];
      const priorQuestions = existing.flatMap((s) => s.questions.map((q) => q.question));
      const roleTitle = parsed.data.role_title || job?.title || 'Software Engineer';
      const company = parsed.data.company || job?.company || 'Target Company';
      const difficulty = parsed.data.difficulty || 'standard';
      const questions = generateInterviewLabQuestions({
        roleTitle,
        company,
        difficulty,
        job,
        facts,
        priorQuestions,
      });
      const now = new Date().toISOString();
      const session: InterviewLabSession = {
        id: crypto.randomUUID(),
        user_id: userId,
        job_id: job?.id ?? null,
        role_title: roleTitle,
        company,
        difficulty,
        questions,
        answers: {},
        evaluations: {},
        average_score: null,
        created_at: now,
        updated_at: now,
      };
      labSessionsByUser.set(userId, [session, ...existing].slice(0, 20));
      res.status(201).json({ session });
    })
  );

  router.post(
    '/interview-lab/sessions/:id/answer',
    requireFeatureFlag('INTERVIEW_LAB_ENABLED', getFlags),
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = InterviewLabAnswerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({ detail: 'Provide a valid question_id and answer.', code: 'validation_error' });
        return;
      }
      const userId = req.user!.userId;
      const list = labSessionsByUser.get(userId) ?? [];
      const session = list.find((s) => s.id === req.params.id);
      if (!session) {
        res.status(404).json({ detail: 'Interview session not found.', code: 'not_found' });
        return;
      }
      const question = session.questions.find((q) => q.id === parsed.data.question_id);
      if (!question) {
        res.status(404).json({ detail: 'Question not found in session.', code: 'not_found' });
        return;
      }
      const evaluation = evaluateInterviewAnswer({ question, answer: parsed.data.answer });
      session.answers[question.id] = parsed.data.answer;
      session.evaluations[question.id] = evaluation;
      const scores = Object.values(session.evaluations).map((e) => e.overall_score);
      session.average_score = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
      session.updated_at = new Date().toISOString();
      res.json({ evaluation, session });
    })
  );

  return router;
}
