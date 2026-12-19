import type {
  ApplicationRecord,
  CandidateFact,
  JobRecord,
  MatchRecord,
  ResumeEntry,
  ResumeSkill,
  UserPreferences,
  UserProfile,
} from '../types.ts';
import { canonicalizeSkill, formatSkillName } from './matching.ts';

export type SkillEvidenceTier = 'verified_evidence' | 'user_claimed_only' | 'missing_evidence';

export interface SkillGraphNode {
  id: string;
  kind: 'candidate' | 'skill' | 'project' | 'experience' | 'education' | 'certification' | 'job_requirement';
  label: string;
  tier?: SkillEvidenceTier;
  confidence?: number;
  fact_id?: string;
}

export interface SkillGraphEdge {
  from: string;
  to: string;
  relation: 'has_skill' | 'evidenced_by' | 'claimed_in' | 'required_by';
  quote?: string;
}

export interface SkillEvidenceItem {
  canonical_name: string;
  display_name: string;
  tier: SkillEvidenceTier;
  supporting_entry_ids: string[];
  supporting_titles: string[];
  quotes: string[];
  demand_jobs_count: number;
  required_jobs_count: number;
  recommended_action: string;
}

export interface UnsupportedClaimItem {
  skill: string;
  canonical_name: string;
  reason: string;
  fact_id: string;
}

export interface SkillGraphSnapshot {
  generated_at: string;
  nodes: SkillGraphNode[];
  edges: SkillGraphEdge[];
  skills: SkillEvidenceItem[];
  unsupported_claims: UnsupportedClaimItem[];
  transferable_skills: string[];
  summary: {
    total_tracked_skills: number;
    verified_count: number;
    claimed_only_count: number;
    missing_evidence_count: number;
    evidence_coverage_pct: number;
  };
  methodology_note: string;
}

export interface CareerTwinReadinessDimension {
  key: 'skill_coverage' | 'evidence_coverage' | 'project_depth' | 'eligibility_alignment';
  label: string;
  score: number;
  max_score: number;
  explanation: string;
}

export interface CareerDigitalTwin {
  generated_at: string;
  owner_user_id: string;
  headline: string;
  segment: 'student_fresher' | 'early_career' | 'experienced' | 'career_switcher';
  target_roles: string[];
  target_cities: string[];
  readiness_score: number;
  readiness_band: 'strong' | 'developing' | 'early_stage' | 'insufficient_data';
  dimensions: CareerTwinReadinessDimension[];
  evidence_coverage_pct: number;
  skill_graph_summary: SkillGraphSnapshot['summary'];
  career_snapshot: {
    confirmed_skills_count: number;
    projects_count: number;
    experience_count: number;
    certifications_count: number;
    applications_count: number;
    interviews_count: number;
    offers_count: number;
  };
  top_strengths: Array<{ skill: string; evidence_title: string; quote: string }>;
  priority_actions: Array<{ priority: number; title: string; rationale: string; target_skill?: string }>;
  disclaimer: string;
}

function inferSegment(experienceYears: number, gradYear: number | null, currentYear = new Date().getUTCFullYear()): CareerDigitalTwin['segment'] {
  if (experienceYears >= 5) return 'experienced';
  if (experienceYears >= 2) return 'early_career';
  if (gradYear && gradYear >= currentYear - 1) return 'student_fresher';
  return 'student_fresher';
}

export function buildEvidenceSkillGraph(params: {
  candidateName?: string;
  skills: ResumeSkill[];
  entries: ResumeEntry[];
  jobs?: JobRecord[];
  now?: Date;
}): SkillGraphSnapshot {
  const now = params.now ?? new Date();
  const confirmedSkills = params.skills.filter((s) => s.confirmed);
  const confirmedEntries = params.entries.filter((e) => e.confirmed);

  const nodes: SkillGraphNode[] = [
    {
      id: 'candidate:self',
      kind: 'candidate',
      label: params.candidateName?.trim() || 'Candidate Profile',
    },
  ];
  const edges: SkillGraphEdge[] = [];
  const addedNodes = new Set<string>(['candidate:self']);

  const ensureNode = (node: SkillGraphNode) => {
    if (!addedNodes.has(node.id)) {
      addedNodes.add(node.id);
      nodes.push(node);
    }
  };

  for (const entry of confirmedEntries) {
    ensureNode({
      id: `entry:${entry.id}`,
      kind: entry.kind,
      label: entry.title,
      confidence: entry.confidence,
      fact_id: entry.id,
    });
  }

  // Index JD demand strictly from provided active/matched jobs
  const demandMap = new Map<string, { total: number; required: number; sampleJobTitles: string[] }>();
  for (const job of params.jobs ?? []) {
    const seen = new Set<string>();
    for (const sk of job.skills ?? []) {
      const canonical = canonicalizeSkill(sk.canonical_name || sk.name);
      if (!canonical || seen.has(canonical)) continue;
      seen.add(canonical);
      const cur = demandMap.get(canonical) ?? { total: 0, required: 0, sampleJobTitles: [] };
      cur.total += 1;
      if (sk.required) cur.required += 1;
      if (cur.sampleJobTitles.length < 3) cur.sampleJobTitles.push(job.title);
      demandMap.set(canonical, cur);
    }
  }

  const skillItemsMap = new Map<string, SkillEvidenceItem>();
  const unsupportedClaims: UnsupportedClaimItem[] = [];
  const transferableSkills = new Set<string>();

  for (const sk of confirmedSkills) {
    const canonical = canonicalizeSkill(sk.canonical_name || sk.name);
    if (!canonical) continue;
    const displayName = formatSkillName(canonical);
    const skillNodeId = `skill:${canonical}`;
    ensureNode({
      id: skillNodeId,
      kind: 'skill',
      label: displayName,
      confidence: sk.confidence,
      fact_id: sk.id,
    });
    edges.push({
      from: 'candidate:self',
      to: skillNodeId,
      relation: 'has_skill',
      quote: sk.evidence?.trim() ? sk.evidence.slice(0, 180) : undefined,
    });

    const supportingEntries = confirmedEntries.filter((entry) => {
      const inTech = (entry.technologies ?? []).some((t) => canonicalizeSkill(t) === canonical);
      const haystack = `${entry.title} ${entry.description} ${entry.evidence}`.toLowerCase();
      const escaped = displayName.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const tokenMatch = new RegExp(`(^|[^a-z0-9+#.])${escaped}($|[^a-z0-9+#.])`, 'i').test(haystack);
      return inTech || tokenMatch;
    });

    const quotes: string[] = [];
    for (const entry of supportingEntries) {
      edges.push({
        from: skillNodeId,
        to: `entry:${entry.id}`,
        relation: 'evidenced_by',
        quote: entry.evidence?.trim() ? entry.evidence.slice(0, 180) : entry.description.slice(0, 180),
      });
      if (entry.evidence?.trim()) {
        quotes.push(entry.evidence.trim().slice(0, 180));
      }
    }

    const hasEntryEvidence = supportingEntries.length > 0;
    const hasSkillQuote = Boolean(sk.evidence && sk.evidence.trim().length >= 8);
    const tier: SkillEvidenceTier = hasEntryEvidence ? 'verified_evidence' : 'user_claimed_only';

    if (!hasEntryEvidence) {
      unsupportedClaims.push({
        skill: displayName,
        canonical_name: canonical,
        fact_id: sk.id,
        reason: hasSkillQuote
          ? 'Listed in skills section, but not yet backed by a confirmed project, experience, or certification.'
          : 'No project, experience, or verbatim evidence quote linked yet.',
      });
    } else if (supportingEntries.length >= 2) {
      transferableSkills.add(displayName);
    }

    const demand = demandMap.get(canonical);
    skillItemsMap.set(canonical, {
      canonical_name: canonical,
      display_name: displayName,
      tier,
      supporting_entry_ids: supportingEntries.map((e) => e.id),
      supporting_titles: supportingEntries.map((e) => e.title),
      quotes: quotes.slice(0, 3),
      demand_jobs_count: demand?.total ?? 0,
      required_jobs_count: demand?.required ?? 0,
      recommended_action: hasEntryEvidence
        ? `Keep highlighting "${supportingEntries[0].title}" as proof for ${displayName}.`
        : `Add a shipped project, repo link, or internship bullet demonstrating ${displayName}.`,
    });

    // Update node tier
    const nodeRef = nodes.find((n) => n.id === skillNodeId);
    if (nodeRef) nodeRef.tier = tier;
  }

  // Add top missing_evidence requirements from tracked/matched jobs
  const missingEntries = Array.from(demandMap.entries())
    .filter(([canonical]) => !skillItemsMap.has(canonical))
    .sort((a, b) => b[1].required * 2 + b[1].total - (a[1].required * 2 + a[1].total))
    .slice(0, 12);

  for (const [canonical, demand] of missingEntries) {
    const displayName = formatSkillName(canonical);
    const reqNodeId = `req:${canonical}`;
    ensureNode({
      id: reqNodeId,
      kind: 'job_requirement',
      label: displayName,
      tier: 'missing_evidence',
    });
    const item: SkillEvidenceItem = {
      canonical_name: canonical,
      display_name: displayName,
      tier: 'missing_evidence',
      supporting_entry_ids: [],
      supporting_titles: [],
      quotes: [],
      demand_jobs_count: demand.total,
      required_jobs_count: demand.required,
      recommended_action: `Build a small verifiable project or lab exercising ${displayName} (seen in ${demand.total} job${demand.total === 1 ? '' : 's'}).`,
    };
    skillItemsMap.set(canonical, item);
    edges.push({
      from: 'candidate:self',
      to: reqNodeId,
      relation: 'required_by',
    });
  }

  const allSkills = Array.from(skillItemsMap.values()).sort((a, b) => {
    const tierOrder: Record<SkillEvidenceTier, number> = {
      missing_evidence: 0,
      user_claimed_only: 1,
      verified_evidence: 2,
    };
    if (tierOrder[a.tier] !== tierOrder[b.tier]) {
      return tierOrder[a.tier] - tierOrder[b.tier];
    }
    return b.required_jobs_count * 2 + b.demand_jobs_count - (a.required_jobs_count * 2 + a.demand_jobs_count);
  });

  const verifiedCount = allSkills.filter((s) => s.tier === 'verified_evidence').length;
  const claimedOnlyCount = allSkills.filter((s) => s.tier === 'user_claimed_only').length;
  const missingEvidenceCount = allSkills.filter((s) => s.tier === 'missing_evidence').length;
  const candidateTotal = verifiedCount + claimedOnlyCount;
  const evidenceCoveragePct = candidateTotal > 0 ? Math.round((verifiedCount / candidateTotal) * 100) : 0;

  return {
    generated_at: now.toISOString(),
    nodes,
    edges,
    skills: allSkills,
    unsupported_claims: unsupportedClaims,
    transferable_skills: Array.from(transferableSkills).slice(0, 8),
    summary: {
      total_tracked_skills: allSkills.length,
      verified_count: verifiedCount,
      claimed_only_count: claimedOnlyCount,
      missing_evidence_count: missingEvidenceCount,
      evidence_coverage_pct: evidenceCoveragePct,
    },
    methodology_note:
      'Only confirmed resume skills and confirmed projects/experiences/certifications enter this graph. Skills listed without a linked entry remain marked user_claimed_only.',
  };
}

export function buildCareerDigitalTwin(params: {
  profile: UserProfile;
  preferences: UserPreferences;
  skills: ResumeSkill[];
  entries: ResumeEntry[];
  jobs: JobRecord[];
  matches: MatchRecord[];
  applications: ApplicationRecord[];
  candidateFacts?: CandidateFact[];
  now?: Date;
}): CareerDigitalTwin {
  const now = params.now ?? new Date();
  const graph = buildEvidenceSkillGraph({
    candidateName: params.profile.full_name,
    skills: params.skills,
    entries: params.entries,
    jobs: params.jobs,
    now,
  });

  const confirmedEntries = params.entries.filter((e) => e.confirmed);
  const projectsCount = confirmedEntries.filter((e) => e.kind === 'project').length;
  const experienceCount = confirmedEntries.filter((e) => e.kind === 'experience').length;
  const certificationsCount = confirmedEntries.filter((e) => e.kind === 'certification').length;
  const confirmedSkillsCount = params.skills.filter((s) => s.confirmed).length;

  const interviewsCount = params.applications.filter(
    (a) => a.status === 'interview' || a.status === 'offer'
  ).length;
  const offersCount = params.applications.filter((a) => a.status === 'offer').length;

  // Transparent deterministic dimensions (max 100 pts)
  const trackedDemand = graph.skills.filter((s) => s.demand_jobs_count > 0);
  const coveredDemand = trackedDemand.filter((s) => s.tier !== 'missing_evidence').length;
  const skillCoverageScore =
    trackedDemand.length > 0
      ? Math.round((coveredDemand / trackedDemand.length) * 40)
      : Math.min(40, confirmedSkillsCount * 5);

  const evidenceCoverageScore = Math.round((graph.summary.evidence_coverage_pct / 100) * 30);

  const depthRaw = projectsCount * 6 + experienceCount * 8 + certificationsCount * 3;
  const projectDepthScore = Math.min(20, depthRaw);

  const scoredMatches = params.matches.filter((m) => m.eligibility !== 'unknown');
  const eligibleMatches = scoredMatches.filter((m) => m.eligibility === 'eligible').length;
  const eligibilityScore =
    scoredMatches.length > 0
      ? Math.round((eligibleMatches / scoredMatches.length) * 10)
      : params.profile.degree && params.profile.grad_year
        ? 7
        : 3;

  const dimensions: CareerTwinReadinessDimension[] = [
    {
      key: 'skill_coverage',
      label: 'Target Skill Coverage',
      score: skillCoverageScore,
      max_score: 40,
      explanation:
        trackedDemand.length > 0
          ? `${coveredDemand} of ${trackedDemand.length} skills demanded in active jobs appear in your confirmed skills.`
          : `${confirmedSkillsCount} confirmed skills listed (sync or view more jobs to benchmark demand).`,
    },
    {
      key: 'evidence_coverage',
      label: 'Verified Evidence Backing',
      score: evidenceCoverageScore,
      max_score: 30,
      explanation: `${graph.summary.verified_count} of ${confirmedSkillsCount} confirmed skills are backed by a confirmed project, experience, or certification.`,
    },
    {
      key: 'project_depth',
      label: 'Project & Experience Proof',
      score: projectDepthScore,
      max_score: 20,
      explanation: `${projectsCount} project(s), ${experienceCount} experience entry/entries, and ${certificationsCount} certification(s) confirmed.`,
    },
    {
      key: 'eligibility_alignment',
      label: 'Eligibility Alignment',
      score: eligibilityScore,
      max_score: 10,
      explanation:
        scoredMatches.length > 0
          ? `${eligibleMatches} of ${scoredMatches.length} evaluated roles pass hard degree/branch/experience eligibility.`
          : 'Complete degree, branch, and graduation year in Profile to sharpen eligibility alignment.',
    },
  ];

  const totalScore = dimensions.reduce((sum, d) => sum + d.score, 0);
  const readinessBand: CareerDigitalTwin['readiness_band'] =
    confirmedSkillsCount === 0 && confirmedEntries.length === 0
      ? 'insufficient_data'
      : totalScore >= 75
        ? 'strong'
        : totalScore >= 45
          ? 'developing'
          : 'early_stage';

  const topStrengths = graph.skills
    .filter((s) => s.tier === 'verified_evidence' && s.supporting_titles.length > 0)
    .slice(0, 5)
    .map((s) => ({
      skill: s.display_name,
      evidence_title: s.supporting_titles[0],
      quote: s.quotes[0] ?? `Linked to confirmed entry "${s.supporting_titles[0]}".`,
    }));

  const priorityActions: CareerDigitalTwin['priority_actions'] = [];
  const topMissing = graph.skills.filter((s) => s.tier === 'missing_evidence').slice(0, 2);
  for (const m of topMissing) {
    priorityActions.push({
      priority: priorityActions.length + 1,
      title: `Build verifiable proof for ${m.display_name}`,
      rationale: `Missing from your confirmed profile and requested in ${m.demand_jobs_count} job${m.demand_jobs_count === 1 ? '' : 's'}.`,
      target_skill: m.display_name,
    });
  }
  const topClaimedOnly = graph.skills.filter((s) => s.tier === 'user_claimed_only').slice(0, 2);
  for (const c of topClaimedOnly) {
    priorityActions.push({
      priority: priorityActions.length + 1,
      title: `Attach project evidence to ${c.display_name}`,
      rationale: 'Currently user_claimed_only; recruiters and claim checks trust project-backed skills far more.',
      target_skill: c.display_name,
    });
  }
  if (!params.profile.degree || !params.profile.grad_year) {
    priorityActions.push({
      priority: priorityActions.length + 1,
      title: 'Confirm education & graduation year',
      rationale: 'Unlocks accurate fresher eligibility checks instead of unknown status.',
    });
  }

  return {
    generated_at: now.toISOString(),
    owner_user_id: params.profile.user_id,
    headline: params.profile.headline || params.preferences.roles[0] || 'Early-Career Candidate',
    segment: inferSegment(params.profile.experience_years, params.profile.grad_year, now.getUTCFullYear()),
    target_roles: params.preferences.roles,
    target_cities: params.preferences.cities,
    readiness_score: totalScore,
    readiness_band: readinessBand,
    dimensions,
    evidence_coverage_pct: graph.summary.evidence_coverage_pct,
    skill_graph_summary: graph.summary,
    career_snapshot: {
      confirmed_skills_count: confirmedSkillsCount,
      projects_count: projectsCount,
      experience_count: experienceCount,
      certifications_count: certificationsCount,
      applications_count: params.applications.length,
      interviews_count: interviewsCount,
      offers_count: offersCount,
    },
    top_strengths: topStrengths,
    priority_actions: priorityActions.slice(0, 5),
    disclaimer:
      'Career readiness is a deterministic indicator of profile evidence coverage against currently indexed roles—not a hiring probability or guarantee.',
  };
}
