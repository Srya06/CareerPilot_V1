import type { AtsAuditResult, ResumeRecord, ResumeSkill, ResumeEntry } from '../types.ts';
import { canonicalizeSkill, formatSkillName } from './matching.ts';

export function auditResumeForAts(params: {
  resume: Pick<ResumeRecord, 'filename' | 'page_count' | 'raw_text' | 'size_bytes'>;
  skills: Pick<ResumeSkill, 'canonical_name' | 'confirmed'>[];
  entries: Pick<ResumeEntry, 'kind' | 'title' | 'description' | 'technologies' | 'confirmed'>[];
  targetJobSkills?: { name: string; canonical_name: string; required: boolean }[];
}): AtsAuditResult {
  const { resume, skills, entries, targetJobSkills = [] } = params;
  const text = resume.raw_text || '';
  const lower = text.toLowerCase();

  const sectionsDetected: string[] = [];
  if (/\b(education|academic|university|college|b\.?tech|b\.?e|degree)\b/i.test(lower)) {
    sectionsDetected.push('Education');
  }
  if (/\b(skills|technologies|technical skills|stack|tools)\b/i.test(lower)) {
    sectionsDetected.push('Skills');
  }
  if (/\b(projects|academic projects|personal projects|built)\b/i.test(lower)) {
    sectionsDetected.push('Projects');
  }
  if (/\b(experience|internship|employment|work history)\b/i.test(lower)) {
    sectionsDetected.push('Experience');
  }

  const missingSections = ['Education', 'Skills', 'Projects'].filter((s) => !sectionsDetected.includes(s));

  const issues: AtsAuditResult['issues'] = [];
  let structureScore = 40;

  // Text extraction richness check (detect image-only / sparse PDFs)
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  if (wordCount < 35) {
    structureScore -= 24;
    issues.push({
      severity: 'critical',
      code: 'sparse_extracted_text',
      message: `Only ${wordCount} words could be extracted from the PDF (possible scanned image or multi-column layout issue).`,
      recommendation: 'Export a single-column text-selectable PDF without embedded text graphics.',
    });
  } else if (wordCount < 80) {
    structureScore -= 6;
    issues.push({
      severity: 'warning',
      code: 'brief_resume_text',
      message: `Resume text is brief (${wordCount} words). Adding concrete project bullets improves ATS matching.`,
      recommendation: 'Add 2-3 concise project or internship bullets highlighting tech stack and verified outcomes.',
    });
  } else if (wordCount > 1100) {
    structureScore -= 6;
    issues.push({
      severity: 'warning',
      code: 'dense_word_count',
      message: `Resume extracts at ${wordCount} words, which can dilute ATS keyword density for early-career roles.`,
      recommendation: 'Trim older coursework and target 350–700 focused words.',
    });
  }

  if ((resume.page_count ?? 1) > 2) {
    structureScore -= 8;
    issues.push({
      severity: 'warning',
      code: 'multi_page_early_career',
      message: `Resume spans ${resume.page_count} pages.`,
      recommendation: 'Keep early-career technical resumes concise (1 page preferred, max 2 pages).',
    });
  }

  if (missingSections.length > 0) {
    structureScore -= missingSections.length * 6;
    issues.push({
      severity: 'warning',
      code: 'missing_standard_headings',
      message: `Standard ATS section headings missing: ${missingSections.join(', ')}.`,
      recommendation: `Include explicit section titles (${missingSections.join(', ')}) so ATS parsers categorize entries accurately.`,
    });
  }

  // Quantified impact metric check across confirmed entries or raw text
  const projectOrExpTexts = entries
    .filter((e) => e.confirmed && (e.kind === 'project' || e.kind === 'experience'))
    .map((e) => `${e.title} ${e.description}`);
  const bulletSource = projectOrExpTexts.length > 0 ? projectOrExpTexts : text.split(/\r?\n/).filter((l) => l.trim().length > 25);
  const quantifiedLines = bulletSource.filter((l) => /\b\d+(?:\.\d+)?(%|x|ms|s|users|req|k|lpa|hrs?)?\b/i.test(l));
  const impactRatio = bulletSource.length > 0 ? quantifiedLines.length / bulletSource.length : 0;

  let impactScore = Math.round(Math.min(25, impactRatio * 35));
  if (impactRatio < 0.35) {
    issues.push({
      severity: 'info',
      code: 'low_quantified_impact',
      message: 'Few bullets include measurable scale, latency, throughput, or completion counts.',
      recommendation: 'Where truthful in your work, add factual counts/latency/scope metrics (never fabricate numbers).',
    });
  }

  // Confirmed skill hygiene & target JD keyword alignment
  const candidateCanonicals = new Set<string>(
    skills.filter((s) => s.confirmed).map((s) => canonicalizeSkill(s.canonical_name))
  );
  for (const e of entries) {
    if (e.confirmed) {
      e.technologies.forEach((t) => candidateCanonicals.add(canonicalizeSkill(t)));
    }
  }

  let keywordCoveragePct = 100;
  let matchedKeywords: string[] = [];
  let missingKeywords: string[] = [];

  if (targetJobSkills.length > 0) {
    const uniqueTargets = Array.from(new Set(targetJobSkills.map((s) => canonicalizeSkill(s.canonical_name))));
    matchedKeywords = uniqueTargets.filter((k) => candidateCanonicals.has(k)).map(formatSkillName);
    missingKeywords = uniqueTargets.filter((k) => !candidateCanonicals.has(k)).map(formatSkillName);
    keywordCoveragePct = Math.round((matchedKeywords.length / uniqueTargets.length) * 100);
    if (missingKeywords.length > 0) {
      issues.push({
        severity: missingKeywords.length >= 3 ? 'warning' : 'info',
        code: 'target_keyword_gaps',
        message: `Target role keywords not confirmed on resume: ${missingKeywords.join(', ')}.`,
        recommendation: 'Only add missing skills if you genuinely possess and can evidence them.',
      });
    }
  } else {
    matchedKeywords = Array.from(candidateCanonicals).slice(0, 12).map(formatSkillName);
    if (candidateCanonicals.size < 5) {
      issues.push({
        severity: 'warning',
        code: 'few_confirmed_skills',
        message: `Only ${candidateCanonicals.size} confirmed skills indexed.`,
        recommendation: 'Confirm all programming languages, frameworks, and tools in Profile.',
      });
    }
  }

  const keywordScore = Math.round((keywordCoveragePct / 100) * 35);
  const clampedStructure = Math.max(0, Math.min(40, structureScore));
  const totalScore = Math.max(0, Math.min(100, clampedStructure + impactScore + keywordScore));

  return {
    overall_score: totalScore,
    word_count: wordCount,
    page_count: resume.page_count ?? null,
    sections_detected: sectionsDetected,
    missing_sections: missingSections,
    quantified_entries_count: quantifiedLines.length,
    total_entries_checked: bulletSource.length,
    keyword_coverage_pct: keywordCoveragePct,
    matched_keywords: matchedKeywords,
    missing_keywords: missingKeywords,
    issues,
  };
}
