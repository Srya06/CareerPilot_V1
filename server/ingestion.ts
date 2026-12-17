import type { EmploymentType, JobRecord, JobSkill, WorkMode } from '../src/types.ts';
import { SKILL_ALIASES, canonicalizeSkill, formatSkillName } from '../src/lib/matching.ts';

export interface PermittedJobSource {
  id: string;
  type: 'greenhouse' | 'lever' | 'ashby' | 'remotive' | 'arbeitnow' | 'himalayas';
  name: string;
  board_token: string;
  company_name: string;
  terms_url: string;
}

// Verified live public internet job boards & ATS APIs (no API keys required, real active postings)
export const PERMITTED_PUBLIC_SOURCES: PermittedJobSource[] = [
  {
    id: 'ashby-sarvam',
    type: 'ashby',
    name: 'Ashby · Sarvam AI',
    board_token: 'sarvam',
    company_name: 'Sarvam AI',
    terms_url: 'https://www.ashbyhq.com/terms',
  },
  {
    id: 'gh-razorpay',
    type: 'greenhouse',
    name: 'Greenhouse · Razorpay',
    board_token: 'razorpaysoftwareprivatelimited',
    company_name: 'Razorpay',
    terms_url: 'https://www.greenhouse.io/legal',
  },
  {
    id: 'gh-groww',
    type: 'greenhouse',
    name: 'Greenhouse · Groww',
    board_token: 'groww',
    company_name: 'Groww',
    terms_url: 'https://www.greenhouse.io/legal',
  },
  {
    id: 'lever-cred',
    type: 'lever',
    name: 'Lever · CRED',
    board_token: 'cred',
    company_name: 'CRED',
    terms_url: 'https://www.lever.co/terms-of-service/',
  },
  {
    id: 'lever-meesho',
    type: 'lever',
    name: 'Lever · Meesho',
    board_token: 'meesho',
    company_name: 'Meesho',
    terms_url: 'https://www.lever.co/terms-of-service/',
  },
  {
    id: 'lever-paytm',
    type: 'lever',
    name: 'Lever · Paytm',
    board_token: 'paytm',
    company_name: 'Paytm',
    terms_url: 'https://www.lever.co/terms-of-service/',
  },
  {
    id: 'gh-rubrik',
    type: 'greenhouse',
    name: 'Greenhouse · Rubrik',
    board_token: 'rubrik',
    company_name: 'Rubrik',
    terms_url: 'https://www.greenhouse.io/legal',
  },
  {
    id: 'gh-stripe',
    type: 'greenhouse',
    name: 'Greenhouse · Stripe',
    board_token: 'stripe',
    company_name: 'Stripe',
    terms_url: 'https://www.greenhouse.io/legal',
  },
  {
    id: 'remotive-feed',
    type: 'remotive',
    name: 'Remotive Live Feed',
    board_token: 'software-dev',
    company_name: 'Remotive',
    terms_url: 'https://remotive.com/terms-of-service',
  },
  {
    id: 'arbeitnow-feed',
    type: 'arbeitnow',
    name: 'Arbeitnow Live Feed',
    board_token: 'all',
    company_name: 'Arbeitnow',
    terms_url: 'https://www.arbeitnow.com/legal',
  },
  {
    id: 'himalayas-feed',
    type: 'himalayas',
    name: 'Himalayas Live Feed',
    board_token: 'all',
    company_name: 'Himalayas',
    terms_url: 'https://himalayas.app/terms',
  },
];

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
  if (/\bonsite\b|\bon-site\b|\bin-office\b|\bbengaluru\b|\bbangalore\b|\bmumbai\b|\bpune\b|\bhyderabad\b|\bnoida\b|\bgurugram\b/.test(l)) {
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

export interface IngestionRunSummary {
  fetched: number;
  inserted: number;
  updated: number;
  sources_checked: { name: string; status: 'ok' | 'error' | 'empty'; count: number }[];
  ran_at: string;
}

export async function fetchPermittedSourceJobs(source: PermittedJobSource): Promise<JobRecord[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7500);
  const now = new Date().toISOString();

  try {
    let url = '';
    if (source.type === 'greenhouse') {
      url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(source.board_token)}/jobs?content=true`;
    } else if (source.type === 'lever') {
      url = `https://api.lever.co/v0/postings/${encodeURIComponent(source.board_token)}?mode=json`;
    } else if (source.type === 'ashby') {
      url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(source.board_token)}?includeCompensation=true`;
    } else if (source.type === 'remotive') {
      url = `https://remotive.com/api/remote-jobs?limit=30`;
    } else if (source.type === 'arbeitnow') {
      url = `https://www.arbeitnow.com/api/job-board-api`;
    } else {
      url = `https://himalayas.app/jobs/api?limit=30`;
    }

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AICareerCompanion/1.0)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as unknown;
    const results: JobRecord[] = [];

    if (source.type === 'greenhouse' && data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).jobs)) {
      const jobsArr = (data as { jobs: Record<string, unknown>[] }).jobs;
      for (const raw of jobsArr) {
        const title = String(raw.title ?? '');
        const locObj = raw.location as Record<string, unknown> | undefined;
        const locName = String(locObj?.name ?? '');
        const { keep, city } = isIndiaOrRemoteIndiaEligible(locName);
        if (!keep || isSeniorExecutiveOrIrrelevant(title)) continue;

        const desc = stripHtml(String(raw.content ?? ''));
        const skills = extractSkillsFromDescription(desc);
        results.push({
          id: `gh-${source.board_token}-${String(raw.id)}`,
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
          url: String(raw.absolute_url ?? ''),
          posted_at: raw.updated_at ? String(raw.updated_at) : now,
          last_verified_at: now,
          status: 'active',
          skills,
        });
        if (results.length >= 12) break;
      }
    } else if (source.type === 'lever' && Array.isArray(data)) {
      for (const raw of data as Record<string, unknown>[]) {
        const title = String(raw.text ?? '');
        const categories = (raw.categories ?? {}) as Record<string, unknown>;
        const locName = String(categories.location ?? '');
        const { keep, city } = isIndiaOrRemoteIndiaEligible(locName);
        if (!keep || isSeniorExecutiveOrIrrelevant(title)) continue;

        const desc = stripHtml(String(raw.descriptionPlain ?? raw.description ?? ''));
        const skills = extractSkillsFromDescription(desc);
        results.push({
          id: `lever-${source.board_token}-${String(raw.id)}`,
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
          url: String(raw.hostedUrl ?? ''),
          posted_at: typeof raw.createdAt === 'number' ? new Date(raw.createdAt).toISOString() : now,
          last_verified_at: now,
          status: 'active',
          skills,
        });
        if (results.length >= 12) break;
      }
    } else if (source.type === 'ashby' && data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).jobs)) {
      const jobsArr = (data as { jobs: Record<string, unknown>[] }).jobs;
      for (const raw of jobsArr) {
        const title = String(raw.title ?? '');
        const locName = String(raw.location ?? '');
        const { keep, city } = isIndiaOrRemoteIndiaEligible(locName);
        if (!keep || isSeniorExecutiveOrIrrelevant(title)) continue;

        const desc = stripHtml(String(raw.descriptionPlain ?? raw.descriptionHtml ?? ''));
        const skills = extractSkillsFromDescription(desc);
        results.push({
          id: `ashby-${source.board_token}-${String(raw.id)}`,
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
          url: String(raw.jobUrl ?? raw.applyUrl ?? ''),
          posted_at: raw.publishedAt ? String(raw.publishedAt) : now,
          last_verified_at: now,
          status: 'active',
          skills: skills.map((s) => ({ ...s, canonical_name: canonicalizeSkill(s.canonical_name) })),
        });
        if (results.length >= 12) break;
      }
    } else if (source.type === 'remotive' && data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).jobs)) {
      const jobsArr = (data as { jobs: Record<string, unknown>[] }).jobs;
      for (const raw of jobsArr) {
        const title = String(raw.title ?? '');
        const locName = String(raw.candidate_required_location ?? '');
        const { keep, city } = isIndiaOrRemoteIndiaEligible(locName);
        if (!keep || isSeniorExecutiveOrIrrelevant(title)) continue;

        const desc = stripHtml(String(raw.description ?? ''));
        const skills = extractSkillsFromDescription(`${title} ${desc}`);
        if (skills.length === 0) continue;
        results.push({
          id: `remotive-${String(raw.id)}`,
          source_name: 'Remotive',
          source_type: 'remotive',
          owner_user_id: null,
          external_id: String(raw.id),
          company: String(raw.company_name ?? 'Remote Company'),
          title,
          description: desc.slice(0, 4000),
          city,
          country: locName.toLowerCase().includes('india') ? 'India' : 'Worldwide Remote',
          work_mode: 'remote',
          employment_type: inferEmploymentType(title, String(raw.job_type ?? '')),
          min_exp: 0,
          max_exp: 2,
          grad_years: [],
          degrees: [],
          branches: [],
          salary_text: raw.salary ? String(raw.salary) : null,
          url: String(raw.url ?? ''),
          posted_at: raw.publication_date ? String(raw.publication_date) : now,
          last_verified_at: now,
          status: 'active',
          skills,
        });
        if (results.length >= 10) break;
      }
    } else if (source.type === 'arbeitnow' && data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).data)) {
      const jobsArr = (data as { data: Record<string, unknown>[] }).data;
      for (const raw of jobsArr) {
        const title = String(raw.title ?? '');
        const isRemote = Boolean(raw.remote);
        const locName = String(raw.location ?? '');
        if (!isRemote && !isIndiaOrRemoteIndiaEligible(locName).keep) continue;
        if (isSeniorExecutiveOrIrrelevant(title)) continue;

        const desc = stripHtml(String(raw.description ?? ''));
        const skills = extractSkillsFromDescription(`${title} ${desc}`);
        if (skills.length < 2) continue;
        results.push({
          id: `arbeitnow-${String(raw.slug ?? results.length)}`,
          source_name: 'Arbeitnow',
          source_type: 'arbeitnow',
          owner_user_id: null,
          external_id: String(raw.slug ?? results.length),
          company: String(raw.company_name ?? 'Company'),
          title,
          description: desc.slice(0, 4000),
          city: null,
          country: isRemote ? 'Remote' : locName,
          work_mode: isRemote ? 'remote' : inferWorkMode(desc),
          employment_type: inferEmploymentType(title, desc),
          min_exp: 0,
          max_exp: 2,
          grad_years: [],
          degrees: [],
          branches: [],
          salary_text: null,
          url: String(raw.url ?? ''),
          posted_at: typeof raw.created_at === 'number' ? new Date(raw.created_at * 1000).toISOString() : now,
          last_verified_at: now,
          status: 'active',
          skills,
        });
        if (results.length >= 10) break;
      }
    } else if (source.type === 'himalayas' && data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).jobs)) {
      const jobsArr = (data as { jobs: Record<string, unknown>[] }).jobs;
      for (const raw of jobsArr) {
        const title = String(raw.title ?? '');
        const restrictions = Array.isArray(raw.locationRestrictions) ? (raw.locationRestrictions as string[]) : [];
        const openToIndia =
          restrictions.length === 0 ||
          restrictions.some((r) => /india|apac|worldwide|anywhere|global|ind/i.test(String(r)));
        if (!openToIndia || isSeniorExecutiveOrIrrelevant(title)) continue;

        const desc = stripHtml(String(raw.description ?? raw.excerpt ?? ''));
        const skills = extractSkillsFromDescription(`${title} ${desc}`);
        if (skills.length === 0) continue;
        results.push({
          id: `himalayas-${String(raw.guid ?? raw.slug ?? results.length)}`.slice(0, 80),
          source_name: 'Himalayas',
          source_type: 'himalayas',
          owner_user_id: null,
          external_id: String(raw.guid ?? raw.slug ?? results.length),
          company: String(raw.companyName ?? 'Remote Tech'),
          title,
          description: desc.slice(0, 4000),
          city: null,
          country: 'Remote (India eligible)',
          work_mode: 'remote',
          employment_type: inferEmploymentType(title, desc),
          min_exp: 0,
          max_exp: 2,
          grad_years: [],
          degrees: [],
          branches: [],
          salary_text: null,
          url: String(raw.applicationLink ?? raw.guid ?? ''),
          posted_at: raw.pubDate ? new Date(Number(raw.pubDate) * 1000).toISOString() : now,
          last_verified_at: now,
          status: 'active',
          skills,
        });
        if (results.length >= 10) break;
      }
    }

    return results;
  } finally {
    clearTimeout(timeout);
  }
}

export async function runLiveInternetScrape(): Promise<{
  jobs: JobRecord[];
  sources_checked: { name: string; status: 'ok' | 'error' | 'empty'; count: number }[];
}> {
  const settled = await Promise.allSettled(
    PERMITTED_PUBLIC_SOURCES.map(async (source) => {
      const jobs = await fetchPermittedSourceJobs(source);
      return { source, jobs };
    })
  );

  const collected: JobRecord[] = [];
  const sources_checked: { name: string; status: 'ok' | 'error' | 'empty'; count: number }[] = [];

  for (let i = 0; i < settled.length; i++) {
    const src = PERMITTED_PUBLIC_SOURCES[i];
    const outcome = settled[i];
    if (outcome.status === 'fulfilled') {
      const count = outcome.value.jobs.length;
      sources_checked.push({ name: src.name, status: count > 0 ? 'ok' : 'empty', count });
      collected.push(...outcome.value.jobs);
    } else {
      sources_checked.push({ name: src.name, status: 'error', count: 0 });
    }
  }

  return { jobs: collected, sources_checked };
}
