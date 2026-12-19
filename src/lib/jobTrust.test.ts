import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSharedIntelligenceSummary, computeJobTrustIndex } from './jobTrust.ts';
import type { JobRecord, QualityReport } from '../types.ts';

function makeJob(overrides: Partial<JobRecord> = {}): JobRecord {
  return {
    id: 'j1',
    source_id: 'gh-1',
    source_name: 'Greenhouse',
    source_type: 'greenhouse',
    owner_user_id: null,
    external_id: '1',
    company: 'GoodCo',
    title: 'Software Engineer',
    description: 'Build reliable backend APIs in TypeScript and PostgreSQL.',
    city: 'Bengaluru',
    country: 'India',
    work_mode: 'hybrid',
    employment_type: 'full_time',
    min_exp: 0,
    max_exp: 2,
    grad_years: [2026],
    degrees: ['B.Tech'],
    branches: ['CS'],
    salary_text: '12 LPA',
    url: 'https://boards.greenhouse.io/goodco/jobs/1',
    posted_at: '2026-12-17T00:00:00Z',
    last_verified_at: '2026-12-18T00:00:00Z',
    liveness_status: 'live',
    missed_cycles: 0,
    status: 'active',
    skills: [
      { name: 'TypeScript', canonical_name: 'typescript', required: true },
      { name: 'PostgreSQL', canonical_name: 'postgresql', required: true },
    ],
    ...overrides,
  };
}

test('computeJobTrustIndex rewards official active fresh ATS listings and penalizes closed/suspicious ones', () => {
  const now = new Date('2026-12-19T00:00:00Z');
  const trusted = computeJobTrustIndex({ job: makeJob(), sourceReliabilityScore: 95, now });
  assert.equal(trusted.band, 'high_trust');
  assert.ok(trusted.score >= 80);
  assert.ok(trusted.verified_facts.some((f) => f.key === 'liveness_active'));

  const closedRisky = computeJobTrustIndex({
    job: makeJob({
      id: 'j2',
      source_type: 'pasted',
      liveness_status: 'closed',
      description: 'Pay Rs 500 registration fee before interview.',
      posted_at: '2026-10-01T00:00:00Z',
    }),
    communityReportCount: 10, // capped penalty anti-brigading
    now,
  });
  assert.equal(closedRisky.band, 'low_trust');
  assert.ok(closedRisky.score < 40);
  const reportFactor = closedRisky.inferred_signals.find((f) => f.key === 'community_reports');
  assert.equal(reportFactor?.impact, -25);
});

test('buildSharedIntelligenceSummary aggregates anonymized data without leaking reporter identities', () => {
  const now = new Date('2026-12-19T00:00:00Z');
  const reports: QualityReport[] = [
    {
      id: 'rep-1',
      reporter_user_id: 'secret-user-123',
      target_type: 'job',
      target_id: 'j1',
      category: 'expired',
      description: 'private user note',
      evidence_url: null,
      status: 'submitted',
      resolution_note: null,
      duplicate_group_key: 'k1',
      created_at: '2026-12-18T00:00:00Z',
    },
  ];
  const net = buildSharedIntelligenceSummary({
    jobs: [
      makeJob({ id: 'j1', canonical_fingerprint: 'fp1' }),
      makeJob({ id: 'j2', source_type: 'lever', canonical_fingerprint: 'fp1' }),
    ],
    reports,
    now,
  });
  assert.equal(net.canonical_repost_clusters.length, 1);
  assert.equal(net.anonymized_report_counts[0].category, 'expired');
  const serialized = JSON.stringify(net);
  assert.ok(!serialized.includes('secret-user-123'));
  assert.ok(!serialized.includes('private user note'));
});
