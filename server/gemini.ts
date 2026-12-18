import crypto from 'node:crypto';
import type {
  CandidateFact,
  ContentProvenance,
  JobRecord,
  MatchResult,
  OutreachChannel,
  ParsedResumePayload,
  RecruiterContact,
  ResumeEntry,
  ResumeRecord,
  ResumeSkill,
  UserProfile,
} from '../src/types.ts';
import { filterParsedResumeByEvidence } from '../src/lib/resumeGuard.ts';
import { SKILL_ALIASES, formatSkillName } from '../src/lib/matching.ts';
import { getRuntimeConfig, type RuntimeConfig } from './config.ts';
import type { CareerRepository } from './repository.ts';
import {
  AIPrivacyViolationError,
  AIUnavailableError,
  createLLMProvider,
  type ExtractedJobMetadata,
  type LLMProvider,
  type OutreachDraftPayload,
} from './ai/provider.ts';
import {
  AIBudgetExceededError,
  assertAiBudgetAvailable,
  runApplicationKitWorkflow,
  runCareerRoadmapWorkflow,
  runInterviewPrepWorkflow,
  runJobEvaluationWorkflow,
  runResumeParseWorkflow,
  runTailoredResumeWorkflow,
} from './ai/workflows.ts';

export { AIPrivacyViolationError, AIUnavailableError, AIBudgetExceededError };
export type { ExtractedJobMetadata, OutreachDraftPayload };

export function inferCandidateNameFromText(rawText: string): string | null {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 6);
  for (const line of lines) {
    if (
      line.length >= 4 &&
      line.length <= 45 &&
      !/[@\d|•:/]|resume|curriculum|vitae|profile|summary|skills|education|experience|projects|linkedin|github|http/i.test(
        line
      ) &&
      /^[A-Za-z][A-Za-z .'-]{2,}$/.test(line)
    ) {
      return line.trim();
    }
  }
  return null;
}

function extractTechnologiesFromLine(line: string): string[] {
  const found = new Set<string>();
  for (const [alias, canonical] of Object.entries(SKILL_ALIASES)) {
    const esc = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^a-z0-9+#.])${esc}($|[^a-z0-9+#.])`, 'i');
    if (re.test(line)) {
      found.add(formatSkillName(canonical));
    }
  }
  return Array.from(found).slice(0, 8);
}

export function extractResumeTextDeterministic(rawText: string): ParsedResumePayload {
  const skills: ParsedResumePayload['skills'] = [];
  const seenCanonicals = new Set<string>();
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const [alias, canonical] of Object.entries(SKILL_ALIASES)) {
    if (seenCanonicals.has(canonical)) continue;
    const esc = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|[^a-z0-9+#.])${esc}($|[^a-z0-9+#.])`, 'i');
    const matchingLine = lines.find((line) => re.test(line));
    if (matchingLine) {
      seenCanonicals.add(canonical);
      skills.push({
        name: formatSkillName(canonical),
        category: 'Technical',
        evidence: matchingLine.slice(0, 120),
        confidence: 0.9,
      });
    }
  }

  const eduMatch = rawText.match(
    /(B\.?\s?Tech|B\.?\s?E\.?|M\.?\s?Tech|B\.?\s?Sc|M\.?\s?Sc|BCA|MCA|Bachelor of Technology|Bachelor of Engineering)[^\n]{0,120}/i
  );
  const yearMatch =
    (eduMatch ? eduMatch[0].match(/\b(201[5-9]|202[0-9]|203[0-5])\b/) : null) ??
    rawText.match(/\b(202[0-9]|203[0-5])\b/);

  const branchMatch = (eduMatch?.[0] ?? rawText).match(
    /\b(Computer Science(?: and Engineering)?|Artificial Intelligence(?: and Machine Learning)?|AI\s*&\s*ML|Data Science|Information Technology|Software Engineering|Electronics and Communication|CSE|ECE|IT|AIML)\b/i
  );

  const instMatch = rawText.match(
    /[^\n]*\b(IIT|NIT|IIIT|BITS|VIT|SRM|RVCE|BMSCE|PES|University|Institute of Technology|Engineering College)[^\n]*/i
  );

  const education: ParsedResumePayload['education'] = eduMatch
    ? [
        {
          degree: eduMatch[1].replace(/\s+/g, ''),
          branch: branchMatch ? branchMatch[1].trim() : null,
          institution: instMatch ? instMatch[0].trim().slice(0, 90) : null,
          grad_year: yearMatch ? Number(yearMatch[1]) : null,
          evidence: eduMatch[0].slice(0, 120),
          confidence: 0.85,
        },
      ]
    : [];

  const projects: ParsedResumePayload['projects'] = [];
  const experience: ParsedResumePayload['experience'] = [];
  const certifications: ParsedResumePayload['certifications'] = [];

  let activeSection: 'none' | 'projects' | 'experience' | 'certifications' | 'other' = 'none';
  for (const line of lines) {
    if (
      /^(projects|academic projects|personal projects|key projects)\b[:\s]*$/i.test(line) ||
      /^(projects|academic projects)\b[:\s]/i.test(line)
    ) {
      activeSection = 'projects';
      const rest = line
        .replace(/^(projects|academic projects|personal projects|key projects)\b[:\s-]*/i, '')
        .trim();
      if (rest.length >= 15) {
        projects.push({
          title: rest.split(/[:–—-]/)[0].trim().slice(0, 80) || 'Project',
          description: rest.slice(0, 240),
          technologies: extractTechnologiesFromLine(rest),
          evidence: line.slice(0, 120),
          confidence: 0.8,
        });
      }
      continue;
    }
    if (/^(experience|work experience|internships|internship|employment)\b[:\s]*$/i.test(line)) {
      activeSection = 'experience';
      continue;
    }
    if (/^(certifications|certificates|achievements|awards)\b[:\s]*$/i.test(line)) {
      activeSection = 'certifications';
      continue;
    }
    if (/^(education|skills|technical skills|summary|profile|contact|languages)\b[:\s]*$/i.test(line)) {
      activeSection = 'other';
      continue;
    }

    const cleanLine = line.replace(/^[•\-*▪–—]\s*/, '').trim();
    if (cleanLine.length < 14) continue;

    if (activeSection === 'projects' && projects.length < 4) {
      projects.push({
        title: cleanLine.split(/[:–—|]/)[0].trim().slice(0, 75) || 'Resume Project',
        description: cleanLine.slice(0, 240),
        technologies: extractTechnologiesFromLine(cleanLine),
        evidence: line.slice(0, 120),
        confidence: 0.8,
      });
    } else if (activeSection === 'experience' && experience.length < 4) {
      experience.push({
        title: cleanLine.split(/[@|–—-]/)[0].trim().slice(0, 75) || 'Internship / Experience',
        organisation: null,
        start_date: null,
        end_date: null,
        description: cleanLine.slice(0, 240),
        technologies: extractTechnologiesFromLine(cleanLine),
        evidence: line.slice(0, 120),
        confidence: 0.8,
      });
    } else if (activeSection === 'certifications' && certifications.length < 4) {
      certifications.push({
        title: cleanLine.slice(0, 90),
        issuer: null,
        evidence: line.slice(0, 120),
        confidence: 0.8,
      });
    }
  }

  return filterParsedResumeByEvidence(rawText, {
    education,
    skills,
    projects,
    experience,
    certifications,
  });
}

export async function parseResumeViaWorkflow(params: {
  repo: CareerRepository;
  cfg?: RuntimeConfig;
  provider?: LLMProvider;
  userId: string;
  resumeId: string;
  rawText: string;
  pdfBase64?: string;
}) {
  const cfg = params.cfg ?? getRuntimeConfig();
  const provider = params.provider ?? createLLMProvider(cfg, extractResumeTextDeterministic);
  return runResumeParseWorkflow({
    repo: params.repo,
    provider,
    cfg,
    fallbackExtractFn: extractResumeTextDeterministic,
    input: {
      userId: params.userId,
      resumeId: params.resumeId,
      rawText: params.rawText,
      pdfBase64: params.pdfBase64,
    },
  });
}

export async function generateKitViaWorkflow(params: {
  repo: CareerRepository;
  cfg?: RuntimeConfig;
  provider?: LLMProvider;
  userId: string;
  applicationId: string;
  facts: CandidateFact[];
  jobTitle: string;
  company: string;
  jobDescription: string;
  questions: string[];
}) {
  const cfg = params.cfg ?? getRuntimeConfig();
  const provider = params.provider ?? createLLMProvider(cfg, extractResumeTextDeterministic);
  return runApplicationKitWorkflow({
    repo: params.repo,
    provider,
    cfg,
    input: {
      userId: params.userId,
      applicationId: params.applicationId,
      facts: params.facts,
      jobTitle: params.jobTitle,
      company: params.company,
      jobDescription: params.jobDescription,
      questions: params.questions,
    },
  });
}

export async function extractJobDetailsViaProvider(params: {
  repo: CareerRepository;
  cfg?: RuntimeConfig;
  provider?: LLMProvider;
  userId: string;
  title: string;
  company: string;
  description: string;
}): Promise<ExtractedJobMetadata> {
  const cfg = params.cfg ?? getRuntimeConfig();
  const provider = params.provider ?? createLLMProvider(cfg, extractResumeTextDeterministic);
  await assertAiBudgetAvailable(params.repo, cfg, params.userId);
  const started = Date.now();
  try {
    const out = await provider.extractJobDetails({
      title: params.title,
      company: params.company,
      description: params.description,
    });
    await params.repo.recordAiRun({
      id: crypto.randomUUID(),
      user_id: params.userId,
      workflow: 'job_extract',
      provider: provider.providerName,
      model_id: provider.modelId,
      provenance: provider.provenance,
      pii_redacted: true,
      latency_ms: Date.now() - started,
      success: true,
      error_code: null,
      created_at: new Date().toISOString(),
    });
    return out;
  } catch (err) {
    await params.repo.recordAiRun({
      id: crypto.randomUUID(),
      user_id: params.userId,
      workflow: 'job_extract',
      provider: provider.providerName,
      model_id: provider.modelId,
      provenance: 'deterministic_fallback',
      pii_redacted: true,
      latency_ms: Date.now() - started,
      success: false,
      error_code: err instanceof Error ? err.message.slice(0, 80) : 'job_extract_error',
      created_at: new Date().toISOString(),
    });
    throw err;
  }
}

export async function generateOutreachViaProvider(params: {
  repo: CareerRepository;
  cfg?: RuntimeConfig;
  provider?: LLMProvider;
  userId: string;
  facts: CandidateFact[];
  contact: RecruiterContact;
  jobTitle?: string;
  company: string;
  channel?: OutreachChannel;
}): Promise<OutreachDraftPayload & { provenance: ContentProvenance }> {
  const cfg = params.cfg ?? getRuntimeConfig();
  const provider = params.provider ?? createLLMProvider(cfg, extractResumeTextDeterministic);
  await assertAiBudgetAvailable(params.repo, cfg, params.userId);
  const started = Date.now();
  const channel = params.channel ?? 'email';

  try {
    const out = await provider.draftOutreach({
      facts: params.facts,
      contact: params.contact,
      jobTitle: params.jobTitle,
      company: params.company,
      channel,
      allowRealPiiToLlm: cfg.allowRealPiiToLlm,
    });
    await params.repo.recordAiRun({
      id: crypto.randomUUID(),
      user_id: params.userId,
      workflow: 'outreach_draft',
      provider: provider.providerName,
      model_id: provider.modelId,
      provenance: provider.provenance,
      pii_redacted: out.piiRedacted,
      latency_ms: Date.now() - started,
      success: true,
      error_code: null,
      created_at: new Date().toISOString(),
    });
    return {
      ...out.payload,
      body: channel === 'linkedin_note' ? out.payload.body.slice(0, 300) : out.payload.body,
      provenance: provider.provenance,
    };
  } catch (err) {
    await params.repo.recordAiRun({
      id: crypto.randomUUID(),
      user_id: params.userId,
      workflow: 'outreach_draft',
      provider: provider.providerName,
      model_id: provider.modelId,
      provenance: 'deterministic_fallback',
      pii_redacted: true,
      latency_ms: Date.now() - started,
      success: false,
      error_code: err instanceof Error ? err.message.slice(0, 80) : 'outreach_error',
      created_at: new Date().toISOString(),
    });

    const profileFact = params.facts.find((f) => f.type === 'profile');
    const skillFacts = params.facts.filter((f) => f.type === 'skill').slice(0, 4);
    const entryFact = params.facts.find((f) => f.type === 'project' || f.type === 'experience');
    const greeting = params.contact.name ? `Hi ${params.contact.name},` : 'Hello,';
    const roleLabel = params.jobTitle || 'early-career engineering roles';
    const skillList = skillFacts
      .map((s) => s.text.replace(/^Confirmed skill:\s*/i, '').split(' — ')[0].replace(/\s*\([^)]*\)$/, '').trim())
      .join(', ');
    const factIds = [profileFact?.id, ...skillFacts.map((s) => s.id), entryFact?.id].filter(
      (x): x is string => Boolean(x)
    );
    const mainClaim = `${
      profileFact ? profileFact.text : 'I am a software candidate'
    } with confirmed skills in ${skillList || 'software development'}${
      entryFact ? ` and work including ${entryFact.text}` : ''
    }.`;

    if (channel === 'linkedin_note') {
      const note = `${greeting} Interested in ${roleLabel} at ${params.company}. Skills: ${
        skillList || 'software engineering'
      }. Would appreciate connecting!`.slice(0, 295);
      return {
        subject: `${roleLabel} — ${params.company}`.slice(0, 80).replace(/[\r\n]/g, ' '),
        body: note,
        claims: factIds.length ? [{ text: note, fact_ids: factIds }] : [],
        missing_info: [],
        provenance: 'deterministic_fallback',
      };
    }

    return {
      subject: `${roleLabel} inquiry — ${params.company}`.slice(0, 80).replace(/[\r\n]/g, ' '),
      body: `${greeting}\n\n${mainClaim}\n\nI recently noticed ${params.company}'s work in ${roleLabel} and wanted to introduce myself briefly. If there is a fit for upcoming early-career or fresher openings, I would appreciate any guidance on the best way to apply.\n\nThank you for your time.`,
      claims: factIds.length ? [{ text: mainClaim, fact_ids: factIds }] : [],
      missing_info: [],
      provenance: 'deterministic_fallback',
    };
  }
}

export async function evaluateJobDeepViaWorkflow(params: {
  repo: CareerRepository;
  cfg?: RuntimeConfig;
  provider?: LLMProvider;
  userId: string;
  job: JobRecord;
  profile: UserProfile;
  match: MatchResult;
  facts: CandidateFact[];
  confirmedSkillCanonicals: string[];
}) {
  const cfg = params.cfg ?? getRuntimeConfig();
  const provider = params.provider ?? createLLMProvider(cfg, extractResumeTextDeterministic);
  return runJobEvaluationWorkflow({
    repo: params.repo,
    provider,
    cfg,
    input: {
      userId: params.userId,
      job: params.job,
      profile: params.profile,
      match: params.match,
      facts: params.facts,
      confirmedSkillCanonicals: params.confirmedSkillCanonicals,
    },
  });
}

export async function generateTailoredResumeViaWorkflow(params: {
  repo: CareerRepository;
  cfg?: RuntimeConfig;
  provider?: LLMProvider;
  userId: string;
  applicationId: string;
  job: JobRecord;
  facts: CandidateFact[];
  resume: ResumeRecord | null;
  skills: ResumeSkill[];
  entries: ResumeEntry[];
  missingSkills: string[];
}) {
  const cfg = params.cfg ?? getRuntimeConfig();
  const provider = params.provider ?? createLLMProvider(cfg, extractResumeTextDeterministic);
  return runTailoredResumeWorkflow({
    repo: params.repo,
    provider,
    cfg,
    input: {
      userId: params.userId,
      applicationId: params.applicationId,
      job: params.job,
      facts: params.facts,
      resume: params.resume,
      skills: params.skills,
      entries: params.entries,
      missingSkills: params.missingSkills,
    },
  });
}

export async function generateInterviewPrepViaWorkflow(params: {
  repo: CareerRepository;
  cfg?: RuntimeConfig;
  provider?: LLMProvider;
  userId: string;
  applicationId: string;
  job: JobRecord;
  facts: CandidateFact[];
}) {
  const cfg = params.cfg ?? getRuntimeConfig();
  const provider = params.provider ?? createLLMProvider(cfg, extractResumeTextDeterministic);
  return runInterviewPrepWorkflow({
    repo: params.repo,
    provider,
    cfg,
    input: {
      userId: params.userId,
      applicationId: params.applicationId,
      job: params.job,
      facts: params.facts,
    },
  });
}

export async function generateCareerRoadmapViaWorkflow(params: {
  repo: CareerRepository;
  cfg?: RuntimeConfig;
  provider?: LLMProvider;
  userId: string;
  facts: CandidateFact[];
  focusSkills: string[];
  rejectionReasons: string[];
}) {
  const cfg = params.cfg ?? getRuntimeConfig();
  const provider = params.provider ?? createLLMProvider(cfg, extractResumeTextDeterministic);
  return runCareerRoadmapWorkflow({
    repo: params.repo,
    provider,
    cfg,
    input: {
      userId: params.userId,
      facts: params.facts,
      focusSkills: params.focusSkills,
      rejectionReasons: params.rejectionReasons,
    },
  });
}
