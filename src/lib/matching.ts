import type {
  EligibilityStatus,
  JobRecord,
  MatchBreakdownItem,
  MatchEvidence,
  MatchResult,
  ResumeEntry,
  ResumeSkill,
  UserPreferences,
  UserProfile,
} from '../types.ts';

export const SKILL_ALIASES: Record<string, string> = {
  js: 'javascript',
  'javascript': 'javascript',
  ecmascript: 'javascript',
  ts: 'typescript',
  typescript: 'typescript',
  py: 'python',
  py3: 'python',
  python: 'python',
  postgres: 'postgresql',
  postgresql: 'postgresql',
  pg: 'postgresql',
  reactjs: 'react',
  'react.js': 'react',
  react: 'react',
  k8s: 'kubernetes',
  kubernetes: 'kubernetes',
  nodejs: 'nodejs',
  'node.js': 'nodejs',
  node: 'nodejs',
  nextjs: 'next.js',
  'next.js': 'next.js',
  tailwind: 'tailwindcss',
  'tailwind css': 'tailwindcss',
  tailwindcss: 'tailwindcss',
  mongo: 'mongodb',
  mongodb: 'mongodb',
  expressjs: 'express',
  'express.js': 'express',
  express: 'express',
  golang: 'go',
  go: 'go',
  cpp: 'c++',
  'c++': 'c++',
  csharp: 'c#',
  'c#': 'c#',
  c: 'c',
  sql: 'sql',
  fastapi: 'fastapi',
  docker: 'docker',
  aws: 'aws',
  gcp: 'gcp',
  git: 'git',
  html: 'html',
  html5: 'html',
  css: 'css',
  css3: 'css',
  java: 'java',
  'spring boot': 'springboot',
  springboot: 'springboot',
  'scikit-learn': 'scikit-learn',
  sklearn: 'scikit-learn',
  pytorch: 'pytorch',
  tensorflow: 'tensorflow',
  pandas: 'pandas',
  numpy: 'numpy',
  redis: 'redis',
  graphql: 'graphql',
  rest: 'rest-api',
  'rest api': 'rest-api',
  'rest apis': 'rest-api',
  llm: 'llm',
  llms: 'llm',
  'large language models': 'llm',
  rag: 'rag',
  langchain: 'langchain',
  nlp: 'nlp',
  'natural language processing': 'nlp',
  'machine learning': 'machine-learning',
  ml: 'machine-learning',
  'deep learning': 'deep-learning',
  'generative ai': 'generative-ai',
  genai: 'generative-ai',
  'computer vision': 'computer-vision',
  transformers: 'transformers',
  huggingface: 'huggingface',
  'hugging face': 'huggingface',
  azure: 'azure',
  linux: 'linux',
  spark: 'spark',
  kafka: 'kafka',
};

export function canonicalizeSkill(raw: string): string {
  const cleaned = (raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  return SKILL_ALIASES[cleaned] ?? cleaned;
}

const DISPLAY_SKILL_MAP: Record<string, string> = {
  sql: 'SQL',
  fastapi: 'FastAPI',
  aws: 'AWS',
  gcp: 'GCP',
  html: 'HTML',
  css: 'CSS',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  postgresql: 'PostgreSQL',
  nodejs: 'Node.js',
  'next.js': 'Next.js',
  tailwindcss: 'Tailwind CSS',
  mongodb: 'MongoDB',
  graphql: 'GraphQL',
  'rest-api': 'REST API',
  springboot: 'Spring Boot',
  'c++': 'C++',
  'c#': 'C#',
  llm: 'LLMs',
  rag: 'RAG',
  nlp: 'NLP',
  langchain: 'LangChain',
  'machine-learning': 'Machine Learning',
  'deep-learning': 'Deep Learning',
  'generative-ai': 'Generative AI',
  'computer-vision': 'Computer Vision',
  huggingface: 'Hugging Face',
  'scikit-learn': 'scikit-learn',
};

export function formatSkillName(canonical: string): string {
  const clean = canonicalizeSkill(canonical);
  return DISPLAY_SKILL_MAP[clean] ?? clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function normalizeCity(city: string | null | undefined): string {
  if (!city) return '';
  const cleaned = city.trim().toLowerCase();
  if (cleaned === 'bangalore' || cleaned === 'bengaluru') return 'bengaluru';
  if (cleaned === 'gurgaon' || cleaned === 'gurugram') return 'gurugram';
  if (cleaned === 'bombay' || cleaned === 'mumbai') return 'mumbai';
  if (cleaned === 'new delhi' || cleaned === 'delhi') return 'delhi';
  return cleaned;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function textMentionsCanonicalSkill(text: string, canonicalSkill: string): boolean {
  const lowerText = text.toLowerCase();
  // Collect all aliases that map to this canonicalSkill plus canonicalSkill itself
  const variants = new Set<string>([canonicalSkill]);
  for (const [alias, target] of Object.entries(SKILL_ALIASES)) {
    if (target === canonicalSkill) {
      variants.add(alias);
    }
  }
  for (const variant of variants) {
    // Use non-alphanumeric boundary checks so "java" never matches "javascript", and "c" never matches "c++" or "react"
    const pattern = new RegExp(`(^|[^a-z0-9+#.])${escapeRegExp(variant)}($|[^a-z0-9+#.])`, 'i');
    if (pattern.test(lowerText)) {
      return true;
    }
  }
  return false;
}

function normalizeDegree(degree: string): string {
  const d = degree.trim().toLowerCase().replace(/\./g, '');
  if (['btech', 'b tech', 'be', 'b e', 'bachelor of technology', 'bachelor of engineering'].includes(d)) {
    return 'btech_be';
  }
  if (['bsc', 'b sc', 'bca', 'bachelor of science', 'bachelor of computer applications'].includes(d)) {
    return 'bsc_bca';
  }
  if (['mtech', 'm tech', 'me', 'm e', 'msc', 'mca', 'master of technology', 'master of science', 'master of computer applications'].includes(d)) {
    return 'masters';
  }
  return d;
}

function normalizeBranch(branch: string): string {
  const b = branch.trim().toLowerCase();
  if (['cs', 'cse', 'computer science', 'computer science and engineering', 'it', 'information technology', 'software engineering'].includes(b)) {
    return 'cs_it';
  }
  if (['ece', 'electronics', 'electronics and communication', 'eee', 'electrical'].includes(b)) {
    return 'ece_eee';
  }
  return b;
}

export interface MatchingInput {
  profile: Pick<UserProfile, 'degree' | 'branch' | 'grad_year' | 'experience_years'>;
  preferences: Pick<UserPreferences, 'cities' | 'work_modes' | 'relocate'>;
  confirmedSkills: Pick<ResumeSkill, 'canonical_name' | 'confirmed'>[];
  confirmedEntries: Pick<ResumeEntry, 'id' | 'kind' | 'title' | 'description' | 'technologies' | 'evidence' | 'confirmed'>[];
  job: Pick<JobRecord, 'skills' | 'grad_years' | 'degrees' | 'branches' | 'min_exp' | 'max_exp' | 'city' | 'work_mode'>;
}

export function computeMatch(input: MatchingInput): MatchResult {
  const { profile, preferences, confirmedSkills, confirmedEntries, job } = input;

  const candidateSkillSet = new Set<string>(
    confirmedSkills
      .filter((s) => s.confirmed)
      .map((s) => canonicalizeSkill(s.canonical_name))
  );

  const projectAndExpEntries = confirmedEntries.filter(
    (e) => e.confirmed && (e.kind === 'project' || e.kind === 'experience')
  );

  const requiredSkills = Array.from(
    new Set(job.skills.filter((s) => s.required).map((s) => canonicalizeSkill(s.canonical_name)))
  );
  const preferredSkills = Array.from(
    new Set(job.skills.filter((s) => !s.required).map((s) => canonicalizeSkill(s.canonical_name)))
  );
  const allListedSkills = Array.from(new Set([...requiredSkills, ...preferredSkills]));

  const matchedRequired = requiredSkills.filter((s) => candidateSkillSet.has(s));
  const matchedPreferred = preferredSkills.filter((s) => candidateSkillSet.has(s));
  const matchedSkills = Array.from(new Set([...matchedRequired, ...matchedPreferred]));
  const missingSkills = allListedSkills.filter((s) => !candidateSkillSet.has(s));

  const evidence: MatchEvidence[] = [];
  const evidencedSkillsSet = new Set<string>();

  for (const skill of allListedSkills) {
    for (const entry of projectAndExpEntries) {
      const entryTechs = entry.technologies.map(canonicalizeSkill);
      const hasTech = entryTechs.includes(skill);
      const hasMention =
        textMentionsCanonicalSkill(entry.title, skill) ||
        textMentionsCanonicalSkill(entry.description, skill);
      if (hasTech || hasMention) {
        evidencedSkillsSet.add(skill);
        if (matchedSkills.includes(skill) && !evidence.some((ev) => ev.skill === skill)) {
          evidence.push({
            skill,
            source: entry.kind,
            entry_id: entry.id,
            quote: (entry.evidence || entry.description || entry.title).slice(0, 120),
          });
        }
      }
    }
  }

  // Evaluate eligibility separately (Blueprint §12)
  const reasons: string[] = [];
  let hasUnmetEligibility = false;
  let hasUnknownEligibility = false;

  if (job.grad_years.length > 0) {
    if (profile.grad_year == null) {
      hasUnknownEligibility = true;
      reasons.push(`Graduation year requirement (${job.grad_years.join(', ')}) could not be verified from your profile.`);
    } else if (!job.grad_years.includes(profile.grad_year)) {
      hasUnmetEligibility = true;
      reasons.push(`Requires graduation year ${job.grad_years.join(' or ')}, your profile lists ${profile.grad_year}.`);
    }
  }

  if (job.degrees.length > 0) {
    if (!profile.degree) {
      hasUnknownEligibility = true;
      reasons.push(`Degree requirement (${job.degrees.join(', ')}) could not be verified from your profile.`);
    } else {
      const userDeg = normalizeDegree(profile.degree);
      const allowedDegs = job.degrees.map(normalizeDegree);
      if (!allowedDegs.includes(userDeg)) {
        hasUnmetEligibility = true;
        reasons.push(`Requires ${job.degrees.join(' / ')}, your profile lists ${profile.degree}.`);
      }
    }
  }

  if (job.branches.length > 0) {
    if (!profile.branch) {
      hasUnknownEligibility = true;
      reasons.push(`Branch requirement (${job.branches.join(', ')}) could not be verified from your profile.`);
    } else {
      const userBranch = normalizeBranch(profile.branch);
      const allowedBranches = job.branches.map(normalizeBranch);
      if (!allowedBranches.includes(userBranch)) {
        hasUnmetEligibility = true;
        reasons.push(`Requires branch ${job.branches.join(' / ')}, your profile lists ${profile.branch}.`);
      }
    }
  }

  if (job.min_exp != null && job.min_exp > 0) {
    if (profile.experience_years < job.min_exp) {
      hasUnmetEligibility = true;
      reasons.push(`Requires at least ${job.min_exp} year(s) of experience, your profile lists ${profile.experience_years}.`);
    }
  }

  const eligibility: EligibilityStatus = hasUnmetEligibility
    ? 'not_eligible'
    : hasUnknownEligibility
      ? 'unknown'
      : 'eligible';

  // Build breakdown dimensions per Blueprint §12
  const breakdown: MatchBreakdownItem[] = [];

  if (requiredSkills.length > 0) {
    const ratio = matchedRequired.length / requiredSkills.length;
    breakdown.push({
      dimension: 'required_skills',
      weight: 50,
      ratio,
      points: Number((50 * ratio).toFixed(2)),
    });
  }

  if (allListedSkills.length > 0) {
    // Ratio of listed skills evidenced in projects or experience
    const evidencedCount = allListedSkills.filter((s) => evidencedSkillsSet.has(s)).length;
    const ratio = evidencedCount / allListedSkills.length;
    breakdown.push({
      dimension: 'projects_experience',
      weight: 20,
      ratio,
      points: Number((20 * ratio).toFixed(2)),
    });
  }

  // Education dimension: omit when job states none of degree/branch/grad_year, or corresponding profile field is missing
  const jobHasEduConstraint = job.degrees.length > 0 || job.branches.length > 0 || job.grad_years.length > 0;
  const profileHasRequiredEduFields =
    (job.degrees.length === 0 || Boolean(profile.degree)) &&
    (job.branches.length === 0 || Boolean(profile.branch)) &&
    (job.grad_years.length === 0 || profile.grad_year != null);

  if (jobHasEduConstraint && profileHasRequiredEduFields) {
    const degreeOk =
      job.degrees.length === 0 ||
      (profile.degree != null && job.degrees.map(normalizeDegree).includes(normalizeDegree(profile.degree)));
    const branchOk =
      job.branches.length === 0 ||
      (profile.branch != null && job.branches.map(normalizeBranch).includes(normalizeBranch(profile.branch)));
    const yearOk =
      job.grad_years.length === 0 ||
      (profile.grad_year != null && job.grad_years.includes(profile.grad_year));
    const ratio = degreeOk && branchOk && yearOk ? 1 : 0;
    breakdown.push({
      dimension: 'education',
      weight: 15,
      ratio,
      points: 15 * ratio,
    });
  }

  if (preferredSkills.length > 0) {
    const ratio = matchedPreferred.length / preferredSkills.length;
    breakdown.push({
      dimension: 'preferred_skills',
      weight: 10,
      ratio,
      points: Number((10 * ratio).toFixed(2)),
    });
  }

  // Location dimension: omit when job location unknown (no city and work_mode === 'unknown')
  const jobLocationKnown = Boolean(job.city) || job.work_mode !== 'unknown';
  if (jobLocationKnown) {
    const remoteAccepted = job.work_mode === 'remote' && (preferences.work_modes.includes('remote') || preferences.work_modes.length === 0);
    const jobCityNorm = normalizeCity(job.city);
    const cityPreferred = Boolean(jobCityNorm) && preferences.cities.map(normalizeCity).includes(jobCityNorm);
    const ratio = remoteAccepted || cityPreferred || preferences.relocate ? 1 : 0;
    breakdown.push({
      dimension: 'location',
      weight: 5,
      ratio,
      points: 5 * ratio,
    });
  }

  const hasSkillDimension = requiredSkills.length > 0 || preferredSkills.length > 0;
  let score: number | null = null;
  if (hasSkillDimension) {
    const totalWeight = breakdown.reduce((acc, item) => acc + item.weight, 0);
    const totalPoints = breakdown.reduce((acc, item) => acc + item.weight * item.ratio, 0);
    score = totalWeight > 0 ? Math.floor((100 * totalPoints) / totalWeight + 0.5) : null;
  }

  return {
    score,
    eligibility,
    reasons,
    breakdown,
    matched_skills: matchedSkills,
    missing_skills: missingSkills,
    evidence,
    algorithm_version: 'match-1.0',
  };
}
