import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalizeSkill, computeMatch, normalizeCity } from './matching.ts';

test('1. canonicalizes aliases strictly without fuzzy cross-contamination', () => {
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

test('2. treats Bangalore and Bengaluru identically', () => {
  assert.equal(normalizeCity('Bangalore'), 'bengaluru');
  assert.equal(normalizeCity('Bengaluru'), 'bengaluru');
});

test('3. matches Blueprint section 12 worked example (score 73)', () => {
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

test('4. returns null score when job lists no skills', () => {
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

test('5. marks not_eligible on wrong grad year and ignores unconfirmed skills', () => {
  const result = computeMatch({
    profile: { degree: 'B.Tech', branch: 'CSE', grad_year: 2024, experience_years: 0 },
    preferences: { cities: ['Pune'], work_modes: ['onsite'], relocate: false },
    confirmedSkills: [
      { canonical_name: 'python', confirmed: true },
      { canonical_name: 'docker', confirmed: false },
    ],
    confirmedEntries: [],
    job: {
      skills: [
        { name: 'Python', canonical_name: 'python', required: true },
        { name: 'Docker', canonical_name: 'docker', required: true },
      ],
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
  assert.ok(result.reasons.some((r) => r.includes('2026')));
  assert.deepEqual(result.matched_skills, ['python']);
  assert.deepEqual(result.missing_skills, ['docker']);
});

test('6. marks not_eligible when experience_years is below job min_exp', () => {
  const result = computeMatch({
    profile: { degree: 'B.Tech', branch: 'Computer Science', grad_year: 2026, experience_years: 0 },
    preferences: { cities: ['Bengaluru'], work_modes: ['hybrid'], relocate: false },
    confirmedSkills: [{ canonical_name: 'python', confirmed: true }],
    confirmedEntries: [],
    job: {
      skills: [{ name: 'Python', canonical_name: 'python', required: true }],
      grad_years: [],
      degrees: [],
      branches: [],
      min_exp: 2,
      max_exp: 4,
      city: 'Bengaluru',
      work_mode: 'hybrid',
    },
  });

  assert.equal(result.eligibility, 'not_eligible');
  assert.ok(result.reasons.some((r) => r.includes('at least 2')));
});

test('7. marks eligibility unknown when job specifies degree/grad_year missing from profile', () => {
  const result = computeMatch({
    profile: { degree: null, branch: null, grad_year: null, experience_years: 0 },
    preferences: { cities: ['Bengaluru'], work_modes: ['hybrid'], relocate: false },
    confirmedSkills: [{ canonical_name: 'python', confirmed: true }],
    confirmedEntries: [],
    job: {
      skills: [{ name: 'Python', canonical_name: 'python', required: true }],
      grad_years: [2026],
      degrees: ['B.Tech'],
      branches: [],
      min_exp: 0,
      max_exp: 1,
      city: 'Bengaluru',
      work_mode: 'hybrid',
    },
  });

  assert.equal(result.eligibility, 'unknown');
});

test('8. remote job achieves full location points regardless of city preference', () => {
  const result = computeMatch({
    profile: { degree: 'B.Tech', branch: 'Computer Science', grad_year: 2026, experience_years: 0 },
    preferences: { cities: ['Chennai'], work_modes: ['remote'], relocate: false },
    confirmedSkills: [{ canonical_name: 'typescript', confirmed: true }],
    confirmedEntries: [],
    job: {
      skills: [{ name: 'TypeScript', canonical_name: 'typescript', required: true }],
      grad_years: [],
      degrees: [],
      branches: [],
      min_exp: 0,
      max_exp: 1,
      city: 'Gurugram',
      work_mode: 'remote',
    },
  });

  const loc = result.breakdown.find((b) => b.dimension === 'location');
  assert.ok(loc);
  assert.equal(loc.ratio, 1);
  assert.equal(loc.points, 5);
});

test('9. relocation willing gives partial points for non-preferred city onsite job', () => {
  const willing = computeMatch({
    profile: { degree: 'B.Tech', branch: 'CSE', grad_year: 2026, experience_years: 0 },
    preferences: { cities: ['Bengaluru'], work_modes: ['onsite'], relocate: true },
    confirmedSkills: [{ canonical_name: 'java', confirmed: true }],
    confirmedEntries: [],
    job: {
      skills: [{ name: 'Java', canonical_name: 'java', required: true }],
      grad_years: [],
      degrees: [],
      branches: [],
      min_exp: 0,
      max_exp: 1,
      city: 'Mumbai',
      work_mode: 'onsite',
    },
  });

  const unwilling = computeMatch({
    profile: { degree: 'B.Tech', branch: 'CSE', grad_year: 2026, experience_years: 0 },
    preferences: { cities: ['Bengaluru'], work_modes: ['onsite'], relocate: false },
    confirmedSkills: [{ canonical_name: 'java', confirmed: true }],
    confirmedEntries: [],
    job: {
      skills: [{ name: 'Java', canonical_name: 'java', required: true }],
      grad_years: [],
      degrees: [],
      branches: [],
      min_exp: 0,
      max_exp: 1,
      city: 'Mumbai',
      work_mode: 'onsite',
    },
  });

  const locWilling = willing.breakdown.find((b) => b.dimension === 'location')!;
  const locUnwilling = unwilling.breakdown.find((b) => b.dimension === 'location')!;
  assert.ok(locWilling.points > locUnwilling.points);
});

test('10. extracts quoted evidence from confirmed entries for matched skills only', () => {
  const result = computeMatch({
    profile: { degree: 'B.Tech', branch: 'Computer Science', grad_year: 2026, experience_years: 0 },
    preferences: { cities: ['Bengaluru'], work_modes: ['hybrid'], relocate: false },
    confirmedSkills: [
      { canonical_name: 'python', confirmed: true },
      { canonical_name: 'postgresql', confirmed: true },
    ],
    confirmedEntries: [
      {
        id: 'exp-1',
        kind: 'experience',
        title: 'Backend Intern',
        description: 'Indexed PostgreSQL queries and automated ETL in Python.',
        technologies: ['python', 'postgresql'],
        evidence: 'Indexed PostgreSQL queries and automated ETL in Python.',
        confirmed: true,
      },
      {
        id: 'proj-unconfirmed',
        kind: 'project',
        title: 'Unconfirmed Project',
        description: 'Built Docker swarm clusters.',
        technologies: ['docker'],
        evidence: 'Built Docker swarm clusters.',
        confirmed: false,
      },
    ],
    job: {
      skills: [
        { name: 'Python', canonical_name: 'python', required: true },
        { name: 'PostgreSQL', canonical_name: 'postgresql', required: true },
        { name: 'Docker', canonical_name: 'docker', required: false },
      ],
      grad_years: [],
      degrees: [],
      branches: [],
      min_exp: 0,
      max_exp: 1,
      city: 'Bengaluru',
      work_mode: 'hybrid',
    },
  });

  assert.equal(result.evidence.length, 2);
  assert.ok(result.evidence.every((e) => e.entry_id === 'exp-1'));
  assert.ok(result.evidence[0].quote.includes('PostgreSQL'));
});
