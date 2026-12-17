import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  Check,
  ExternalLink,
  Flag,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { JobCardView, JobRecord, ReportTargetType } from '../types.ts';
import type { ProfileBundle } from '../lib/api.ts';
import { api } from '../lib/api.ts';
import { formatSkillName } from '../lib/matching.ts';

function formatShortDate(iso: string | null): string {
  if (!iso) return 'Unknown date';
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [jobsRes, appsRes] = await Promise.all([
        api.listJobs({ sort: 'match' }),
        api.listApplications(),
      ]);
      setJobs(jobsRes.items);
      setAppsCount(appsRes.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace summary.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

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
              onClick={() => navigate('/app/paste-job')}
              className="px-4 py-2.5 rounded-xl text-sm font-medium border border-[#DDE0DA] dark:border-[#30332F] whitespace-nowrap"
            >
              Paste Job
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
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">No active jobs found yet.</p>
            <button
              type="button"
              onClick={() => navigate('/app/paste-job')}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
            >
              Paste a Job Description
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
                    {job.source_name} · Last checked {formatShortDate(job.last_verified_at)}
                  </p>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    <div className="font-mono tabular-nums text-xl font-bold text-[#1F6F5C] dark:text-[#5CC2A7]">
                      {job.score !== null ? `${job.score}/100` : 'N/A'}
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
  const [sort, setSort] = useState(initialParams.get('sort') ?? 'match');

  const [jobs, setJobs] = useState<JobCardView[]>([]);
  const [loading, setLoading] = useState(true);
  const [ingesting, setIngesting] = useState(false);
  const [ingestSummary, setIngestSummary] = useState<string | null>(null);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Sync filters to URL query params (M07-A1)
  useEffect(() => {
    const sp = new URLSearchParams();
    if (q) sp.set('q', q);
    if (city) sp.set('city', city);
    if (workMode) sp.set('work_mode', workMode);
    if (empType) sp.set('employment_type', empType);
    if (sort && sort !== 'match') sp.set('sort', sort);
    const qs = sp.toString();
    const nextUrl = `/app/jobs${qs ? `?${qs}` : ''}`;
    window.history.replaceState({}, '', nextUrl);
  }, [q, city, workMode, empType, sort]);

  const fetchJobs = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listJobs({ q, city, work_mode: workMode, employment_type: empType, sort });
      setJobs(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load job feed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchJobs();
    }, 180);
    return () => clearTimeout(t);
  }, [q, city, workMode, empType, sort]);

  const handleIngest = async () => {
    setIngesting(true);
    setIngestSummary(null);
    try {
      const res = await api.ingestLiveJobs();
      setIngestSummary(
        `Synced ${res.sources_checked.length} permitted boards: ${res.inserted} new, ${res.updated} updated.`
      );
      await fetchJobs();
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
            Scores reflect fit to listed requirements (match-1.0), separate from eligibility.
          </p>
        </div>
        <button
          type="button"
          disabled={ingesting}
          onClick={handleIngest}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] hover:border-[#1F6F5C] dark:hover:border-[#5CC2A7] whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${ingesting ? 'animate-spin' : ''}`} />
          <span>{ingesting ? 'Syncing ATS Boards...' : 'Sync Live ATS Boards'}</span>
        </button>
      </div>

      {ingestSummary && (
        <div className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#F1F2EF] dark:bg-[#1C1E1C] px-4 py-3 text-xs text-[#1B1D1B] dark:text-[#ECEDEA]">
          {ingestSummary}
        </div>
      )}

      {/* Search & Filters */}
      <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 text-[#5D625D] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search roles, companies, or skills"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search role, company, or skill..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
          />
        </div>
        <select
          aria-label="Filter by city"
          value={city}
          onChange={(e) => setCity(e.target.value)}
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
          onChange={(e) => setWorkMode(e.target.value)}
          className="px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
        >
          <option value="">All modes</option>
          <option value="remote">Remote</option>
          <option value="hybrid">Hybrid</option>
          <option value="onsite">Onsite</option>
        </select>
        <select
          aria-label="Sort jobs"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
        >
          <option value="match">Sort: Best Match</option>
          <option value="recent">Sort: Most Recent</option>
        </select>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200 flex items-center justify-between gap-4">
          <span>{error}</span>
          <button type="button" onClick={fetchJobs} className="underline text-xs font-semibold">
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
              onClick={() => navigate('/app/paste-job')}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
            >
              Paste a job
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
                    {job.source_name} · Last checked {formatShortDate(job.last_verified_at)}
                    {job.application_status ? ` · Status: ${job.application_status.replace(/_/g, ' ')}` : ''}
                  </p>
                </div>

                <div className="sm:text-right shrink-0">
                  <div className="font-mono tabular-nums text-2xl font-bold text-[#1F6F5C] dark:text-[#5CC2A7]">
                    {job.score !== null ? `${job.score}/100` : 'Not enough info'}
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
                  Listed skills: {job.skills.map((s) => `${formatSkillName(s.name)}${s.required ? '' : ' (pref)'}`).join(' · ')}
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
                  {job.url && (
                    <a
                      href={job.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[#5D625D] dark:text-[#A5AAA4] hover:underline"
                    >
                      <span>Original</span>
                      <ExternalLink className="w-3 h-3" />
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
  const [loading, setLoading] = useState(true);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    api
      .getJob(jobId)
      .then(setJob)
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
              {job.source_name} · Last checked {formatShortDate(job.last_verified_at)}
            </p>
          </div>

          <div className="sm:text-right shrink-0">
            <div className="font-mono tabular-nums text-3xl font-bold text-[#1F6F5C] dark:text-[#5CC2A7]">
              {job.score !== null ? `${job.score}/100` : 'Not enough info'}
            </div>
            <div className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
              Fit to listed requirements · {job.eligibility}
            </div>
          </div>
        </div>

        {job.reasons.length > 0 && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 text-xs space-y-1">
            <p className="font-semibold flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5" /> Eligibility notice
            </p>
            {job.reasons.map((r) => (
              <p key={r}>{r}</p>
            ))}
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
          {job.url && (
            <a
              href={job.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-[#DDE0DA] dark:border-[#30332F]"
            >
              <span>Open Original Listing</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
        </div>
      </div>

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
        <h1 className="font-display text-2xl font-bold tracking-tight">Paste a Job Description</h1>
        <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
          Private to your account (&ldquo;Added by you&rdquo;). Confirm extracted skills before scoring.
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
