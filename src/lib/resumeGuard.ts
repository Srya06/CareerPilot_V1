import type {
  CandidateFact,
  FactCheckVerdict,
  ParsedResumePayload,
} from '../types.ts';

export const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB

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

export function validateHeaderSafety(value: string): boolean {
  return !/[\r\n]/.test(value);
}

/**
 * Deterministic verification of kit claims against candidate facts:
 * rejects unknown fact IDs and flags claims citing zero valid facts.
 */
export function verifyKitClaimsDeterministic(
  claims: { text: string; fact_ids: string[] }[],
  facts: CandidateFact[],
  aiVerdicts?: { claim_index: number; verdict: 'supported' | 'partial' | 'unsupported'; reason: string }[]
): { passed: boolean; verdicts: FactCheckVerdict[]; flagged_sentences: string[] } {
  const validFactMap = new Map(facts.map((f) => [f.id, f.text]));
  const aiMap = new Map((aiVerdicts ?? []).map((v) => [v.claim_index, v]));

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
