import type {
  CandidateFact,
  JobFreshnessBand,
  JobRecord,
  JobRequirementItem,
  JobSkill,
  PostingLegitimacySignal,
  UserProfile,
} from '../types.ts';
import { SKILL_ALIASES, canonicalizeSkill, normalizeCity } from './matching.ts';

export function normalizeTextToken(raw: string | null | undefined): string {
  return (raw ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic canonical fingerprint (company + title + normalized city)
 * used to collapse cross-board reposts (e.g. same role on Lever & Greenhouse).
 */
export function computeCanonicalJobFingerprint(
  company: string,
  title: string,
  city: string | null | undefined
): string {
  const normCompany = normalizeTextToken(company);
  const normTitle = normalizeTextToken(title)
    .replace(/\b(i|ii|iii|junior|jr|fresher|entry level|india)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const normCity = normalizeCity(city) || 'remote_or_unspecified';
  const rawKey = `${normCompany}|${normTitle}|${normCity}`;
  return fnv1aHex(rawKey);
}

function fnv1aHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function computeJobFreshness(
  postedAt: string | null | undefined,
  firstSeenAt: string | null | undefined,
  nowMs: number = Date.now()
): { band: JobFreshnessBand; ageDays: number | null; label: string } {
  const ref = postedAt || firstSeenAt;
  if (!ref) return { band: 'unknown', ageDays: null, label: 'Age unknown' };
  const parsed = Date.parse(ref);
  if (Number.isNaN(parsed)) return { band: 'unknown', ageDays: null, label: 'Age unknown' };
  const ageDays = Math.max(0, Math.floor((nowMs - parsed) / (1000 * 60 * 60 * 24)));
  if (ageDays < 7) {
    return { band: 'fresh_7d', ageDays, label: ageDays === 0 ? 'Posted today' : `${ageDays}d ago · Fresh` };
  }
  if (ageDays <= 14) {
    return { band: 'recent_14d', ageDays, label: `${ageDays}d ago · Recent` };
  }
  if (ageDays <= 30) {
    return { band: 'aging_30d', ageDays, label: `${ageDays}d ago · Aging` };
  }
  return { band: 'stale_gt_30d', ageDays, label: `${ageDays}d ago · Stale (>30d)` };
}

/**
 * Collapses duplicate cross-source jobs sharing canonical_fingerprint into a single feed card,
 * retaining alternate_sources[] for full provenance transparency.
 */
export function collapseDuplicateJobs<T extends JobRecord>(jobs: T[]): T[] {
  const byFingerprint = new Map<string, T>();
  for (const job of jobs) {
    const fp =
      job.canonical_fingerprint ||
      computeCanonicalJobFingerprint(job.company, job.title, job.city);
    const existing = byFingerprint.get(fp);
    const altEntry = {
      id: job.id,
      source_name: job.source_name,
      source_type: job.source_type,
      url: job.url,
    };
    if (!existing) {
      byFingerprint.set(fp, {
        ...job,
        canonical_fingerprint: fp,
        alternate_sources: job.alternate_sources ?? [altEntry],
      });
    } else {
      const alts = existing.alternate_sources ?? [
        {
          id: existing.id,
          source_name: existing.source_name,
          source_type: existing.source_type,
          url: existing.url,
        },
      ];
      if (!alts.some((a) => a.id === job.id)) {
        alts.push(altEntry);
      }
      // Prefer official ATS source over pasted, or fresher posted_at
      const existingIsPasted = existing.source_type === 'pasted';
      const incomingIsOfficial = job.source_type !== 'pasted';
      const shouldSwap =
        (existingIsPasted && incomingIsOfficial) ||
        (existing.source_type === job.source_type && (job.posted_at ?? '') > (existing.posted_at ?? ''));
      if (shouldSwap) {
        byFingerprint.set(fp, {
          ...job,
          canonical_fingerprint: fp,
          alternate_sources: alts,
        });
      } else {
        existing.alternate_sources = alts;
      }
    }
  }
  return Array.from(byFingerprint.values());
}

/**
 * Deterministic Block G & Ghost/Scam posting legitimacy audit.
 */
export function computePostingLegitimacySignals(
  job: Pick<
    JobRecord,
    'title' | 'description' | 'url' | 'source_type' | 'posted_at' | 'first_seen_at' | 'salary_text' | 'liveness_status'
  >,
  nowMs: number = Date.now()
): { signals: PostingLegitimacySignal[]; riskLevel: 'low' | 'caution' | 'high' } {
  const signals: PostingLegitimacySignal[] = [];
  const lower = `${job.title}\n${job.description}`.toLowerCase();

  if (job.source_type === 'greenhouse' || job.source_type === 'lever' || job.source_type === 'ashby') {
    signals.push({
      code: 'verified_ats_board',
      severity: 'info',
      label: 'Official ATS Board',
      detail: `Ingested directly from an allowlisted ${job.source_type.toUpperCase()} career board API.`,
    });
  } else if (job.source_type === 'pasted' && !job.url) {
    signals.push({
      code: 'no_source_url',
      severity: 'warning',
      label: 'No Apply URL',
      detail: 'Pasted listing has no external apply link verified yet.',
    });
  }

  if (/\b(registration fee|security deposit|pay to apply|processing fee|training fee)\b/i.test(lower)) {
    signals.push({
      code: 'fee_warning',
      severity: 'risk',
      label: 'Fee / Deposit Flag',
      detail: 'Posting text mentions a fee or deposit. Legitimate employers in India do not charge candidates to apply.',
    });
  }

  if (/\b(whatsapp only|telegram id|dm hr on whatsapp)\b/i.test(lower)) {
    signals.push({
      code: 'informal_channel_warning',
      severity: 'warning',
      label: 'Informal Contact Channel',
      detail: 'Relies on informal messaging apps instead of an official ATS career portal.',
    });
  }

  if (/\b(bond|service agreement)\b/i.test(lower)) {
    signals.push({
      code: 'service_bond_notice',
      severity: 'warning',
      label: 'Service Bond Mentioned',
      detail: 'Description mentions a bond or lock-in service agreement. Verify terms carefully before accepting.',
    });
  }

  if (/\b(unpaid|no stipend|without stipend)\b/i.test(lower)) {
    signals.push({
      code: 'unpaid_role_notice',
      severity: 'warning',
      label: 'Unpaid / No Stipend',
      detail: 'Posting states unpaid or no-stipend terms.',
    });
  }

  if (job.liveness_status === 'closed') {
    signals.push({
      code: 'liveness_closed',
      severity: 'risk',
      label: 'Closed Externally',
      detail: 'Live HTTP check indicates this application page is closed or no longer accepting submissions.',
    });
  } else if (job.liveness_status === 'unreachable') {
    signals.push({
      code: 'liveness_unreachable',
      severity: 'warning',
      label: 'Link Unreachable',
      detail: 'External apply link timed out or returned a connection failure during liveness check.',
    });
  }

  const freshness = computeJobFreshness(job.posted_at, job.first_seen_at, nowMs);
  if (freshness.band === 'stale_gt_30d') {
    signals.push({
      code: 'stale_repost_warning',
      severity: 'warning',
      label: 'Older Than 30 Days',
      detail: `Listing is ${freshness.ageDays} days old. Verify active headcount with live link check before investing kit effort.`,
    });
  }

  if (job.description.trim().length < 180) {
    signals.push({
      code: 'thin_description',
      severity: 'warning',
      label: 'Thin Job Description',
      detail: 'Minimal role detail weakens deterministic skill & eligibility confidence.',
    });
  }

  const hasRisk = signals.some((s) => s.severity === 'risk');
  const warnCount = signals.filter((s) => s.severity === 'warning').length;
  const riskLevel = hasRisk ? 'high' : warnCount >= 2 ? 'caution' : 'low';
  return { signals, riskLevel };
}

function escapeRegExp(val: string): string {
  return val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractCanonicalSkillsInSentence(text: string): string[] {
  const lower = text.toLowerCase();
  const out = new Set<string>();
  for (const [alias, canonical] of Object.entries(SKILL_ALIASES)) {
    if (alias.length <= 2 && alias !== 'c#' && alias !== 'go') continue;
    if (alias === 'go') {
      if (/\bGo\b|\bGolang\b/.test(text)) out.add(canonical);
      continue;
    }
    const re = new RegExp(`(^|[^a-z0-9+#.])${escapeRegExp(alias)}($|[^a-z0-9+#.]|\\.(?=\\s|$))`, 'i');
    if (re.test(lower)) out.add(canonical);
  }
  return Array.from(out);
}

/**
 * Extracts atomic requirement statements from JD lines & listed skills (Feature B2).
 */
export function extractStructuredRequirements(
  description: string,
  skills: JobSkill[] = []
): JobRequirementItem[] {
  const lines = description
    .split(/\r?\n|(?<=[.!?])\s+/)
    .map((l) => l.replace(/^[-•*0-9.)\s]+/, '').trim())
    .filter((l) => l.length >= 18 && l.length <= 260);

  const reqs: JobRequirementItem[] = [];
  let inPreferredSection = false;

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (/^(nice to have|preferred|good to have|bonus|plus)\b/i.test(lower)) {
      inPreferredSection = true;
    }
    const lineSkills = extractCanonicalSkillsInSentence(line);
    const looksLikeRequirement =
      lineSkills.length > 0 ||
      /\b(experience|proficient|knowledge|b\.?tech|degree|strong|familiarity|hands-on|build|design)\b/i.test(
        lower
      );
    if (!looksLikeRequirement) continue;

    const isNice =
      inPreferredSection ||
      /\b(preferred|nice to have|good to have|bonus|plus|advantage)\b/i.test(lower);
    reqs.push({
      id: `req-${reqs.length + 1}`,
      text: line,
      kind: isNice ? 'nice_to_have' : 'must_have',
      skills: lineSkills,
    });
    if (reqs.length >= 12) break;
  }

  // Ensure key listed skills appear as atomic requirements if JD prose was sparse
  const coveredSkills = new Set(reqs.flatMap((r) => r.skills));
  for (const sk of skills) {
    const c = canonicalizeSkill(sk.canonical_name || sk.name);
    if (!coveredSkills.has(c)) {
      coveredSkills.add(c);
      reqs.push({
        id: `req-${reqs.length + 1}`,
        text: `${sk.required ? 'Required' : 'Preferred'}: Proficiency in ${sk.name}`,
        kind: sk.required ? 'must_have' : 'nice_to_have',
        skills: [c],
      });
    }
    if (reqs.length >= 16) break;
  }

  return reqs;
}

export interface RequirementProofMapping {
  requirement: JobRequirementItem;
  status: 'met' | 'partial' | 'gap';
  matched_facts: { id: string; text: string }[];
  missing_skills: string[];
}

export function mapRequirementsToCandidateFacts(
  requirements: JobRequirementItem[],
  facts: CandidateFact[],
  confirmedSkillCanonicals: string[]
): RequirementProofMapping[] {
  const skillSet = new Set(confirmedSkillCanonicals.map(canonicalizeSkill));
  return requirements.map((req) => {
    const matchedFacts: { id: string; text: string }[] = [];
    const missingSkills: string[] = [];

    for (const reqSkill of req.skills) {
      if (!skillSet.has(canonicalizeSkill(reqSkill))) {
        missingSkills.push(reqSkill);
      }
    }

    for (const fact of facts) {
      const factSkills = extractCanonicalSkillsInSentence(fact.text);
      const overlapsSkill = req.skills.some((s) => factSkills.includes(canonicalizeSkill(s)));
      if (overlapsSkill && !matchedFacts.some((m) => m.id === fact.id)) {
        matchedFacts.push({ id: fact.id, text: fact.text });
      }
    }

    const status: RequirementProofMapping['status'] =
      req.skills.length > 0
        ? missingSkills.length === 0
          ? matchedFacts.length > 0
            ? 'met'
            : 'partial'
          : matchedFacts.length > 0
            ? 'partial'
            : 'gap'
        : matchedFacts.length > 0
          ? 'partial'
          : 'gap';

    return {
      requirement: req,
      status,
      matched_facts: matchedFacts.slice(0, 3),
      missing_skills: missingSkills,
    };
  });
}

export interface ConstraintAdvisory {
  code: string;
  severity: 'info' | 'warning';
  message: string;
}

/**
 * Deterministic advisory constraints beyond core match-1.0 eligibility (Feature B4):
 * - Overqualification check (candidate experience_years > job.max_exp + 1)
 * - Experience band fit advice
 * - Thin JD / missing metadata confidence advisory
 */
export function evaluateJobConstraints(
  profile: Pick<UserProfile, 'experience_years' | 'degree' | 'branch' | 'grad_year'>,
  job: Pick<JobRecord, 'min_exp' | 'max_exp' | 'description' | 'skills' | 'salary_text'>
): { advisories: ConstraintAdvisory[]; evaluationConfidence: 'high' | 'medium' | 'low' } {
  const advisories: ConstraintAdvisory[] = [];

  if (job.max_exp != null && profile.experience_years > job.max_exp + 1) {
    advisories.push({
      code: 'overqualified_experience',
      severity: 'warning',
      message: `Overqualification signal: listing caps target experience at ${job.max_exp} yrs; your profile shows ${profile.experience_years} yrs.`,
    });
  }

  if (/\b(relocation|onsite 5 days|work from office)\b/i.test(job.description)) {
    advisories.push({
      code: 'onsite_expectation',
      severity: 'info',
      message: 'Description indicates regular in-office attendance or relocation expectations.',
    });
  }

  if (!job.salary_text) {
    advisories.push({
      code: 'compensation_not_disclosed',
      severity: 'info',
      message: 'Compensation band is not explicitly disclosed in the job posting.',
    });
  }

  let confidenceScore = 0;
  if (job.description.trim().length >= 300) confidenceScore += 2;
  else if (job.description.trim().length >= 150) confidenceScore += 1;
  if (job.skills.length >= 3) confidenceScore += 2;
  else if (job.skills.length >= 1) confidenceScore += 1;
  if (profile.degree && profile.grad_year != null) confidenceScore += 1;

  const evaluationConfidence = confidenceScore >= 4 ? 'high' : confidenceScore >= 2 ? 'medium' : 'low';
  return { advisories, evaluationConfidence };
}
