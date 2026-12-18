import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCareerGrowthAnalytics } from './careerAnalytics.ts';
import type { ApplicationEvent, ApplicationRecord, MatchRecord } from '../types.ts';

test('computeCareerGrowthAnalytics aggregates funnel conversion, rejection reasons, and recurring missing skills', () => {
  const apps: ApplicationRecord[] = [
    {
      id: 'app-1',
      user_id: 'u1',
      job_id: 'job-1',
      status: 'rejected',
      notes: '',
      approved_at: '2026-12-01T00:00:00Z',
      applied_at: '2026-12-02T00:00:00Z',
      outcome_reason: 'technical_round',
      outcome_stage: 'technical_interview',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-10T00:00:00Z',
    },
    {
      id: 'app-2',
      user_id: 'u1',
      job_id: 'job-2',
      status: 'offer',
      notes: '',
      approved_at: '2026-12-01T00:00:00Z',
      applied_at: '2026-12-02T00:00:00Z',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-15T00:00:00Z',
    },
    {
      id: 'app-3',
      user_id: 'u1',
      job_id: 'job-3',
      status: 'saved',
      notes: '',
      approved_at: null,
      applied_at: null,
      created_at: '2026-12-05T00:00:00Z',
      updated_at: '2026-12-05T00:00:00Z',
    },
  ];

  const events: ApplicationEvent[] = [
    { id: 'e1', application_id: 'app-1', from_status: 'applied', to_status: 'interview', note: null, created_at: '2026-12-05T00:00:00Z' },
    { id: 'e2', application_id: 'app-1', from_status: 'interview', to_status: 'rejected', note: null, created_at: '2026-12-10T00:00:00Z' },
    { id: 'e3', application_id: 'app-2', from_status: 'applied', to_status: 'interview', note: null, created_at: '2026-12-06T00:00:00Z' },
    { id: 'e4', application_id: 'app-2', from_status: 'interview', to_status: 'offer', note: null, created_at: '2026-12-15T00:00:00Z' },
  ];

  const matches: MatchRecord[] = [
    {
      id: 'm1',
      user_id: 'u1',
      job_id: 'job-1',
      score: 65,
      eligibility: 'eligible',
      breakdown: {
        score: 65,
        eligibility: 'eligible',
        reasons: [],
        breakdown: [],
        matched_skills: ['python'],
        missing_skills: ['kubernetes', 'redis'],
        evidence: [],
        algorithm_version: 'match-1.0',
      },
      useful_vote: null,
      stale: false,
      computed_at: '2026-12-01T00:00:00Z',
    },
    {
      id: 'm2',
      user_id: 'u1',
      job_id: 'job-3',
      score: 70,
      eligibility: 'eligible',
      breakdown: {
        score: 70,
        eligibility: 'eligible',
        reasons: [],
        breakdown: [],
        matched_skills: ['python'],
        missing_skills: ['kubernetes', 'docker'],
        evidence: [],
        algorithm_version: 'match-1.0',
      },
      useful_vote: null,
      stale: false,
      computed_at: '2026-12-05T00:00:00Z',
    },
  ];

  const analytics = computeCareerGrowthAnalytics({
    applications: apps,
    events,
    matches,
    confirmedSkills: ['python'],
  });

  assert.equal(analytics.total_tracked, 3);
  assert.equal(analytics.total_applied, 2);
  assert.equal(analytics.total_interviews, 2);
  assert.equal(analytics.total_offers, 1);
  assert.equal(analytics.total_rejected, 1);
  assert.equal(analytics.interview_rate_pct, 100);
  assert.equal(analytics.offer_rate_pct, 50);
  assert.equal(analytics.rejection_by_reason[0].reason, 'technical_round');
  assert.equal(analytics.top_missing_skills[0].canonical_name, 'kubernetes');
  assert.equal(analytics.top_missing_skills[0].jobs_count, 2);
  assert.equal(analytics.top_missing_skills[0].rejected_jobs_count, 1);
});
