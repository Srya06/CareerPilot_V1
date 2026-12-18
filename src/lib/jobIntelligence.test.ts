import test from 'node:test';
import assert from 'node:assert/strict';
import type { JobRecord } from '../types.ts';
import {
  collapseDuplicateJobs,
  computeCanonicalJobFingerprint,
  computeJobFreshness,
  computePostingLegitimacySignals,
  evaluateJobConstraints,
  extractStructuredRequirements,
  mapRequirementsToCandidateFacts,
} from './jobIntelligence.ts';

function makeJob(overrides: Partial<JobRecord> = {}): JobRecord {
  return {
    id: 'job-1',
    source_id: 'src-gh-1',
    source_name: 'Razorpay Greenhouse',
    source_type: 'greenhouse',
    owner_user_id: null,
    external_id: '9001',
    company: 'Razorpay',
    title: 'Software Engineer',
    description:
      'Build scalable backend APIs in Python and FastAPI.\nExperience managing containerized deployments in Docker.\nPreferred: Redis and AWS experience.',
    city: 'Bangalore',
    country: 'India',
    work_mode: 'hybrid',
    employment_type: 'full_time',
    min_exp: 0,
    max_exp: 2,
    grad_years: [2026],
    degrees: ['B.Tech'],
    branches: ['CSE'],
    salary_text: null,
    url: 'https://boards.greenhouse.io/razorpay/jobs/9001',
    posted_at: new Date().toISOString(),
    last_verified_at: new Date().toISOString(),
    status: 'active',
    skills: [
      { name: 'Python', canonical_name: 'python', required: true },
      { name: 'Docker', canonical_name: 'docker', required: true },
    ],
    ...overrides,
  };
}

test('computeCanonicalJobFingerprint normalizes Bangalore/Bengaluru and collapses reposts cleanly', () => {
  const fp1 = computeCanonicalJobFingerprint('Razorpay', 'Software Engineer - India', 'Bangalore');
  const fp2 = computeCanonicalJobFingerprint('Razorpay Pvt', 'Software Engineer', 'Bengaluru');
  const fp3 = computeCanonicalJobFingerprint('Razorpay', 'Software Engineer', 'Bengaluru');
  assert.equal(fp1, fp3);
  assert.notEqual(fp1, fp2);

  const collapsed = collapseDuplicateJobs([
    makeJob({ id: 'pasted-1', source_type: 'pasted', source_name: 'Pasted', city: 'Bangalore' }),
    makeJob({ id: 'gh-1', source_type: 'greenhouse', source_name: 'Razorpay GH', city: 'Bengaluru' }),
  ]);
  assert.equal(collapsed.length, 1);
  assert.equal(collapsed[0].id, 'gh-1');
  assert.equal(collapsed[0].alternate_sources?.length, 2);
});

test('computeJobFreshness classifies fresh, recent, aging, and stale bands accurately', () => {
  const now = Date.parse('2026-12-18T12:00:00Z');
  assert.equal(computeJobFreshness('2026-12-16T12:00:00Z', null, now).band, 'fresh_7d');
  assert.equal(computeJobFreshness('2026-12-08T12:00:00Z', null, now).band, 'recent_14d');
  assert.equal(computeJobFreshness('2026-11-26T12:00:00Z', null, now).band, 'aging_30d');
  assert.equal(computeJobFreshness('2026-10-01T12:00:00Z', null, now).band, 'stale_gt_30d');
});

test('computePostingLegitimacySignals flags registration fees, service bonds, closed links, and older postings', () => {
  const now = Date.parse('2026-12-18T12:00:00Z');
  const risky = computePostingLegitimacySignals(
    makeJob({
      source_type: 'pasted',
      url: null,
      liveness_status: 'closed',
      posted_at: '2026-10-01T00:00:00Z',
      description: 'Candidates must pay a registration fee and sign a 2-year service agreement bond.',
    }),
    now
  );
  assert.equal(risky.riskLevel, 'high');
  assert.ok(risky.signals.some((s) => s.code === 'fee_warning'));
  assert.ok(risky.signals.some((s) => s.code === 'service_bond_notice'));
  assert.ok(risky.signals.some((s) => s.code === 'liveness_closed'));
  assert.ok(risky.signals.some((s) => s.code === 'stale_repost_warning'));
});

test('extractStructuredRequirements and mapRequirementsToCandidateFacts map evidence and gaps', () => {
  const job = makeJob();
  const reqs = extractStructuredRequirements(job.description, job.skills);
  assert.ok(reqs.length >= 2);
  const mapped = mapRequirementsToCandidateFacts(
    reqs,
    [
      { id: 'fact-skill-1', type: 'skill', text: 'Python (Language) — Resume quote: "Python"' },
      { id: 'fact-proj-1', type: 'project', text: 'API Service: Built FastAPI and Python microservice' },
    ],
    ['python', 'fastapi']
  );
  assert.ok(mapped.some((m) => m.requirement.skills.includes('python') && m.status === 'met'));
  assert.ok(mapped.some((m) => m.requirement.skills.includes('docker') && m.status === 'gap'));
});

test('evaluateJobConstraints emits overqualification advisory when experience exceeds max_exp + 1', () => {
  const { advisories, evaluationConfidence } = evaluateJobConstraints(
    { experience_years: 5, degree: 'B.Tech', branch: 'CSE', grad_year: 2021 },
    makeJob({ max_exp: 2, description: 'A'.repeat(350) })
  );
  assert.ok(advisories.some((a) => a.code === 'overqualified_experience'));
  assert.equal(evaluationConfidence, 'high');
});
