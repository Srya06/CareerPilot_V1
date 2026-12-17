import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  CheckCircle2,
  Compass,
  ExternalLink,
  FileText,
  FileUp,
  Flag,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ChatTurn,
  EmploymentType,
  JobCardView,
  OnboardingStep,
  ParsedResumePayload,
  ReportTargetType,
  WorkMode,
} from '../types.ts';
import type { MeResponse, ProfileBundle } from '../lib/api.ts';
import { api, ApiError } from '../lib/api.ts';
import { formatSkillName } from '../lib/matching.ts';

interface ConversationalCompanionProps {
  me: MeResponse;
  bundle: ProfileBundle | null;
  navigate: (path: string) => void;
  onReloadWorkspace: () => Promise<void>;
  onOpenReport: (targetType: ReportTargetType, targetId: string, label: string) => void;
}

const ROLE_OPTIONS = [
  'AI Engineer',
  'Software Engineer',
  'Data Science & Analytics',
  'Backend Engineer',
  'Full-Stack Developer',
  'Frontend Engineer',
  'ML Engineer',
];

const CITY_OPTIONS = ['Bengaluru', 'Mumbai', 'Pune', 'Hyderabad', 'Delhi NCR', 'Chennai'];

const SOURCE_CHOICES = [
  'Everywhere',
  'LinkedIn',
  'Naukri',
  'Company career sites',
];

function formatWorkMode(mode: JobCardView['work_mode']): string {
  if (mode === 'remote') return 'Remote';
  if (mode === 'hybrid') return 'Hybrid';
  if (mode === 'onsite') return 'Onsite';
  return 'Flexible';
}

export function ConversationalCompanion({
  me,
  bundle,
  navigate,
  onReloadWorkspace,
  onOpenReport,
}: ConversationalCompanionProps) {
  const step: OnboardingStep = me.onboarding_step;
  const hasConsents =
    me.consents.some((c) => c.kind === 'age_18' && !c.revoked_at) &&
    me.consents.some((c) => c.kind === 'resume_processing' && !c.revoked_at);

  const [age18Checked, setAge18Checked] = useState(hasConsents);
  const [resumeConsentChecked, setResumeConsentChecked] = useState(hasConsents);
  const [selectedSourceAnswer, setSelectedSourceAnswer] = useState<string>(
    step !== 'welcome' && step !== 'consent' && step !== 'sources' ? 'Company career sites' : ''
  );

  // Preference state
  const [fullName, setFullName] = useState(bundle?.profile.full_name ?? '');
  const [roles, setRoles] = useState<string[]>(
    bundle?.preferences.roles.length ? bundle.preferences.roles : ['AI Engineer', 'Software Engineer']
  );
  const [customRole, setCustomRole] = useState('');
  const [cities, setCities] = useState<string[]>(
    bundle?.preferences.cities.length ? bundle.preferences.cities : ['Bengaluru']
  );
  const [workModes, setWorkModes] = useState<WorkMode[]>(
    bundle?.preferences.work_modes.length ? bundle.preferences.work_modes : ['hybrid', 'remote', 'onsite']
  );
  const [employmentTypes, setEmploymentTypes] = useState<EmploymentType[]>(
    bundle?.preferences.employment_types.length
      ? bundle.preferences.employment_types
      : ['full_time', 'internship']
  );
  const [experienceBand, setExperienceBand] = useState<'fresher' | '0_1_years' | '1_2_years'>(
    bundle?.preferences.experience_band ?? 'fresher'
  );

  // Resume state
  const [uploadMode, setUploadMode] = useState<'pdf' | 'paste'>('pdf');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pastedResumeText, setPastedResumeText] = useState('');
  const [parsingResume, setParsingResume] = useState(false);
  const [pendingResumeId, setPendingResumeId] = useState<string | null>(
    bundle?.resumes.find((r) => r.parse_status === 'needs_review')?.id ?? null
  );
  const [degree, setDegree] = useState(bundle?.profile.degree ?? 'B.Tech');
  const [branch, setBranch] = useState(bundle?.profile.branch ?? 'Computer Science');
  const [gradYear, setGradYear] = useState(String(bundle?.profile.grad_year ?? 2026));
  const [parsed, setParsed] = useState<ParsedResumePayload>(() => {
    const rev = bundle?.resumes.find((r) => r.parse_status === 'needs_review')?.parsed;
    return (
      rev ?? {
        education: [],
        skills: (bundle?.skills ?? []).map((s) => ({
          name: s.name,
          category: s.category,
          evidence: s.evidence,
          confidence: s.confidence,
        })),
        projects: [],
        experience: [],
        certifications: [],
      }
    );
  });
  const [newSkillName, setNewSkillName] = useState('');

  // Feed & Chat state
  const [jobs, setJobs] = useState<JobCardView[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [scrapingJobs, setScrapingJobs] = useState(false);
  const [chatTurns, setChatTurns] = useState<ChatTurn[]>([]);
  const [composerText, setComposerText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);

  // Overlays & quick controls
  const [showFiltersModal, setShowFiltersModal] = useState(false);
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showInlineUploadModal, setShowInlineUploadModal] = useState(false);
  const [confirmAppliedJob, setConfirmAppliedJob] = useState<JobCardView | null>(null);
  const [markingApplied, setMarkingApplied] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (bundle) {
      if (bundle.profile.full_name && !fullName) setFullName(bundle.profile.full_name);
      if (bundle.preferences.roles.length) setRoles(bundle.preferences.roles);
      if (bundle.preferences.cities.length) setCities(bundle.preferences.cities);
    }
  }, [bundle]);

  const loadJobsAndChat = async () => {
    setLoadingJobs(true);
    try {
      const [jobsRes, chatRes] = await Promise.all([
        api.listJobs({ sort: 'match', q: searchQuery || undefined }),
        api.getChatHistory(),
      ]);
      setJobs(jobsRes.items);
      setChatTurns(chatRes.turns);
    } catch {
      // Non-blocking
    } finally {
      setLoadingJobs(false);
    }
  };

  useEffect(() => {
    if (me.onboarded || step === 'done') {
      void loadJobsAndChat();
    } else {
      void api.getChatHistory().then((r) => setChatTurns(r.turns)).catch(() => null);
    }
  }, [me.onboarded, step, searchQuery]);

  const toggleItem = <T extends string>(list: T[], val: T, setter: (next: T[]) => void) => {
    setter(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  const handleConfirmConsent = async () => {
    if (!age18Checked || !resumeConsentChecked) {
      setError('Please tick both 18+ age and resume consent boxes before continuing.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.grantConsent('age_18');
      await api.grantConsent('resume_processing');
      await api.updateOnboardingStep('sources');
      await onReloadWorkspace();
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save consent.');
    } finally {
      setSaving(false);
    }
  };

  const handlePickSource = async (choice: string) => {
    setSelectedSourceAnswer(choice);
    setSaving(true);
    setError(null);
    try {
      await api.updateOnboardingStep('roles');
      await onReloadWorkspace();
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to advance.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePreferences = async (advanceOnboarding: boolean) => {
    if (roles.length === 0) {
      setError('Pick at least one target role so I know what jobs to scrape.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (fullName.trim()) {
        await api.updateProfile({ full_name: fullName.trim() });
      }
      await api.updatePreferences({
        roles,
        cities,
        work_modes: workModes,
        employment_types: employmentTypes,
        experience_band: experienceBand,
      });
      if (advanceOnboarding) {
        await api.updateOnboardingStep('resume_upload');
      } else {
        setShowFiltersModal(false);
        setScrapingJobs(true);
        await api.ingestLiveJobs();
        setScrapingJobs(false);
        await loadJobsAndChat();
        setToast('Preferences updated and live job boards re-scraped.');
      }
      await onReloadWorkspace();
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSaving(false);
      setScrapingJobs(false);
    }
  };

  const handleParseResume = async () => {
    setError(null);
    if (uploadMode === 'pdf' && !selectedFile) {
      setError('Choose a PDF resume file (<= 5 MB), or switch to Paste Text.');
      return;
    }
    if (uploadMode === 'paste' && pastedResumeText.trim().length < 40) {
      setError('Paste at least 40 characters of your resume text.');
      return;
    }

    setParsingResume(true);
    try {
      const rec = (await api.uploadResume(
        uploadMode === 'pdf' ? { file: selectedFile! } : { rawText: pastedResumeText }
      )) as Awaited<ReturnType<typeof api.uploadResume>> & { extracted_name?: string | null };
      setPendingResumeId(rec.id);
      if (rec.extracted_name && !fullName.trim()) {
        setFullName(rec.extracted_name);
      }
      if (rec.parsed) {
        setParsed(rec.parsed);
        const firstEdu = rec.parsed.education[0];
        if (firstEdu?.degree) setDegree(firstEdu.degree);
        if (firstEdu?.branch) setBranch(firstEdu.branch);
        if (firstEdu?.grad_year) setGradYear(String(firstEdu.grad_year));
      }
      if (!me.onboarded) {
        await api.updateOnboardingStep('review');
        await onReloadWorkspace();
      } else {
        const firstEdu = rec.parsed?.education?.[0];
        await api.confirmResume(rec.id, {
          ...rec.parsed,
          full_name: fullName.trim() || rec.extracted_name || bundle?.profile.full_name || 'Candidate',
          degree: firstEdu?.degree ?? (degree || null),
          branch: firstEdu?.branch ?? (branch || null),
          grad_year: firstEdu?.grad_year ?? (gradYear ? Number(gradYear) : null),
        });
        setShowInlineUploadModal(false);
        setSelectedFile(null);
        setToast(`Uploaded and verified ${rec.filename} (${rec.parsed?.skills.length ?? 0} skills). Matches updated.`);
        await onReloadWorkspace();
        await loadJobsAndChat();
      }
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not parse that PDF. Try pasting your resume text or entering skills manually.'
      );
    } finally {
      setParsingResume(false);
    }
  };

  const handleSkipToReview = async () => {
    setError(null);
    setPendingResumeId(null);
    await api.updateOnboardingStep('review');
    await onReloadWorkspace();
  };

  const handleConfirmResumeAndScrape = async () => {
    const gy = gradYear ? Number(gradYear) : null;
    if (gy !== null && (Number.isNaN(gy) || gy < 2000 || gy > 2035)) {
      setError('Graduation year must be between 2000 and 2035.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        full_name: fullName.trim() || bundle?.profile.full_name || 'Candidate',
        degree: degree.trim() || null,
        branch: branch.trim() || null,
        grad_year: gy,
        experience_years: experienceBand === 'fresher' ? 0 : 1,
        education: parsed.education.length
          ? parsed.education
          : [
              {
                degree: degree.trim() || null,
                branch: branch.trim() || null,
                institution: null,
                grad_year: gy,
                evidence: 'User-confirmed education',
                confidence: 1,
              },
            ],
        skills: parsed.skills,
        projects: parsed.projects,
        experience: parsed.experience,
        certifications: parsed.certifications,
      };
      if (pendingResumeId) {
        await api.confirmResume(pendingResumeId, payload);
      } else {
        await api.manualConfirmProfile(payload);
      }
      await api.updateOnboardingStep('done');
      setScrapingJobs(true);
      await api.ingestLiveJobs();
      await onReloadWorkspace();
      await loadJobsAndChat();
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 120);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save details.');
    } finally {
      setSaving(false);
      setScrapingJobs(false);
    }
  };

  const handleScrapeNow = async () => {
    setScrapingJobs(true);
    setError(null);
    try {
      const res = await api.ingestLiveJobs();
      await loadJobsAndChat();
      setToast(`Scraped ${res.fetched} live jobs across ${res.sources_checked.filter((s) => s.status === 'ok').length} sources.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Live scraping failed.');
    } finally {
      setScrapingJobs(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = composerText.trim();
    if (!text) return;

    // If user hasn't finished onboarding yet and types roles/skills directly in composer, handle smartly!
    if (!hasConsents) {
      setError('Confirm the 18+ & privacy consent checkboxes above first.');
      return;
    }

    setSendingChat(true);
    setComposerText('');
    setError(null);
    try {
      const res = await api.sendCompanionMessage(text);
      setChatTurns(res.turns);
      if (res.action === 'open_applications') {
        navigate('/app/applications');
        return;
      }
      if (res.action === 'open_outreach') {
        navigate('/app/outreach');
        return;
      }
      if (res.action === 'open_profile') {
        navigate('/app/profile');
        return;
      }
      await onReloadWorkspace();
      await loadJobsAndChat();
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSendingChat(false);
    }
  };

  const handlePrepareKit = async (job: JobCardView) => {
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
      const saved = await api.saveApplication(job.id);
      setError(err instanceof Error ? err.message : 'Opened application tracker.');
      navigate(`/app/applications/${saved.id}`);
    } finally {
      setBusyJobId(null);
    }
  };

  const handleConfirmApplied = async () => {
    if (!confirmAppliedJob) return;
    setMarkingApplied(true);
    try {
      let appId = confirmAppliedJob.application_id;
      if (!appId) {
        const saved = await api.saveApplication(confirmAppliedJob.id);
        appId = saved.id;
      }
      await api.updateApplicationStatus(appId, 'applied', { confirmed_by_user: true });
      setConfirmAppliedJob(null);
      await loadJobsAndChat();
      setToast(`Marked ${confirmAppliedJob.company} as Applied in Applications.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update status.');
    } finally {
      setMarkingApplied(false);
    }
  };

  const reachedSources = step !== 'welcome' && step !== 'consent';
  const reachedRoles =
    step === 'roles' ||
    step === 'locations' ||
    step === 'employment' ||
    step === 'resume_upload' ||
    step === 'review' ||
    step === 'done' ||
    me.onboarded;
  const reachedResume =
    step === 'resume_upload' || step === 'review' || step === 'done' || me.onboarded;
  const reachedDone = step === 'done' || me.onboarded;

  const latestResume = bundle?.resumes.find((r) => r.is_current) ?? bundle?.resumes[0];
  const topMatchedJobs = jobs.slice(0, 8);

  const renderJobCard = (job: JobCardView) => {
    const initial = (job.company || 'J').trim().charAt(0).toUpperCase();
    const matchedNames = (job.match?.matched_skills ?? []).slice(0, 4).map(formatSkillName);
    const missingNames = (job.match?.missing_skills ?? []).slice(0, 3).map(formatSkillName);

    return (
      <article
        key={job.id}
        className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] overflow-hidden shadow-xs"
      >
        <div className="p-4 sm:p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-[#F2F0EB] dark:bg-[#272A27] border border-[#E5E2DA] dark:border-[#30332F] flex items-center justify-center font-display font-bold text-base text-[#1B1D1B] dark:text-[#ECEDEA] shrink-0">
                {initial}
              </div>
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => navigate(`/app/jobs/${job.id}`)}
                  className="text-left font-display text-base font-bold leading-snug text-[#1B1D1B] dark:text-[#ECEDEA] hover:text-[#1F6F5C] dark:hover:text-[#5CC2A7]"
                >
                  {job.title}
                </button>
                <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4] mt-0.5">
                  {job.company} · {job.city || job.country} · {formatWorkMode(job.work_mode)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="text-right">
                <span className="font-mono tabular-nums text-base font-bold text-[#1F6F5C] dark:text-[#5CC2A7]">
                  {job.score !== null ? `${job.score}/100` : 'N/A'}
                </span>
              </div>
              <button
                type="button"
                aria-label={`Report ${job.title}`}
                onClick={() => onOpenReport('job', job.id, `${job.title} at ${job.company}`)}
                className="p-1.5 rounded-full text-[#7A7E78] hover:text-red-600"
              >
                <Flag className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="text-xs text-[#5D625D] dark:text-[#A5AAA4] leading-relaxed space-y-1">
            <p className="font-medium text-[#1F6F5C] dark:text-[#5CC2A7]">
              Live Source · {job.source_name}
            </p>
            <p>
              {matchedNames.length > 0
                ? `Matches your confirmed ${matchedNames.join(', ')}.`
                : 'Open listing to review full technical requirements.'}
              {missingNames.length > 0 ? ` Missing: ${missingNames.join(', ')}.` : ''}
            </p>
          </div>

          {/* Action Bar inspired by screenshots */}
          <div className="grid grid-cols-3 gap-2 pt-2">
            <button
              type="button"
              disabled={busyJobId === job.id}
              onClick={() => void handlePrepareKit(job)}
              className="flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] text-xs font-semibold hover:opacity-95"
            >
              {busyJobId === job.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{job.application_id && job.application_status !== 'saved' ? 'Open Kit' : 'Prepare Kit'}</span>
            </button>

            {job.url ? (
              <a
                href={job.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl bg-[#F2F0EB] dark:bg-[#272A27] text-[#1B1D1B] dark:text-[#ECEDEA] text-xs font-medium hover:border-[#1F6F5C]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Show link</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => navigate(`/app/jobs/${job.id}`)}
                className="flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl bg-[#F2F0EB] dark:bg-[#272A27] text-[#1B1D1B] dark:text-[#ECEDEA] text-xs font-medium"
              >
                <span>Breakdown</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (job.application_status === 'applied') {
                  navigate(`/app/applications/${job.application_id}`);
                } else {
                  setConfirmAppliedJob(job);
                }
              }}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl text-xs font-medium ${
                job.application_status === 'applied'
                  ? 'bg-[#1F6F5C]/12 text-[#1F6F5C] dark:text-[#5CC2A7]'
                  : 'bg-[#F2F0EB] dark:bg-[#272A27] text-[#1B1D1B] dark:text-[#ECEDEA]'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              <span>{job.application_status === 'applied' ? 'Applied' : 'Mark Applied'}</span>
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="flex flex-col min-h-[calc(100vh-5rem)] md:min-h-[calc(100vh-4rem)] max-w-2xl mx-auto">
      {/* Top Companion Bar matching screenshots */}
      <div className="sticky top-0 z-10 bg-[#FAF9F6]/95 dark:bg-[#121312]/95 backdrop-blur-sm py-3 flex items-center justify-between gap-3">
        <button
          type="button"
          aria-label="Search scraped jobs"
          onClick={() => setShowSearchBar((s) => !s)}
          className="w-11 h-11 rounded-full bg-white dark:bg-[#1C1E1C] border border-[#E6E3DC] dark:border-[#30332F] flex items-center justify-center text-[#1B1D1B] dark:text-[#ECEDEA] shadow-2xs"
        >
          <Search className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center">
          <div className="w-9 h-9 rounded-full bg-[#1B1D1B] dark:bg-[#ECEDEA] text-white dark:text-[#121312] flex items-center justify-center shadow-xs">
            <Compass className="w-4 h-4" />
          </div>
          <span className="-mt-1.5 px-3 py-0.5 rounded-full bg-white dark:bg-[#1C1E1C] border border-[#E6E3DC] dark:border-[#30332F] text-xs font-semibold text-[#1B1D1B] dark:text-[#ECEDEA] shadow-2xs">
            Companion
          </span>
        </div>

        <button
          type="button"
          aria-label="Role and location preferences"
          onClick={() => setShowFiltersModal(true)}
          className="w-11 h-11 rounded-full bg-white dark:bg-[#1C1E1C] border border-[#E6E3DC] dark:border-[#30332F] flex items-center justify-center text-[#1B1D1B] dark:text-[#ECEDEA] shadow-2xs"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      </div>

      {showSearchBar && (
        <div className="mb-3 flex gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter live scraped jobs (e.g. Python, Sarvam, Bengaluru)..."
            className="flex-1 px-4 py-2.5 rounded-2xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C]"
          />
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setShowSearchBar(false);
            }}
            className="px-3 rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {toast && (
        <div className="mb-3 rounded-2xl border border-[#1F6F5C]/30 bg-[#1F6F5C]/10 px-4 py-2.5 text-xs text-[#1F6F5C] dark:text-[#5CC2A7] flex items-center justify-between gap-2">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="mb-3 rounded-2xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Conversational Thread */}
      <div className="flex-1 space-y-3 pb-28 sm:pb-24">
        {/* Phase 1: Greeting & 18+ Consent */}
        <div className="flex flex-col items-start gap-2">
          <div className="max-w-[85%] rounded-[20px] bg-[#EFEDE8] dark:bg-[#1C1E1C] px-4 py-3 text-[15px] leading-relaxed text-[#1B1D1B] dark:text-[#ECEDEA]">
            Hey! I&rsquo;m your Career Companion. I help you find real active openings directly from company career boards and prepare honest, fact-checked applications.
          </div>
          <div className="max-w-[85%] rounded-[20px] bg-[#EFEDE8] dark:bg-[#1C1E1C] px-4 py-3 text-[15px] leading-relaxed text-[#1B1D1B] dark:text-[#ECEDEA]">
            Before I ask for your details: confirm you&rsquo;re 18+ and consent to private resume &amp; preference processing.
          </div>
        </div>

        {!hasConsents ? (
          <div className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 space-y-4">
            <label className="flex items-start gap-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={age18Checked}
                onChange={(e) => setAge18Checked(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[#1F6F5C]"
              />
              <span>I confirm I am 18 years of age or older.</span>
            </label>
            <label className="flex items-start gap-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={resumeConsentChecked}
                onChange={(e) => setResumeConsentChecked(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[#1F6F5C]"
              />
              <span>I consent to processing my resume and preferences privately for job matching and drafts I review.</span>
            </label>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleConfirmConsent()}
              className="w-full py-3 rounded-2xl text-sm font-semibold bg-[#1B1D1B] text-white dark:bg-[#5CC2A7] dark:text-[#121312] flex items-center justify-center gap-2"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>Confirm 18+ &amp; Start</span>
            </button>
          </div>
        ) : (
          <div className="flex justify-end">
            <div className="max-w-[82%] rounded-[20px] bg-[#1B1D1B] text-white dark:bg-[#5CC2A7] dark:text-[#121312] px-4 py-2.5 text-[15px] font-medium">
              Confirmed: 18+ &amp; consent
            </div>
          </div>
        )}

        {/* Phase 2: Where do you look for jobs? */}
        {reachedSources && (
          <>
            <div className="flex flex-col items-start gap-2 pt-1">
              <div className="max-w-[85%] rounded-[20px] bg-[#EFEDE8] dark:bg-[#1C1E1C] px-4 py-3 text-[15px] leading-relaxed">
                Quick question: where do you usually look for jobs?
              </div>
            </div>

            {step === 'sources' ? (
              <div className="flex flex-wrap gap-2 pl-1">
                {SOURCE_CHOICES.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    disabled={saving}
                    onClick={() => void handlePickSource(choice)}
                    className="px-4 py-2.5 rounded-2xl text-sm font-medium bg-white dark:bg-[#1C1E1C] border border-[#DDDAD2] dark:border-[#30332F] hover:border-[#1B1D1B] dark:hover:border-[#5CC2A7] transition-colors"
                  >
                    {choice}
                  </button>
                ))}
              </div>
            ) : (
              <>
                <div className="flex justify-end">
                  <div className="max-w-[82%] rounded-[20px] bg-[#1B1D1B] text-white dark:bg-[#5CC2A7] dark:text-[#121312] px-4 py-2.5 text-[15px] font-medium">
                    {selectedSourceAnswer || 'Company career sites & LinkedIn'}
                  </div>
                </div>
                <div className="flex flex-col items-start gap-2">
                  <div className="max-w-[85%] rounded-[20px] bg-[#EFEDE8] dark:bg-[#1C1E1C] px-4 py-3 text-[15px] leading-relaxed">
                    Job boards get crowded within hours. Direct company postings have far fewer applicants.
                  </div>
                  <div className="max-w-[85%] rounded-[20px] bg-[#EFEDE8] dark:bg-[#1C1E1C] px-4 py-3 text-[15px] leading-relaxed">
                    I scrape real openings directly from live company ATS boards (Sarvam AI, Razorpay, Groww, CRED, Meesho, Paytm, Rubrik, Stripe) and live tech feeds the moment you ask.
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {/* Phase 3: Ask Roles, City & Work Type */}
        {reachedRoles && (
          <>
            <div className="flex flex-col items-start gap-2 pt-1">
              <div className="max-w-[85%] rounded-[20px] bg-[#EFEDE8] dark:bg-[#1C1E1C] px-4 py-3 text-[15px] leading-relaxed">
                Let&rsquo;s start with your details: what roles, city, and work type do you want? Then I&rsquo;ll find real jobs picked for you.
              </div>
            </div>

            {step === 'roles' || step === 'locations' || step === 'employment' ? (
              <div className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 space-y-5">
                <div className="space-y-1.5">
                  <label htmlFor="conv-name" className="block text-xs font-semibold uppercase tracking-wider text-[#5D625D] dark:text-[#A5AAA4]">
                    Your Name
                  </label>
                  <input
                    id="conv-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Surya Nair"
                    className="w-full px-3.5 py-2.5 rounded-2xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]"
                  />
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5D625D] dark:text-[#A5AAA4]">
                    Work Type &amp; Experience
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: 'full_time' as EmploymentType, label: 'Full-time' },
                      { id: 'internship' as EmploymentType, label: 'Internship' },
                    ].map((item) => {
                      const active = employmentTypes.includes(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => toggleItem(employmentTypes, item.id, setEmploymentTypes)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-semibold border ${
                            active
                              ? 'border-[#1B1D1B] bg-[#1B1D1B] text-white dark:border-[#5CC2A7] dark:bg-[#5CC2A7] dark:text-[#121312]'
                              : 'border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                    <select
                      aria-label="Experience band"
                      value={experienceBand}
                      onChange={(e) =>
                        setExperienceBand(e.target.value as 'fresher' | '0_1_years' | '1_2_years')
                      }
                      className="px-3 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]"
                    >
                      <option value="fresher">Fresher (0 yrs)</option>
                      <option value="0_1_years">0–1 years</option>
                      <option value="1_2_years">1–2 years</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5D625D] dark:text-[#A5AAA4]">
                    Preferred Cities
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {CITY_OPTIONS.map((cityName) => {
                      const active = cities.includes(cityName);
                      return (
                        <button
                          key={cityName}
                          type="button"
                          onClick={() => toggleItem(cities, cityName, setCities)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-medium border ${
                            active
                              ? 'border-[#1F6F5C] bg-[#1F6F5C] text-white dark:border-[#5CC2A7] dark:bg-[#5CC2A7] dark:text-[#121312]'
                              : 'border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]'
                          }`}
                        >
                          {cityName}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5D625D] dark:text-[#A5AAA4]">
                    Target Roles (select 1–8)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {ROLE_OPTIONS.map((r) => {
                      const active = roles.includes(r);
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => toggleItem(roles, r, setRoles)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-medium border ${
                            active
                              ? 'border-[#1F6F5C] bg-[#1F6F5C] text-white dark:border-[#5CC2A7] dark:bg-[#5CC2A7] dark:text-[#121312]'
                              : 'border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]'
                          }`}
                        >
                          {r}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={customRole}
                      onChange={(e) => setCustomRole(e.target.value)}
                      placeholder="Add another role (e.g. DevOps Intern)"
                      className="flex-1 px-3 py-2 rounded-xl text-xs border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = customRole.trim();
                        if (clean && !roles.includes(clean) && roles.length < 8) {
                          setRoles([...roles, clean]);
                          setCustomRole('');
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
                    >
                      Add
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSavePreferences(true)}
                  className="w-full py-3 rounded-2xl text-sm font-semibold bg-[#1B1D1B] text-white dark:bg-[#5CC2A7] dark:text-[#121312] flex items-center justify-center gap-2"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>Save Preferences</span>
                </button>
              </div>
            ) : (
              <>
                <div className="flex justify-end">
                  <div className="max-w-[82%] rounded-[20px] bg-[#1B1D1B] text-white dark:bg-[#5CC2A7] dark:text-[#121312] px-4 py-2.5 text-[15px] font-medium">
                    {employmentTypes.includes('full_time') ? 'Full time' : 'Internship'}
                    {cities.length ? `, ${cities.join(', ')}` : ''}
                    {roles.length ? `, ${roles.join(', ')}` : ''}
                  </div>
                </div>
                <div className="flex flex-col items-start gap-2">
                  <div className="max-w-[85%] rounded-[20px] bg-[#EFEDE8] dark:bg-[#1C1E1C] px-4 py-3 text-[15px] leading-relaxed">
                    Got it: {roles.join(', ')} in {cities.join(', ') || 'India & Remote'}.
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {/* Phase 4: Resume PDF / Paste & Evidence Confirmation */}
        {reachedResume && (
          <>
            <div className="flex flex-col items-start gap-2 pt-1">
              <div className="max-w-[85%] rounded-[20px] bg-[#EFEDE8] dark:bg-[#1C1E1C] px-4 py-3 text-[15px] leading-relaxed">
                Last thing: add your resume so every match score &amp; application sounds genuinely like you.
              </div>
            </div>

            {step === 'resume_upload' ? (
              <div className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 space-y-4">
                <div className="flex gap-2 p-1 rounded-xl bg-[#F2F0EB] dark:bg-[#121312] w-fit">
                  <button
                    type="button"
                    onClick={() => setUploadMode('pdf')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      uploadMode === 'pdf'
                        ? 'bg-white dark:bg-[#1C1E1C] text-[#1B1D1B] dark:text-[#ECEDEA] shadow-xs'
                        : 'text-[#5D625D] dark:text-[#A5AAA4]'
                    }`}
                  >
                    Upload PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setUploadMode('paste')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      uploadMode === 'paste'
                        ? 'bg-white dark:bg-[#1C1E1C] text-[#1B1D1B] dark:text-[#ECEDEA] shadow-xs'
                        : 'text-[#5D625D] dark:text-[#A5AAA4]'
                    }`}
                  >
                    Paste Text
                  </button>
                </div>

                {uploadMode === 'pdf' ? (
                  <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-[#DDE0DA] dark:border-[#30332F] rounded-2xl p-6 cursor-pointer hover:border-[#1F6F5C]">
                    <FileUp className="w-6 h-6 text-[#1F6F5C] dark:text-[#5CC2A7]" />
                    <span className="text-sm font-medium text-center">
                      {selectedFile
                        ? `${selectedFile.name} (${Math.max(1, Math.round(selectedFile.size / 1024))} KB)`
                        : 'Tap to choose your PDF resume (max 5 MB)'}
                    </span>
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      className="sr-only"
                      onChange={(e) => {
                        setError(null);
                        setSelectedFile(e.target.files?.[0] ?? null);
                      }}
                    />
                  </label>
                ) : (
                  <textarea
                    rows={6}
                    value={pastedResumeText}
                    onChange={(e) => setPastedResumeText(e.target.value)}
                    placeholder="Paste your resume content (degree, graduation year, skills, projects)..."
                    className="w-full px-3.5 py-2.5 rounded-2xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]"
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSkipToReview()}
                    className="px-4 py-2.5 rounded-2xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
                  >
                    Enter details manually
                  </button>
                  <button
                    type="button"
                    disabled={parsingResume}
                    onClick={() => void handleParseResume()}
                    className="px-5 py-2.5 rounded-2xl text-sm font-semibold bg-[#1B1D1B] text-white dark:bg-[#5CC2A7] dark:text-[#121312] inline-flex items-center gap-2"
                  >
                    {parsingResume ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    <span>{parsingResume ? 'Reading Resume...' : 'Upload & Parse'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex justify-end">
                  <div className="max-w-[82%] rounded-[20px] bg-[#1B1D1B] text-white dark:bg-[#5CC2A7] dark:text-[#121312] px-4 py-2.5 text-[15px] font-medium inline-flex items-center gap-2">
                    <FileText className="w-4 h-4 shrink-0" />
                    <span>{latestResume?.filename || selectedFile?.name || 'Confirmed Profile Facts'}</span>
                  </div>
                </div>

                {step === 'review' && (
                  <div className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 space-y-4">
                    <p className="text-sm font-semibold">
                      Verify what I extracted from your resume before I scrape matching jobs:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Full Name"
                        className="px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]"
                      />
                      <input
                        type="number"
                        min={2000}
                        max={2035}
                        value={gradYear}
                        onChange={(e) => setGradYear(e.target.value)}
                        placeholder="Grad Year (e.g. 2026)"
                        className="px-3.5 py-2 rounded-xl text-sm font-mono border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]"
                      />
                      <input
                        value={degree}
                        onChange={(e) => setDegree(e.target.value)}
                        placeholder="Degree (e.g. B.Tech)"
                        className="px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]"
                      />
                      <input
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        placeholder="Branch (e.g. CSE / AI)"
                        className="px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]"
                      />
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-[#5D625D] dark:text-[#A5AAA4]">
                        Extracted Skills ({parsed.skills.length})
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {parsed.skills.map((sk, idx) => (
                          <span
                            key={`${sk.name}-${idx}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312] text-xs"
                          >
                            <span>{sk.name}</span>
                            <button
                              type="button"
                              aria-label={`Remove ${sk.name}`}
                              onClick={() =>
                                setParsed({
                                  ...parsed,
                                  skills: parsed.skills.filter((_, i) => i !== idx),
                                })
                              }
                              className="text-[#5D625D] hover:text-red-600"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <input
                          value={newSkillName}
                          onChange={(e) => setNewSkillName(e.target.value)}
                          placeholder="Add skill (e.g. Python, LLM, React)"
                          className="flex-1 px-3 py-2 rounded-xl text-xs border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const clean = newSkillName.trim();
                            if (clean) {
                              setParsed({
                                ...parsed,
                                skills: [
                                  ...parsed.skills,
                                  { name: clean, category: 'Technical', evidence: 'Confirmed by candidate', confidence: 1 },
                                ],
                              });
                              setNewSkillName('');
                            }
                          }}
                          className="px-3 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
                        >
                          + Add
                        </button>
                      </div>
                    </div>

                    {(parsed.projects.length > 0 || parsed.experience.length > 0) && (
                      <div className="space-y-1.5 rounded-2xl bg-[#FAF9F6] dark:bg-[#121312] border border-[#E5E2DA] dark:border-[#30332F] p-3">
                        <p className="text-xs font-semibold text-[#5D625D] dark:text-[#A5AAA4]">
                          Extracted Projects &amp; Experience ({parsed.projects.length + parsed.experience.length})
                        </p>
                        <ul className="text-xs space-y-1 text-[#1B1D1B] dark:text-[#ECEDEA]">
                          {parsed.projects.slice(0, 3).map((p, idx) => (
                            <li key={`proj-${idx}`} className="truncate">
                              • Project: {p.title}
                            </li>
                          ))}
                          {parsed.experience.slice(0, 2).map((ex, idx) => (
                            <li key={`exp-${idx}`} className="truncate">
                              • Experience: {ex.title}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={saving || scrapingJobs}
                      onClick={() => void handleConfirmResumeAndScrape()}
                      className="w-full py-3 rounded-2xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] flex items-center justify-center gap-2"
                    >
                      {saving || scrapingJobs ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                      <span>
                        {scrapingJobs ? 'Scraping Live Career Boards...' : 'Confirm & Scrape Real Live Jobs'}
                      </span>
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* Phase 5: Live Scraped Job Feed in Chat */}
        {reachedDone && (
          <>
            <div className="flex justify-end pt-1">
              <div className="max-w-[82%] rounded-[20px] bg-[#1B1D1B] text-white dark:bg-[#5CC2A7] dark:text-[#121312] px-4 py-2.5 text-[15px] font-medium">
                Let&rsquo;s go
              </div>
            </div>

            <div className="flex flex-col items-start gap-2">
              <div className="max-w-[85%] rounded-[20px] bg-[#EFEDE8] dark:bg-[#1C1E1C] px-4 py-3 text-[15px] leading-relaxed">
                Here are real live openings scraped right now for {roles.join(', ')} in {cities.join(', ') || 'India & Remote'}, ranked by your confirmed resume:
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4]">
                Showing top {topMatchedJobs.length} of {jobs.length} live scraped openings
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={scrapingJobs}
                  onClick={() => void handleScrapeNow()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C]"
                >
                  <RefreshCw className={`w-3 h-3 ${scrapingJobs ? 'animate-spin' : ''}`} />
                  <span>{scrapingJobs ? 'Scraping...' : 'Refresh Live Scrape'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/app/jobs')}
                  className="text-xs font-semibold text-[#1F6F5C] dark:text-[#5CC2A7] hover:underline"
                >
                  View all
                </button>
              </div>
            </div>

            {loadingJobs ? (
              <div className="space-y-3">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-36 rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-[#EFEDE8]/60 dark:bg-[#1C1E1C] animate-pulse" />
                ))}
              </div>
            ) : topMatchedJobs.length === 0 ? (
              <div className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 text-center space-y-3">
                <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                  No jobs match that filter right now. Try refreshing the live scraper or clearing search text.
                </p>
                <button
                  type="button"
                  onClick={() => void handleScrapeNow()}
                  className="px-4 py-2 rounded-2xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
                >
                  Scrape Live Jobs Now
                </button>
              </div>
            ) : (
              <div className="space-y-3">{topMatchedJobs.map(renderJobCard)}</div>
            )}

            {/* User & Companion Live Chat Turns */}
            {chatTurns.map((turn) => (
              <div key={turn.id} className="space-y-3 pt-1">
                {turn.role === 'user' ? (
                  <div className="flex justify-end">
                    <div className="max-w-[82%] rounded-[20px] bg-[#1B1D1B] text-white dark:bg-[#5CC2A7] dark:text-[#121312] px-4 py-2.5 text-[15px] font-medium">
                      {turn.text}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col items-start">
                      <div className="max-w-[85%] rounded-[20px] bg-[#EFEDE8] dark:bg-[#1C1E1C] px-4 py-3 text-[15px] leading-relaxed">
                        {turn.text}
                      </div>
                    </div>
                    {turn.job_ids && turn.job_ids.length > 0 && (
                      <div className="space-y-3">
                        {turn.job_ids
                          .map((jid) => jobs.find((j) => j.id === jid))
                          .filter((j): j is JobCardView => Boolean(j))
                          .slice(0, 4)
                          .map(renderJobCard)}
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
          </>
        )}

        <div ref={endRef} />
      </div>

      {/* Bottom Sticky Chat Composer (above mobile floating dock) */}
      <div className="sticky bottom-18 md:bottom-0 z-20 pt-4 pb-3 -mx-2 px-2 bg-gradient-to-t from-[#FAF9F6] via-[#FAF9F6]/95 to-transparent dark:from-[#121312] dark:via-[#121312]/95">
        {showPlusMenu && (
          <div className="mb-2 rounded-2xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-2 shadow-lg flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setShowPlusMenu(false);
                setShowInlineUploadModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#272A27]"
            >
              <FileUp className="w-3.5 h-3.5 text-[#1F6F5C]" />
              <span>Upload / Update Resume PDF</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowPlusMenu(false);
                navigate('/app/paste-job');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium hover:bg-[#F2F0EB] dark:hover:bg-[#272A27]"
            >
              <FileText className="w-3.5 h-3.5 text-[#1F6F5C]" />
              <span>Paste External Job</span>
            </button>
          </div>
        )}

        <form onSubmit={handleSendChat} className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Attachments and actions"
            onClick={() => setShowPlusMenu((p) => !p)}
            className="w-11 h-11 rounded-full bg-white dark:bg-[#1C1E1C] border border-[#E5E2DA] dark:border-[#30332F] flex items-center justify-center text-[#1B1D1B] dark:text-[#ECEDEA] shadow-sm shrink-0"
          >
            <Plus className="w-5 h-5" />
          </button>

          <div className="flex-1 flex items-center gap-2 rounded-full bg-white dark:bg-[#1C1E1C] border border-[#E5E2DA] dark:border-[#30332F] pl-4 pr-1.5 py-1.5 shadow-sm">
            <input
              type="text"
              value={composerText}
              onChange={(e) => setComposerText(e.target.value)}
              placeholder="Message Companion..."
              className="flex-1 bg-transparent text-sm text-[#1B1D1B] dark:text-[#ECEDEA] placeholder:text-[#8E928C] focus:outline-none min-w-0"
            />
            <button
              type="submit"
              disabled={sendingChat || !composerText.trim()}
              aria-label="Send message"
              className="w-8 h-8 rounded-full bg-[#1B1D1B] dark:bg-[#5CC2A7] text-white dark:text-[#121312] disabled:opacity-35 flex items-center justify-center shrink-0"
            >
              {sendingChat ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
            </button>
          </div>
        </form>
      </div>

      {/* Preferences Editor Modal (triggered by top-right Sliders button) */}
      {showFiltersModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="max-w-lg w-full max-h-[85vh] overflow-y-auto rounded-3xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">Role &amp; City Preferences</h2>
              <button type="button" onClick={() => setShowFiltersModal(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#5D625D]">Cities</p>
              <div className="flex flex-wrap gap-2">
                {CITY_OPTIONS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleItem(cities, c, setCities)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium border ${
                      cities.includes(c)
                        ? 'border-[#1F6F5C] bg-[#1F6F5C] text-white'
                        : 'border-[#DDE0DA] dark:border-[#30332F]'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#5D625D]">Target Roles</p>
              <div className="flex flex-wrap gap-2">
                {ROLE_OPTIONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => toggleItem(roles, r, setRoles)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium border ${
                      roles.includes(r)
                        ? 'border-[#1F6F5C] bg-[#1F6F5C] text-white'
                        : 'border-[#DDE0DA] dark:border-[#30332F]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={saving || scrapingJobs}
              onClick={() => void handleSavePreferences(false)}
              className="w-full py-3 rounded-2xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
            >
              {saving || scrapingJobs ? 'Updating & Scraping...' : 'Apply & Re-Scrape Live Jobs'}
            </button>
          </div>
        </div>
      )}

      {/* Upload Resume Quick Modal (triggered from + button after onboarding) */}
      {showInlineUploadModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-3xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">Upload New Resume</h2>
              <button
                type="button"
                onClick={() => {
                  setShowInlineUploadModal(false);
                  setError(null);
                }}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {error && (
              <div role="alert" className="rounded-2xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-200">
                {error}
              </div>
            )}
            <div className="flex gap-2 p-1 rounded-xl bg-[#F2F0EB] dark:bg-[#121312] w-fit">
              <button
                type="button"
                onClick={() => {
                  setUploadMode('pdf');
                  setError(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  uploadMode === 'pdf' ? 'bg-white dark:bg-[#1C1E1C]' : ''
                }`}
              >
                PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  setUploadMode('paste');
                  setError(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  uploadMode === 'paste' ? 'bg-white dark:bg-[#1C1E1C]' : ''
                }`}
              >
                Paste Text
              </button>
            </div>
            {uploadMode === 'pdf' ? (
              <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-[#DDE0DA] dark:border-[#30332F] rounded-2xl p-5 cursor-pointer hover:border-[#1F6F5C]">
                <FileUp className="w-5 h-5 text-[#1F6F5C] dark:text-[#5CC2A7]" />
                <span className="text-xs font-medium text-center">
                  {selectedFile
                    ? `${selectedFile.name} (${Math.max(1, Math.round(selectedFile.size / 1024))} KB)`
                    : 'Choose PDF resume (max 5 MB)'}
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  onChange={(e) => {
                    setError(null);
                    setSelectedFile(e.target.files?.[0] ?? null);
                  }}
                />
              </label>
            ) : (
              <textarea
                rows={5}
                value={pastedResumeText}
                onChange={(e) => setPastedResumeText(e.target.value)}
                placeholder="Paste updated resume text..."
                className="w-full px-3 py-2 rounded-2xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]"
              />
            )}
            <button
              type="button"
              disabled={parsingResume}
              onClick={() => void handleParseResume()}
              className="w-full py-2.5 rounded-2xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] inline-flex items-center justify-center gap-2"
            >
              {parsingResume ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>{parsingResume ? 'Parsing Resume...' : 'Upload & Update Matches'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Marking Applied (Rule: never silent) */}
      {confirmAppliedJob && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-3xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <h3 className="font-display text-lg font-bold">Confirm Application Submitted</h3>
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
              Did you personally submit your application on <span className="font-semibold text-[#1B1D1B] dark:text-[#ECEDEA]">{confirmAppliedJob.company}</span>&rsquo;s site? Nothing is marked Applied without your confirmation.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAppliedJob(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={markingApplied}
                onClick={() => void handleConfirmApplied()}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
              >
                {markingApplied ? 'Updating...' : 'Yes, I applied'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
