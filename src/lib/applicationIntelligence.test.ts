import test from 'node:test';
import assert from 'node:assert/strict';
import { computeApplicationIntelligence } from './applicationIntelligence.ts';
import type { ApplicationRecord, JobRecord, MatchRecord } from '../types.ts';

test('computeApplicationIntelligence computes conversion rates and marks n<5 rows uncertain', () => {
  const jobsById: Record<string, JobRecord> = {
    j1: { source_type: 'greenhouse', id: 'j1' } as JobRecord,
    j2: { source_type: 'greenhouse', id: 'j2' } as JobRecord,
  };
  const matchesByJobId: Record<string, MatchRecord> = {
    j1: {
      id: 'm1',
      user_id: 'u1',
      job_id: 'j1',
      score: 85,
      eligibility: 'eligible',
      useful_vote: null,
      stale: false,
      computed_at: '2026-12-09T00:00:00Z',
      breakdown: {
        score: 85,
        eligibility: 'eligible',
        reasons: [],
        breakdown: [],
        matched_skills: ['Python'],
        missing_skills: [],
        evidence: [],
        algorithm_version: 'match-1.0',
      },
    },
    j2: {
      id: 'm2',
      user_id: 'u1',
      job_id: 'j2',
      score: 65,
      eligibility: 'eligible',
      useful_vote: null,
      stale: false,
      computed_at: '2026-12-10T00:00:00Z',
      breakdown: {
        score: 65,
        eligibility: 'eligible',
        reasons: [],
        breakdown: [],
        matched_skills: ['SQL'],
        missing_skills: [],
        evidence: [],
        algorithm_version: 'match-1.0',
      },
    },
  };
  const apps: ApplicationRecord[] = [
    {
      id: 'a1',
      user_id: 'u1',
      job_id: 'j1',
      status: 'interview',
      notes: '',
      approved_at: null,
      applied_at: '2026-12-10T00:00:00Z',
      created_at: '2026-12-09T00:00:00Z',
      updated_at: '2026-12-15T00:00:00Z',
    },
    {
      id: 'a2',
      user_id: 'u1',
      job_id: 'j2',
      status: 'rejected',
      notes: '',
      approved_at: null,
      applied_at: '2026-12-11T00:00:00Z',
      created_at: '2026-12-10T00:00:00Z',
      updated_at: '2026-12-14T00:00:00Z',
    },
  ];
  const report = computeApplicationIntelligence({
    applications: apps,
    jobsById,
    matchesByJobId,
    events: [
      { id: 'e1', application_id: 'a1', from_status: 'applied', to_status: 'interview', note: null, created_at: '2026-12-14T00:00:00Z' },
    ],
  });
  assert.equal(report.by_source[0].label, 'greenhouse');
  assert.equal(report.by_source[0].interview_rate_pct, 50);
  assert.equal(report.by_source[0].uncertain, true);
  assert.equal(report.median_days_to_interview, 4);
  assert.equal(report.top_converting_skills[0].skill, 'Python');
});
