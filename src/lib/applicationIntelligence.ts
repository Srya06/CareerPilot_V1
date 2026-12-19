import type {
  ApplicationEvent,
  ApplicationRecord,
  JobRecord,
  MatchRecord,
  TailoredResumeVersion,
} from '../types.ts';

export interface BucketConversionRow {
  label: string;
  total: number;
  applied: number;
  interviews: number;
  offers: number;
  interview_rate_pct: number;
  uncertain: boolean;
}

export interface ApplicationIntelligenceReport {
  generated_at: string;
  total_applications: number;
  by_source: BucketConversionRow[];
  by_match_bucket: BucketConversionRow[];
  by_resume_variant: BucketConversionRow[];
  median_days_to_apply: number | null;
  median_days_to_interview: number | null;
  top_converting_skills: Array<{ skill: string; interview_count: number; total_applied: number }>;
  methodology_note: string;
}

const APPLIED_STATUSES = new Set([
  'applied',
  'interview',
  'offer',
  'rejected',
  'withdrawn',
]);
const INTERVIEW_STATUSES = new Set(['interview', 'offer']);

function makeRow(label: string, apps: ApplicationRecord[]): BucketConversionRow {
  const applied = apps.filter((a) => APPLIED_STATUSES.has(a.status)).length;
  const interviews = apps.filter((a) => INTERVIEW_STATUSES.has(a.status)).length;
  const offers = apps.filter((a) => a.status === 'offer').length;
  return {
    label,
    total: apps.length,
    applied,
    interviews,
    offers,
    interview_rate_pct: applied > 0 ? Math.round((interviews / applied) * 100) : 0,
    uncertain: applied < 5,
  };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 10) / 10;
}

export function computeApplicationIntelligence(params: {
  applications: ApplicationRecord[];
  jobsById: Record<string, JobRecord>;
  matchesByJobId: Record<string, MatchRecord>;
  events?: ApplicationEvent[];
  tailoredResumes?: TailoredResumeVersion[];
  now?: Date;
}): ApplicationIntelligenceReport {
  const now = params.now ?? new Date();
  const { applications, jobsById, matchesByJobId } = params;

  const bySourceMap = new Map<string, ApplicationRecord[]>();
  const byBucketMap = new Map<string, ApplicationRecord[]>([
    ['80–100 Strong Match', []],
    ['60–79 Solid Match', []],
    ['Below 60 Stretch', []],
    ['Unscored', []],
  ]);

  const tailoredAppIds = new Set((params.tailoredResumes ?? []).map((t) => t.application_id));
  const byVariantMap = new Map<string, ApplicationRecord[]>([
    ['Tailored ATS Resume', []],
    ['Base Resume / Standard', []],
  ]);

  const skillStats = new Map<string, { interview_count: number; total_applied: number }>();

  for (const app of applications) {
    const job = jobsById[app.job_id];
    const srcLabel = job?.source_type ?? 'unknown';
    bySourceMap.set(srcLabel, [...(bySourceMap.get(srcLabel) ?? []), app]);

    const match = matchesByJobId[app.job_id];
    const bucketKey =
      match?.score == null
        ? 'Unscored'
        : match.score >= 80
          ? '80–100 Strong Match'
          : match.score >= 60
            ? '60–79 Solid Match'
            : 'Below 60 Stretch';
    byBucketMap.get(bucketKey)!.push(app);

    const variantKey = tailoredAppIds.has(app.id) ? 'Tailored ATS Resume' : 'Base Resume / Standard';
    byVariantMap.get(variantKey)!.push(app);

    if (APPLIED_STATUSES.has(app.status) && match) {
      for (const sk of match.breakdown?.matched_skills ?? []) {
        const cur = skillStats.get(sk) ?? { interview_count: 0, total_applied: 0 };
        cur.total_applied += 1;
        if (INTERVIEW_STATUSES.has(app.status)) cur.interview_count += 1;
        skillStats.set(sk, cur);
      }
    }
  }

  // Stage transition durations from events
  const daysToApply: number[] = [];
  const daysToInterview: number[] = [];
  const eventsByApp = new Map<string, ApplicationEvent[]>();
  for (const ev of params.events ?? []) {
    eventsByApp.set(ev.application_id, [...(eventsByApp.get(ev.application_id) ?? []), ev]);
  }
  for (const app of applications) {
    const createdMs = Date.parse(app.created_at);
    if (!Number.isFinite(createdMs)) continue;
    const evs = eventsByApp.get(app.id) ?? [];
    const applyEv = evs.find((e) => e.to_status === 'applied');
    if (applyEv) {
      const diff = (Date.parse(applyEv.created_at) - createdMs) / 86_400_000;
      if (Number.isFinite(diff) && diff >= 0) daysToApply.push(Math.round(diff * 10) / 10);
    } else if (app.applied_at) {
      const diff = (Date.parse(app.applied_at) - createdMs) / 86_400_000;
      if (Number.isFinite(diff) && diff >= 0) daysToApply.push(Math.round(diff * 10) / 10);
    }
    const interviewEv = evs.find((e) => e.to_status === 'interview');
    if (interviewEv) {
      const startMs = app.applied_at ? Date.parse(app.applied_at) : createdMs;
      const diff = (Date.parse(interviewEv.created_at) - startMs) / 86_400_000;
      if (Number.isFinite(diff) && diff >= 0) daysToInterview.push(Math.round(diff * 10) / 10);
    }
  }

  const topConvertingSkills = Array.from(skillStats.entries())
    .filter(([, s]) => s.interview_count > 0)
    .map(([skill, s]) => ({ skill, ...s }))
    .sort((a, b) => b.interview_count - a.interview_count || b.total_applied - a.total_applied)
    .slice(0, 8);

  return {
    generated_at: now.toISOString(),
    total_applications: applications.length,
    by_source: Array.from(bySourceMap.entries())
      .map(([label, list]) => makeRow(label, list))
      .sort((a, b) => b.applied - a.applied),
    by_match_bucket: Array.from(byBucketMap.entries())
      .map(([label, list]) => makeRow(label, list))
      .filter((r) => r.total > 0),
    by_resume_variant: Array.from(byVariantMap.entries())
      .map(([label, list]) => makeRow(label, list))
      .filter((r) => r.total > 0),
    median_days_to_apply: median(daysToApply),
    median_days_to_interview: median(daysToInterview),
    top_converting_skills: topConvertingSkills,
    methodology_note:
      'Observed correlations only — not proof of causation. Rows marked uncertain have fewer than 5 submitted applications (n < 5).',
  };
}
