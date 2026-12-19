import type { JobRecord, QualityReport } from '../types.ts';
import { computeJobFreshness, computePostingLegitimacySignals } from './jobIntelligence.ts';
import { safeExternalHref } from './urlSafety.ts';

export type JobTrustBand = 'high_trust' | 'verified_with_cautions' | 'low_trust';

export interface TrustFactor {
  key: string;
  label: string;
  category: 'verified_fact' | 'inferred_signal';
  impact: number;
  detail: string;
}

export interface JobTrustScore {
  job_id: string;
  score: number;
  band: JobTrustBand;
  verified_facts: TrustFactor[];
  inferred_signals: TrustFactor[];
  report_count: number;
  source_reliability_score: number;
  duplicate_sources_count: number;
  confidence: 'high' | 'medium' | 'low';
}

export interface SharedIntelligenceNetworkSummary {
  generated_at: string;
  total_active_jobs: number;
  fresh_jobs_7d: number;
  stale_jobs_30d: number;
  live_verified_count: number;
  flagged_scam_or_bond_count: number;
  canonical_repost_clusters: Array<{
    fingerprint: string;
    company: string;
    title: string;
    sources: string[];
    count: number;
  }>;
  source_reliability: Array<{
    source_type: string;
    active_jobs: number;
    avg_trust_score: number;
    verified_live_pct: number;
  }>;
  anonymized_report_counts: Array<{
    category: string;
    count: number;
  }>;
  privacy_guarantee: string;
}

const TRUSTED_ATS_SOURCES = new Set(['greenhouse', 'lever', 'ashby']);
const TRUSTED_PUBLIC_FEEDS = new Set(['remotive', 'arbeitnow', 'adzuna']);

export function computeJobTrustIndex(params: {
  job: JobRecord;
  sourceReliabilityScore?: number;
  duplicateSourcesCount?: number;
  communityReportCount?: number;
  now?: Date;
}): JobTrustScore {
  const { job } = params;
  const now = params.now ?? new Date();
  const sourceRel = Math.max(0, Math.min(100, params.sourceReliabilityScore ?? 85));
  const dupSources = Math.max(1, params.duplicateSourcesCount ?? 1);
  // Anti-brigading cap: max penalty from unmoderated community reports is capped at -25 until moderator review
  const reportCount = Math.max(0, params.communityReportCount ?? 0);

  let score = 50;
  const verifiedFacts: TrustFactor[] = [];
  const inferredSignals: TrustFactor[] = [];

  // Verified facts
  if (TRUSTED_ATS_SOURCES.has(job.source_type)) {
    score += 20;
    verifiedFacts.push({
      key: 'official_ats',
      label: 'Official ATS Board',
      category: 'verified_fact',
      impact: 20,
      detail: `Ingested directly from public ${job.source_type} ATS API.`,
    });
  } else if (TRUSTED_PUBLIC_FEEDS.has(job.source_type)) {
    score += 12;
    verifiedFacts.push({
      key: 'public_feed',
      label: 'Approved Public Feed',
      category: 'verified_fact',
      impact: 12,
      detail: `Ingested from approved public feed (${job.source_type}).`,
    });
  } else {
    verifiedFacts.push({
      key: 'external_url',
      label: 'User-Submitted External Listing',
      category: 'verified_fact',
      impact: 0,
      detail: 'Submitted manually rather than synced from a monitored board.',
    });
  }

  const safeHref = safeExternalHref(job.url);
  if (safeHref) {
    score += 8;
    verifiedFacts.push({
      key: 'valid_https_url',
      label: 'Safe Apply URL',
      category: 'verified_fact',
      impact: 8,
      detail: 'Apply link passes URL safety validation.',
    });
  } else {
    score -= 12;
    verifiedFacts.push({
      key: 'missing_url',
      label: 'Missing / Invalid Apply URL',
      category: 'verified_fact',
      impact: -12,
      detail: 'No verified external application URL recorded.',
    });
  }

  if (job.liveness_status === 'live') {
    score += 15;
    verifiedFacts.push({
      key: 'liveness_active',
      label: 'Active HTTP Liveness',
      category: 'verified_fact',
      impact: 15,
      detail: 'Destination URL responded active during liveness verification.',
    });
  } else if (job.liveness_status === 'closed') {
    score -= 40;
    verifiedFacts.push({
      key: 'liveness_closed',
      label: 'Closed / Expired URL',
      category: 'verified_fact',
      impact: -40,
      detail: 'Posting appears closed or returned HTTP 404/410.',
    });
  } else {
    verifiedFacts.push({
      key: 'liveness_unverified',
      label: 'Liveness Not Yet Probed',
      category: 'verified_fact',
      impact: 0,
      detail: 'Run a liveness check on the job card to confirm availability.',
    });
  }

  const freshness = computeJobFreshness(job.posted_at, job.first_seen_at, now.getTime());
  if (freshness.band === 'fresh_7d') {
    score += 10;
    verifiedFacts.push({
      key: 'fresh_7d',
      label: `Fresh (${freshness.label})`,
      category: 'verified_fact',
      impact: 10,
      detail: 'Posted or first discovered within the last 7 days.',
    });
  } else if (freshness.band === 'recent_14d') {
    score += 4;
    verifiedFacts.push({
      key: 'recent_14d',
      label: `Recent (${freshness.label})`,
      category: 'verified_fact',
      impact: 4,
      detail: 'Posted within the last 14 days.',
    });
  } else if (freshness.band === 'stale_gt_30d') {
    score -= 15;
    inferredSignals.push({
      key: 'stale_30d',
      label: `Stale (${freshness.label})`,
      category: 'inferred_signal',
      impact: -15,
      detail: 'Older than 30 days; verify role is still actively hiring.',
    });
  }

  // Provider reliability contribution
  const relDelta = Math.round(((sourceRel - 75) / 25) * 6);
  if (relDelta !== 0) {
    score += relDelta;
    verifiedFacts.push({
      key: 'source_reliability',
      label: `Source Reliability ${sourceRel}%`,
      category: 'verified_fact',
      impact: relDelta,
      detail: 'Historical ingestion success rate for this provider board.',
    });
  }

  // Inferred signals (legitimacy + repost + reports)
  const { signals: legitSignals } = computePostingLegitimacySignals(job, now.getTime());
  for (const sig of legitSignals) {
    if (sig.severity === 'risk') {
      score -= 22;
      inferredSignals.push({
        key: sig.code,
        label: sig.label,
        category: 'inferred_signal',
        impact: -22,
        detail: sig.detail,
      });
    } else if (sig.severity === 'warning') {
      score -= 8;
      inferredSignals.push({
        key: sig.code,
        label: sig.label,
        category: 'inferred_signal',
        impact: -8,
        detail: sig.detail,
      });
    }
  }

  if (dupSources >= 3) {
    score -= 6;
    inferredSignals.push({
      key: 'heavy_repost',
      label: `Seen Across ${dupSources} Listings`,
      category: 'inferred_signal',
      impact: -6,
      detail: 'Same canonical company/title appears multiple times across sources.',
    });
  } else if (dupSources === 2) {
    inferredSignals.push({
      key: 'cross_listed',
      label: 'Cross-Listed (2 Sources)',
      category: 'inferred_signal',
      impact: 0,
      detail: 'Duplicate listing collapsed to a single canonical record while preserving provenance.',
    });
  }

  if (reportCount > 0) {
    const penalty = -Math.min(25, reportCount * 7);
    score += penalty;
    inferredSignals.push({
      key: 'community_reports',
      label: `${reportCount} Community Report${reportCount === 1 ? '' : 's'}`,
      category: 'inferred_signal',
      impact: penalty,
      detail: 'Aggregated anonymized user reports (impact capped pending moderator review).',
    });
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  const band: JobTrustBand =
    finalScore >= 72 ? 'high_trust' : finalScore >= 45 ? 'verified_with_cautions' : 'low_trust';
  const confidence: JobTrustScore['confidence'] =
    job.liveness_status !== 'unverified' && (job.skills?.length ?? 0) >= 2
      ? 'high'
      : (job.skills?.length ?? 0) >= 1
        ? 'medium'
        : 'low';

  return {
    job_id: job.id,
    score: finalScore,
    band,
    verified_facts: verifiedFacts,
    inferred_signals: inferredSignals,
    report_count: reportCount,
    source_reliability_score: sourceRel,
    duplicate_sources_count: dupSources,
    confidence,
  };
}

export function buildSharedIntelligenceSummary(params: {
  jobs: JobRecord[];
  reports: QualityReport[];
  sourceReliabilityById?: Record<string, number>;
  now?: Date;
}): SharedIntelligenceNetworkSummary {
  const now = params.now ?? new Date();
  const activeJobs = params.jobs.filter((j) => j.status === 'active' && !j.owner_user_id);

  // Anonymized report counts strictly by job target & category (zero reporter_user_id or descriptions!)
  const reportsByJobId = new Map<string, number>();
  const reportCategoryCounts = new Map<string, number>();
  for (const r of params.reports) {
    if (r.target_type === 'job') {
      reportsByJobId.set(r.target_id, (reportsByJobId.get(r.target_id) ?? 0) + 1);
    }
    const cat = (r.category || 'other').toLowerCase().replace(/[^a-z0-9_]/g, '_');
    reportCategoryCounts.set(cat, (reportCategoryCounts.get(cat) ?? 0) + 1);
  }

  // Canonical repost clusters
  const fpMap = new Map<string, { company: string; title: string; sources: Set<string>; count: number }>();
  for (const j of activeJobs) {
    const fp = j.canonical_fingerprint || `${j.company.toLowerCase()}|${j.title.toLowerCase()}`;
    const entry = fpMap.get(fp) ?? { company: j.company, title: j.title, sources: new Set<string>(), count: 0 };
    entry.sources.add(j.source_type);
    entry.count += 1;
    fpMap.set(fp, entry);
  }

  const clusters = Array.from(fpMap.entries())
    .filter(([, v]) => v.count > 1)
    .map(([fingerprint, v]) => ({
      fingerprint,
      company: v.company,
      title: v.title,
      sources: Array.from(v.sources),
      count: v.count,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  let fresh7d = 0;
  let stale30d = 0;
  let liveVerified = 0;
  let flaggedCount = 0;

  const bySource = new Map<string, { scores: number[]; liveCount: number; total: number }>();

  for (const job of activeJobs) {
    const freshness = computeJobFreshness(job.posted_at, job.first_seen_at, now.getTime());
    if (freshness.band === 'fresh_7d') fresh7d += 1;
    if (freshness.band === 'stale_gt_30d') stale30d += 1;
    if (job.liveness_status === 'live') liveVerified += 1;

    const fp = job.canonical_fingerprint || `${job.company.toLowerCase()}|${job.title.toLowerCase()}`;
    const dupCount = fpMap.get(fp)?.count ?? 1;
    const trust = computeJobTrustIndex({
      job,
      sourceReliabilityScore: job.source_id ? params.sourceReliabilityById?.[job.source_id] : undefined,
      duplicateSourcesCount: dupCount,
      communityReportCount: reportsByJobId.get(job.id) ?? 0,
      now,
    });
    if (trust.inferred_signals.some((s) => s.impact <= -20)) {
      flaggedCount += 1;
    }

    const src = bySource.get(job.source_type) ?? { scores: [], liveCount: 0, total: 0 };
    src.scores.push(trust.score);
    if (job.liveness_status === 'live') src.liveCount += 1;
    src.total += 1;
    bySource.set(job.source_type, src);
  }

  return {
    generated_at: now.toISOString(),
    total_active_jobs: activeJobs.length,
    fresh_jobs_7d: fresh7d,
    stale_jobs_30d: stale30d,
    live_verified_count: liveVerified,
    flagged_scam_or_bond_count: flaggedCount,
    canonical_repost_clusters: clusters,
    source_reliability: Array.from(bySource.entries())
      .map(([source_type, stats]) => ({
        source_type,
        active_jobs: stats.total,
        avg_trust_score:
          stats.scores.length > 0
            ? Math.round(stats.scores.reduce((a, b) => a + b, 0) / stats.scores.length)
            : 0,
        verified_live_pct: stats.total > 0 ? Math.round((stats.liveCount / stats.total) * 100) : 0,
      }))
      .sort((a, b) => b.avg_trust_score - a.avg_trust_score),
    anonymized_report_counts: Array.from(reportCategoryCounts.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count),
    privacy_guarantee:
      'All network intelligence metrics are aggregated across public job listings and anonymized category counts only. No private resumes, emails, user profiles, or reporter identities are exposed.',
  };
}
