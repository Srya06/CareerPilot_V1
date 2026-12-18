import crypto from 'node:crypto';
import type {
  EmploymentType,
  IngestionRunRecord,
  JobLivenessStatus,
  JobRecord,
  JobSkill,
  JobSourceRecord,
  RecruiterContact,
  WorkMode,
} from '../src/types.ts';
import {
  extractCompanyLinksFromHtml,
  extractVerifiedHrEmailsFromContent,
  toRecruiterContactRecord,
} from '../src/lib/hrContactExtraction.ts';
import {
  computeCanonicalJobFingerprint,
  computePostingLegitimacySignals,
  extractStructuredRequirements,
} from '../src/lib/jobIntelligence.ts';
import { SKILL_ALIASES, canonicalizeSkill, formatSkillName } from '../src/lib/matching.ts';
import { safeExternalHref, validateSafeExternalFetchUrl } from '../src/lib/urlSafety.ts';
import type { CareerRepository } from './repository.ts';

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>|<\/li>|<\/h[1-6]>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function escapeRegExp(val: string): string {
  return val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractSkillsFromDescription(description: string): JobSkill[] {
  const lower = description.toLowerCase();
  const found = new Map<string, JobSkill>();

  const reqMatch = lower.match(
    /(requirements|qualifications|must have|what we look for|you have|what you bring|skills)[\s\S]{0,2000}/i
  );
  const reqSlice = reqMatch ? reqMatch[0] : '';

  const checkedCanonicals = new Set<string>();
  for (const [, canonical] of Object.entries(SKILL_ALIASES)) {
    if (checkedCanonicals.has(canonical)) continue;
    const allAliases = Object.entries(SKILL_ALIASES)
      .filter(([, target]) => target === canonical)
      .map(([a]) => a);

    let matched = false;
    let inReq = false;
    for (const token of allAliases) {
      const re = new RegExp(`(^|[^a-z0-9+#.])${escapeRegExp(token)}($|[^a-z0-9+#.])`, 'i');
      if (re.test(lower)) {
        matched = true;
        if (reqSlice && re.test(reqSlice)) {
          inReq = true;
        }
      }
    }

    if (matched) {
      checkedCanonicals.add(canonical);
      found.set(canonical, {
        name: formatSkillName(canonical),
        canonical_name: canonical,
        required: inReq || found.size < 5,
      });
    }
  }
  return Array.from(found.values());
}

function inferWorkMode(text: string): WorkMode {
  const l = text.toLowerCase();
  if (/\bhybrid\b/.test(l)) return 'hybrid';
  if (/\bremote\b|\bwork from home\b|\bwfh\b/.test(l)) return 'remote';
  if (
    /\bonsite\b|\bon-site\b|\bin-office\b|\bbengaluru\b|\bbangalore\b|\bmumbai\b|\bpune\b|\bhyderabad\b|\bnoida\b|\bgurugram\b/.test(
      l
    )
  ) {
    return 'onsite';
  }
  return 'unknown';
}

function inferEmploymentType(title: string, desc: string): EmploymentType {
  const l = `${title} ${desc}`.toLowerCase();
  if (/\bintern\b|\binternship\b/.test(l)) return 'internship';
  return 'full_time';
}

function isIndiaOrRemoteIndiaEligible(locationText: string): { keep: boolean; city: string | null } {
  const loc = locationText.trim();
  const l = loc.toLowerCase();
  const indiaCities = [
    'bengaluru',
    'bangalore',
    'mumbai',
    'pune',
    'hyderabad',
    'chennai',
    'delhi',
    'new delhi',
    'gurugram',
    'gurgaon',
    'noida',
    'kolkata',
    'ahmedabad',
    'india',
  ];

  for (const c of indiaCities) {
    if (l.includes(c)) {
      if (c === 'bangalore') return { keep: true, city: 'Bengaluru' };
      if (c === 'gurgaon') return { keep: true, city: 'Gurugram' };
      if (c === 'new delhi') return { keep: true, city: 'Delhi NCR' };
      if (c === 'india') return { keep: true, city: null };
      return {
        keep: true,
        city: c.replace(/\b\w/g, (ch) => ch.toUpperCase()),
      };
    }
  }

  if (
    l.includes('worldwide') ||
    l.includes('anywhere') ||
    l.includes('global') ||
    (l.includes('remote') && (l.includes('apac') || l.includes('asia') || l === 'remote'))
  ) {
    return { keep: true, city: null };
  }

  return { keep: false, city: null };
}

function isSeniorExecutiveOrIrrelevant(title: string): boolean {
  return /\b(vp|vice president|director|principal|chief|head of|counsel|payroll|chartered accountant|telecalling)\b/i.test(
    title
  );
}

const APPROVED_ATS_HOSTS = new Set([
  'boards-api.greenhouse.io',
  'api.lever.co',
  'api.ashbyhq.com',
  'remotive.com',
  'www.arbeitnow.com',
]);

const REMOTIVE_PUBLIC_FEED_URL = 'https://remotive.com/api/remote-jobs?category=software-dev&limit=40';
const ARBEITNOW_PUBLIC_FEED_URL = 'https://www.arbeitnow.com/api/job-board-api?page=1';

export function buildSourceEndpointUrl(source: JobSourceRecord): string | null {
  if (!source.enabled || !source.terms_approved) return null;
  if (source.source_type === 'greenhouse') {
    return `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(source.board_token)}/jobs?content=true`;
  }
  if (source.source_type === 'lever') {
    return `https://api.lever.co/v0/postings/${encodeURIComponent(source.board_token)}?mode=json`;
  }
  if (source.source_type === 'ashby') {
    return `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(source.board_token)}?includeCompensation=true`;
  }
  return null;
}

async function fetchJsonWithRetry(url: string, attempts = 2): Promise<unknown> {
  const urlCheck = validateSafeExternalFetchUrl(url, APPROVED_ATS_HOSTS);
  if (!urlCheck.ok) {
    throw new Error(urlCheck.detail);
  }

  let lastError: Error | null = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7500);
    try {
      const res = await fetch(urlCheck.url.toString(), {
        signal: controller.signal,
        headers: {
          'User-Agent': 'CareerPilotV1/1.0 (+official-ats-api)',
          Accept: 'application/json',
        },
      });
      if (res.status === 429 || res.status >= 500) {
        lastError = new Error(`HTTP ${res.status}`);
        clearTimeout(timeout);
        if (attempt + 1 < attempts) {
          await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
          continue;
        }
        throw lastError;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      return await res.json();
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('fetch_failed');
      if (attempt + 1 >= attempts) throw lastError;
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError ?? new Error('fetch_failed');
}

export function normalizeSourcePayload(source: JobSourceRecord, data: unknown, now = new Date().toISOString()): JobRecord[] {
  const results: JobRecord[] = [];

  if (source.source_type === 'greenhouse' && data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).jobs)) {
    const jobsArr = (data as { jobs: Record<string, unknown>[] }).jobs;
    for (const raw of jobsArr) {
      const title = String(raw.title ?? '');
      const locObj = raw.location as Record<string, unknown> | undefined;
      const locName = String(locObj?.name ?? '');
      const { keep, city } = isIndiaOrRemoteIndiaEligible(locName);
      if (!keep || isSeniorExecutiveOrIrrelevant(title)) continue;

      const desc = stripHtml(String(raw.content ?? ''));
      const skills = extractSkillsFromDescription(desc);
      const url = safeExternalHref(String(raw.absolute_url ?? ''));
      const postedAt = raw.updated_at ? String(raw.updated_at) : now;
      const requirements = extractStructuredRequirements(desc, skills);
      const legitimacy = computePostingLegitimacySignals({
        title,
        description: desc,
        url,
        source_type: 'greenhouse',
        posted_at: postedAt,
        first_seen_at: now,
        salary_text: null,
        liveness_status: 'unverified',
      });
      results.push({
        id: `gh-${source.board_token}-${String(raw.id)}`,
        source_id: source.id,
        source_name: source.name,
        source_type: 'greenhouse',
        owner_user_id: null,
        external_id: String(raw.id),
        company: source.company_name,
        title,
        description: desc || `${title} at ${source.company_name} (${locName})`,
        city,
        country: 'India',
        work_mode: inferWorkMode(`${locName} ${desc}`),
        employment_type: inferEmploymentType(title, desc),
        min_exp: 0,
        max_exp: /\bintern\b/i.test(title) ? 0 : 2,
        grad_years: [],
        degrees: [],
        branches: [],
        salary_text: null,
        url,
        posted_at: postedAt,
        last_verified_at: now,
        missed_cycles: 0,
        status: 'active',
        skills,
        canonical_fingerprint: computeCanonicalJobFingerprint(source.company_name, title, city),
        first_seen_at: postedAt,
        liveness_status: 'unverified',
        requirements,
        legitimacy_signals: legitimacy.signals,
      });
      if (results.length >= 15) break;
    }
  } else if (source.source_type === 'lever' && Array.isArray(data)) {
    for (const raw of data as Record<string, unknown>[]) {
      const title = String(raw.text ?? '');
      const categories = (raw.categories ?? {}) as Record<string, unknown>;
      const locName = String(categories.location ?? '');
      const { keep, city } = isIndiaOrRemoteIndiaEligible(locName);
      if (!keep || isSeniorExecutiveOrIrrelevant(title)) continue;

      const desc = stripHtml(String(raw.descriptionPlain ?? raw.description ?? ''));
      const skills = extractSkillsFromDescription(desc);
      const url = safeExternalHref(String(raw.hostedUrl ?? ''));
      const postedAt = typeof raw.createdAt === 'number' ? new Date(raw.createdAt).toISOString() : now;
      const requirements = extractStructuredRequirements(desc, skills);
      const legitimacy = computePostingLegitimacySignals({
        title,
        description: desc,
        url,
        source_type: 'lever',
        posted_at: postedAt,
        first_seen_at: now,
        salary_text: null,
        liveness_status: 'unverified',
      });
      results.push({
        id: `lever-${source.board_token}-${String(raw.id)}`,
        source_id: source.id,
        source_name: source.name,
        source_type: 'lever',
        owner_user_id: null,
        external_id: String(raw.id),
        company: source.company_name,
        title,
        description: desc || `${title} at ${source.company_name} (${locName})`,
        city,
        country: 'India',
        work_mode: inferWorkMode(`${locName} ${String(raw.workplaceType ?? '')} ${desc}`),
        employment_type: inferEmploymentType(title, `${String(categories.commitment ?? '')} ${desc}`),
        min_exp: 0,
        max_exp: /\bintern\b/i.test(title) ? 0 : 2,
        grad_years: [],
        degrees: [],
        branches: [],
        salary_text: null,
        url,
        posted_at: postedAt,
        last_verified_at: now,
        missed_cycles: 0,
        status: 'active',
        skills,
        canonical_fingerprint: computeCanonicalJobFingerprint(source.company_name, title, city),
        first_seen_at: postedAt,
        liveness_status: 'unverified',
        requirements,
        legitimacy_signals: legitimacy.signals,
      });
      if (results.length >= 15) break;
    }
  } else if (source.source_type === 'ashby' && data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).jobs)) {
    const jobsArr = (data as { jobs: Record<string, unknown>[] }).jobs;
    for (const raw of jobsArr) {
      const title = String(raw.title ?? '');
      const locName = String(raw.location ?? '');
      const { keep, city } = isIndiaOrRemoteIndiaEligible(locName);
      if (!keep || isSeniorExecutiveOrIrrelevant(title)) continue;

      const desc = stripHtml(String(raw.descriptionPlain ?? raw.descriptionHtml ?? ''));
      const skills = extractSkillsFromDescription(desc).map((s) => ({ ...s, canonical_name: canonicalizeSkill(s.canonical_name) }));
      const url = safeExternalHref(String(raw.jobUrl ?? raw.applyUrl ?? ''));
      const postedAt = raw.publishedAt ? String(raw.publishedAt) : now;
      const requirements = extractStructuredRequirements(desc, skills);
      const legitimacy = computePostingLegitimacySignals({
        title,
        description: desc,
        url,
        source_type: 'ashby',
        posted_at: postedAt,
        first_seen_at: now,
        salary_text: null,
        liveness_status: 'unverified',
      });
      results.push({
        id: `ashby-${source.board_token}-${String(raw.id)}`,
        source_id: source.id,
        source_name: source.name,
        source_type: 'ashby',
        owner_user_id: null,
        external_id: String(raw.id),
        company: source.company_name,
        title,
        description: desc || `${title} at ${source.company_name}`,
        city,
        country: 'India',
        work_mode: raw.isRemote ? 'remote' : inferWorkMode(`${locName} ${desc}`),
        employment_type: inferEmploymentType(title, desc),
        min_exp: 0,
        max_exp: 2,
        grad_years: [],
        degrees: [],
        branches: [],
        salary_text: null,
        url,
        posted_at: postedAt,
        last_verified_at: now,
        missed_cycles: 0,
        status: 'active',
        skills,
        canonical_fingerprint: computeCanonicalJobFingerprint(source.company_name, title, city),
        first_seen_at: postedAt,
        liveness_status: 'unverified',
        requirements,
        legitimacy_signals: legitimacy.signals,
      });
      if (results.length >= 15) break;
    }
  }

  return results;
}

export function normalizeRemotiveJobs(data: unknown, now = new Date().toISOString()): JobRecord[] {
  if (!data || typeof data !== 'object' || !Array.isArray((data as Record<string, unknown>).jobs)) {
    return [];
  }
  const results: JobRecord[] = [];
  const rawJobs = (data as { jobs: Record<string, unknown>[] }).jobs;
  for (const raw of rawJobs) {
    const title = String(raw.title ?? '').trim();
    const company = String(raw.company_name ?? '').trim();
    if (!title || !company || isSeniorExecutiveOrIrrelevant(title)) continue;

    const locName = String(raw.candidate_required_location ?? '');
    const { keep, city } = isIndiaOrRemoteIndiaEligible(locName || 'Worldwide');
    if (!keep) continue;

    const rawHtml = String(raw.description ?? '');
    const desc = stripHtml(rawHtml);
    const skills = extractSkillsFromDescription(`${title} ${desc} ${Array.isArray(raw.tags) ? raw.tags.join(' ') : ''}`);
    const url = safeExternalHref(String(raw.url ?? ''));
    const postedAt = raw.publication_date ? String(raw.publication_date) : now;
    const salaryText = typeof raw.salary === 'string' && raw.salary.trim() ? raw.salary.trim().slice(0, 80) : null;
    const requirements = extractStructuredRequirements(desc, skills);
    const legitimacy = computePostingLegitimacySignals({
      title,
      description: desc,
      url,
      source_type: 'remotive',
      posted_at: postedAt,
      first_seen_at: now,
      salary_text: salaryText,
      liveness_status: 'unverified',
    });

    results.push({
      id: `remotive-${String(raw.id ?? crypto.randomUUID())}`,
      source_id: null,
      source_name: 'Remotive · Public Remote',
      source_type: 'remotive',
      owner_user_id: null,
      external_id: String(raw.id ?? ''),
      company,
      title,
      description: desc || `${title} at ${company} (${locName || 'Remote'})`,
      city,
      country: 'India',
      work_mode: 'remote',
      employment_type: inferEmploymentType(title, `${String(raw.job_type ?? '')} ${desc}`),
      min_exp: 0,
      max_exp: /\bintern\b/i.test(title) ? 0 : 2,
      grad_years: [],
      degrees: [],
      branches: [],
      salary_text: salaryText,
      url,
      posted_at: postedAt,
      last_verified_at: now,
      missed_cycles: 0,
      status: 'active',
      skills,
      canonical_fingerprint: computeCanonicalJobFingerprint(company, title, city),
      first_seen_at: postedAt,
      liveness_status: 'unverified',
      requirements,
      legitimacy_signals: legitimacy.signals,
    });
    if (results.length >= 20) break;
  }
  return results;
}

export function normalizeArbeitnowJobs(data: unknown, now = new Date().toISOString()): JobRecord[] {
  if (!data || typeof data !== 'object' || !Array.isArray((data as Record<string, unknown>).data)) {
    return [];
  }
  const results: JobRecord[] = [];
  const rawJobs = (data as { data: Record<string, unknown>[] }).data;
  for (const raw of rawJobs) {
    const title = String(raw.title ?? '').trim();
    const company = String(raw.company_name ?? '').trim();
    if (!title || !company || isSeniorExecutiveOrIrrelevant(title)) continue;

    const locName = String(raw.location ?? '');
    const isRemote = Boolean(raw.remote);
    const indiaCheck = isIndiaOrRemoteIndiaEligible(locName);
    const regionRestricted = /\b(germany|berlin|munich|france|paris|spain|madrid|uk only|us only|europe only|eu only)\b/i.test(
      `${locName} ${title}`
    );
    if (!indiaCheck.keep && !(isRemote && !regionRestricted)) continue;

    const rawHtml = String(raw.description ?? '');
    const desc = stripHtml(rawHtml);
    const skills = extractSkillsFromDescription(`${title} ${desc} ${Array.isArray(raw.tags) ? raw.tags.join(' ') : ''}`);
    const url = safeExternalHref(String(raw.url ?? ''));
    const postedAt =
      typeof raw.created_at === 'number' ? new Date(raw.created_at * 1000).toISOString() : now;
    const requirements = extractStructuredRequirements(desc, skills);
    const legitimacy = computePostingLegitimacySignals({
      title,
      description: desc,
      url,
      source_type: 'arbeitnow',
      posted_at: postedAt,
      first_seen_at: now,
      salary_text: null,
      liveness_status: 'unverified',
    });

    results.push({
      id: `arbeitnow-${String(raw.slug ?? crypto.randomUUID()).slice(0, 80)}`,
      source_id: null,
      source_name: 'Arbeitnow · Public Board',
      source_type: 'arbeitnow',
      owner_user_id: null,
      external_id: String(raw.slug ?? ''),
      company,
      title,
      description: desc || `${title} at ${company}`,
      city: indiaCheck.city,
      country: 'India',
      work_mode: isRemote ? 'remote' : inferWorkMode(`${locName} ${desc}`),
      employment_type: inferEmploymentType(
        title,
        `${Array.isArray(raw.job_types) ? raw.job_types.join(' ') : ''} ${desc}`
      ),
      min_exp: 0,
      max_exp: /\bintern\b/i.test(title) ? 0 : 2,
      grad_years: [],
      degrees: [],
      branches: [],
      salary_text: null,
      url,
      posted_at: postedAt,
      last_verified_at: now,
      missed_cycles: 0,
      status: 'active',
      skills,
      canonical_fingerprint: computeCanonicalJobFingerprint(company, title, indiaCheck.city),
      first_seen_at: postedAt,
      liveness_status: 'unverified',
      requirements,
      legitimacy_signals: legitimacy.signals,
    });
    if (results.length >= 15) break;
  }
  return results;
}

function extractRawHtmlContactsFromSourcePayload(
  source: JobSourceRecord,
  data: unknown,
  now: string
): RecruiterContact[] {
  const found: RecruiterContact[] = [];
  if (source.source_type === 'greenhouse' && data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).jobs)) {
    for (const raw of (data as { jobs: Record<string, unknown>[] }).jobs) {
      const html = String(raw.content ?? '');
      const url = safeExternalHref(String(raw.absolute_url ?? ''));
      for (const cand of extractVerifiedHrEmailsFromContent({
        company: source.company_name,
        htmlOrText: html,
        sourceUrl: url,
      })) {
        found.push(toRecruiterContactRecord(cand, crypto.randomUUID(), null, now));
      }
    }
  } else if (source.source_type === 'lever' && Array.isArray(data)) {
    for (const raw of data as Record<string, unknown>[]) {
      const html = String(raw.description ?? raw.descriptionPlain ?? '');
      const url = safeExternalHref(String(raw.hostedUrl ?? ''));
      for (const cand of extractVerifiedHrEmailsFromContent({
        company: source.company_name,
        htmlOrText: html,
        sourceUrl: url,
      })) {
        found.push(toRecruiterContactRecord(cand, crypto.randomUUID(), null, now));
      }
    }
  } else if (source.source_type === 'ashby' && data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).jobs)) {
    for (const raw of (data as { jobs: Record<string, unknown>[] }).jobs) {
      const html = String(raw.descriptionHtml ?? raw.descriptionPlain ?? '');
      const url = safeExternalHref(String(raw.jobUrl ?? raw.applyUrl ?? ''));
      for (const cand of extractVerifiedHrEmailsFromContent({
        company: source.company_name,
        htmlOrText: html,
        sourceUrl: url,
      })) {
        found.push(toRecruiterContactRecord(cand, crypto.randomUUID(), null, now));
      }
    }
  }
  return found;
}

function extractRawHtmlContactsFromJobs(jobs: JobRecord[], now: string): RecruiterContact[] {
  const found: RecruiterContact[] = [];
  for (const job of jobs) {
    for (const cand of extractVerifiedHrEmailsFromContent({
      company: job.company,
      htmlOrText: job.description,
      sourceUrl: job.url,
      city: job.city,
    })) {
      found.push(toRecruiterContactRecord(cand, crypto.randomUUID(), null, now));
    }
  }
  return found;
}

async function safeFetchPageHtml(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ finalUrl: string; html: string } | null> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= 2; hop++) {
    const check = validateSafeExternalFetchUrl(currentUrl);
    if (!check.ok) return null;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetchImpl(check.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'CareerPilotV2/1.0 (+public-contact-discovery)',
          Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5',
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc || hop >= 2) return null;
        currentUrl = new URL(loc, check.url).toString();
        continue;
      }
      if (!res.ok) return null;

      const reader = res.body?.getReader();
      let html = '';
      if (reader) {
        let total = 0;
        const decoder = new TextDecoder('utf-8', { fatal: false });
        while (total < 256 * 1024) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          total += value.byteLength;
          html += decoder.decode(value, { stream: true });
        }
        await reader.cancel().catch(() => {});
      } else {
        html = (await res.text()).slice(0, 256 * 1024);
      }
      return { finalUrl: check.url.toString(), html };
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }
  return null;
}

export async function discoverLiveHrContactsFromJobs(
  jobs: JobRecord[],
  fetchImpl: typeof fetch = fetch
): Promise<{
  contacts: RecruiterContact[];
  checkedJobs: number;
  scannedUrls: number;
}> {
  const now = new Date().toISOString();
  const dedupMap = new Map<string, RecruiterContact>();
  const addCandidates = (
    cands: ReturnType<typeof extractVerifiedHrEmailsFromContent>,
    jobCompany: string
  ) => {
    for (const c of cands) {
      const key = `${jobCompany.toLowerCase()}::${c.email.toLowerCase()}`;
      if (!dedupMap.has(key)) {
        dedupMap.set(key, toRecruiterContactRecord(c, crypto.randomUUID(), null, now));
      }
    }
  };

  // Deduplicate by company + job url so we check distinct hiring employers efficiently
  const seenCompanies = new Set<string>();
  const prioritizedJobs: JobRecord[] = [];
  for (const job of jobs) {
    const coKey = job.company.trim().toLowerCase();
    if (!seenCompanies.has(coKey)) {
      seenCompanies.add(coKey);
      prioritizedJobs.push(job);
    }
    if (prioritizedJobs.length >= 12) break;
  }

  let scannedUrls = 0;
  for (const job of prioritizedJobs) {
    // 1. Check job description already persisted
    addCandidates(
      extractVerifiedHrEmailsFromContent({
        company: job.company,
        htmlOrText: job.description,
        sourceUrl: job.url,
        city: job.city,
      }),
      job.company
    );

    // 2. Live-fetch public ATS posting or company link (SSRF-guarded)
    if (job.url && scannedUrls < 10) {
      scannedUrls++;
      const page = await safeFetchPageHtml(job.url, fetchImpl);
      if (page) {
        const pageCands = extractVerifiedHrEmailsFromContent({
          company: job.company,
          htmlOrText: page.html,
          sourceUrl: page.finalUrl,
          city: job.city,
        });
        addCandidates(pageCands, job.company);

        // If no email was directly on the ATS listing, check at most 1 linked official company/career page
        if (pageCands.length === 0 && scannedUrls < 10) {
          const companyLinks = extractCompanyLinksFromHtml(page.html, page.finalUrl);
          if (companyLinks[0]) {
            scannedUrls++;
            const coPage = await safeFetchPageHtml(companyLinks[0], fetchImpl);
            if (coPage) {
              addCandidates(
                extractVerifiedHrEmailsFromContent({
                  company: job.company,
                  htmlOrText: coPage.html,
                  sourceUrl: coPage.finalUrl,
                  city: job.city,
                }),
                job.company
              );
            }
          }
        }
      }
    }
  }

  return {
    contacts: Array.from(dedupMap.values()),
    checkedJobs: prioritizedJobs.length,
    scannedUrls,
  };
}

const CLOSED_PHRASES_RE =
  /job not found|no longer accepting applications|position has been filled|listing has expired|job has been closed|this role is no longer open|requisition is closed|the job you are looking for is no longer open/i;

export async function verifyJobUrlLiveness(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch
): Promise<{
  status: JobLivenessStatus;
  http_status: number | null;
  detail: string;
  checked_at: string;
}> {
  const checkedAt = new Date().toISOString();
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= 2; hop++) {
    const check = validateSafeExternalFetchUrl(currentUrl);
    if (!check.ok) {
      return {
        status: 'unreachable',
        http_status: null,
        detail: `SSRF guard blocked URL: ${check.detail}`,
        checked_at: checkedAt,
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetchImpl(check.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'CareerPilotV2/1.0 (+job-liveness-check)',
          Accept: 'text/html,application/json;q=0.9,*/*;q=0.5',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location || hop >= 2) {
          return {
            status: 'unreachable',
            http_status: res.status,
            detail: `Exceeded redirect hops or missing redirect location (HTTP ${res.status}).`,
            checked_at: checkedAt,
          };
        }
        currentUrl = new URL(location, check.url).toString();
        continue;
      }

      if (res.status === 404 || res.status === 410) {
        return {
          status: 'closed',
          http_status: res.status,
          detail: `Listing URL returned HTTP ${res.status} (position closed or removed).`,
          checked_at: checkedAt,
        };
      }

      if (res.status >= 500) {
        return {
          status: 'unreachable',
          http_status: res.status,
          detail: `Target server returned transient HTTP ${res.status}.`,
          checked_at: checkedAt,
        };
      }

      // Bounded 256 KB body read to inspect closed-posting markers
      const reader = res.body?.getReader();
      let collected = '';
      if (reader) {
        let total = 0;
        const decoder = new TextDecoder('utf-8', { fatal: false });
        while (total < 256 * 1024) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          total += value.byteLength;
          collected += decoder.decode(value, { stream: true });
          if (CLOSED_PHRASES_RE.test(collected)) {
            await reader.cancel().catch(() => {});
            return {
              status: 'closed',
              http_status: res.status,
              detail: 'Page content indicates applications are closed or the role has been filled.',
              checked_at: checkedAt,
            };
          }
        }
      } else {
        const text = (await res.text()).slice(0, 256 * 1024);
        if (CLOSED_PHRASES_RE.test(text)) {
          return {
            status: 'closed',
            http_status: res.status,
            detail: 'Page content indicates applications are closed or the role has been filled.',
            checked_at: checkedAt,
          };
        }
      }

      if (res.ok) {
        return {
          status: 'live',
          http_status: res.status,
          detail: `Verified active page (HTTP ${res.status}).`,
          checked_at: checkedAt,
        };
      }

      return {
        status: 'unreachable',
        http_status: res.status,
        detail: `Unexpected HTTP ${res.status} while checking job URL.`,
        checked_at: checkedAt,
      };
    } catch (err) {
      return {
        status: 'unreachable',
        http_status: null,
        detail: err instanceof Error ? err.message.slice(0, 140) : 'Network timeout checking URL.',
        checked_at: checkedAt,
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  return {
    status: 'unreachable',
    http_status: null,
    detail: 'Unable to verify external URL.',
    checked_at: checkedAt,
  };
}

export async function probeAtsBoardSource(
  params: {
    source_type: 'greenhouse' | 'lever' | 'ashby';
    board_token: string;
    company_name: string;
  },
  fetcher: (url: string) => Promise<unknown> = fetchJsonWithRetry
): Promise<{ ok: boolean; india_jobs_count: number; error?: string }> {
  const dummy: JobSourceRecord = {
    id: `${params.source_type}-${params.board_token}`,
    source_type: params.source_type,
    name: `${params.source_type} · ${params.company_name}`,
    board_token: params.board_token,
    company_name: params.company_name,
    terms_url:
      params.source_type === 'greenhouse'
        ? 'https://www.greenhouse.io/legal'
        : params.source_type === 'lever'
        ? 'https://www.lever.co/terms-of-service/'
        : 'https://www.ashbyhq.com/terms',
    terms_approved: true,
    enabled: true,
    consecutive_failures: 0,
    last_success_at: null,
    last_error: null,
  };
  const endpoint = buildSourceEndpointUrl(dummy);
  if (!endpoint) return { ok: false, india_jobs_count: 0, error: 'Unsupported ATS source type.' };
  try {
    const data = await fetcher(endpoint);
    const jobs = normalizeSourcePayload(dummy, data);
    return { ok: true, india_jobs_count: jobs.length };
  } catch (err) {
    return {
      ok: false,
      india_jobs_count: 0,
      error: err instanceof Error ? err.message.slice(0, 140) : 'Board probe failed.',
    };
  }
}

export async function runIngestionCycle(
  repo: CareerRepository,
  triggerMode: IngestionRunRecord['trigger_mode'] = 'manual',
  fetcher?: (url: string) => Promise<unknown>
): Promise<{
  fetched: number;
  inserted: number;
  updated: number;
  expired: number;
  contacts_discovered: number;
  sources_checked: IngestionRunRecord['sources_json'];
  ran_at: string;
}> {
  const startedAt = new Date().toISOString();
  const hasCustomFetcher = typeof fetcher === 'function';
  const activeFetcher = fetcher ?? fetchJsonWithRetry;

  const sources = (await repo.listJobSources()).filter(
    (s) => s.enabled && s.terms_approved && s.consecutive_failures < 10
  );
  const collected: JobRecord[] = [];
  const extractedContacts: RecruiterContact[] = [];
  const sourcesChecked: IngestionRunRecord['sources_json'] = [];
  const successfulSourceIds: string[] = [];

  const settled = await Promise.allSettled(
    sources.map(async (source) => {
      const t0 = Date.now();
      const endpoint = buildSourceEndpointUrl(source);
      if (!endpoint) return { source, jobs: [] as JobRecord[], contacts: [] as RecruiterContact[], latencyMs: 0 };
      const payload = await activeFetcher(endpoint);
      const jobs = normalizeSourcePayload(source, payload, startedAt);
      const contacts = extractRawHtmlContactsFromSourcePayload(source, payload, startedAt);
      return { source, jobs, contacts, latencyMs: Date.now() - t0 };
    })
  );

  for (let i = 0; i < settled.length; i++) {
    const source = sources[i];
    const outcome = settled[i];
    if (outcome.status === 'fulfilled') {
      const count = outcome.value.jobs.length;
      sourcesChecked.push({
        id: source.id,
        name: source.name,
        status: count > 0 ? 'ok' : 'empty',
        count,
      });
      successfulSourceIds.push(source.id);
      collected.push(...outcome.value.jobs);
      extractedContacts.push(...outcome.value.contacts);
      await repo.updateJobSourceHealth(source.id, true, null, {
        yieldCount: count,
        latencyMs: outcome.value.latencyMs,
      });
    } else {
      const msg = outcome.reason instanceof Error ? outcome.reason.message : 'fetch_failed';
      sourcesChecked.push({
        id: source.id,
        name: source.name,
        status: 'error',
        count: 0,
        error: msg.slice(0, 120),
      });
      await repo.updateJobSourceHealth(source.id, false, msg.slice(0, 200), {
        yieldCount: 0,
      });
    }
  }

  // Also fetch permitted public JSON job feeds (Remotive & Arbeitnow) during real network syncs
  if (!hasCustomFetcher) {
    const publicFeeds = [
      { id: 'public-remotive', name: 'Remotive · Public Remote', url: REMOTIVE_PUBLIC_FEED_URL, normalizer: normalizeRemotiveJobs },
      { id: 'public-arbeitnow', name: 'Arbeitnow · Public Board', url: ARBEITNOW_PUBLIC_FEED_URL, normalizer: normalizeArbeitnowJobs },
    ];
    const feedSettled = await Promise.allSettled(
      publicFeeds.map(async (feed) => {
        const payload = await fetchJsonWithRetry(feed.url, 1);
        const jobs = feed.normalizer(payload, startedAt);
        const contacts = extractRawHtmlContactsFromJobs(jobs, startedAt);
        return { feed, jobs, contacts };
      })
    );
    for (let i = 0; i < feedSettled.length; i++) {
      const feed = publicFeeds[i];
      const out = feedSettled[i];
      if (out.status === 'fulfilled') {
        sourcesChecked.push({
          id: feed.id,
          name: feed.name,
          status: out.value.jobs.length > 0 ? 'ok' : 'empty',
          count: out.value.jobs.length,
        });
        collected.push(...out.value.jobs);
        extractedContacts.push(...out.value.contacts);
      } else {
        const msg = out.reason instanceof Error ? out.reason.message : 'fetch_failed';
        sourcesChecked.push({
          id: feed.id,
          name: feed.name,
          status: 'error',
          count: 0,
          error: msg.slice(0, 120),
        });
      }
    }
  }

  const { inserted, updated, expired } = await repo.upsertIngestedJobs(collected, successfulSourceIds);

  let contactsDiscovered = 0;
  if (extractedContacts.length > 0) {
    try {
      const cRes = await repo.upsertExtractedContacts(extractedContacts);
      contactsDiscovered = cRes.inserted;
    } catch {
      // Non-fatal if contact persistence table is temporarily unavailable
    }
  }

  // Record automated link-validity quality check for ingested items lacking safe URL
  for (const job of collected) {
    if (!job.url) {
      await repo.recordQualityCheck({
        id: crypto.randomUUID(),
        target_type: 'job',
        target_id: job.id,
        check_name: 'external_apply_url_present',
        passed: false,
        detail: 'Missing safe http/https apply URL.',
        checked_at: startedAt,
      });
    }
  }

  const finishedAt = new Date().toISOString();
  await repo.recordIngestionRun({
    id: crypto.randomUUID(),
    trigger_mode: triggerMode,
    fetched_count: collected.length,
    inserted_count: inserted,
    updated_count: updated,
    expired_count: expired,
    sources_json: sourcesChecked,
    started_at: startedAt,
    finished_at: finishedAt,
  });

  return {
    fetched: collected.length,
    inserted,
    updated,
    expired,
    contacts_discovered: contactsDiscovered,
    sources_checked: sourcesChecked,
    ran_at: finishedAt,
  };
}

const activeWarmups = new WeakMap<CareerRepository, Promise<void>>();

export async function ensureLiveJobsWarmup(repo: CareerRepository): Promise<void> {
  const existing = activeWarmups.get(repo);
  if (existing) {
    return existing;
  }

  const task = (async () => {
    try {
      const count = await repo.countPublicActiveJobs();
      if (count === 0) {
        await runIngestionCycle(repo, 'scheduled_internal');
      }
    } catch {
      // Non-fatal: app stays functional if external network or DB schema is not ready
    } finally {
      activeWarmups.delete(repo);
    }
  })();

  activeWarmups.set(repo, task);
  return task;
}
