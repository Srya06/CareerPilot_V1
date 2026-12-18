import test from 'node:test';
import assert from 'node:assert/strict';
import { auditResumeForAts } from './atsAudit.ts';

test('auditResumeForAts scores well-structured text resume high and highlights missing target keywords', () => {
  const result = auditResumeForAts({
    resume: {
      filename: 'Candidate_CV.pdf',
      page_count: 1,
      size_bytes: 120000,
      raw_text:
        'Rohan Nair Bengaluru India Software Engineer\nEducation\nB.Tech Computer Science NIT Surathkal graduating 2026 with strong coursework in algorithms distributed systems databases and operating systems.\nSkills\nPython TypeScript React PostgreSQL REST APIs Git\nProjects\nBuilt real-time analytics dashboard handling 5000 req/min using Python backend workers and responsive React charts.\nExperience\nBackend Engineering Intern shipped API endpoints reducing API latency by 40% with clean PostgreSQL indexing and automated integration test suites for 12 production services.',
    },
    skills: [
      { canonical_name: 'python', confirmed: true },
      { canonical_name: 'typescript', confirmed: true },
      { canonical_name: 'react', confirmed: true },
    ],
    entries: [
      {
        kind: 'project',
        title: 'Analytics Engine',
        description: 'Handled 5000 req/min using Python and TypeScript.',
        technologies: ['python', 'typescript'],
        confirmed: true,
      },
      {
        kind: 'experience',
        title: 'Backend Intern',
        description: 'Reduced API latency by 40% with React and PostgreSQL.',
        technologies: ['react', 'postgresql'],
        confirmed: true,
      },
    ],
    targetJobSkills: [
      { name: 'Python', canonical_name: 'python', required: true },
      { name: 'Docker', canonical_name: 'docker', required: true },
    ],
  });

  assert.equal(result.sections_detected.length, 4);
  assert.equal(result.keyword_coverage_pct, 50);
  assert.deepEqual(result.missing_keywords, ['Docker']);
  assert.ok(result.overall_score >= 65);
});

test('auditResumeForAts detects sparse scanned PDFs and missing section headers', () => {
  const result = auditResumeForAts({
    resume: {
      filename: 'Scanned.pdf',
      page_count: 3,
      size_bytes: 800000,
      raw_text: 'Short text only',
    },
    skills: [],
    entries: [],
  });

  assert.ok(result.issues.some((i) => i.code === 'sparse_extracted_text' && i.severity === 'critical'));
  assert.ok(result.issues.some((i) => i.code === 'multi_page_early_career'));
  assert.ok(result.issues.some((i) => i.code === 'missing_standard_headings'));
  assert.ok(result.overall_score < 60);
});
