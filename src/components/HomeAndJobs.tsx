import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  Check,
  Clock,
  ExternalLink,
  Flag,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  FollowUpRecord,
  JobCardView,
  JobEvaluationRecord,
  JobRecord,
  ReportTargetType,
} from '../types.ts';
import type { ProfileBundle } from '../lib/api.ts';
import { ApiError, api } from '../lib/api.ts';
import { formatSkillName } from '../lib/matching.ts';
import { safeExternalHref } from '../lib/urlSafety.ts';

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return 'Unknown date';
  try {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return 'Unknown date';
    return parsed.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function formatCheckedLabel(job: Pick<JobRecord, 'last_verified_at' | 'posted_at'>): string | null {
  const iso = job.last_verified_at || job.posted_at;
  if (!iso) return null;
  const formatted = formatShortDate(iso);
  return formatted === 'Unknown date' ? null : `Last checked ${formatted}`;
}

function formatJobScore(job: Pick<JobCardView, 'score' | 'match'>): string {
  const raw =
    typeof job.score === 'number'
      ? job.score
      : typeof job.match?.score === 'number'
        ? job.match.score
        : null;
  return raw !== null && Number.isFinite(raw) ? `${raw}/100` : 'Not enough info';
}

function formatWorkMode(mode: JobRecord['work_mode']): string {
  if (mode === 'remote') return 'Remote';
  if (mode === 'hybrid') return 'Hybrid';
  if (mode === 'onsite') return 'Onsite';
  return 'Mode unlisted';
}

function formatEmpType(emp: JobRecord['employment_type']): string {
  if (emp === 'internship') return 'Internship';
  if (emp === 'full_time') return 'Full-time';
  return 'Type unlisted';
}

export function HomeView({
  profileBundle,
  navigate,
}: {
  profileBundle: ProfileBundle | null;
  navigate: (path: string) => void;
}) {
  const [jobs, setJobs] = useState<JobCardView[]>([]);
  const [appsCount, setAppsCount] = useState<number>(0);
  const [followUps, setFollowUps] = useState<FollowUpRecord[]>([]);
  const [followUpBusyId, setFollowUpBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [jobsRes, appsRes, fupRes] = await Promise.all([
        api.listJobs({ sort: 'match', dedup: true }),
        api.listApplications(),
        api.listFollowUps().catch(() => ({ items: [] as FollowUpRecord[] })),
      ]);
      setJobs(jobsRes.items);
      setAppsCount(appsRes.total);
      setFollowUps(fupRes.items.filter((f) => f.status === 'pending' || f.status === 'snoozed'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace summary.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSyncLive = async () => {
    setSyncing(true);
    setError(null);
    try {
      await api.ingestLiveJobs();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sync live job boards.');
    } finally {
      setSyncing(false);
    }
  };

  const handleFollowUpAction = async (
    id: string,
    action: { status?: 'completed' | 'dismissed'; snooze_days?: number }
  ) => {
    setFollowUpBusyId(id);
    try {
      await api.updateFollowUp(id, action);
      setFollowUps((prev) =>
        action.status
          ? prev.filter((f) => f.id !== id)
          : prev.map((f) => (f.id === id ? { ...f, status: 'snoozed' } : f))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update follow-up.');
    } finally {
      setFollowUpBusyId(null);
    }
  };

  const profile = profileBundle?.profile;
  const skillsCount = profileBundle?.skills.length ?? 0;
  const entriesCount = profileBundle?.entries.length ?? 0;

  const gaps: string[] = [];
  if (skillsCount === 0) gaps.push('Add and confirm your technical skills so match scores can be computed.');
  if (entriesCount === 0) gaps.push('Add at least one project or internship to unlock evidence-backed drafts.');
  if (!profile?.grad_year || !profile?.degree) gaps.push('Confirm your degree and graduation year for eligibility checks.');

  return (
    <div className="space-y-8">
      {/* Greeting & Quick Summary */}
      <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold tracking-tight">
              Hello, {profile?.full_name || 'Candidate'}
            </h1>
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
              {profile?.headline || 'Confirm your resume facts and explore matched fresher roles across India.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/app/jobs')}
              className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] whitespace-nowrap"
            >
              Browse Jobs
            </button>
            <button
              type="button"
              onClick={() => navigate('/app/outreach')}
              className="px-4 py-2.5 rounded-xl text-sm font-medium border border-[#DDE0DA] dark:border-[#30332F] whitespace-nowrap"
            >
              Recruiter Outreach
            </button>
          </div>
        </div>

        {/* Real Stats Grid (Zero shows zero, tabular-nums) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-[#DDE0DA] dark:border-[#30332F]">
          <div>
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">Confirmed skills</p>
            <p className="font-mono tabular-nums text-2xl font-bold mt-0.5">{skillsCount}</p>
          </div>
          <div>
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">Projects &amp; exp</p>
            <p className="font-mono tabular-nums text-2xl font-bold mt-0.5">{entriesCount}</p>
          </div>
          <div>
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">Active jobs</p>
            <p className="font-mono tabular-nums text-2xl font-bold mt-0.5">{jobs.length}</p>
          </div>
          <div>
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">Tracked applications</p>
            <p className="font-mono tabular-nums text-2xl font-bold mt-0.5">{appsCount}</p>
          </div>
        </div>
      </section>

      {/* Profile Gaps */}
      {gaps.length > 0 && (
        <section className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-5 space-y-2">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-sm font-semibold">Profile gaps to resolve</h2>
            <button
              type="button"
              onClick={() => navigate('/app/profile')}
              className="text-xs font-semibold text-[#1F6F5C] dark:text-[#5CC2A7] hover:underline"
            >
              Update profile
            </button>
          </div>
          <ul className="text-sm text-[#5D625D] dark:text-[#A5AAA4] space-y-1 list-disc list-inside">
            {gaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Follow-ups Due (CareerPilot V2) */}
      <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-sm font-bold flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
            <span>Follow-ups Due ({followUps.length})</span>
          </h2>
          <button
            type="button"
            onClick={() => navigate('/app/applications')}
            className="text-xs font-medium text-[#1F6F5C] dark:text-[#5CC2A7] hover:underline"
          >
            View Applications
          </button>
        </div>
        {followUps.length === 0 ? (
          <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
            No follow-ups scheduled yet. Follow-ups are created automatically when you confirm submitting an application (+3d / +7d) or sending outreach (+5d).
          </p>
        ) : (
          <div className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
            {followUps.slice(0, 5).map((f) => (
              <div key={f.id} className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-sm font-semibold">
                    {f.company}
                    {f.role_title ? ` · ${f.role_title}` : ''}
                  </p>
                  <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                    Step {f.cadence_step} · Due {formatShortDate(f.due_at)} · {f.suggested_note}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={followUpBusyId === f.id}
                    onClick={() => void handleFollowUpAction(f.id, { status: 'completed' })}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
                  >
                    Complete
                  </button>
                  <button
                    type="button"
                    disabled={followUpBusyId === f.id}
                    onClick={() => void handleFollowUpAction(f.id, { snooze_days: 3 })}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
                  >
                    Snooze 3d
                  </button>
                  <button
                    type="button"
                    disabled={followUpBusyId === f.id}
                    onClick={() => void handleFollowUpAction(f.id, { status: 'dismissed' })}
                    className="px-2.5 py-1.5 rounded-lg text-xs text-[#5D625D] hover:text-red-600"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Top Matches */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold tracking-tight">Top Matched Roles</h2>
          <button
            type="button"
            onClick={() => navigate('/app/jobs')}
            className="inline-flex items-center gap-1 text-sm font-medium text-[#1F6F5C] dark:text-[#5CC2A7] hover:underline"
          >
            <span>View all</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-28 rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#F1F2EF] dark:bg-[#1C1E1C] animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-300 dark:border-red-800 p-5 flex items-center justify-between gap-4">
            <span className="text-sm text-red-700 dark:text-red-300">{error}</span>
            <button type="button" onClick={load} className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F]">
              Retry
            </button>
          </div>
        ) : jobs.length === 0 ? (
          <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] p-8 text-center space-y-3">
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">No active jobs synced yet.</p>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSyncLive()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing Live Jobs...' : 'Sync Live Jobs'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {jobs.slice(0, 3).map((job) => (
              <div
                key={job.id}
                className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => navigate(`/app/jobs/${job.id}`)}
                    className="text-left font-display text-base font-semibold hover:text-[#1F6F5C] dark:hover:text-[#5CC2A7] transition-colors"
                  >
                    {job.title}
                  </button>
                  <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                    {job.company} · {job.city || 'India'} · {formatWorkMode(job.work_mode)} · {formatEmpType(job.employment_type)}
                  </p>
                  <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                    {job.source_name}
                    {formatCheckedLabel(job) ? ` · ${formatCheckedLabel(job)}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <div className="text-right">
                    <div className="font-mono tabular-nums text-xl font-bold text-[#1F6F5C] dark:text-[#5CC2A7]">
                      {formatJobScore(job)}
                    </div>
                    <div className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                      {job.eligibility === 'eligible'
                        ? 'Eligible'
                        : job.eligibility === 'not_eligible'
                          ? 'Not eligible'
                          : 'Check eligibility'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/app/jobs/${job.id}`)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F] hover:border-[#1F6F5C] dark:hover:border-[#5CC2A7]"
                  >
                    Inspect
                  </button>
                  {safeExternalHref(job.url) && (
                    <a
                      href={safeExternalHref(job.url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] whitespace-nowrap"
                    >
                      <span>Apply on Site</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function JobsFeedView({
  navigate,
  onOpenReport,
}: {
  navigate: (path: string) => void;
  onOpenReport: (targetType: ReportTargetType, targetId: string, label: string) => void;
}) {
  const initialParams = new URLSearchParams(window.location.search);
  const [q, setQ] = useState(initialParams.get('q') ?? '');
  const [city, setCity] = useState(initialParams.get('city') ?? '');
  const [workMode, setWorkMode] = useState(initialParams.get('work_mode') ?? '');
  const [empType, setEmpType] = useState(initialParams.get('employment_type') ?? '');
  const [maxAgeDays, setMaxAgeDays] = useState(initialParams.get('max_age_days') ?? '');
  const [dedup, setDedup] = useState(initialParams.get('dedup') !== '0');
  const [sort, setSort] = useState(initialParams.get('sort') ?? 'match');

  const [jobs, setJobs] = useState<JobCardView[]>([]);
  const [page, setPage] = useState(1);
  const [totalJobs, setTotalJobs] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [ingesting, setIngesting] = useState(false);
  const [ingestSummary, setIngestSummary] = useState<string | null>(null);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const didAutoSyncRef = useRef(false);

  // Sync filters to URL query params (M07-A1)
  useEffect(() => {
    const sp = new URLSearchParams();
    if (q) sp.set('q', q);
    if (city) sp.set('city', city);
    if (workMode) sp.set('work_mode', workMode);
    if (empType) sp.set('employment_type', empType);
    if (maxAgeDays) sp.set('max_age_days', maxAgeDays);
    if (!dedup) sp.set('dedup', '0');
    if (sort && sort !== 'match') sp.set('sort', sort);
    if (page > 1) sp.set('page', String(page));
    const qs = sp.toString();
    const nextUrl = `/app/jobs${qs ? `?${qs}` : ''}`;
    window.history.replaceState({}, '', nextUrl);
  }, [q, city, workMode, empType, maxAgeDays, dedup, sort, page]);

  const fetchJobs = async (targetPage = page) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listJobs({
        q,
        city,
        work_mode: workMode,
        employment_type: empType,
        max_age_days: maxAgeDays,
        dedup,
        sort,
        page: targetPage,
        page_size: 12,
      });
      setJobs(res.items);
      setTotalJobs(res.total);
      setHasMore(res.has_more);
      if (
        res.total === 0 &&
        !didAutoSyncRef.current &&
        !q &&
        !city &&
        !workMode &&
        !empType &&
        !maxAgeDays
      ) {
        didAutoSyncRef.current = true;
        void handleIngest();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load job feed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchJobs(page);
    }, 180);
    return () => clearTimeout(t);
  }, [q, city, workMode, empType, maxAgeDays, dedup, sort, page]);

  const handleIngest = async () => {
    setIngesting(true);
    setIngestSummary(null);
    try {
      const res = await api.ingestLiveJobs();
      const boardsCount = (res.sources_checked ?? res.sources_json ?? []).length;
      const insertedCount = res.inserted ?? res.inserted_count ?? 0;
      const updatedCount = res.updated ?? res.updated_count ?? 0;
      const contactsCount = res.contacts_discovered ?? 0;
      setIngestSummary(
        `Synced ${boardsCount} live job boards: ${insertedCount} new roles, ${updatedCount} refreshed${
          contactsCount > 0 ? `, ${contactsCount} verified HR contacts extracted` : ''
        }.`
      );
      await fetchJobs(1);
      setPage(1);
    } catch (err) {
      setIngestSummary(err instanceof Error ? err.message : 'Sync failed; existing jobs preserved.');
    } finally {
      setIngesting(false);
    }
  };

  const handleSave = async (jobId: string) => {
    setBusyJobId(jobId);
    try {
      await api.saveApplication(jobId);
      await fetchJobs();
    } finally {
      setBusyJobId(null);
    }
  };

  const handlePrepare = async (job: JobCardView) => {
    if (job.application_id && job.application_status && job.application_status !== 'saved') {
      navigate(`/app/applications/${job.application_id}`);
      return;
    }
    setBusyJobId(job.id);
    setError(null);
    try {
      const app = await api.prepareKit(job.id);
      navigate(`/app/applications/${app.id}`);
    } catch (err) {
      // If AI unavailable, still save/open application so manual workflow works (M09-A4)
      const saved = await api.saveApplication(job.id);
      setError(err instanceof Error ? err.message : 'AI kit unavailable; opened application tracker.');
      navigate(`/app/applications/${saved.id}`);
    } finally {
      setBusyJobId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Matched Job Feed</h1>
          <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
            Live postings synced across Greenhouse, Lever, Ashby, Remotive &amp; Arbeitnow, ranked against your confirmed resume.
          </p>
        </div>
        <button
          type="button"
          disabled={ingesting}
          onClick={handleIngest}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] hover:border-[#1F6F5C] dark:hover:border-[#5CC2A7] whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${ingesting ? 'animate-spin' : ''}`} />
          <span>{ingesting ? 'Syncing Live Jobs...' : 'Sync Live Jobs'}</span>
        </button>
      </div>

      {ingestSummary && (
        <div className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#F1F2EF] dark:bg-[#1C1E1C] px-4 py-3 text-xs text-[#1B1D1B] dark:text-[#ECEDEA]">
          {ingestSummary}
        </div>
      )}

      {/* Search & Filters */}
      <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-[#5D625D] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search roles, companies, or skills"
              value={q}
              onChange={(e) => {
                setPage(1);
                setQ(e.target.value);
              }}
              placeholder="Search role, company, or skill..."
              className="w-full pl-9 pr-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
            />
          </div>
          <select
            aria-label="Filter by city"
            value={city}
            onChange={(e) => {
              setPage(1);
              setCity(e.target.value);
            }}
            className="px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
          >
            <option value="">All cities</option>
            <option value="Bengaluru">Bengaluru</option>
            <option value="Pune">Pune</option>
            <option value="Mumbai">Mumbai</option>
            <option value="Hyderabad">Hyderabad</option>
          </select>
          <select
            aria-label="Filter by work mode"
            value={workMode}
            onChange={(e) => {
              setPage(1);
              setWorkMode(e.target.value);
            }}
            className="px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
          >
            <option value="">All modes</option>
            <option value="remote">Remote</option>
            <option value="hybrid">Hybrid</option>
            <option value="onsite">Onsite</option>
          </select>
          <select
            aria-label="Filter by freshness"
            value={maxAgeDays}
            onChange={(e) => {
              setPage(1);
              setMaxAgeDays(e.target.value);
            }}
            className="px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
          >
            <option value="">All dates</option>
            <option value="7">Fresh (&le; 7d)</option>
            <option value="14">Recent (&le; 14d)</option>
            <option value="30">Last 30d</option>
          </select>
          <select
            aria-label="Sort jobs"
            value={sort}
            onChange={(e) => {
              setPage(1);
              setSort(e.target.value);
            }}
            className="px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
          >
            <option value="match">Sort: Best Match</option>
            <option value="recent">Sort: Most Recent</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#5D625D] dark:text-[#A5AAA4]">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={dedup}
              onChange={(e) => {
                setPage(1);
                setDedup(e.target.checked);
              }}
              className="h-3.5 w-3.5 accent-[#1F6F5C]"
            />
            <span>Deduplicate cross-board reposts</span>
          </label>
          <span className="font-mono tabular-nums">{totalJobs} active listing(s)</span>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200 flex items-center justify-between gap-4">
          <span>{error}</span>
          <button type="button" onClick={() => void fetchJobs(page)} className="underline text-xs font-semibold">
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-36 rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#F1F2EF] dark:bg-[#1C1E1C] animate-pulse" />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-10 text-center space-y-3">
          <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
            No active jobs match your current filters.
          </p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setQ('');
                setCity('');
                setWorkMode('');
                setEmpType('');
              }}
              className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F]"
            >
              Clear filters
            </button>
            <button
              type="button"
              disabled={ingesting}
              onClick={handleIngest}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${ingesting ? 'animate-spin' : ''}`} />
              <span>{ingesting ? 'Syncing...' : 'Sync Live Jobs'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => (
            <article
              key={job.id}
              className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => navigate(`/app/jobs/${job.id}`)}
                    className="text-left font-display text-lg font-bold tracking-tight hover:text-[#1F6F5C] dark:hover:text-[#5CC2A7]"
                  >
                    {job.title}
                  </button>
                  <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                    {job.company} · {job.city || 'India'} · {formatWorkMode(job.work_mode)} · {formatEmpType(job.employment_type)}
                    {job.salary_text ? ` · ${job.salary_text}` : ''}
                  </p>
                  <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                    {job.source_name}
                    {formatCheckedLabel(job) ? ` · ${formatCheckedLabel(job)}` : ''}
                    {job.freshness_age_days != null ? ` · ${job.freshness_age_days}d old` : ''}
                    {job.liveness_status && job.liveness_status !== 'unverified'
                      ? ` · Link: ${job.liveness_status}`
                      : ''}
                    {job.alternate_sources && job.alternate_sources.length > 1
                      ? ` · Also on ${job.alternate_sources.map((s) => s.source_name).join(', ')}`
                      : ''}
                    {job.application_status ? ` · Status: ${job.application_status.replace(/_/g, ' ')}` : ''}
                  </p>
                </div>

                <div className="sm:text-right shrink-0">
                  <div className="font-mono tabular-nums text-2xl font-bold text-[#1F6F5C] dark:text-[#5CC2A7]">
                    {formatJobScore(job)}
                  </div>
                  <div
                    className={`text-xs font-medium ${
                      job.eligibility === 'not_eligible'
                        ? 'text-red-700 dark:text-red-300'
                        : 'text-[#5D625D] dark:text-[#A5AAA4]'
                    }`}
                  >
                    {job.eligibility === 'eligible'
                      ? 'Eligible'
                      : job.eligibility === 'not_eligible'
                        ? 'Not eligible'
                        : 'Eligibility unknown'}
                  </div>
                </div>
              </div>

              {job.skills.length > 0 && (
                <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                  Listed skills: {job.skills.map((s) => `${formatSkillName(s.canonical_name || s.name)}${s.required ? '' : ' (pref)'}`).join(' · ')}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#DDE0DA] dark:border-[#30332F]">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyJobId === job.id}
                    onClick={() => void handlePrepare(job)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] whitespace-nowrap"
                  >
                    {busyJobId === job.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>{job.application_id && job.application_status !== 'saved' ? 'Open Kit' : 'Prepare Kit'}</span>
                  </button>

                  {!job.application_id ? (
                    <button
                      type="button"
                      disabled={busyJobId === job.id}
                      onClick={() => void handleSave(job.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1F6F5C] dark:text-[#5CC2A7] px-2">
                      <Check className="w-3.5 h-3.5" /> Saved
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => navigate(`/app/jobs/${job.id}`)}
                    className="px-3.5 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
                  >
                    Breakdown
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  {safeExternalHref(job.url) && (
                    <a
                      href={safeExternalHref(job.url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#1F6F5C] text-[#1F6F5C] dark:border-[#5CC2A7] dark:text-[#5CC2A7] hover:bg-[#1F6F5C]/10 whitespace-nowrap"
                    >
                      <span>Apply on Site</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenReport('job', job.id, `${job.title} at ${job.company}`)}
                    className="inline-flex items-center gap-1 text-xs text-[#5D625D] dark:text-[#A5AAA4] hover:text-red-600"
                  >
                    <Flag className="w-3 h-3" />
                    <span>Report</span>
                  </button>
                </div>
              </div>
            </article>
          ))}

          <div className="flex items-center justify-between pt-2 text-xs text-[#5D625D] dark:text-[#A5AAA4]">
            <span>
              Page <span className="font-mono font-semibold">{page}</span> · {totalJobs} active listing(s)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-xl border border-[#DDE0DA] dark:border-[#30332F] disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={!hasMore}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 rounded-xl border border-[#DDE0DA] dark:border-[#30332F] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>

          <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4] pt-2">
            Found an external job elsewhere?{' '}
            <button
              type="button"
              onClick={() => navigate('/app/paste-job')}
              className="text-[#1F6F5C] dark:text-[#5CC2A7] font-medium hover:underline"
            >
              Score an external job description
            </button>
          </p>
        </div>
      )}
    </div>
  );
}

export function JobDetailView({
  jobId,
  navigate,
  onOpenReport,
}: {
  jobId: string;
  navigate: (path: string) => void;
  onOpenReport: (targetType: ReportTargetType, targetId: string, label: string) => void;
}) {
  const [job, setJob] = useState<JobCardView | null>(null);
  const [evaluation, setEvaluation] = useState<JobEvaluationRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [preparing, setPreparing] = useState(false);
  const [verifyingLiveness, setVerifyingLiveness] = useState(false);
  const [livenessMsg, setLivenessMsg] = useState<string | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [evalWarning, setEvalWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    setLivenessMsg(null);
    setEvalWarning(null);
    api
      .getJob(jobId)
      .then((res) => {
        setJob(res);
        setEvaluation(res.evaluation ?? null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load job detail.'))
      .finally(() => setLoading(false));
  }, [jobId]);

  const handlePrepare = async () => {
    if (!job) return;
    setPreparing(true);
    setError(null);
    try {
      const app = await api.prepareKit(job.id);
      navigate(`/app/applications/${app.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not prepare kit.');
    } finally {
      setPreparing(false);
    }
  };

  const handleVerifyLiveness = async () => {
    if (!job) return;
    setVerifyingLiveness(true);
    setLivenessMsg(null);
    try {
      const res = await api.verifyJobLiveness(job.id);
      setJob((prev) =>
        prev
          ? {
              ...prev,
              liveness_status: res.status,
              liveness_checked_at: res.checked_at,
            }
          : prev
      );
      setLivenessMsg(`${res.status.toUpperCase()} — ${res.detail}`);
    } catch (err) {
      setLivenessMsg(err instanceof Error ? err.message : 'Unable to verify external URL.');
    } finally {
      setVerifyingLiveness(false);
    }
  };

  const handleRunDeepEval = async () => {
    if (!job) return;
    setEvaluating(true);
    setEvalWarning(null);
    try {
      const res = await api.evaluateJobDeep(job.id);
      setEvaluation(res.evaluation);
      if (res.persisted === false) {
        setEvalWarning(
          'Deep evaluation shown for this session. Run supabase/migrations/002_careerpilot_v2.sql in Supabase SQL Editor to store A–H evaluations.'
        );
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'schema_not_initialized') {
        setEvalWarning(
          'Apply supabase/migrations/002_careerpilot_v2.sql in Supabase SQL Editor to store A–H evaluations.'
        );
      } else {
        setEvalWarning(err instanceof Error ? err.message : 'Deep evaluation failed.');
      }
    } finally {
      setEvaluating(false);
    }
  };

  if (loading) {
    return <div className="h-64 rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#F1F2EF] dark:bg-[#1C1E1C] animate-pulse" />;
  }

  if (error || !job) {
    return (
      <div className="rounded-2xl border border-red-300 dark:border-red-800 p-6 space-y-3">
        <p className="text-sm text-red-700 dark:text-red-300">{error || 'Job not found.'}</p>
        <button type="button" onClick={() => navigate('/app/jobs')} className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F]">
          Back to Jobs
        </button>
      </div>
    );
  }

  const match = job.match;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/app/jobs')}
          className="text-sm text-[#5D625D] dark:text-[#A5AAA4] hover:underline"
        >
          Back to Job Feed
        </button>
        <button
          type="button"
          onClick={() => onOpenReport('job', job.id, `${job.title} at ${job.company}`)}
          className="inline-flex items-center gap-1.5 text-xs text-[#5D625D] dark:text-[#A5AAA4] hover:text-red-600"
        >
          <Flag className="w-3.5 h-3.5" /> Report issue
        </button>
      </div>

      {/* Header Card */}
      <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold tracking-tight">{job.title}</h1>
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
              {job.company} · {job.city || 'India'} · {formatWorkMode(job.work_mode)} · {formatEmpType(job.employment_type)}
              {job.salary_text ? ` · ${job.salary_text}` : ''}
            </p>
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
              {job.source_name}
              {formatCheckedLabel(job) ? ` · ${formatCheckedLabel(job)}` : ''}
              {job.freshness_age_days != null ? ` · ${job.freshness_age_days}d old` : ''}
              {job.liveness_status ? ` · Link status: ${job.liveness_status}` : ''}
              {job.evaluation_confidence ? ` · Confidence: ${job.evaluation_confidence}` : ''}
            </p>
          </div>

          <div className="sm:text-right shrink-0">
            <div className="font-mono tabular-nums text-3xl font-bold text-[#1F6F5C] dark:text-[#5CC2A7]">
              {formatJobScore(job)}
            </div>
            <div className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
              Fit to listed requirements · {job.eligibility}
            </div>
          </div>
        </div>

        {(job.reasons.length > 0 || (job.advisories && job.advisories.length > 0)) && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 text-xs space-y-1">
            <p className="font-semibold flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5" /> Eligibility &amp; Constraint Advisories
            </p>
            {job.reasons.map((r) => (
              <p key={r}>{r}</p>
            ))}
            {job.advisories?.map((a) => (
              <p key={a.code}>{a.message}</p>
            ))}
          </div>
        )}

        {job.legitimacy_signals && job.legitimacy_signals.length > 0 && (
          <div className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312] p-3.5 text-xs space-y-1.5">
            <p className="font-semibold flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#1F6F5C] dark:text-[#5CC2A7]" />
              <span>Posting Legitimacy Audit</span>
            </p>
            {job.legitimacy_signals.map((sig) => (
              <p
                key={sig.code}
                className={sig.severity === 'risk' ? 'text-red-700 dark:text-red-300 font-medium' : 'text-[#5D625D] dark:text-[#A5AAA4]'}
              >
                <span className="font-semibold text-[#1B1D1B] dark:text-[#ECEDEA]">{sig.label}:</span> {sig.detail}
              </p>
            ))}
          </div>
        )}

        {livenessMsg && (
          <div className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#F1F2EF] dark:bg-[#121312] px-3.5 py-2 text-xs">
            {livenessMsg}
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={preparing}
            onClick={handlePrepare}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
          >
            {preparing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{preparing ? 'Drafting Kit with AI...' : 'Prepare Application Kit'}</span>
          </button>
          <button
            type="button"
            disabled={evaluating}
            onClick={() => void handleRunDeepEval()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-[#1F6F5C] text-[#1F6F5C] dark:border-[#5CC2A7] dark:text-[#5CC2A7]"
          >
            {evaluating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{evaluating ? 'Evaluating A–H...' : evaluation ? 'Re-run Deep Evaluation (A–H)' : 'Run Deep Evaluation (A–H)'}</span>
          </button>
          {job.url && (
            <button
              type="button"
              disabled={verifyingLiveness}
              onClick={() => void handleVerifyLiveness()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-[#DDE0DA] dark:border-[#30332F]"
            >
              {verifyingLiveness ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span>Verify Live Link</span>
            </button>
          )}
          {safeExternalHref(job.url) && (
            <a
              href={safeExternalHref(job.url)!}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-[#1F6F5C] text-[#1F6F5C] dark:border-[#5CC2A7] dark:text-[#5CC2A7] hover:bg-[#1F6F5C]/10"
            >
              <span>Apply on Company Site</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
        </div>
      </div>

      {evalWarning && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          {evalWarning}
        </div>
      )}

      {/* Structured Deep Evaluation (Blocks A–H) */}
      {evaluation && (
        <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DDE0DA] dark:border-[#30332F] pb-4">
            <div>
              <h2 className="font-display text-lg font-bold">Structured Deep Evaluation (Blocks A–H)</h2>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Provenance: {evaluation.provenance.replace(/_/g, ' ')} · Confidence: {evaluation.confidence}
              </p>
            </div>
            <div className="text-right">
              <div className="font-mono tabular-nums text-2xl font-bold text-[#1F6F5C] dark:text-[#5CC2A7]">
                {evaluation.grade_1_to_5}/5
              </div>
              <p className="text-xs uppercase font-semibold tracking-wider text-[#5D625D] dark:text-[#A5AAA4]">
                {evaluation.verdict.replace(/_/g, ' ')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-4 space-y-1.5">
              <p className="font-semibold text-sm">A · Role Summary</p>
              <p className="text-[#5D625D] dark:text-[#A5AAA4]">
                {evaluation.blocks.block_a_role_summary.archetype} · {evaluation.blocks.block_a_role_summary.domain} · {evaluation.blocks.block_a_role_summary.seniority_alignment}
              </p>
              <p>{evaluation.blocks.block_a_role_summary.tldr}</p>
            </div>

            <div className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-4 space-y-1.5">
              <p className="font-semibold text-sm">B · CV Strengths &amp; Gaps</p>
              <p className="font-medium">Strengths ({evaluation.blocks.block_b_cv_match.strengths.length})</p>
              <ul className="list-disc list-inside text-[#5D625D] dark:text-[#A5AAA4] space-y-0.5">
                {evaluation.blocks.block_b_cv_match.strengths.slice(0, 3).map((s, idx) => (
                  <li key={idx}>{s.requirement}: &ldquo;{s.evidence_quote}&rdquo;</li>
                ))}
              </ul>
              {evaluation.blocks.block_b_cv_match.gaps.length > 0 && (
                <p className="pt-1 text-amber-800 dark:text-amber-300">
                  Gaps: {evaluation.blocks.block_b_cv_match.gaps.map((g) => `${g.missing_skill} (${g.severity})`).join(', ')}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-4 space-y-1.5">
              <p className="font-semibold text-sm">C · Level &amp; Positioning Strategy</p>
              <p className="text-[#5D625D] dark:text-[#A5AAA4]">Level: {evaluation.blocks.block_c_level_strategy.role_level}</p>
              <p>{evaluation.blocks.block_c_level_strategy.positioning_advice}</p>
            </div>

            <div className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-4 space-y-1.5">
              <p className="font-semibold text-sm">D · Compensation Research</p>
              <p className="font-medium">{evaluation.blocks.block_d_comp_research.compensation_text}</p>
              <p className="text-[#5D625D] dark:text-[#A5AAA4]">
                {evaluation.blocks.block_d_comp_research.provenance} · {evaluation.blocks.block_d_comp_research.notes}
              </p>
            </div>

            <div className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-4 space-y-1.5">
              <p className="font-semibold text-sm">E · CV Personalization Plan</p>
              <p>{evaluation.blocks.block_e_cv_personalization.summary_angle}</p>
              <p className="text-[#5D625D] dark:text-[#A5AAA4]">
                Keywords: {evaluation.blocks.block_e_cv_personalization.keywords_to_highlight.join(', ') || 'Core skills'}
              </p>
            </div>

            <div className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-4 space-y-1.5">
              <p className="font-semibold text-sm">F · Interview Preview</p>
              <p>Rounds: {evaluation.blocks.block_f_interview_preview.likely_rounds.join(' → ')}</p>
              <p className="text-[#5D625D] dark:text-[#A5AAA4]">
                Focus: {evaluation.blocks.block_f_interview_preview.focus_topics.join(', ')}
              </p>
            </div>

            <div className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-4 space-y-1.5">
              <p className="font-semibold text-sm">G · Posting Legitimacy Audit</p>
              <p>Risk level: <span className="font-semibold uppercase">{evaluation.blocks.block_g_legitimacy_audit.risk_level}</span></p>
              <p className="text-[#5D625D] dark:text-[#A5AAA4]">{evaluation.blocks.block_g_legitimacy_audit.liveness_note}</p>
            </div>

            <div className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-4 space-y-1.5">
              <p className="font-semibold text-sm">H · Draft Gate &amp; Action</p>
              <p className="font-medium capitalize">
                {evaluation.blocks.block_h_draft_gate.recommended_action.replace(/_/g, ' ')}
              </p>
              <p className="text-[#5D625D] dark:text-[#A5AAA4]">{evaluation.blocks.block_h_draft_gate.rationale}</p>
            </div>
          </div>
        </section>
      )}

      {/* Deterministic Breakdown & Evidence */}
      {match && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <h2 className="font-display text-base font-bold">
              Match Breakdown ({match.algorithm_version})
            </h2>
            {match.breakdown.length === 0 ? (
              <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                Not enough listed skills to compute a numeric breakdown.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#DDE0DA] dark:border-[#30332F] text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                    <th className="text-left py-2 font-medium">Dimension</th>
                    <th className="text-right py-2 font-medium">Weight</th>
                    <th className="text-right py-2 font-medium">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
                  {match.breakdown.map((b) => (
                    <tr key={b.dimension}>
                      <td className="py-2.5 capitalize">{b.dimension.replace(/_/g, ' ')}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{b.weight}%</td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold">
                        {b.points.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div className="pt-2 space-y-1.5 text-xs">
              <p>
                <span className="font-semibold">Matched skills:</span>{' '}
                {match.matched_skills.length
                  ? match.matched_skills.map(formatSkillName).join(', ')
                  : 'None yet'}
              </p>
              <p>
                <span className="font-semibold">Missing skills:</span>{' '}
                {match.missing_skills.length
                  ? match.missing_skills.map(formatSkillName).join(', ')
                  : 'None'}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <h2 className="font-display text-base font-bold">Confirmed Resume Evidence</h2>
            {match.evidence.length === 0 ? (
              <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                No project or experience entries explicitly mention the matched skills yet.
              </p>
            ) : (
              <ul className="space-y-3 text-sm">
                {Object.values(
                  match.evidence.reduce<
                    Record<string, { entry_id: string; source: string; quote: string; skills: string[] }>
                  >((acc, ev) => {
                    if (!acc[ev.entry_id]) {
                      acc[ev.entry_id] = {
                        entry_id: ev.entry_id,
                        source: ev.source,
                        quote: ev.quote,
                        skills: [formatSkillName(ev.skill)],
                      };
                    } else {
                      acc[ev.entry_id].skills.push(formatSkillName(ev.skill));
                    }
                    return acc;
                  }, {})
                ).map((group) => (
                  <li key={group.entry_id} className="border-b border-[#DDE0DA] dark:border-[#30332F] pb-3 last:border-0 last:pb-0">
                    <p className="font-medium capitalize">
                      {group.source} · {group.skills.join(', ')}
                    </p>
                    <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4] mt-1">
                      &ldquo;{group.quote}&rdquo;
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Atomic Requirements vs Confirmed Proof Matrix (Feature B2) */}
      {job.requirement_proofs && job.requirement_proofs.length > 0 && (
        <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <h2 className="font-display text-base font-bold">Requirements vs Confirmed Profile Proof</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#DDE0DA] dark:border-[#30332F] text-[#5D625D] dark:text-[#A5AAA4]">
                  <th className="text-left py-2 font-medium">Requirement</th>
                  <th className="text-left py-2 font-medium">Priority</th>
                  <th className="text-left py-2 font-medium">Status</th>
                  <th className="text-left py-2 font-medium">Matched Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
                {job.requirement_proofs.map((rp) => (
                  <tr key={rp.requirement.id}>
                    <td className="py-2.5 pr-3 max-w-md">{rp.requirement.text}</td>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-[#5D625D] dark:text-[#A5AAA4]">
                      {rp.requirement.kind === 'must_have' ? 'Must-have' : 'Nice-to-have'}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap font-mono font-semibold uppercase">
                      <span
                        className={
                          rp.status === 'met'
                            ? 'text-[#1F6F5C] dark:text-[#5CC2A7]'
                            : rp.status === 'partial'
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-red-700 dark:text-red-300'
                        }
                      >
                        {rp.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-[#5D625D] dark:text-[#A5AAA4]">
                      {rp.matched_facts.length > 0
                        ? rp.matched_facts[0].text
                        : rp.missing_skills.length > 0
                          ? `Missing: ${rp.missing_skills.map(formatSkillName).join(', ')}`
                          : 'No explicit quote linked'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Description */}
      <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-3">
        <h2 className="font-display text-base font-bold">Role Description</h2>
        <div className="text-sm text-[#1B1D1B] dark:text-[#ECEDEA] whitespace-pre-line leading-relaxed">
          {job.description}
        </div>
      </div>
    </div>
  );
}

export function PasteJobView({ navigate }: { navigate: (path: string) => void }) {
  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');

  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [extracted, setExtracted] = useState<{
    skills: { name: string; required: boolean }[];
    grad_years: number[];
    degrees: string[];
    branches: string[];
    min_exp: number | null;
    work_mode: JobRecord['work_mode'];
    employment_type: JobRecord['employment_type'];
  } | null>(null);
  const [newSkill, setNewSkill] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (description.trim().length < 200 || description.trim().length > 20000) {
      setError('Paste between 200 and 20,000 characters of the job description.');
      return;
    }
    setExtracting(true);
    try {
      const res = await api.extractPastedJob({ title, company, description });
      setExtracted(res.extracted);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to extract job details.');
    } finally {
      setExtracting(false);
    }
  };

  const handleSave = async () => {
    if (!extracted) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.savePastedJob({
        title,
        company,
        description,
        url: url || undefined,
        city: city || undefined,
        work_mode: extracted.work_mode,
        employment_type: extracted.employment_type,
        skills: extracted.skills,
        grad_years: extracted.grad_years,
        degrees: extracted.degrees,
        branches: extracted.branches,
        min_exp: extracted.min_exp,
      });
      navigate(`/app/jobs/${res.job.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save pasted job.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Score an External Job URL</h1>
        <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
          Found a role outside our synced job boards? Paste the listing here to score fit against your confirmed resume (stays private to you).
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      <form onSubmit={handleExtract} className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pj-title" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
              Job Title
            </label>
            <input
              id="pj-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Junior Backend Engineer"
              className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
            />
          </div>
          <div>
            <label htmlFor="pj-company" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
              Company
            </label>
            <input
              id="pj-company"
              required
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="e.g. Zerodha"
              className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
            />
          </div>
          <div>
            <label htmlFor="pj-city" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
              City
            </label>
            <input
              id="pj-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Bengaluru"
              className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
            />
          </div>
          <div>
            <label htmlFor="pj-url" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
              Original URL (optional)
            </label>
            <input
              id="pj-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://company.com/careers/role"
              className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="pj-desc" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
            Job Description (200–20,000 characters · currently {description.trim().length})
          </label>
          <textarea
            id="pj-desc"
            rows={7}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Paste the full job description including requirements and qualifications..."
            className="w-full px-3.5 py-2.5 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
          />
        </div>

        <button
          type="submit"
          disabled={extracting}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
        >
          {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          <span>{extracting ? 'Extracting Requirements...' : 'Extract Skills & Review'}</span>
        </button>
      </form>

      {extracted && (
        <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <h2 className="font-display text-base font-bold">Confirm Extracted Skills Before Scoring</h2>

          <div className="flex flex-wrap gap-2">
            {extracted.skills.map((sk, idx) => (
              <div
                key={`${sk.name}-${idx}`}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312] text-xs"
              >
                <span className="font-medium">{sk.name}</span>
                <button
                  type="button"
                  onClick={() =>
                    setExtracted({
                      ...extracted,
                      skills: extracted.skills.map((s, i) =>
                        i === idx ? { ...s, required: !s.required } : s
                      ),
                    })
                  }
                  className="text-[#1F6F5C] dark:text-[#5CC2A7] underline"
                >
                  {sk.required ? 'Required' : 'Preferred'}
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${sk.name}`}
                  onClick={() =>
                    setExtracted({
                      ...extracted,
                      skills: extracted.skills.filter((_, i) => i !== idx),
                    })
                  }
                  className="text-[#5D625D] hover:text-red-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={newSkill}
              onChange={(e) => setNewSkill(e.target.value)}
              placeholder="Add skill manually..."
              className="flex-1 px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
            />
            <button
              type="button"
              onClick={() => {
                if (newSkill.trim()) {
                  setExtracted({
                    ...extracted,
                    skills: [...extracted.skills, { name: newSkill.trim(), required: true }],
                  });
                  setNewSkill('');
                }
              }}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-sm font-medium border border-[#DDE0DA] dark:border-[#30332F]"
            >
              <Plus className="w-4 h-4" /> Add
            </button>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            <span>Save Private Job &amp; Calculate Match</span>
          </button>
        </div>
      )}
    </div>
  );
}
