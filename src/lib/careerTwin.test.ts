import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCareerDigitalTwin, buildEvidenceSkillGraph } from './careerTwin.ts';
import type { JobRecord, ResumeEntry, ResumeSkill, UserPreferences, UserProfile } from '../types.ts';

const baseProfile: UserProfile = {
  user_id: 'u1',
  email: 'dev@example.in',
  full_name: 'Aarav',
  headline: 'Backend Engineer',
  degree: 'B.Tech',
  branch: 'CS',
  institution: 'NIT',
  grad_year: 2026,
  experience_years: 0,
  onboarding_step: 'done',
  onboarded_at: '2026-12-01T00:00:00Z',
  role: 'user',
};

const basePrefs: UserPreferences = {
  user_id: 'u1',
  source_types: ['greenhouse', 'lever'],
  roles: ['Backend Engineer'],
  cities: ['Bengaluru'],
  work_modes: ['remote'],
  relocate: true,
  employment_types: ['full_time'],
  experience_band: 'fresher',
};

const skills: ResumeSkill[] = [
  { id: 's1', resume_id: 'r1', name: 'Python', canonical_name: 'python', category: 'Tech', evidence: 'Built APIs in Python', confidence: 0.95, confirmed: true },
  { id: 's2', resume_id: 'r1', name: 'Docker', canonical_name: 'docker', category: 'Tech', evidence: 'Docker', confidence: 0.8, confirmed: true },
];

const entries: ResumeEntry[] = [
  {
    id: 'e1',
    resume_id: 'r1',
    kind: 'project',
    title: 'FastAPI Telemetry',
    organisation: null,
    description: 'Built telemetry API using Python and FastAPI',
    technologies: ['Python', 'FastAPI'],
    start_date: null,
    end_date: null,
    evidence: 'Built telemetry API using Python and FastAPI',
    confidence: 0.95,
    confirmed: true,
  },
];

const jobs: JobRecord[] = [
  {
    id: 'j1',
    source_id: 'gh-1',
    source_name: 'gh',
    source_type: 'greenhouse',
    owner_user_id: null,
    external_id: '1',
    company: 'Acme',
    title: 'Backend Engineer',
    description: 'Python and Kubernetes required',
    city: 'Bengaluru',
    country: 'India',
    work_mode: 'hybrid',
    employment_type: 'full_time',
    min_exp: 0,
    max_exp: 1,
    grad_years: [2026],
    degrees: ['B.Tech'],
    branches: ['CS'],
    salary_text: null,
    url: 'https://boards.greenhouse.io/acme/jobs/1',
    posted_at: '2026-12-18T00:00:00Z',
    last_verified_at: '2026-12-18T00:00:00Z',
    missed_cycles: 0,
    status: 'active',
    skills: [
      { name: 'Python', canonical_name: 'python', required: true },
      { name: 'Kubernetes', canonical_name: 'kubernetes', required: true },
    ],
  },
];

test('buildEvidenceSkillGraph classifies verified_evidence, user_claimed_only, and missing_evidence accurately', () => {
  const graph = buildEvidenceSkillGraph({ candidateName: 'Aarav', skills, entries, jobs });
  const py = graph.skills.find((s) => s.canonical_name === 'python');
  const docker = graph.skills.find((s) => s.canonical_name === 'docker');
  const k8s = graph.skills.find((s) => s.canonical_name === 'kubernetes');

  assert.equal(py?.tier, 'verified_evidence');
  assert.equal(docker?.tier, 'user_claimed_only');
  assert.equal(k8s?.tier, 'missing_evidence');
  assert.equal(graph.unsupported_claims.length, 1);
  assert.equal(graph.unsupported_claims[0].canonical_name, 'docker');
  assert.equal(graph.summary.evidence_coverage_pct, 50);
});

test('buildCareerDigitalTwin computes transparent deterministic readiness dimensions and actions', () => {
  const twin = buildCareerDigitalTwin({
    profile: baseProfile,
    preferences: basePrefs,
    skills,
    entries,
    jobs,
    matches: [],
    applications: [],
  });
  assert.equal(twin.dimensions.length, 4);
  const sum = twin.dimensions.reduce((acc, d) => acc + d.score, 0);
  assert.equal(twin.readiness_score, sum);
  assert.ok(twin.priority_actions.some((a) => a.target_skill === 'Kubernetes'));
  assert.ok(twin.priority_actions.some((a) => a.target_skill === 'Docker'));
});
