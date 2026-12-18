import type {
  CandidateFact,
  FactCheckVerdict,
  ParsedResumePayload,
} from '../types.ts';
import { SKILL_ALIASES, canonicalizeSkill } from './matching.ts';

export const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_RESUME_PAGES = 10;

export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function evidenceExistsInSource(sourceText: string, evidence: string): boolean {
  const cleanEvidence = normalizeWhitespace(evidence);
  if (!cleanEvidence || cleanEvidence.length < 2) return false;
  const cleanSource = normalizeWhitespace(sourceText);
  return cleanSource.includes(cleanEvidence);
}

/**
 * Filters parsed resume items so any item whose evidence quote is not
 * actually present in the source resume text is dropped (prompt-injection & hallucination guard).
 */
export function filterParsedResumeByEvidence(
  sourceText: string,
  parsed: ParsedResumePayload
): ParsedResumePayload {
  return {
    education: (parsed.education ?? []).filter((item) =>
      evidenceExistsInSource(sourceText, item.evidence)
    ),
    skills: (parsed.skills ?? []).filter((item) =>
      evidenceExistsInSource(sourceText, item.evidence)
    ),
    projects: (parsed.projects ?? []).filter((item) =>
      evidenceExistsInSource(sourceText, item.evidence)
    ),
    experience: (parsed.experience ?? []).filter((item) =>
      evidenceExistsInSource(sourceText, item.evidence)
    ),
    certifications: (parsed.certifications ?? []).filter((item) =>
      evidenceExistsInSource(sourceText, item.evidence)
    ),
  };
}

export function validatePdfBuffer(
  buffer: Uint8Array,
  filename: string
): { ok: true } | { ok: false; code: 'file_too_large' | 'unsupported_file' | 'validation_error'; detail: string } {
  if (buffer.byteLength === 0) {
    return { ok: false, code: 'validation_error', detail: 'Uploaded file is empty.' };
  }
  if (buffer.byteLength > MAX_RESUME_BYTES) {
    return { ok: false, code: 'file_too_large', detail: 'Resume file exceeds the 5 MB limit.' };
  }
  const lowerName = filename.toLowerCase();
  if (!lowerName.endsWith('.pdf')) {
    return { ok: false, code: 'unsupported_file', detail: 'Only PDF files are supported for upload.' };
  }
  const header = new TextDecoder('ascii').decode(buffer.subarray(0, 5));
  if (header !== '%PDF-') {
    return { ok: false, code: 'unsupported_file', detail: 'File does not have a valid PDF signature (%PDF-).' };
  }
  const tailScan = new TextDecoder('latin1').decode(buffer);
  if (/\/Encrypt\b/.test(tailScan)) {
    return { ok: false, code: 'unsupported_file', detail: 'Encrypted or password-protected PDFs are not supported.' };
  }
  return { ok: true };
}

export function validatePdfPageCount(
  pageCount: number | null | undefined
): { ok: true } | { ok: false; code: 'validation_error'; detail: string } {
  if (typeof pageCount === 'number' && pageCount > MAX_RESUME_PAGES) {
    return {
      ok: false,
      code: 'validation_error',
      detail: `Resume PDF has ${pageCount} pages; maximum allowed is ${MAX_RESUME_PAGES} pages.`,
    };
  }
  return { ok: true };
}

export function validateHeaderSafety(value: string): boolean {
  return !/[\r\n]/.test(value);
}

/**
 * Extracts explicit numeric metrics, counts, durations, percentages, and years from text.
 */
function extractNumericTokens(text: string): string[] {
  const matches = text.match(/\b\d+(?:[.,]\d+)?%?\b/g) ?? [];
  return matches.map((m) => m.replace(/,/g, '').toLowerCase());
}

/**
 * Extracts distinctive technical skill canonicals mentioned in a sentence (Blueprint §13.4 leak check).
 * Ignores ambiguous 1-2 character English tokens unless written in uppercase/symbols.
 */
function extractTechnicalSkillCanonicals(text: string): Set<string> {
  const found = new Set<string>();
  const lower = text.toLowerCase();
  for (const [alias, canonical] of Object.entries(SKILL_ALIASES)) {
    // Skip short ambiguous aliases ("r", "go", "c") unless explicitly matched in exact uppercase/punctuation
    if (alias.length <= 2 && alias !== 'c#' && alias !== 'go') {
      continue;
    }
    const esc = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (alias === 'go') {
      if (/\bGo\b|\bGolang\b/.test(text)) found.add(canonical);
      continue;
    }
    const re = new RegExp(`(^|[^a-z0-9+#.])${esc}($|[^a-z0-9+#.]|\\.(?=\\s|$))`, 'i');
    if (re.test(lower)) {
      found.add(canonical);
    }
  }
  return found;
}

/**
 * Deterministic verification of kit claims against candidate facts (Blueprint §13.4):
 * - Rejects unknown fact IDs or claims citing zero facts
 * - Checks numeric quantities/metrics/years exist in cited facts (or candidate fact corpus)
 * - Flags technical skill names absent from confirmed candidate facts
 * - Incorporates optional LLM verdict
 */
export function verifyKitClaimsDeterministic(
  claims: { text: string; fact_ids: string[] }[],
  facts: CandidateFact[],
  aiVerdicts?: { claim_index: number; verdict: 'supported' | 'partial' | 'unsupported'; reason: string }[]
): { passed: boolean; verdicts: FactCheckVerdict[]; flagged_sentences: string[] } {
  const validFactMap = new Map(facts.map((f) => [f.id, f.text]));
  const aiMap = new Map((aiVerdicts ?? []).map((v) => [v.claim_index, v]));

  const allConfirmedFactsText = facts.map((f) => f.text).join(' ');
  const allConfirmedSkillCanonicals = extractTechnicalSkillCanonicals(allConfirmedFactsText);
  for (const f of facts) {
    if (f.type === 'skill') {
      const skillName = f.text.split('(')[0].replace(/^Confirmed skill:\s*/i, '').trim();
      if (skillName) allConfirmedSkillCanonicals.add(canonicalizeSkill(skillName));
    }
  }

  const verdicts: FactCheckVerdict[] = [];
  const flagged_sentences: string[] = [];

  claims.forEach((claim, index) => {
    const validCited = (claim.fact_ids ?? []).filter((id) => validFactMap.has(id));
    const unknownCited = (claim.fact_ids ?? []).filter((id) => !validFactMap.has(id));
    const aiCheck = aiMap.get(index);

    if (unknownCited.length > 0) {
      const reason = `Cites unknown fact ID(s): ${unknownCited.join(', ')}.`;
      verdicts.push({ claim_index: index, claim_text: claim.text, verdict: 'unsupported', reason });
      flagged_sentences.push(claim.text);
      return;
    }

    if (validCited.length === 0) {
      const reason = 'Claim does not cite any confirmed profile fact.';
      verdicts.push({ claim_index: index, claim_text: claim.text, verdict: 'unsupported', reason });
      flagged_sentences.push(claim.text);
      return;
    }

    const citedText = validCited.map((id) => validFactMap.get(id) ?? '').join(' ');
    const citedNumbers = new Set(extractNumericTokens(citedText));
    const allFactNumbers = new Set(extractNumericTokens(allConfirmedFactsText));
    const claimNumbers = extractNumericTokens(claim.text);
    const ungroundedNumbers = claimNumbers.filter(
      (num) => !citedNumbers.has(num) && !allFactNumbers.has(num)
    );
    if (ungroundedNumbers.length > 0) {
      const reason = `Numeric claim(s) not grounded in cited facts: ${ungroundedNumbers.join(', ')}.`;
      verdicts.push({ claim_index: index, claim_text: claim.text, verdict: 'partial', reason });
      flagged_sentences.push(claim.text);
      return;
    }

    const claimedSkills = extractTechnicalSkillCanonicals(claim.text);
    const leakedSkills = Array.from(claimedSkills).filter(
      (sk) => !allConfirmedSkillCanonicals.has(sk)
    );
    if (leakedSkills.length > 0) {
      const reason = `Mentions skill(s) absent from confirmed profile: ${leakedSkills.join(', ')}.`;
      verdicts.push({ claim_index: index, claim_text: claim.text, verdict: 'unsupported', reason });
      flagged_sentences.push(claim.text);
      return;
    }

    if (aiCheck && aiCheck.verdict !== 'supported') {
      verdicts.push({
        claim_index: index,
        claim_text: claim.text,
        verdict: aiCheck.verdict,
        reason: aiCheck.reason,
      });
      flagged_sentences.push(claim.text);
      return;
    }

    verdicts.push({
      claim_index: index,
      claim_text: claim.text,
      verdict: 'supported',
      reason: aiCheck?.reason ?? 'Directly backed by confirmed profile facts.',
    });
  });

  return {
    passed: flagged_sentences.length === 0,
    verdicts,
    flagged_sentences,
  };
}

/**
 * Verifies outreach claims (including user-edited subject/body) against confirmed candidate facts.
 * Ensures zero hallucinated skill leaks or ungrounded numerical metrics before mark-opened/mark-sent.
 */
export function verifyOutreachClaims(
  body: string,
  subject: string,
  claims: { text: string; fact_ids: string[] }[],
  facts: CandidateFact[]
): { passed: boolean; verdicts: FactCheckVerdict[]; flagged_sentences: string[] } {
  const validFactIds = facts.map((f) => f.id);
  // If user edited raw body without updating structured claims, verify body sentences against all candidate facts
  const effectiveClaims =
    claims.length > 0 && claims.every((c) => c.fact_ids.length > 0)
      ? [
          ...claims,
          { text: `${subject} ${body}`, fact_ids: Array.from(new Set(claims.flatMap((c) => c.fact_ids))) },
        ]
      : [{ text: `${subject} ${body}`, fact_ids: validFactIds.slice(0, 6) }];

  if (facts.length === 0) {
    return {
      passed: false,
      verdicts: [{ claim_index: 0, claim_text: body, verdict: 'unsupported', reason: 'No confirmed resume facts.' }],
      flagged_sentences: [body],
    };
  }
  return verifyKitClaimsDeterministic(effectiveClaims, facts);
}

/**
 * Verifies tailored CV summary + bullets strictly against confirmed candidate facts.
 */
export function verifyTailoredResumeClaims(
  summary: { text: string; fact_ids: string[] },
  bullets: { text: string; fact_ids: string[] }[],
  facts: CandidateFact[]
): { passed: boolean; verdicts: FactCheckVerdict[]; flagged_sentences: string[] } {
  return verifyKitClaimsDeterministic([summary, ...bullets], facts);
}

/**
 * Verifies STAR+R interview story fields against cited candidate facts.
 */
export function verifyStarStoryClaims(
  story: { situation: string; task: string; action: string; result: string; reflection: string; fact_ids: string[] },
  facts: CandidateFact[]
): { passed: boolean; verdicts: FactCheckVerdict[]; flagged_sentences: string[] } {
  const combined = `${story.situation} ${story.task} ${story.action} ${story.result}`.trim();
  return verifyKitClaimsDeterministic([{ text: combined, fact_ids: story.fact_ids }], facts);
}

