import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalizeSkill, computeMatch, normalizeCity } from './matching.ts';

test('canonicalizes aliases strictly without fuzzy cross-contamination', () => {
  assert.equal(canonicalizeSkill('JS'), 'javascript');
  assert.equal(canonicalizeSkill('Py'), 'python');
  assert.equal(canonicalizeSkill('Postgres'), 'postgresql');
  assert.equal(canonicalizeSkill('ReactJS'), 'react');
  assert.equal(canonicalizeSkill('k8s'), 'kubernetes');
  assert.equal(canonicalizeSkill('Java'), 'java');
  assert.notEqual(canonicalizeSkill('Java'), canonicalizeSkill('JavaScript'));
  assert.notEqual(canonicalizeSkill('C'), canonicalizeSkill('C++'));
  assert.notEqual(canonicalizeSkill('C'), canonicalizeSkill('C#'));
});

test('treats Bangalore and Bengaluru identically', () => {
  assert.equal(normalizeCity('Bangalore'), 'bengaluru');
  assert.equal(normalizeCity('Bengaluru'), 'bengaluru');
});

test('matches Blueprint section 12 worked example (score 73)', () => {
  const result = computeMatch({
    profile: {
      degree: 'B.Tech',
      branch: 'Computer Science',
      grad_year: 2026,
      experience_years: 0,
    },
    preferences: {
      cities: ['Bengaluru'],
      work_modes: ['hybrid', 'remote'],
      relocate: false,
    },
    confirmedSkills: [
      { canonical_name: 'python', confirmed: true },
      { canonical_name: 'sql', confirmed: true },
      { canonical_name: 'fastapi', confirmed: true },
      { canonical_name: 'react', confirmed: true },
    ],
    confirmedEntries: [
      {
        id: 'proj-1',
        kind: 'project',
        title: 'API Platform',
        description: 'Built REST APIs using Python and FastAPI with a React UI.',
        technologies: ['python', 'fastapi', 'react'],
        evidence: 'Built REST APIs using Python and FastAPI with a React UI.',
        confirmed: true,
      },
    ],
    job: {
      skills: [
        { name: 'Python', canonical_name: 'python', required: true },
        { name: 'SQL', canonical_name: 'sql', required: true },
        { name: 'FastAPI', canonical_name: 'fastapi', required: true },
        { name: 'Docker', canonical_name: 'docker', required: true },
        { name: 'React', canonical_name: 'react', required: false },
        { name: 'AWS', canonical_name: 'aws', required: false },
      ],
      grad_years: [2026],
      degrees: ['B.Tech'],
      branches: ['Computer Science'],
      min_exp: 0,
      max_exp: 1,
      city: 'Bangalore',
      work_mode: 'hybrid',
    },
  });

  assert.equal(result.score, 73);
  assert.equal(result.eligibility, 'eligible');
  assert.deepEqual(result.matched_skills.sort(), ['fastapi', 'python', 'react', 'sql']);
  assert.deepEqual(result.missing_skills.sort(), ['aws', 'docker']);
  assert.equal(result.algorithm_version, 'match-1.0');
});

test('returns null score when job lists no skills', () => {
  const result = computeMatch({
    profile: { degree: 'B.Tech', branch: 'CSE', grad_year: 2026, experience_years: 0 },
    preferences: { cities: ['Bengaluru'], work_modes: ['remote'], relocate: false },
    confirmedSkills: [{ canonical_name: 'python', confirmed: true }],
    confirmedEntries: [],
    job: {
      skills: [],
      grad_years: [2026],
      degrees: [],
      branches: [],
      min_exp: 0,
      max_exp: 1,
      city: 'Bengaluru',
      work_mode: 'onsite',
    },
  });
  assert.equal(result.score, null);
});

test('separates eligibility from score and ignores unconfirmed skills', () => {
  const result = computeMatch({
    profile: { degree: 'B.Tech', branch: 'CSE', grad_year: 2024, experience_years: 0 },
    preferences: { cities: ['Pune'], work_modes: ['onsite'], relocate: false },
    confirmedSkills: [
      { canonical_name: 'python', confirmed: true },
      { canonical_name: 'docker', confirmed: false }, // unconfirmed must be ignored
    ],
    confirmedEntries: [],
    job: {
      skills: [{ name: 'Python', canonical_name: 'python', required: true }],
      grad_years: [2026],
      degrees: ['B.Tech'],
      branches: ['CSE'],
      min_exp: 0,
      max_exp: 1,
      city: 'Pune',
      work_mode: 'onsite',
    },
  });

  assert.equal(result.eligibility, 'not_eligible');
  assert.ok(result.reasons[0].includes('2026'));
  assert.deepEqual(result.matched_skills, ['python']);
});
