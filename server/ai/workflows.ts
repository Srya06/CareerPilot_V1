import crypto from 'node:crypto';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type {
  CandidateFact,
  ContentProvenance,
  FactCheckVerdict,
  JobEvaluationBlocks,
  JobRecord,
  MatchResult,
  ParsedResumePayload,
  ResumeEntry,
  ResumeRecord,
  ResumeSkill,
  UserProfile,
} from '../../src/types.ts';
import { auditResumeForAts } from '../../src/lib/atsAudit.ts';
import {
  computeJobFreshness,
  computePostingLegitimacySignals,
  evaluateJobConstraints,
  extractStructuredRequirements,
  mapRequirementsToCandidateFacts,
} from '../../src/lib/jobIntelligence.ts';
import {
  filterParsedResumeByEvidence,
  verifyKitClaimsDeterministic,
  verifyTailoredResumeClaims,
} from '../../src/lib/resumeGuard.ts';
import type { RuntimeConfig } from '../config.ts';
import type { CareerRepository } from '../repository.ts';
import { RepositoryCheckpointSaver } from './checkpointer.ts';
import {
  AIUnavailableError,
  type CareerRoadmapDraftPayload,
  type GeneratedKitPayload,
  type InterviewPrepDraftPayload,
  type JobEvaluationOutput,
  type LLMProvider,
  type TailoredResumeDraftPayload,
} from './provider.ts';

export class AIBudgetExceededError extends Error {
  code = 'ai_budget_exceeded';
  status = 429;
  constructor(message: string) {
    super(message);
    this.name = 'AIBudgetExceededError';
  }
}

export async function assertAiBudgetAvailable(
  repo: CareerRepository,
  cfg: RuntimeConfig,
  userId: string
): Promise<void> {
  if (cfg.useMockLlm) return;
  const counts = await repo.getAiRunCountsToday(userId);
  if (counts.userCount >= cfg.aiDailyUserCap) {
    throw new AIBudgetExceededError(
      `Daily AI limit (${cfg.aiDailyUserCap} runs) reached for your account. Try again tomorrow.`
    );
  }
  if (counts.globalCount >= cfg.aiDailyGlobalCap) {
    throw new AIBudgetExceededError('Service daily AI capacity reached. Please try again later.');
  }
}

const ResumeGraphState = Annotation.Root({
  userId: Annotation<string>(),
  resumeId: Annotation<string>(),
  rawText: Annotation<string>(),
  pdfBase64: Annotation<string | undefined>(),
  extractedPayload: Annotation<ParsedResumePayload | null>(),
  finalPayload: Annotation<ParsedResumePayload | null>(),
  provenance: Annotation<ContentProvenance>(),
  piiRedacted: Annotation<boolean>(),
  stepsCompleted: Annotation<string[]>({
    reducer: (prev, next) => Array.from(new Set([...prev, ...next])),
    default: () => [],
  }),
});

export async function runResumeParseWorkflow(deps: {
  repo: CareerRepository;
  provider: LLMProvider;
  cfg: RuntimeConfig;
  fallbackExtractFn: (rawText: string) => ParsedResumePayload;
  input: {
    userId: string;
    resumeId: string;
    rawText: string;
    pdfBase64?: string;
    retryFailedOnly?: boolean;
  };
}): Promise<{
  payload: ParsedResumePayload;
  provenance: ContentProvenance;
  piiRedacted: boolean;
  stepsCompleted: string[];
}> {
  const { repo, provider, cfg, fallbackExtractFn, input } = deps;
  const checkpointer = new RepositoryCheckpointSaver(repo);
  const threadId = `resume:${input.userId}:${input.resumeId}`;

  const graph = new StateGraph(ResumeGraphState)
    .addNode('preprocess_text', async (state) => {
      return {
        rawText: state.rawText.trim(),
        stepsCompleted: ['preprocess_text'],
      };
    })
    .addNode('llm_extract', async (state) => {
      await assertAiBudgetAvailable(repo, cfg, state.userId);
      const started = Date.now();
      try {
        const res = await provider.parseResume({
          rawText: state.rawText || undefined,
          pdfBase64: state.pdfBase64,
          allowRealPiiToLlm: cfg.allowRealPiiToLlm,
        });
        await repo.recordAiRun({
          id: crypto.randomUUID(),
          user_id: state.userId,
          workflow: 'resume_parse',
          provider: provider.providerName,
          model_id: provider.modelId,
          provenance: provider.provenance,
          pii_redacted: res.piiRedacted,
          latency_ms: Date.now() - started,
          success: true,
          error_code: null,
          created_at: new Date().toISOString(),
        });
        return {
          extractedPayload: res.payload,
          provenance: provider.provenance,
          piiRedacted: res.piiRedacted,
          stepsCompleted: ['llm_extract'],
        };
      } catch (err) {
        await repo.recordAiRun({
          id: crypto.randomUUID(),
          user_id: state.userId,
          workflow: 'resume_parse',
          provider: provider.providerName,
          model_id: provider.modelId,
          provenance: 'deterministic_fallback',
          pii_redacted: true,
          latency_ms: Date.now() - started,
          success: false,
          error_code: err instanceof Error ? err.message.slice(0, 80) : 'parse_error',
          created_at: new Date().toISOString(),
        });
        if (state.rawText.trim().length >= 30) {
          return {
            extractedPayload: fallbackExtractFn(state.rawText),
            provenance: 'deterministic_fallback' as const,
            piiRedacted: true,
            stepsCompleted: ['llm_extract_fallback'],
          };
        }
        throw err instanceof AIUnavailableError
          ? err
          : new AIUnavailableError(err instanceof Error ? err.message : 'Resume parsing failed.');
      }
    })
    .addNode('evidence_filter', async (state) => {
      const payload = state.extractedPayload;
      if (!payload) {
        throw new AIUnavailableError('No parsed payload to filter.');
      }
      const filtered =
        state.rawText.trim().length >= 30
          ? filterParsedResumeByEvidence(state.rawText, payload)
          : payload;
      return {
        finalPayload: filtered,
        stepsCompleted: ['evidence_filter'],
      };
    })
    .addEdge(START, 'preprocess_text')
    .addEdge('preprocess_text', 'llm_extract')
    .addEdge('llm_extract', 'evidence_filter')
    .addEdge('evidence_filter', END)
    .compile({ checkpointer });

  const result = await graph.invoke(
    {
      userId: input.userId,
      resumeId: input.resumeId,
      rawText: input.rawText,
      pdfBase64: input.pdfBase64,
      extractedPayload: null,
      finalPayload: null,
      provenance: provider.provenance,
      piiRedacted: !cfg.allowRealPiiToLlm,
    },
    {
      configurable: {
        thread_id: threadId,
        user_id: input.userId,
      },
    }
  );

  if (!result.finalPayload) {
    throw new AIUnavailableError('Resume workflow completed without parsed output.');
  }
  return {
    payload: result.finalPayload,
    provenance: result.provenance,
    piiRedacted: result.piiRedacted,
    stepsCompleted: result.stepsCompleted,
  };
}

const KitGraphState = Annotation.Root({
  userId: Annotation<string>(),
  applicationId: Annotation<string>(),
  facts: Annotation<CandidateFact[]>(),
  jobTitle: Annotation<string>(),
  company: Annotation<string>(),
  jobDescription: Annotation<string>(),
  questions: Annotation<string[]>(),
  generatedKit: Annotation<GeneratedKitPayload | null>(),
  factCheck: Annotation<{
    passed: boolean;
    verdicts: FactCheckVerdict[];
    flagged_sentences: string[];
  } | null>(),
  provenance: Annotation<ContentProvenance>(),
  stepsCompleted: Annotation<string[]>({
    reducer: (prev, next) => Array.from(new Set([...prev, ...next])),
    default: () => [],
  }),
});

export function buildDeterministicKitFallback(params: {
  facts: CandidateFact[];
  jobTitle: string;
  company: string;
  questions: string[];
}): GeneratedKitPayload {
  const profileFact = params.facts.find((f) => f.type === 'profile');
  const skillFacts = params.facts.filter((f) => f.type === 'skill');
  const entryFacts = params.facts.filter((f) => f.type === 'project' || f.type === 'experience');
  const topSkillIds = skillFacts.slice(0, 5).map((f) => f.id);
  const topSkillNames = skillFacts
    .slice(0, 5)
    .map((f) => f.text.replace(/^Confirmed skill:\s*/i, '').split(' — ')[0].replace(/\s*\([^)]*\)$/, '').trim());

  const bullets: GeneratedKitPayload['bullets'] = [];
  for (const ef of entryFacts.slice(0, 3)) {
    bullets.push({ text: ef.text, fact_ids: [ef.id] });
  }
  if (skillFacts.length > 0) {
    bullets.push({
      text: `Verified technical foundation across ${topSkillNames.join(', ')} aligned to ${params.jobTitle}.`,
      fact_ids: topSkillIds,
    });
  }
  if (bullets.length === 0 && profileFact) {
    bullets.push({ text: profileFact.text, fact_ids: [profileFact.id] });
  }

  const primaryIds = [
    ...(profileFact ? [profileFact.id] : []),
    ...topSkillIds.slice(0, 3),
    ...(entryFacts[0] ? [entryFacts[0].id] : []),
  ].filter(Boolean);

  return {
    bullets,
    cover_letter: {
      paragraphs: [
        {
          text: `I am writing to apply for the ${params.jobTitle} opening at ${params.company}. I bring confirmed experience with ${
            topSkillNames.join(', ') || 'software engineering'
          }.`,
          fact_ids: primaryIds.length ? primaryIds : [params.facts[0]?.id].filter(Boolean),
        },
        ...(entryFacts[0]
          ? [
              {
                text: `In my confirmed work (${entryFacts[0].text}), I applied these skills to build reliable software deliverables.`,
                fact_ids: [entryFacts[0].id, ...topSkillIds.slice(0, 2)],
              },
            ]
          : []),
      ],
    },
    answers: params.questions.map((q) => ({
      question: q,
      text: `Based on my confirmed background: ${entryFacts[0]?.text ?? profileFact?.text ?? topSkillNames.join(', ')}.`,
      fact_ids: primaryIds.length ? primaryIds : [params.facts[0]?.id].filter(Boolean),
    })),
    questions:
      entryFacts.length === 0
        ? ['Add 1–2 project bullets in Profile to strengthen project-specific citations.']
        : [],
  };
}

export async function runApplicationKitWorkflow(deps: {
  repo: CareerRepository;
  provider: LLMProvider;
  cfg: RuntimeConfig;
  input: {
    userId: string;
    applicationId: string;
    facts: CandidateFact[];
    jobTitle: string;
    company: string;
    jobDescription: string;
    questions: string[];
  };
}): Promise<{
  kit: GeneratedKitPayload;
  factCheck: { passed: boolean; verdicts: FactCheckVerdict[]; flagged_sentences: string[] };
  provenance: ContentProvenance;
  stepsCompleted: string[];
}> {
  const { repo, provider, cfg, input } = deps;
  const checkpointer = new RepositoryCheckpointSaver(repo);
  const threadId = `kit:${input.userId}:${input.applicationId}`;

  const graph = new StateGraph(KitGraphState)
    .addNode('draft_kit', async (state) => {
      await assertAiBudgetAvailable(repo, cfg, state.userId);
      const started = Date.now();
      try {
        const res = await provider.draftApplicationKit({
          facts: state.facts,
          jobTitle: state.jobTitle,
          company: state.company,
          jobDescription: state.jobDescription,
          questions: state.questions,
          allowRealPiiToLlm: cfg.allowRealPiiToLlm,
        });
        await repo.recordAiRun({
          id: crypto.randomUUID(),
          user_id: state.userId,
          workflow: 'kit_draft',
          provider: provider.providerName,
          model_id: provider.modelId,
          provenance: provider.provenance,
          pii_redacted: res.piiRedacted,
          latency_ms: Date.now() - started,
          success: true,
          error_code: null,
          created_at: new Date().toISOString(),
        });
        return {
          generatedKit: res.payload,
          provenance: provider.provenance,
          stepsCompleted: ['draft_kit'],
        };
      } catch (err) {
        await repo.recordAiRun({
          id: crypto.randomUUID(),
          user_id: state.userId,
          workflow: 'kit_draft',
          provider: provider.providerName,
          model_id: provider.modelId,
          provenance: 'deterministic_fallback',
          pii_redacted: true,
          latency_ms: Date.now() - started,
          success: false,
          error_code: err instanceof Error ? err.message.slice(0, 80) : 'kit_error',
          created_at: new Date().toISOString(),
        });
        return {
          generatedKit: buildDeterministicKitFallback({
            facts: state.facts,
            jobTitle: state.jobTitle,
            company: state.company,
            questions: state.questions,
          }),
          provenance: 'deterministic_fallback' as const,
          stepsCompleted: ['draft_kit_fallback'],
        };
      }
    })
    .addNode('fact_check', async (state) => {
      const kit = state.generatedKit!;
      const allClaims = [
        ...kit.bullets,
        ...kit.cover_letter.paragraphs,
        ...kit.answers.map((a) => ({ text: a.text, fact_ids: a.fact_ids })),
      ];
      let aiVerdicts: { claim_index: number; verdict: 'supported' | 'partial' | 'unsupported'; reason: string }[] = [];
      try {
        aiVerdicts = await provider.factCheckKit({
          claims: allClaims,
          facts: state.facts,
          allowRealPiiToLlm: cfg.allowRealPiiToLlm,
        });
      } catch {
        // Deterministic guard still runs below
      }
      const checked = verifyKitClaimsDeterministic(allClaims, state.facts, aiVerdicts);
      return {
        factCheck: checked,
        stepsCompleted: ['fact_check'],
      };
    })
    .addEdge(START, 'draft_kit')
    .addEdge('draft_kit', 'fact_check')
    .addEdge('fact_check', END)
    .compile({ checkpointer });

  const result = await graph.invoke(
    {
      userId: input.userId,
      applicationId: input.applicationId,
      facts: input.facts,
      jobTitle: input.jobTitle,
      company: input.company,
      jobDescription: input.jobDescription,
      questions: input.questions,
      generatedKit: null,
      factCheck: null,
      provenance: provider.provenance,
    },
    {
      configurable: {
        thread_id: threadId,
        user_id: input.userId,
      },
    }
  );

  return {
    kit: result.generatedKit!,
    factCheck: result.factCheck!,
    provenance: result.provenance,
    stepsCompleted: result.stepsCompleted,
  };
}

// CareerPilot V2 LangGraph Workflows

export function buildDeterministicJobEvaluationFallback(params: {
  profile: UserProfile;
  job: JobRecord;
  match: MatchResult;
  facts: CandidateFact[];
  confirmedSkillCanonicals: string[];
}): JobEvaluationOutput & { confidence: 'high' | 'medium' | 'low' } {
  const { profile, job, match, facts, confirmedSkillCanonicals } = params;
  const reqs = job.requirements?.length
    ? job.requirements
    : extractStructuredRequirements(job.description, job.skills);
  const proofs = mapRequirementsToCandidateFacts(reqs, facts, confirmedSkillCanonicals);
  const legitimacy = computePostingLegitimacySignals(job);
  const constraints = evaluateJobConstraints(profile, job);
  const freshness = computeJobFreshness(job.posted_at, job.first_seen_at);

  const score = match.score ?? 55;
  const grade = Math.max(1, Math.min(5, Math.round((score / 20) * 10) / 10));
  const verdict: JobEvaluationOutput['verdict'] =
    match.eligibility === 'not_eligible' || legitimacy.riskLevel === 'high'
      ? 'skip'
      : score >= 78
        ? 'strong_apply'
        : score >= 60
          ? 'worth_applying'
          : score >= 45
            ? 'stretch'
            : 'skip';

  const strengths = proofs
    .filter((p) => p.status === 'met' || p.matched_facts.length > 0)
    .slice(0, 5)
    .map((p) => ({
      requirement: p.requirement.text.slice(0, 140),
      evidence_quote: p.matched_facts[0]?.text ?? 'Confirmed skill matches requirement',
      fact_id: p.matched_facts[0]?.id ?? null,
    }));

  const gaps = match.missing_skills.slice(0, 6).map((sk) => {
    const isReq = job.skills.some((js) => js.name.toLowerCase() === sk.toLowerCase() && js.required);
    return {
      missing_skill: sk,
      severity: (isReq ? 'critical' : 'moderate') as 'critical' | 'moderate' | 'minor',
      mitigation: `Build or highlight verified ${sk} usage before interviewing for ${job.company}.`,
    };
  });

  const blocks: JobEvaluationBlocks = {
    block_a_role_summary: {
      archetype: job.employment_type === 'internship' ? 'Early-Career Internship' : 'Early-Career Engineering Role',
      domain: `${job.company}${job.city ? ` (${job.city})` : ''}`,
      seniority_alignment:
        constraints.advisories.some((a) => a.code === 'overqualified_experience')
          ? 'Potential overqualification warning against stated experience cap'
          : match.eligibility === 'eligible'
            ? 'Aligned with early-career target band'
            : 'Eligibility mismatch flagged',
      tldr: `${job.title} at ${job.company} · Match ${score}/100 · ${freshness.label}`,
    },
    block_b_cv_match: {
      strengths,
      gaps,
    },
    block_c_level_strategy: {
      role_level: job.employment_type === 'internship' ? 'Internship' : 'Entry / 0-2 Yrs',
      positioning_advice:
        strengths.length > 0
          ? `Lead with ${match.matched_skills.slice(0, 4).join(', ')} and back each bullet with verified project evidence.`
          : 'Confirm additional projects and core stack skills in your profile before preparing tailored kit.',
      risks: constraints.advisories.map((a) => a.message),
    },
    block_d_comp_research: {
      compensation_text: job.salary_text || 'Not disclosed in job posting',
      provenance: job.salary_text ? 'jd_stated' : 'market_estimate_unverified',
      notes: job.salary_text
        ? 'Directly stated in source posting.'
        : 'No verified salary band was provided in the listing.',
    },
    block_e_cv_personalization: {
      summary_angle: `Focus summary on ${match.matched_skills.slice(0, 3).join(', ') || 'core fundamentals'} aligned to ${job.title}.`,
      keywords_to_highlight: match.matched_skills.slice(0, 6),
      bullet_focus: facts
        .filter((f) => f.type === 'project' || f.type === 'experience')
        .slice(0, 3)
        .map((f) => f.text.slice(0, 120)),
    },
    block_f_interview_preview: {
      likely_rounds: ['Coding / Online Assessment', 'Technical Deep Dive & Architecture', 'Team Fit & Hiring Manager'],
      focus_topics: [...match.matched_skills.slice(0, 3), ...match.missing_skills.slice(0, 2)],
    },
    block_g_legitimacy_audit: {
      risk_level: legitimacy.riskLevel,
      signals: legitimacy.signals,
      liveness_note:
        job.liveness_status === 'live'
          ? 'External apply URL passed liveness check.'
          : job.liveness_status === 'closed'
            ? 'Listing link returned closed/404 status.'
            : 'Run Live Link Verify before investing final application effort.',
    },
    block_h_draft_gate: {
      recommended_action:
        verdict === 'strong_apply'
          ? 'pursue_strong'
          : verdict === 'worth_applying' || verdict === 'stretch'
            ? 'pursue_selective'
            : 'skip_or_upskill',
      draft_kit_eligible: match.eligibility !== 'not_eligible' && legitimacy.riskLevel !== 'high' && score >= 45,
      rationale:
        match.reasons[0] ?? `Deterministic match score ${score}/100 with ${gaps.length} skill gap(s).`,
    },
  };

  return {
    grade_1_to_5: grade,
    verdict,
    confidence: constraints.evaluationConfidence,
    blocks,
  };
}

const JobEvalGraphState = Annotation.Root({
  userId: Annotation<string>(),
  job: Annotation<JobRecord>(),
  profile: Annotation<UserProfile>(),
  match: Annotation<MatchResult>(),
  facts: Annotation<CandidateFact[]>(),
  confirmedSkillCanonicals: Annotation<string[]>(),
  output: Annotation<JobEvaluationOutput | null>(),
  confidence: Annotation<'high' | 'medium' | 'low'>(),
  provenance: Annotation<ContentProvenance>(),
});

export async function runJobEvaluationWorkflow(deps: {
  repo: CareerRepository;
  provider: LLMProvider;
  cfg: RuntimeConfig;
  input: {
    userId: string;
    job: JobRecord;
    profile: UserProfile;
    match: MatchResult;
    facts: CandidateFact[];
    confirmedSkillCanonicals: string[];
  };
}): Promise<JobEvaluationOutput & { confidence: 'high' | 'medium' | 'low'; provenance: ContentProvenance }> {
  const { repo, provider, cfg, input } = deps;
  const checkpointer = new RepositoryCheckpointSaver(repo);
  const threadId = `job_eval:${input.userId}:${input.job.id}`;

  const graph = new StateGraph(JobEvalGraphState)
    .addNode('evaluate_job', async (state) => {
      const deterministic = buildDeterministicJobEvaluationFallback({
        profile: state.profile,
        job: state.job,
        match: state.match,
        facts: state.facts,
        confirmedSkillCanonicals: state.confirmedSkillCanonicals,
      });

      await assertAiBudgetAvailable(repo, cfg, state.userId);
      const started = Date.now();
      try {
        const res = await provider.evaluateJobDeep({
          facts: state.facts,
          jobTitle: state.job.title,
          company: state.job.company,
          jobDescription: state.job.description,
          salaryText: state.job.salary_text,
          matchScore: state.match.score,
          allowRealPiiToLlm: cfg.allowRealPiiToLlm,
        });
        await repo.recordAiRun({
          id: crypto.randomUUID(),
          user_id: state.userId,
          workflow: 'job_evaluate',
          provider: provider.providerName,
          model_id: provider.modelId,
          provenance: provider.provenance,
          pii_redacted: res.piiRedacted,
          latency_ms: Date.now() - started,
          success: true,
          error_code: null,
          created_at: new Date().toISOString(),
        });

        // Merge deterministic legitimacy & constraint advisories so hard safety checks cannot be lost
        const mergedBlocks: JobEvaluationBlocks = {
          ...res.payload.blocks,
          block_c_level_strategy: {
            ...res.payload.blocks.block_c_level_strategy,
            risks: Array.from(
              new Set([
                ...deterministic.blocks.block_c_level_strategy.risks,
                ...res.payload.blocks.block_c_level_strategy.risks,
              ])
            ),
          },
          block_d_comp_research: state.job.salary_text
            ? {
                ...res.payload.blocks.block_d_comp_research,
                provenance: 'jd_stated',
              }
            : {
                ...res.payload.blocks.block_d_comp_research,
                provenance: 'market_estimate_unverified',
              },
          block_g_legitimacy_audit: deterministic.blocks.block_g_legitimacy_audit,
        };
        return {
          output: {
            grade_1_to_5: res.payload.grade_1_to_5,
            verdict:
              deterministic.blocks.block_g_legitimacy_audit.risk_level === 'high'
                ? 'skip'
                : res.payload.verdict,
            blocks: mergedBlocks,
          },
          confidence: deterministic.confidence,
          provenance: provider.provenance,
        };
      } catch (err) {
        await repo.recordAiRun({
          id: crypto.randomUUID(),
          user_id: state.userId,
          workflow: 'job_evaluate',
          provider: provider.providerName,
          model_id: provider.modelId,
          provenance: 'deterministic_fallback',
          pii_redacted: true,
          latency_ms: Date.now() - started,
          success: false,
          error_code: err instanceof Error ? err.message.slice(0, 80) : 'job_eval_error',
          created_at: new Date().toISOString(),
        });
        return {
          output: {
            grade_1_to_5: deterministic.grade_1_to_5,
            verdict: deterministic.verdict,
            blocks: deterministic.blocks,
          },
          confidence: deterministic.confidence,
          provenance: 'deterministic_fallback' as const,
        };
      }
    })
    .addEdge(START, 'evaluate_job')
    .addEdge('evaluate_job', END)
    .compile({ checkpointer });

  const result = await graph.invoke(
    {
      userId: input.userId,
      job: input.job,
      profile: input.profile,
      match: input.match,
      facts: input.facts,
      confirmedSkillCanonicals: input.confirmedSkillCanonicals,
      output: null,
      confidence: 'medium',
      provenance: provider.provenance,
    },
    { configurable: { thread_id: threadId, user_id: input.userId } }
  );

  return {
    ...result.output!,
    confidence: result.confidence,
    provenance: result.provenance,
  };
}

export function buildDeterministicTailoredResumeFallback(params: {
  facts: CandidateFact[];
  jobTitle: string;
  company: string;
  skills: ResumeSkill[];
}): TailoredResumeDraftPayload {
  const profileFact = params.facts.find((f) => f.type === 'profile');
  const skillFacts = params.facts.filter((f) => f.type === 'skill');
  const entryFacts = params.facts.filter((f) => f.type === 'project' || f.type === 'experience');
  const summaryIds = [profileFact?.id, ...skillFacts.slice(0, 3).map((s) => s.id)].filter(
    (x): x is string => Boolean(x)
  );
  const bullets =
    entryFacts.length > 0
      ? entryFacts.slice(0, 4).map((ef) => ({ text: ef.text, fact_ids: [ef.id] }))
      : skillFacts.slice(0, 3).map((sf) => ({ text: sf.text, fact_ids: [sf.id] }));

  return {
    target_headline: `${params.jobTitle} Candidate — ${params.company}`,
    summary: {
      text: `${profileFact?.text ?? 'Candidate profile'} Seeking ${params.jobTitle} at ${params.company}.`,
      fact_ids: summaryIds.length ? summaryIds : [params.facts[0]?.id].filter((x): x is string => Boolean(x)),
    },
    skills_highlighted: params.skills
      .filter((s) => s.confirmed)
      .slice(0, 12)
      .map((s) => s.name),
    bullets,
  };
}

const TailoredCvGraphState = Annotation.Root({
  userId: Annotation<string>(),
  applicationId: Annotation<string>(),
  job: Annotation<JobRecord>(),
  facts: Annotation<CandidateFact[]>(),
  resume: Annotation<ResumeRecord | null>(),
  skills: Annotation<ResumeSkill[]>(),
  entries: Annotation<ResumeEntry[]>(),
  missingSkills: Annotation<string[]>(),
  draft: Annotation<TailoredResumeDraftPayload | null>(),
  factCheck: Annotation<{ passed: boolean; verdicts: FactCheckVerdict[]; flagged_sentences: string[] } | null>(),
  atsScore: Annotation<number | null>(),
  provenance: Annotation<ContentProvenance>(),
});

export async function runTailoredResumeWorkflow(deps: {
  repo: CareerRepository;
  provider: LLMProvider;
  cfg: RuntimeConfig;
  input: {
    userId: string;
    applicationId: string;
    job: JobRecord;
    facts: CandidateFact[];
    resume: ResumeRecord | null;
    skills: ResumeSkill[];
    entries: ResumeEntry[];
    missingSkills: string[];
  };
}): Promise<{
  draft: TailoredResumeDraftPayload;
  factCheck: { passed: boolean; verdicts: FactCheckVerdict[]; flagged_sentences: string[] };
  atsScore: number;
  provenance: ContentProvenance;
}> {
  const { repo, provider, cfg, input } = deps;
  const checkpointer = new RepositoryCheckpointSaver(repo);
  const threadId = `tailored_cv:${input.userId}:${input.applicationId}`;

  const graph = new StateGraph(TailoredCvGraphState)
    .addNode('draft_tailored', async (state) => {
      await assertAiBudgetAvailable(repo, cfg, state.userId);
      const started = Date.now();
      try {
        const res = await provider.generateTailoredResumeDraft({
          facts: state.facts,
          jobTitle: state.job.title,
          company: state.job.company,
          jobDescription: state.job.description,
          missingSkills: state.missingSkills,
          allowRealPiiToLlm: cfg.allowRealPiiToLlm,
        });
        await repo.recordAiRun({
          id: crypto.randomUUID(),
          user_id: state.userId,
          workflow: 'tailor_resume',
          provider: provider.providerName,
          model_id: provider.modelId,
          provenance: provider.provenance,
          pii_redacted: res.piiRedacted,
          latency_ms: Date.now() - started,
          success: true,
          error_code: null,
          created_at: new Date().toISOString(),
        });
        return { draft: res.payload, provenance: provider.provenance };
      } catch (err) {
        await repo.recordAiRun({
          id: crypto.randomUUID(),
          user_id: state.userId,
          workflow: 'tailor_resume',
          provider: provider.providerName,
          model_id: provider.modelId,
          provenance: 'deterministic_fallback',
          pii_redacted: true,
          latency_ms: Date.now() - started,
          success: false,
          error_code: err instanceof Error ? err.message.slice(0, 80) : 'tailor_cv_error',
          created_at: new Date().toISOString(),
        });
        return {
          draft: buildDeterministicTailoredResumeFallback({
            facts: state.facts,
            jobTitle: state.job.title,
            company: state.job.company,
            skills: state.skills,
          }),
          provenance: 'deterministic_fallback' as const,
        };
      }
    })
    .addNode('verify_and_score', async (state) => {
      const draft = state.draft!;
      const factCheck = verifyTailoredResumeClaims(draft.summary, draft.bullets, state.facts);
      const syntheticRawText = [
        'Education',
        'Skills',
        draft.skills_highlighted.join(', '),
        'Projects',
        draft.summary.text,
        ...draft.bullets.map((b) => b.text),
        state.resume?.raw_text ?? '',
      ]
        .filter(Boolean)
        .join('\n');
      const audit = auditResumeForAts({
        resume: {
          filename: state.resume?.filename ?? 'tailored-resume.pdf',
          page_count: 1,
          raw_text: syntheticRawText,
          size_bytes: syntheticRawText.length,
        },
        skills: state.skills,
        entries: state.entries,
        targetJobSkills: state.job.skills,
      });
      return { factCheck, atsScore: audit.overall_score };
    })
    .addEdge(START, 'draft_tailored')
    .addEdge('draft_tailored', 'verify_and_score')
    .addEdge('verify_and_score', END)
    .compile({ checkpointer });

  const result = await graph.invoke(
    {
      userId: input.userId,
      applicationId: input.applicationId,
      job: input.job,
      facts: input.facts,
      resume: input.resume,
      skills: input.skills,
      entries: input.entries,
      missingSkills: input.missingSkills,
      draft: null,
      factCheck: null,
      atsScore: null,
      provenance: provider.provenance,
    },
    { configurable: { thread_id: threadId, user_id: input.userId } }
  );

  return {
    draft: result.draft!,
    factCheck: result.factCheck!,
    atsScore: result.atsScore ?? 70,
    provenance: result.provenance,
  };
}

export function buildDeterministicInterviewPrepFallback(params: {
  job: JobRecord;
  facts: CandidateFact[];
}): InterviewPrepDraftPayload {
  const topSkills = params.job.skills.slice(0, 3).map((s) => s.name);
  const projectFact = params.facts.find((f) => f.type === 'project' || f.type === 'experience');
  return {
    company_overview: `${params.job.company} — preparation guide for ${params.job.title}. Focus on engineering fundamentals and clear trade-off articulation.`,
    likely_rounds: [
      {
        name: 'Online Assessment / Problem Solving',
        duration: '45–60 min',
        focus: `Coding problems + core fundamentals (${topSkills.join(', ') || 'DSA & language basics'})`,
      },
      {
        name: 'Technical Deep Dive',
        duration: '45 min',
        focus: 'Walking through your confirmed projects, schema/API choices, and debugging decisions',
      },
      {
        name: 'Hiring Manager & Team Fit',
        duration: '30–45 min',
        focus: 'Ownership, collaboration, STAR+R stories, and clarity on role expectations',
      },
    ],
    questions: [
      {
        id: 'prep-q1',
        category: 'technical',
        question: `Explain how you built and verified ${projectFact ? projectFact.text.slice(0, 90) : 'your main technical project'} and what trade-offs you made.`,
        why_asked: 'Tests real hands-on depth against your confirmed profile facts.',
        provenance: 'jd_derived',
        prep_hint: 'Structure with architecture diagram mental model, bottleneck, and outcome.',
      },
      {
        id: 'prep-q2',
        category: 'system_design',
        question: `How would you design a reliable API and database schema for ${params.job.company}'s ${params.job.title} stack (${topSkills.join(', ') || 'TypeScript/Python'})?`,
        why_asked: 'Checks production readiness and error-handling rigor.',
        provenance: 'jd_derived',
        prep_hint: 'Cover validation, idempotency, rate limits, and failure recovery.',
      },
      {
        id: 'prep-q3',
        category: 'behavioral',
        question: 'Tell me about a challenging bug or ambiguous requirement you resolved recently.',
        why_asked: 'Evaluates debugging methodology and ownership.',
        provenance: 'ai_role_derived',
        prep_hint: 'Answer using Situation, Task, Action, Result, and Reflection.',
      },
    ],
    study_checklist: [
      ...(topSkills.map((sk) => ({
        topic: `${sk} core internals & edge cases`,
        priority: 'high' as const,
        reason: `Listed in ${params.job.company} job requirements`,
      }))),
      {
        topic: '2 polished STAR+R project stories',
        priority: 'medium',
        reason: 'Improves behavioral and hiring manager clarity',
      },
    ],
    comp_consistency_note: params.job.salary_text
      ? `Job posting cites ${params.job.salary_text}. Verify base vs variable components with HR.`
      : 'Compensation was not stated in the posting; confirm band early in recruiter screen.',
  };
}

export async function runInterviewPrepWorkflow(deps: {
  repo: CareerRepository;
  provider: LLMProvider;
  cfg: RuntimeConfig;
  input: {
    userId: string;
    applicationId: string;
    job: JobRecord;
    facts: CandidateFact[];
  };
}): Promise<{ payload: InterviewPrepDraftPayload; provenance: ContentProvenance }> {
  const { repo, provider, cfg, input } = deps;
  await assertAiBudgetAvailable(repo, cfg, input.userId);
  const started = Date.now();
  try {
    const res = await provider.generateInterviewPrep({
      facts: input.facts,
      jobTitle: input.job.title,
      company: input.job.company,
      jobDescription: input.job.description,
      salaryText: input.job.salary_text,
      allowRealPiiToLlm: cfg.allowRealPiiToLlm,
    });
    await repo.recordAiRun({
      id: crypto.randomUUID(),
      user_id: input.userId,
      workflow: 'interview_prep',
      provider: provider.providerName,
      model_id: provider.modelId,
      provenance: provider.provenance,
      pii_redacted: res.piiRedacted,
      latency_ms: Date.now() - started,
      success: true,
      error_code: null,
      created_at: new Date().toISOString(),
    });
    return { payload: res.payload, provenance: provider.provenance };
  } catch (err) {
    await repo.recordAiRun({
      id: crypto.randomUUID(),
      user_id: input.userId,
      workflow: 'interview_prep',
      provider: provider.providerName,
      model_id: provider.modelId,
      provenance: 'deterministic_fallback',
      pii_redacted: true,
      latency_ms: Date.now() - started,
      success: false,
      error_code: err instanceof Error ? err.message.slice(0, 80) : 'interview_prep_error',
      created_at: new Date().toISOString(),
    });
    return {
      payload: buildDeterministicInterviewPrepFallback({ job: input.job, facts: input.facts }),
      provenance: 'deterministic_fallback',
    };
  }
}

export function buildDeterministicCareerRoadmapFallback(params: {
  focusSkills: string[];
}): CareerRoadmapDraftPayload {
  const targetSkills = params.focusSkills.length > 0 ? params.focusSkills.slice(0, 4) : ['Docker', 'Testing', 'System Design'];
  return {
    focus_skills: targetSkills,
    learning_modules: targetSkills.map((sk) => ({
      skill: sk,
      why_needed: 'Identified across recurring job requirements and rejection/gap tracking.',
      study_goal: `Build a small, verified production-grade feature implementing ${sk} with tests.`,
      resource_hint: `Official ${sk} documentation & hands-on engineering guides`,
      provenance: 'ai_guidance_unverified' as const,
      estimated_hours: 12,
    })),
    project_recommendations: [
      {
        title: `${targetSkills[0]} End-to-End Portfolio Build`,
        target_skills: targetSkills.slice(0, 3),
        problem_statement: `Create a testable backend/full-stack deliverable highlighting ${targetSkills.slice(0, 2).join(' + ')}.`,
        deliverables: ['Clean TypeScript/Python repo', 'Automated unit & integration tests', 'Clear README architecture notes'],
        estimated_days: 10,
      },
    ],
    milestones_30_60_90: [
      {
        phase: '30_days',
        objective: `Close core technical gap (${targetSkills[0]})`,
        actions: [`Complete hands-on ${targetSkills[0]} study module`, 'Ship initial testable prototype'],
      },
      {
        phase: '60_days',
        objective: 'Convert gap work into verified resume proof',
        actions: ['Add verified project bullets to Profile', 'Run ATS Resume Audit >= 80'],
      },
      {
        phase: '90_days',
        objective: 'Execute targeted applications & interview prep',
        actions: ['Prepare 4 STAR+R stories', 'Apply selectively to strong-match listings'],
      },
    ],
  };
}

export async function runCareerRoadmapWorkflow(deps: {
  repo: CareerRepository;
  provider: LLMProvider;
  cfg: RuntimeConfig;
  input: {
    userId: string;
    facts: CandidateFact[];
    focusSkills: string[];
    rejectionReasons: string[];
  };
}): Promise<{ payload: CareerRoadmapDraftPayload; provenance: ContentProvenance }> {
  const { repo, provider, cfg, input } = deps;
  await assertAiBudgetAvailable(repo, cfg, input.userId);
  const started = Date.now();
  try {
    const res = await provider.generateCareerRoadmap({
      facts: input.facts,
      focusSkills: input.focusSkills,
      rejectionReasons: input.rejectionReasons,
      allowRealPiiToLlm: cfg.allowRealPiiToLlm,
    });
    await repo.recordAiRun({
      id: crypto.randomUUID(),
      user_id: input.userId,
      workflow: 'career_roadmap',
      provider: provider.providerName,
      model_id: provider.modelId,
      provenance: provider.provenance,
      pii_redacted: res.piiRedacted,
      latency_ms: Date.now() - started,
      success: true,
      error_code: null,
      created_at: new Date().toISOString(),
    });
    return {
      payload: {
        ...res.payload,
        learning_modules: res.payload.learning_modules.map((m) => ({
          ...m,
          provenance: 'ai_guidance_unverified' as const,
        })),
      },
      provenance: provider.provenance,
    };
  } catch (err) {
    await repo.recordAiRun({
      id: crypto.randomUUID(),
      user_id: input.userId,
      workflow: 'career_roadmap',
      provider: provider.providerName,
      model_id: provider.modelId,
      provenance: 'deterministic_fallback',
      pii_redacted: true,
      latency_ms: Date.now() - started,
      success: false,
      error_code: err instanceof Error ? err.message.slice(0, 80) : 'roadmap_error',
      created_at: new Date().toISOString(),
    });
    return {
      payload: buildDeterministicCareerRoadmapFallback({ focusSkills: input.focusSkills }),
      provenance: 'deterministic_fallback',
    };
  }
}

