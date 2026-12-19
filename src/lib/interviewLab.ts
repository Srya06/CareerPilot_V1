import type { CandidateFact, JobRecord } from '../types.ts';

export type InterviewLabCategory =
  | 'technical'
  | 'project_defense'
  | 'coding'
  | 'behavioral'
  | 'hr'
  | 'system_design';

export type InterviewDifficulty = 'foundation' | 'standard' | 'stretch';

export interface InterviewLabQuestion {
  id: string;
  category: InterviewLabCategory;
  question: string;
  target_concepts: string[];
  referenced_fact_id?: string;
  referenced_fact_title?: string;
  what_they_test: string;
}

export interface InterviewAnswerEvaluation {
  question_id: string;
  technical_accuracy_score: number;
  communication_score: number;
  overall_score: number;
  covered_concepts: string[];
  missing_concepts: string[];
  star_components_present: Array<'situation' | 'task' | 'action' | 'result' | 'reflection'>;
  feedback: string;
  suggested_outline: string;
  non_penalizing_note: string;
}

export interface InterviewLabSession {
  id: string;
  user_id: string;
  job_id: string | null;
  role_title: string;
  company: string;
  difficulty: InterviewDifficulty;
  questions: InterviewLabQuestion[];
  evaluations: Record<string, InterviewAnswerEvaluation>;
  answers: Record<string, string>;
  average_score: number | null;
  created_at: string;
  updated_at: string;
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9+#.\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function generateInterviewLabQuestions(params: {
  roleTitle: string;
  company: string;
  difficulty: InterviewDifficulty;
  job?: JobRecord | null;
  facts: CandidateFact[];
  priorQuestions?: string[];
}): InterviewLabQuestion[] {
  const seen = new Set((params.priorQuestions ?? []).map(norm));
  const candidates: InterviewLabQuestion[] = [];

  const pushUnique = (q: InterviewLabQuestion) => {
    const key = norm(q.question);
    if (!seen.has(key)) {
      seen.add(key);
      candidates.push(q);
    }
  };

  const projectFacts = params.facts.filter((f) => f.type === 'project' || f.type === 'experience');
  const topSkills = params.job?.skills?.slice(0, 4).map((s) => s.name) ??
    params.facts.filter((f) => f.type === 'skill').slice(0, 4).map((s) => s.text);

  // 1. Project defense directly grounded in confirmed CandidateFact[]
  if (projectFacts.length > 0) {
    const pf = projectFacts[0];
    pushUnique({
      id: `q-proj-1`,
      category: 'project_defense',
      question: `Walk me through "${pf.text}". What was the hardest technical trade-off you made, and how would you measure if your solution worked?`,
      target_concepts: ['architecture', 'trade-off', 'testing', 'metrics', 'edge case'],
      referenced_fact_id: pf.id,
      referenced_fact_title: pf.text,
      what_they_test: 'Authenticity of resume project claims, ownership, and engineering reasoning.',
    });
  }
  if (projectFacts.length > 1) {
    const pf2 = projectFacts[1];
    pushUnique({
      id: `q-proj-2`,
      category: 'project_defense',
      question: `In "${pf2.text}", if traffic grew 10x tomorrow or a dependency failed, what would break first and how would you fix it?`,
      target_concepts: ['bottleneck', 'retry', 'caching', 'database', 'monitoring'],
      referenced_fact_id: pf2.id,
      referenced_fact_title: pf2.text,
      what_they_test: 'Production awareness and failure-mode thinking anchored to your own work.',
    });
  }

  // 2. Role/stack technical questions
  if (topSkills.length > 0) {
    pushUnique({
      id: `q-tech-1`,
      category: 'technical',
      question: `For this ${params.roleTitle} role at ${params.company}, explain how you apply ${topSkills[0]} cleanly in production and common pitfalls beginners hit.`,
      target_concepts: [topSkills[0].toLowerCase(), 'error handling', 'testing', 'performance', 'security'],
      what_they_test: `Core practical depth in ${topSkills[0]}.`,
    });
  }
  if (topSkills.length > 1) {
    pushUnique({
      id: `q-tech-2`,
      category: 'technical',
      question: `How would you connect ${topSkills[0]} with ${topSkills[1]} to build a reliable feature from request validation to persistence?`,
      target_concepts: [topSkills[0].toLowerCase(), topSkills[1].toLowerCase(), 'validation', 'schema', 'error'],
      what_they_test: 'Cross-stack integration fluency.',
    });
  }

  // 3. Coding / problem solving
  pushUnique({
    id: 'q-coding-1',
    category: 'coding',
    question: `Given a stream of job postings where duplicates arrive with slightly different titles and cities, how would you design a deduplication algorithm? Discuss time and space complexity.`,
    target_concepts: ['hash', 'normalize', 'complexity', 'o(n)', 'collision'],
    what_they_test: 'Data structures, string normalization, and complexity analysis.',
  });

  // 4. System design (for standard / stretch)
  if (params.difficulty !== 'foundation') {
    pushUnique({
      id: 'q-sys-1',
      category: 'system_design',
      question: `Design a safe webhook/notification service for ${params.company} candidates that prevents duplicate alerts and handles transient third-party failures.`,
      target_concepts: ['idempotency', 'queue', 'retry', 'backoff', 'dead-letter'],
      what_they_test: 'Reliability patterns, idempotency, and asynchronous execution.',
    });
  }

  // 5. Behavioral & HR
  pushUnique({
    id: 'q-behav-1',
    category: 'behavioral',
    question: `Tell me about a time you got stuck on a bug or disagreed with a technical approach. What action did you take and what did you learn?`,
    target_concepts: ['situation', 'task', 'action', 'result', 'learned'],
    what_they_test: 'STAR+R clarity, collaboration, and reflection.',
  });

  pushUnique({
    id: 'q-hr-1',
    category: 'hr',
    question: `Why are you targeting the ${params.roleTitle} role at ${params.company}, and what kind of team environment helps you ship your best work?`,
    target_concepts: ['role', 'company', 'growth', 'team', 'contribution'],
    what_they_test: 'Motivation clarity and role alignment without generic buzzwords.',
  });

  return candidates.slice(0, 6);
}

export function evaluateInterviewAnswer(params: {
  question: InterviewLabQuestion;
  answer: string;
}): InterviewAnswerEvaluation {
  const clean = params.answer.trim();
  const lower = clean.toLowerCase();
  const wordCount = clean ? clean.split(/\s+/).length : 0;

  const covered: string[] = [];
  const missing: string[] = [];
  for (const concept of params.question.target_concepts) {
    if (lower.includes(concept.toLowerCase())) {
      covered.push(concept);
    } else {
      missing.push(concept);
    }
  }

  // STAR+R markers (never penalizes short answers unfairly—purely constructive checklist)
  const star: InterviewAnswerEvaluation['star_components_present'] = [];
  if (/\b(when|during|context|project|team|faced|problem|situation|while)\b/i.test(clean)) star.push('situation');
  if (/\b(goal|task|needed|responsible|objective|had to)\b/i.test(clean)) star.push('task');
  if (/\b(built|implemented|designed|wrote|debugged|fixed|refactored|created|added|used|decided)\b/i.test(clean)) star.push('action');
  if (/\b(result|improved|reduced|increased|passed|shipped|deployed|saved|fixed|worked|\d+%|\d+ms)\b/i.test(clean)) star.push('result');
  if (/\b(learned|next time|lesson|reflection|realized|would change)\b/i.test(clean)) star.push('reflection');

  const conceptRatio =
    params.question.target_concepts.length > 0
      ? covered.length / params.question.target_concepts.length
      : 0.5;
  const technicalScore = Math.round(Math.min(100, conceptRatio * 80 + (wordCount >= 25 ? 20 : Math.round((wordCount / 25) * 20))));

  const clarityBonus = wordCount >= 40 && wordCount <= 280 ? 25 : wordCount >= 15 ? 15 : 8;
  const structureBonus = Math.min(45, star.length * 10);
  const communicationScore = Math.round(Math.min(100, 30 + clarityBonus + structureBonus));

  const overallScore = Math.round(technicalScore * 0.6 + communicationScore * 0.4);

  const feedback =
    wordCount < 15
      ? 'Great start capturing your initial thought. Expand with concrete steps you took and one measurable or observable outcome.'
      : missing.length === 0
        ? 'Strong, structured answer covering all expected concepts for this prompt.'
        : `Solid foundation (${covered.length}/${params.question.target_concepts.length} core concepts hit). Add brief coverage of: ${missing.join(', ')}.`;

  const suggestedOutline = params.question.referenced_fact_title
    ? `1. Context: 1 sentence introducing "${params.question.referenced_fact_title}".\n2. Action: Specific technical decision using only verified tools you worked with.\n3. Check/Trade-off: Briefly mention ${missing.slice(0, 2).join(' and ') || 'edge cases'}.\n4. Outcome & Lesson: What worked and what you would tighten next time.`
    : `1. Direct answer in 1 sentence.\n2. Concrete mechanism addressing ${params.question.target_concepts.slice(0, 3).join(', ')}.\n3. Failure mode / trade-off check.\n4. Crisp example from a confirmed project.`;

  return {
    question_id: params.question.id,
    technical_accuracy_score: technicalScore,
    communication_score: communicationScore,
    overall_score: overallScore,
    covered_concepts: covered,
    missing_concepts: missing,
    star_components_present: star,
    feedback,
    suggested_outline: suggestedOutline,
    non_penalizing_note:
      'Practice feedback is private and never lowers your profile readiness or application score.',
  };
}
