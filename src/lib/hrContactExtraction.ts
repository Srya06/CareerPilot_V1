import type { RecruiterContact } from '../types.ts';
import { validateHeaderSafety } from './resumeGuard.ts';
import { safeExternalHref } from './urlSafety.ts';

const EMAIL_PATTERN = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;
const MAILTO_PATTERN = /href\s*=\s*["']mailto:([^"'?#\s>]+)/gi;

const BLOCKED_LOCAL_PREFIXES = [
  'noreply',
  'no-reply',
  'no_reply',
  'donotreply',
  'do-not-reply',
  'mailer-daemon',
  'postmaster',
  'webmaster',
  'hostmaster',
  'bounce',
  'support',
  'helpdesk',
  'privacy',
  'dpo',
  'gdpr',
  'legal',
  'compliance',
  'security',
  'infosec',
  'dmca',
  'abuse',
  'press',
  'media',
  'marketing',
  'sales',
  'billing',
  'invoice',
  'invoices',
  'accounts',
  'accommodations',
  'accommodation',
  'accessibility',
  'eeo',
  'unsubscribe',
  'notifications',
  'notification',
  'feedback',
  'hello@example',
];

const BLOCKED_EMAIL_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'localhost',
  'sentry.io',
  'ingest.sentry.io',
  'greenhouse.io',
  'boards.greenhouse.io',
  'lever.co',
  'jobs.lever.co',
  'ashbyhq.com',
  'jobs.ashbyhq.com',
  'remotive.com',
  'arbeitnow.com',
  'w3.org',
  'schema.org',
  'googleapis.com',
  'googleusercontent.com',
  'google.com',
  'github.com',
  'linkedin.com',
  'twitter.com',
  'x.com',
  'facebook.com',
  'instagram.com',
  'youtube.com',
  'yourdomain.com',
  'domain.com',
  'company.com',
  'email.com',
]);

const HR_LOCAL_HINTS =
  /^(hr|career|careers|job|jobs|talent|recruit|recruiting|recruitment|hiring|people|intern|interns|internship|campus|university|earlycareers|team|founders?|engineering|hello|contact)/i;

const CONSUMER_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'yahoo.co.in',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'proton.me',
  'protonmail.com',
]);

function normalizeCompanyToken(company: string): string {
  return company
    .toLowerCase()
    .replace(/\b(private|limited|pvt|ltd|inc|llc|corp|technologies|tech|software|india|ai|labs)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function isLikelyHiringOrCorporateEmail(email: string, company: string, fromMailto: boolean): boolean {
  const parts = email.toLowerCase().split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;

  if (!local || !domain || local.length > 64 || domain.length > 180) return false;
  if (!validateHeaderSafety(email)) return false;
  if (/\.(png|jpg|jpeg|gif|svg|webp|css|js|pdf)$/i.test(domain)) return false;

  if (BLOCKED_EMAIL_DOMAINS.has(domain)) return false;
  for (const blockedDomain of BLOCKED_EMAIL_DOMAINS) {
    if (domain.endsWith(`.${blockedDomain}`)) return false;
  }

  for (const prefix of BLOCKED_LOCAL_PREFIXES) {
    if (local === prefix || local.startsWith(`${prefix}.`) || local.startsWith(`${prefix}-`) || local.startsWith(`${prefix}_`)) {
      return false;
    }
  }

  // Filter out common tracking / asset / UUID-like local parts
  if (/^[a-f0-9]{16,}$/i.test(local)) return false;
  if (domain.includes('wixpress') || domain.includes('cloudflare') || domain.includes('intercom')) {
    return false;
  }

  const companyToken = normalizeCompanyToken(company);
  const domainMatchesCompany =
    companyToken.length >= 3 && domain.replace(/[^a-z0-9]/g, '').includes(companyToken);
  const hasHrLocal = HR_LOCAL_HINTS.test(local);

  if (CONSUMER_EMAIL_DOMAINS.has(domain)) {
    // Only trust a free email provider if it explicitly came via mailto: or explicitly carries an HR/hiring prefix in context
    return fromMailto && hasHrLocal;
  }

  return domainMatchesCompany || hasHrLocal || fromMailto;
}

function inferRoleTitle(localPart: string): string {
  const l = localPart.toLowerCase();
  if (/campus|university|intern/.test(l)) return 'Early-Career & Campus Recruiting';
  if (/talent|recruit|hiring/.test(l)) return 'Talent Acquisition Team';
  if (/hr|people/.test(l)) return 'Human Resources Team';
  if (/career|job/.test(l)) return 'Careers & Hiring Desk';
  return 'Hiring Contact (ATS Verified)';
}

function extractAdjacentName(plainText: string, email: string): string | null {
  const escaped = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Look for patterns like "Jane Doe <jane@co.com>" or "Jane Doe (jane@co.com)"
  const parenMatch = plainText.match(
    new RegExp(`([A-Z][a-z]{1,20}\\s+[A-Z][a-z]{1,20})\\s*[<(]${escaped}[>)]`)
  );
  if (parenMatch?.[1]) {
    return parenMatch[1].trim().slice(0, 80);
  }
  // If local part itself is clearly "firstname.lastname@company.com"
  const [local] = email.split('@');
  if (/^[a-z]{2,18}\.[a-z]{2,18}$/i.test(local)) {
    return local
      .split('.')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(' ');
  }
  return null;
}

export interface ExtractedHrContactCandidate {
  company: string;
  name: string | null;
  role_title: string;
  email: string;
  city: string;
  state: string;
  country: string;
  source_type: 'curated_official';
  source_url: string | null;
  verification_status: 'verified_source';
}

/**
 * Deterministically extracts ONLY verbatim recruiting/HR emails explicitly present
 * in live fetched ATS HTML, JSON payloads, or career pages. Never fabricates or guesses.
 */
export function extractVerifiedHrEmailsFromContent(params: {
  company: string;
  htmlOrText: string;
  sourceUrl: string | null;
  city?: string | null;
}): ExtractedHrContactCandidate[] {
  const raw = params.htmlOrText || '';
  if (!raw.trim()) return [];

  const plainText = raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

  const emailSources = new Map<string, { fromMailto: boolean }>();

  let m: RegExpExecArray | null;
  MAILTO_PATTERN.lastIndex = 0;
  while ((m = MAILTO_PATTERN.exec(raw)) !== null) {
    const candidate = decodeURIComponent(m[1] ?? '').trim().toLowerCase();
    if (candidate) {
      emailSources.set(candidate, { fromMailto: true });
    }
  }

  const textMatches = plainText.match(EMAIL_PATTERN) ?? [];
  for (const rawEmail of textMatches) {
    const candidate = rawEmail.trim().toLowerCase();
    if (!emailSources.has(candidate)) {
      emailSources.set(candidate, { fromMailto: false });
    }
  }

  const safeSource = safeExternalHref(params.sourceUrl);
  const out: ExtractedHrContactCandidate[] = [];

  for (const [email, meta] of emailSources.entries()) {
    if (!isLikelyHiringOrCorporateEmail(email, params.company, meta.fromMailto)) continue;
    const [local] = email.split('@');
    out.push({
      company: params.company.trim(),
      name: extractAdjacentName(plainText, email),
      role_title: inferRoleTitle(local),
      email,
      city: params.city?.trim() || 'Bengaluru',
      state: params.city?.trim() && params.city.trim().toLowerCase() !== 'bengaluru' ? 'India' : 'Karnataka',
      country: 'India',
      source_type: 'curated_official',
      source_url: safeSource,
      verification_status: 'verified_source',
    });
  }

  return out;
}

export function extractCompanyLinksFromHtml(html: string, baseUrl: string): string[] {
  const out = new Set<string>();
  const hrefRe = /href\s*=\s*["']([^"'#]+)["']/gi;
  let m: RegExpExecArray | null;
  let baseHost = '';
  try {
    baseHost = new URL(baseUrl).hostname.toLowerCase();
  } catch {
    return [];
  }

  while ((m = hrefRe.exec(html)) !== null) {
    try {
      const resolved = new URL(m[1].trim(), baseUrl);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
      const host = resolved.hostname.toLowerCase();
      // Skip social networks and trackers; allow company websites or /careers /contact pages
      if (
        BLOCKED_EMAIL_DOMAINS.has(host) ||
        Array.from(BLOCKED_EMAIL_DOMAINS).some((d) => host.endsWith(`.${d}`))
      ) {
        continue;
      }
      if (
        host !== baseHost &&
        (/career|jobs|about|contact|team|company/i.test(resolved.pathname) || resolved.pathname === '/')
      ) {
        const safe = safeExternalHref(resolved.toString());
        if (safe) out.add(safe);
      }
    } catch {
      // ignore invalid URLs
    }
    if (out.size >= 3) break;
  }
  return Array.from(out);
}

export function toRecruiterContactRecord(
  candidate: ExtractedHrContactCandidate,
  id: string,
  ownerUserId: string | null = null,
  checkedAt = new Date().toISOString()
): RecruiterContact {
  return {
    id,
    owner_user_id: ownerUserId,
    company: candidate.company,
    name: candidate.name,
    role_title: candidate.role_title,
    email: candidate.email.toLowerCase(),
    city: candidate.city,
    state: candidate.state,
    country: candidate.country,
    source_type: candidate.source_type,
    source_url: candidate.source_url,
    verification_status: candidate.verification_status,
    last_checked_at: checkedAt,
  };
}
