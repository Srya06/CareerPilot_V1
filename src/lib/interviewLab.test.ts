import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateInterviewAnswer, generateInterviewLabQuestions } from './interviewLab.ts';
import type { CandidateFact } from '../types.ts';

test('Interview Lab generates grounded project-defense questions and avoids repeating prior prompts', () => {
  const facts: CandidateFact[] = [
    { id: 'f1', type: 'project', text: 'Built URL Shortener in TypeScript' },
    { id: 'f2', type: 'skill', text: 'TypeScript' },
  ];
  const first = generateInterviewLabQuestions({
    roleTitle: 'Backend Intern',
    company: 'Acme',
    difficulty: 'standard',
    facts,
  });
  assert.ok(first.some((q) => q.referenced_fact_id === 'f1'));

  const second = generateInterviewLabQuestions({
    roleTitle: 'Backend Intern',
    company: 'Acme',
    difficulty: 'standard',
    facts,
    priorQuestions: first.map((q) => q.question),
  });
  assert.equal(second.length, 0);
});

test('evaluateInterviewAnswer returns constructive rubric without penalizing incomplete drafts', () => {
  const [q] = generateInterviewLabQuestions({
    roleTitle: 'Backend Intern',
    company: 'Acme',
    difficulty: 'standard',
    facts: [{ id: 'f1', type: 'project', text: 'API Gateway' }],
  });
  const res = evaluateInterviewAnswer({
    question: q,
    answer:
      'During the API Gateway project, my task was balancing architecture and latency. I implemented caching and thorough testing with edge case metrics, which reduced errors and taught me a clear lesson about trade-offs.',
  });
  assert.ok(res.overall_score >= 60);
  assert.ok(res.star_components_present.includes('action'));
  assert.ok(res.non_penalizing_note.length > 0);
});
