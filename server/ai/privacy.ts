export interface PiiRedactionResult {
  sanitized: string;
  piiDetected: boolean;
  redactionCount: number;
}

const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_RE = /(?:\+91[\s-]?)?(?:\b0?[6-9]\d{9}\b|\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b)/g;
const AADHAAR_RE = /\b\d{4}[\s-]\d{4}[\s-]\d{4}\b/g;
const PAN_RE = /\b[A-Z]{5}\d{4}[A-Z]\b/g;

export function scrubPiiFromText(input: string): PiiRedactionResult {
  if (!input) return { sanitized: '', piiDetected: false, redactionCount: 0 };
  let redactionCount = 0;

  let out = input.replace(EMAIL_RE, () => {
    redactionCount++;
    return '[REDACTED_EMAIL]';
  });
  out = out.replace(PHONE_RE, () => {
    redactionCount++;
    return '[REDACTED_PHONE]';
  });
  out = out.replace(AADHAAR_RE, () => {
    redactionCount++;
    return '[REDACTED_ID]';
  });
  out = out.replace(PAN_RE, () => {
    redactionCount++;
    return '[REDACTED_ID]';
  });

  return {
    sanitized: out,
    piiDetected: redactionCount > 0,
    redactionCount,
  };
}

export function containsRawContactPii(text: string): boolean {
  if (!text) return false;
  EMAIL_RE.lastIndex = 0;
  PHONE_RE.lastIndex = 0;
  AADHAAR_RE.lastIndex = 0;
  PAN_RE.lastIndex = 0;
  return EMAIL_RE.test(text) || PHONE_RE.test(text) || AADHAAR_RE.test(text) || PAN_RE.test(text);
}
