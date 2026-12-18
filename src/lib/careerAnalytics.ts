import type {
  ApplicationEvent,
  ApplicationRecord,
  CareerGrowthAnalytics,
  MatchRecord,
  OutcomeReason,
  OutcomeStage,
  SkillGapAggregate,
} from '../types.ts';
import { canonicalizeSkill, formatSkillName } from './matching.ts';

export function computeCareerGrowthAnalytics(params: {
  applications: ApplicationRecord[];
  events: ApplicationEvent[];
  matches: MatchRecord[];
  confirmedSkills: string[];
}): CareerGrowthAnalytics {
  const { applications, events, matches, confirmedSkills } = params;

  const stageCounts = {
    saved_or_draft: 0,
    ready_or_approved: 0,
    applied: 0,
    interview: 0,
    offer: 0,
    rejected: 0,
    withdrawn_or_closed: 0,
  };

  const rejectionReasonsMap = new Map<string, number>();
  const rejectionStagesMap = new Map<string, number>();

  for (const app of applications) {
    if (app.status === 'saved' || app.status === 'draft') stageCounts.saved_or_draft++;
    else if (app.status === 'ready_for_review' || app.status === 'approved') stageCounts.ready_or_approved++;
    else if (app.status === 'applied') stageCounts.applied++;
    else if (app.status === 'interview') stageCounts.interview++;
    else if (app.status === 'offer') stageCounts.offer++;
    else if (app.status === 'rejected') {
      stageCounts.rejected++;
      const reason: OutcomeReason | 'unspecified' = app.outcome_reason ?? 'unspecified';
      rejectionReasonsMap.set(reason, (rejectionReasonsMap.get(reason) ?? 0) + 1);
      const stage: OutcomeStage | 'unspecified' = app.outcome_stage ?? 'unspecified';
      rejectionStagesMap.set(stage, (rejectionStagesMap.get(stage) ?? 0) + 1);
    } else {
      stageCounts.withdrawn_or_closed++;
    }
  }

  // Funnel conversion metrics counting cumulative progression via events + current status
  const reachedApplied = new Set<string>();
  const reachedInterview = new Set<string>();
  const reachedOffer = new Set<string>();

  for (const app of applications) {
    if (['applied', 'interview', 'offer', 'rejected', 'withdrawn', 'closed'].includes(app.status)) {
      if (app.applied_at || app.status === 'applied' || app.status === 'interview' || app.status === 'offer') {
        reachedApplied.add(app.id);
      }
    }
    if (['interview', 'offer'].includes(app.status)) reachedInterview.add(app.id);
    if (app.status === 'offer') reachedOffer.add(app.id);
  }
  for (const ev of events) {
    if (ev.to_status === 'applied') reachedApplied.add(ev.application_id);
    if (ev.to_status === 'interview') reachedInterview.add(ev.application_id);
    if (ev.to_status === 'offer') reachedOffer.add(ev.application_id);
  }

  const totalApplied = reachedApplied.size;
  const totalInterviews = reachedInterview.size;
  const totalOffers = reachedOffer.size;

  const interviewRatePct = totalApplied > 0 ? Math.round((totalInterviews / totalApplied) * 100) : 0;
  const offerRatePct = totalInterviews > 0 ? Math.round((totalOffers / totalInterviews) * 100) : 0;

  // Aggregate recurring missing skills across matches & saved/rejected applications
  const confirmedSet = new Set(confirmedSkills.map(canonicalizeSkill));
  const missingCounts = new Map<string, { jobsCount: number; rejectedJobsCount: number }>();
  const rejectedJobIds = new Set(applications.filter((a) => a.status === 'rejected').map((a) => a.job_id));

  for (const m of matches) {
    const missing = m.breakdown?.missing_skills ?? [];
    for (const rawSkill of missing) {
      const canon = canonicalizeSkill(rawSkill);
      if (confirmedSet.has(canon)) continue;
      const cur = missingCounts.get(canon) ?? { jobsCount: 0, rejectedJobsCount: 0 };
      cur.jobsCount++;
      if (rejectedJobIds.has(m.job_id)) cur.rejectedJobsCount++;
      missingCounts.set(canon, cur);
    }
  }

  // Also inspect populated applications with match payloads if matches array is smaller
  const seenMatchJobs = new Set(matches.map((m) => m.job_id));
  for (const app of applications) {
    if (seenMatchJobs.has(app.job_id) || !app.match) continue;
    for (const rawSkill of app.match.missing_skills) {
      const canon = canonicalizeSkill(rawSkill);
      if (confirmedSet.has(canon)) continue;
      const cur = missingCounts.get(canon) ?? { jobsCount: 0, rejectedJobsCount: 0 };
      cur.jobsCount++;
      if (app.status === 'rejected') cur.rejectedJobsCount++;
      missingCounts.set(canon, cur);
    }
  }

  const topMissingSkills: SkillGapAggregate[] = Array.from(missingCounts.entries())
    .map(([canonical_name, counts]) => ({
      canonical_name,
      display_name: formatSkillName(canonical_name),
      jobs_count: counts.jobsCount,
      rejected_jobs_count: counts.rejectedJobsCount,
      priority_score: counts.jobsCount * 10 + counts.rejectedJobsCount * 15,
    }))
    .sort((a, b) => b.priority_score - a.priority_score)
    .slice(0, 12);

  return {
    total_tracked: applications.length,
    total_applied: totalApplied,
    total_interviews: totalInterviews,
    total_offers: totalOffers,
    total_rejected: stageCounts.rejected,
    interview_rate_pct: interviewRatePct,
    offer_rate_pct: offerRatePct,
    stage_counts: stageCounts,
    rejection_by_reason: Array.from(rejectionReasonsMap.entries()).map(([reason, count]) => ({
      reason,
      count,
    })),
    rejection_by_stage: Array.from(rejectionStagesMap.entries()).map(([stage, count]) => ({
      stage,
      count,
    })),
    top_missing_skills: topMissingSkills,
  };
}
