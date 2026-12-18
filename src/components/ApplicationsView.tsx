import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  ApplicationRecord,
  ApplicationStatus,
  InterviewPrepPack,
  OutcomeReason,
  OutcomeStage,
  StarStoryItem,
  TailoredResumeVersion,
} from '../types.ts';
import { ApiError, api } from '../lib/api.ts';
import { safeExternalHref } from '../lib/urlSafety.ts';

const STATUS_TABS: { id: string; label: string }[] = [
  { id: '', label: 'All' },
  { id: 'saved', label: 'Saved' },
  { id: 'draft', label: 'Draft' },
  { id: 'ready_for_review', label: 'Needs Review' },
  { id: 'approved', label: 'Approved' },
  { id: 'applied', label: 'Applied' },
  { id: 'interview', label: 'Interview' },
  { id: 'offer', label: 'Offer' },
  { id: 'rejected', label: 'Rejected' },
];

const OUTCOME_REASONS: { id: OutcomeReason; label: string }[] = [
  { id: 'resume_screen', label: 'Resume Screen' },
  { id: 'oa_cutoff', label: 'Online Assessment Cutoff' },
  { id: 'technical_round', label: 'Technical Round' },
  { id: 'system_design', label: 'System Design Round' },
  { id: 'culture_fit', label: 'Culture / Behavioral Fit' },
  { id: 'role_closed', label: 'Role Closed / Frozen' },
  { id: 'compensation_mismatch', label: 'Compensation Mismatch' },
  { id: 'withdrawn_by_candidate', label: 'Withdrawn by Candidate' },
  { id: 'other', label: 'Other' },
];

const OUTCOME_STAGES: { id: OutcomeStage; label: string }[] = [
  { id: 'applied_no_reply', label: 'Applied (No Reply)' },
  { id: 'online_assessment', label: 'Online Assessment' },
  { id: 'phone_screen', label: 'Phone / Recruiter Screen' },
  { id: 'technical_interview', label: 'Technical Interview' },
  { id: 'final_round', label: 'Final Round' },
  { id: 'offer_stage', label: 'Offer Stage' },
];

export function ApplicationsTrackerView({ navigate }: { navigate: (path: string) => void }) {
  const [statusFilter, setStatusFilter] = useState('');
  const [apps, setApps] = useState<ApplicationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listApplications(statusFilter || undefined);
      setApps(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load applications.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [statusFilter]);

  const handleDeleteSaved = async (id: string) => {
    await api.deleteSavedApplication(id);
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Applications &amp; Kits</h1>
        <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
          Applications only become Applied after you submit on the company site and confirm it here.
        </p>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#F1F2EF] dark:bg-[#1C1E1C] border border-[#DDE0DA] dark:border-[#30332F]">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.id || 'all'}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              statusFilter === tab.id
                ? 'bg-white dark:bg-[#121312] text-[#1B1D1B] dark:text-[#ECEDEA] shadow-sm'
                : 'text-[#5D625D] dark:text-[#A5AAA4] hover:text-[#1B1D1B] dark:hover:text-[#ECEDEA]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-300 dark:border-red-800 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-24 rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#F1F2EF] dark:bg-[#1C1E1C] animate-pulse" />
          ))}
        </div>
      ) : apps.length === 0 ? (
        <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-10 text-center space-y-3">
          <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
            No applications in this status yet.
          </p>
          <button
            type="button"
            onClick={() => navigate('/app/jobs')}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
          >
            Browse Matched Jobs
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {apps.map((app) => (
            <div
              key={app.id}
              className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <button
                  type="button"
                  onClick={() => navigate(`/app/applications/${app.id}`)}
                  className="text-left font-display text-base font-semibold hover:text-[#1F6F5C] dark:hover:text-[#5CC2A7]"
                >
                  {app.job?.title || 'Job role'}
                </button>
                <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                  {app.job?.company || 'Company'} · Status:{' '}
                  <span className="font-medium text-[#1B1D1B] dark:text-[#ECEDEA] capitalize">
                    {app.status.replace(/_/g, ' ')}
                  </span>
                  {app.latest_draft ? ` · Draft v${app.latest_draft.version}` : ''}
                  {app.outcome_reason ? ` · Outcome: ${app.outcome_reason.replace(/_/g, ' ')}` : ''}
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {app.status === 'saved' && (
                  <button
                    type="button"
                    aria-label={`Delete saved application for ${app.job?.title || 'job'}`}
                    onClick={() => void handleDeleteSaved(app.id)}
                    className="p-2 rounded-xl border border-[#DDE0DA] dark:border-[#30332F] text-[#5D625D] hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigate(`/app/applications/${app.id}`)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
                >
                  Open Kit &amp; Tracker
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ApplicationDetailView({
  appId,
  navigate,
}: {
  appId: string;
  navigate: (path: string) => void;
}) {
  const [app, setApp] = useState<(ApplicationRecord & { facts: { id: string; type: string; text: string }[] }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'kit' | 'tailored_cv' | 'interview_prep'>('kit');

  const [questionsText, setQuestionsText] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [approving, setApproving] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submittingApplied, setSubmittingApplied] = useState(false);

  // V2 Outcome Modal state
  const [outcomeTarget, setOutcomeTarget] = useState<'rejected' | 'withdrawn' | 'offer' | null>(null);
  const [outcomeReason, setOutcomeReason] = useState<OutcomeReason>('technical_round');
  const [outcomeStage, setOutcomeStage] = useState<OutcomeStage>('technical_interview');
  const [outcomeNote, setOutcomeNote] = useState('');
  const [offerCtc, setOfferCtc] = useState('');
  const [savingOutcome, setSavingOutcome] = useState(false);

  // V2 Tailored ATS CV state
  const [tailoredVersions, setTailoredVersions] = useState<TailoredResumeVersion[]>([]);
  const [tailoringCv, setTailoringCv] = useState(false);
  const [downloadingPdfId, setDownloadingPdfId] = useState<string | null>(null);

  // V2 Interview Prep & STAR+R state
  const [prepPack, setPrepPack] = useState<InterviewPrepPack | null>(null);
  const [generatingPrep, setGeneratingPrep] = useState(false);
  const [starStories, setStarStories] = useState<StarStoryItem[]>([]);
  const [savingStar, setSavingStar] = useState(false);
  const [starTitle, setStarTitle] = useState('');
  const [starCompetency, setStarCompetency] = useState('Problem Solving');
  const [starS, setStarS] = useState('');
  const [starT, setStarT] = useState('');
  const [starA, setStarA] = useState('');
  const [starR, setStarR] = useState('');
  const [starRef, setStarRef] = useState('');
  const [starFactIds, setStarFactIds] = useState<string[]>([]);

  const [v2Notice, setV2Notice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [bulletsEdit, setBulletsEdit] = useState<{ text: string; fact_ids: string[] }[]>([]);
  const [coverEdit, setCoverEdit] = useState<{ text: string; fact_ids: string[] }[]>([]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, prepRes, starRes] = await Promise.all([
        api.getApplication(appId),
        api.getInterviewPrep(appId).catch(() => ({ pack: null })),
        api.listStarStories(appId).catch(() => ({ items: [] as StarStoryItem[] })),
      ]);
      setApp(data);
      setTailoredVersions(data.tailored_versions ?? []);
      setPrepPack(prepRes.pack);
      setStarStories(starRes.items);
      if (data.facts[0] && starFactIds.length === 0) {
        setStarFactIds([data.facts[0].id]);
      }
      if (data.latest_draft) {
        setBulletsEdit(data.latest_draft.bullets);
        setCoverEdit(data.latest_draft.cover_letter.paragraphs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load application.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [appId]);

  const handleGenerateKit = async () => {
    if (!app?.job) return;
    setPreparing(true);
    setError(null);
    try {
      const qs = questionsText
        .split('\n')
        .map((q) => q.trim())
        .filter(Boolean);
      await api.prepareKit(app.job.id, qs);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI kit generation failed.');
    } finally {
      setPreparing(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!app?.latest_draft) return;
    setSavingDraft(true);
    setError(null);
    try {
      await api.updateDraft(app.id, {
        version: app.latest_draft.version,
        bullets: bulletsEdit,
        cover_letter: { paragraphs: coverEdit },
        answers: app.latest_draft.answers,
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save draft edits.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleApprove = async () => {
    if (!app?.latest_draft) return;
    if (!app.latest_draft.fact_check.passed) {
      setError('Flagged claims must be edited and saved in a new draft revision before approving.');
      return;
    }
    setApproving(true);
    setError(null);
    try {
      await api.approveKit(app.id, app.latest_draft.version);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval blocked.');
    } finally {
      setApproving(false);
    }
  };

  const handleConfirmApplied = async () => {
    if (!app) return;
    setSubmittingApplied(true);
    setError(null);
    try {
      await api.updateApplicationStatus(app.id, 'applied', { confirmed_by_user: true });
      setShowSubmitModal(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setSubmittingApplied(false);
    }
  };

  const handleStatusChange = async (nextStatus: ApplicationStatus) => {
    if (!app) return;
    setError(null);
    try {
      await api.updateApplicationStatus(app.id, nextStatus);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid status transition.');
    }
  };

  const handleSaveOutcome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!app || !outcomeTarget) return;
    setSavingOutcome(true);
    setError(null);
    try {
      const ctcParsed = offerCtc.trim() ? Number(offerCtc) : undefined;
      await api.updateApplicationStatus(app.id, outcomeTarget, {
        outcome_reason: outcomeTarget === 'offer' ? undefined : outcomeReason,
        outcome_stage: outcomeTarget === 'offer' ? 'offer_stage' : outcomeStage,
        outcome_note: outcomeNote.trim() || undefined,
        offer_ctc_lpa: ctcParsed && !Number.isNaN(ctcParsed) ? ctcParsed : undefined,
      });
      setOutcomeTarget(null);
      setOutcomeNote('');
      setOfferCtc('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record outcome.');
    } finally {
      setSavingOutcome(false);
    }
  };

  const handleGenerateTailoredCv = async () => {
    if (!app) return;
    setTailoringCv(true);
    setError(null);
    setV2Notice(null);
    try {
      const created = await api.generateTailoredCv(app.id);
      setTailoredVersions((prev) => [created, ...prev]);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'schema_not_initialized') {
        setV2Notice('Apply supabase/migrations/002_careerpilot_v2.sql to save tailored CV versions.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to generate tailored ATS CV.');
      }
    } finally {
      setTailoringCv(false);
    }
  };

  const handleDownloadPdf = async (v: TailoredResumeVersion) => {
    if (!app) return;
    setDownloadingPdfId(v.id);
    setError(null);
    try {
      const safeCo = (app.job?.company ?? 'resume').replace(/[^a-zA-Z0-9_-]/g, '_');
      await api.downloadTailoredCvPdf(app.id, v.id, `${safeCo}-v${v.version}.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download ATS PDF.');
    } finally {
      setDownloadingPdfId(null);
    }
  };

  const handleGeneratePrep = async () => {
    if (!app) return;
    setGeneratingPrep(true);
    setError(null);
    setV2Notice(null);
    try {
      const res = await api.generateInterviewPrep(app.id);
      setPrepPack(res.pack);
      if (res.persisted === false) {
        setV2Notice('Interview prep pack shown for this session. Apply supabase/migrations/002_careerpilot_v2.sql to save packs across refreshes.');
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'schema_not_initialized') {
        setV2Notice('Apply supabase/migrations/002_careerpilot_v2.sql to save interview prep packs.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to generate interview prep.');
      }
    } finally {
      setGeneratingPrep(false);
    }
  };

  const handleSaveStarStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!app) return;
    setSavingStar(true);
    setError(null);
    setV2Notice(null);
    try {
      const res = await api.saveStarStory({
        application_id: app.id,
        title: starTitle,
        competency: starCompetency,
        situation: starS,
        task: starT,
        action: starA,
        result: starR,
        reflection: starRef,
        fact_ids: starFactIds,
      });
      setStarStories((prev) => [res.story, ...prev]);
      setStarTitle('');
      setStarS('');
      setStarT('');
      setStarA('');
      setStarR('');
      setStarRef('');
      if (!res.fact_check.passed) {
        setV2Notice('STAR+R saved, but unverified numbers or skills were flagged. Review against your confirmed facts.');
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'schema_not_initialized') {
        setV2Notice('Apply supabase/migrations/002_careerpilot_v2.sql to save STAR+R stories.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to save STAR+R story.');
      }
    } finally {
      setSavingStar(false);
    }
  };

  const handleDeleteStar = async (id: string) => {
    try {
      await api.deleteStarStory(id);
      setStarStories((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete story.');
    }
  };

  if (loading) {
    return <div className="h-64 rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#F1F2EF] dark:bg-[#1C1E1C] animate-pulse" />;
  }

  if (!app) {
    return (
      <div className="rounded-2xl border border-red-300 dark:border-red-800 p-6">
        <p className="text-sm text-red-700 dark:text-red-300">{error || 'Application not found.'}</p>
      </div>
    );
  }

  const draft = app.latest_draft;

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => navigate('/app/applications')}
        className="text-sm text-[#5D625D] dark:text-[#A5AAA4] hover:underline"
      >
        Back to Applications
      </button>

      {error && (
        <div role="alert" className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {v2Notice && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          {v2Notice}
        </div>
      )}

      {/* Application Header & Action Controls */}
      <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold tracking-tight">
              {app.job?.title || 'Application Kit'}
            </h1>
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
              {app.job?.company} · Current status:{' '}
              <span className="font-semibold text-[#1F6F5C] dark:text-[#5CC2A7] capitalize">
                {app.status.replace(/_/g, ' ')}
              </span>
              {app.outcome_reason ? ` · Reason: ${app.outcome_reason.replace(/_/g, ' ')}` : ''}
              {app.offer_ctc_lpa ? ` · Offer: ${app.offer_ctc_lpa} LPA` : ''}
            </p>
          </div>
          {safeExternalHref(app.job?.url) && (
            <a
              href={safeExternalHref(app.job?.url)!}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F] shrink-0"
            >
              <span>Open Company Site</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#DDE0DA] dark:border-[#30332F]">
          {(app.status === 'saved' || app.status === 'approved') && (
            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>I submitted it</span>
            </button>
          )}
          {app.status === 'applied' && (
            <>
              <button
                type="button"
                onClick={() => void handleStatusChange('interview')}
                className="px-3.5 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
              >
                Mark Interview
              </button>
              <button
                type="button"
                onClick={() => setOutcomeTarget('rejected')}
                className="px-3.5 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
              >
                Record Rejection
              </button>
            </>
          )}
          {app.status === 'interview' && (
            <>
              <button
                type="button"
                onClick={() => setOutcomeTarget('offer')}
                className="px-3.5 py-2 rounded-xl text-xs font-medium bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
              >
                Record Offer
              </button>
              <button
                type="button"
                onClick={() => setOutcomeTarget('rejected')}
                className="px-3.5 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
              >
                Record Rejection
              </button>
            </>
          )}
          {!['rejected', 'withdrawn', 'offer', 'closed'].includes(app.status) && (
            <button
              type="button"
              onClick={() => {
                setOutcomeReason('withdrawn_by_candidate');
                setOutcomeTarget('withdrawn');
              }}
              className="px-3 py-2 rounded-xl text-xs text-[#5D625D] dark:text-[#A5AAA4] hover:text-red-600"
            >
              Withdraw
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#F1F2EF] dark:bg-[#1C1E1C] border border-[#DDE0DA] dark:border-[#30332F]">
        {[
          { id: 'kit' as const, label: 'Application Kit & Draft' },
          { id: 'tailored_cv' as const, label: `Tailored ATS CV (${tailoredVersions.length})` },
          { id: 'interview_prep' as const, label: 'Interview Prep & STAR+R' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-white dark:bg-[#121312] text-[#1B1D1B] dark:text-[#ECEDEA] shadow-sm font-semibold'
                : 'text-[#5D625D] dark:text-[#A5AAA4] hover:text-[#1B1D1B] dark:hover:text-[#ECEDEA]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Application Kit & Draft */}
      {activeTab === 'kit' && (
        <>
          <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <h2 className="font-display text-base font-bold">Generate Tailored Application Kit</h2>
            <div>
              <label htmlFor="kit-qs" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                Employer application questions (one per line, optional)
              </label>
              <textarea
                id="kit-qs"
                rows={2}
                value={questionsText}
                onChange={(e) => setQuestionsText(e.target.value)}
                placeholder="Why are you interested in this role?&#10;Describe a backend project you built."
                className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
              />
            </div>
            <button
              type="button"
              disabled={preparing}
              onClick={handleGenerateKit}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
            >
              {preparing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{preparing ? 'Drafting & Fact-Checking...' : draft ? 'Regenerate Kit Draft' : 'Generate Kit with AI'}</span>
            </button>
          </div>

          {draft && (
            <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DDE0DA] dark:border-[#30332F] pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold">
                    Draft v{draft.version} · Fact-Check Review
                  </h2>
                  <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                    Editing an approved draft creates a new version and requires re-approval.
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {draft.fact_check.passed ? (
                    <span className="inline-flex items-center gap-1.5 text-[#1F6F5C] dark:text-[#5CC2A7]">
                      <CheckCircle2 className="w-4 h-4" /> All claims supported by confirmed facts
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4" /> {draft.fact_check.flagged_sentences.length} claim(s) flagged
                    </span>
                  )}
                </div>
              </div>

              {!draft.fact_check.passed && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-2 text-xs">
                  <p className="font-semibold">Flagged sentences requiring review:</p>
                  <ul className="list-disc list-inside space-y-1">
                    {draft.fact_check.verdicts
                      .filter((v) => v.verdict !== 'supported')
                      .map((v) => (
                        <li key={v.claim_index}>
                          <span className="font-medium">{v.claim_text}</span> — {v.reason}
                        </li>
                      ))}
                  </ul>
                </div>
              )}

              <div className="space-y-3">
                <h3 className="text-sm font-semibold">Tailored Resume Bullets</h3>
                {bulletsEdit.map((b, i) => (
                  <div key={i} className="space-y-1">
                    <textarea
                      rows={2}
                      value={b.text}
                      onChange={(e) =>
                        setBulletsEdit(bulletsEdit.map((item, idx) => (idx === i ? { ...item, text: e.target.value } : item)))
                      }
                      className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
                    />
                    <p className="text-[11px] font-mono text-[#5D625D] dark:text-[#A5AAA4]">
                      Cited facts: {b.fact_ids.join(', ') || 'None'}
                    </p>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold">Cover Letter Draft</h3>
                {coverEdit.map((p, i) => (
                  <div key={i} className="space-y-1">
                    <textarea
                      rows={3}
                      value={p.text}
                      onChange={(e) =>
                        setCoverEdit(coverEdit.map((item, idx) => (idx === i ? { ...item, text: e.target.value } : item)))
                      }
                      className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
                    />
                    <p className="text-[11px] font-mono text-[#5D625D] dark:text-[#A5AAA4]">
                      Cited facts: {p.fact_ids.join(', ') || 'None'}
                    </p>
                  </div>
                ))}
              </div>

              {draft.questions.length > 0 && (
                <div className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#F1F2EF] dark:bg-[#121312] p-4 space-y-1.5 text-xs">
                  <p className="font-semibold">Missing facts you may want to add to your profile:</p>
                  <ul className="list-disc list-inside space-y-1 text-[#5D625D] dark:text-[#A5AAA4]">
                    {draft.questions.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#DDE0DA] dark:border-[#30332F]">
                <button
                  type="button"
                  disabled={savingDraft}
                  onClick={handleSaveDraft}
                  className="px-4 py-2.5 rounded-xl text-sm font-medium border border-[#DDE0DA] dark:border-[#30332F]"
                >
                  {savingDraft ? 'Saving...' : 'Save Draft Revision'}
                </button>

                {app.status !== 'approved' && app.status !== 'applied' && (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={approving || !draft.fact_check.passed}
                      onClick={() => void handleApprove()}
                      className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      {approving ? 'Approving...' : 'Approve Kit'}
                    </button>
                    {!draft.fact_check.passed && (
                      <span className="text-xs text-amber-700 dark:text-amber-300">
                        Edit flagged claims above and click Save Draft Revision to enable approval.
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 2: Tailored ATS CV Builder & PDF Export */}
      {activeTab === 'tailored_cv' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
                <span>Tailored Single-Column ATS Resume Builder</span>
              </h2>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Reorders and tailors bullets strictly from confirmed profile facts; blocks PDF export if any unverified claim is detected.
              </p>
            </div>
            <button
              type="button"
              disabled={tailoringCv}
              onClick={() => void handleGenerateTailoredCv()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] whitespace-nowrap shrink-0"
            >
              {tailoringCv ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{tailoringCv ? 'Building Tailored CV...' : 'Generate Tailored ATS CV'}</span>
            </button>
          </div>

          {tailoredVersions.length === 0 ? (
            <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-8 text-sm text-[#5D625D] dark:text-[#A5AAA4]">
              No tailored CV versions generated for this role yet.
            </div>
          ) : (
            tailoredVersions.map((v) => (
              <div
                key={v.id}
                className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DDE0DA] dark:border-[#30332F] pb-3">
                  <div>
                    <h3 className="font-display text-base font-bold">
                      v{v.version} · {v.target_headline}
                    </h3>
                    <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                      Provenance: {v.provenance.replace(/_/g, ' ')} · Highlighted: {v.skills_highlighted.join(', ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {v.ats_score != null && (
                      <div className="text-right">
                        <div className="font-mono tabular-nums text-lg font-bold text-[#1F6F5C] dark:text-[#5CC2A7]">
                          {v.ats_score}/100
                        </div>
                        <div className="text-[11px] text-[#5D625D] dark:text-[#A5AAA4]">ATS Score</div>
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={!v.fact_check.passed || downloadingPdfId === v.id}
                      onClick={() => void handleDownloadPdf(v)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      {downloadingPdfId === v.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                      <span>Download ATS PDF</span>
                    </button>
                  </div>
                </div>

                {!v.fact_check.passed && (
                  <div className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50/70 dark:bg-red-950/30 p-3 text-xs text-red-800 dark:text-red-200">
                    PDF export blocked: {v.fact_check.flagged_sentences.length} claim(s) failed fact verification.
                  </div>
                )}

                <div className="space-y-1 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5D625D] dark:text-[#A5AAA4]">
                    Summary
                  </p>
                  <p>{v.summary.text}</p>
                  <p className="text-[11px] font-mono text-[#5D625D] dark:text-[#A5AAA4]">
                    Fact IDs: {v.summary.fact_ids.join(', ') || 'None'}
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5D625D] dark:text-[#A5AAA4]">
                    Tailored Experience &amp; Project Bullets
                  </p>
                  <ul className="space-y-2 text-sm list-disc list-inside">
                    {v.bullets.map((b, idx) => (
                      <li key={idx}>
                        <span>{b.text}</span>{' '}
                        <span className="text-[11px] font-mono text-[#5D625D] dark:text-[#A5AAA4]">
                          [{b.fact_ids.join(', ') || 'unverified'}]
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: Interview Prep & STAR+R Story Bank */}
      {activeTab === 'interview_prep' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
                  <span>Company &amp; Role Interview Prep Pack</span>
                </h2>
                <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                  Likely rounds, JD-grounded &amp; role-derived questions, and prioritized study checklist.
                </p>
              </div>
              <button
                type="button"
                disabled={generatingPrep}
                onClick={() => void handleGeneratePrep()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] whitespace-nowrap shrink-0"
              >
                {generatingPrep ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>{generatingPrep ? 'Generating Pack...' : prepPack ? 'Regenerate Prep Pack' : 'Generate Interview Prep Pack'}</span>
              </button>
            </div>

            {prepPack && (
              <div className="space-y-5 pt-3 border-t border-[#DDE0DA] dark:border-[#30332F]">
                <p className="text-sm">{prepPack.company_overview}</p>
                {prepPack.comp_consistency_note && (
                  <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4] rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312] p-3">
                    {prepPack.comp_consistency_note}
                  </p>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {prepPack.likely_rounds.map((r, i) => (
                    <div key={i} className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-3 text-xs space-y-1">
                      <p className="font-semibold">{r.name}</p>
                      <p className="font-mono text-[#5D625D] dark:text-[#A5AAA4]">{r.duration}</p>
                      <p className="text-[#5D625D] dark:text-[#A5AAA4]">{r.focus}</p>
                    </div>
                  ))}
                </div>

                <div className="space-y-2.5">
                  <h3 className="text-sm font-semibold">Practice Questions</h3>
                  {prepPack.questions.map((q) => (
                    <div key={q.id} className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-4 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono uppercase text-[#1F6F5C] dark:text-[#5CC2A7]">
                          {q.category.replace(/_/g, ' ')}
                        </span>
                        <span className="font-mono text-[#5D625D] dark:text-[#A5AAA4]">
                          {q.provenance}
                        </span>
                      </div>
                      <p className="text-sm font-semibold">{q.question}</p>
                      <p className="text-[#5D625D] dark:text-[#A5AAA4]">{q.why_asked} · Hint: {q.prep_hint}</p>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-semibold">Study Checklist</h3>
                  <ul className="space-y-1.5 text-xs">
                    {prepPack.study_checklist.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="font-mono uppercase font-semibold text-[#1F6F5C] dark:text-[#5CC2A7] shrink-0">
                          [{item.priority}]
                        </span>
                        <span>
                          <strong>{item.topic}:</strong> {item.reason}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>

          {/* STAR+R Story Bank */}
          <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-5">
            <div>
              <h2 className="font-display text-base font-bold">STAR+R Story Bank ({starStories.length})</h2>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Ground behavioral stories in confirmed profile facts so numbers and tech stack stay consistent in interviews.
              </p>
            </div>

            <form onSubmit={handleSaveStarStory} className="space-y-3 border-b border-[#DDE0DA] dark:border-[#30332F] pb-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  value={starTitle}
                  onChange={(e) => setStarTitle(e.target.value)}
                  placeholder="Story title (e.g. API Latency Optimization)"
                  className="px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
                />
                <input
                  required
                  value={starCompetency}
                  onChange={(e) => setStarCompetency(e.target.value)}
                  placeholder="Competency (e.g. Ownership, Debugging)"
                  className="px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
                />
                <textarea required rows={2} value={starS} onChange={(e) => setStarS(e.target.value)} placeholder="Situation..." className="px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]" />
                <textarea required rows={2} value={starT} onChange={(e) => setStarT(e.target.value)} placeholder="Task..." className="px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]" />
                <textarea required rows={2} value={starA} onChange={(e) => setStarA(e.target.value)} placeholder="Action..." className="px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]" />
                <textarea required rows={2} value={starR} onChange={(e) => setStarR(e.target.value)} placeholder="Result..." className="px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]" />
                <input
                  value={starRef}
                  onChange={(e) => setStarRef(e.target.value)}
                  placeholder="Reflection — what you learned (optional)"
                  className="sm:col-span-2 px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
                />
              </div>

              {app.facts.length > 0 && (
                <div className="space-y-1 text-xs">
                  <p className="font-medium text-[#5D625D] dark:text-[#A5AAA4]">Grounded Profile Facts:</p>
                  <div className="flex flex-wrap gap-2">
                    {app.facts.slice(0, 6).map((fact) => {
                      const active = starFactIds.includes(fact.id);
                      return (
                        <button
                          key={fact.id}
                          type="button"
                          onClick={() =>
                            setStarFactIds(
                              active ? starFactIds.filter((x) => x !== fact.id) : [...starFactIds, fact.id]
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg border text-left max-w-xs truncate ${
                            active
                              ? 'border-[#1F6F5C] bg-[#1F6F5C]/10 text-[#1F6F5C] dark:border-[#5CC2A7] dark:text-[#5CC2A7]'
                              : 'border-[#DDE0DA] dark:border-[#30332F] text-[#5D625D]'
                          }`}
                          title={fact.text}
                        >
                          {fact.id} · {fact.text}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={savingStar}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
              >
                {savingStar ? 'Saving Story...' : 'Save STAR+R Story'}
              </button>
            </form>

            {starStories.length === 0 ? (
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">No STAR+R stories saved for this role yet.</p>
            ) : (
              <div className="space-y-3">
                {starStories.map((st) => (
                  <div key={st.id} className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-4 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold">
                        {st.title} · <span className="text-[#5D625D] dark:text-[#A5AAA4]">{st.competency}</span>
                      </p>
                      <div className="flex items-center gap-3">
                        <span className={st.fact_check_passed ? 'text-[#1F6F5C] dark:text-[#5CC2A7]' : 'text-amber-700 dark:text-amber-300'}>
                          {st.fact_check_passed ? 'Verified' : 'Check claims'}
                        </span>
                        <button type="button" onClick={() => void handleDeleteStar(st.id)} className="text-[#5D625D] hover:text-red-600">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p><strong>S:</strong> {st.situation} <strong>T:</strong> {st.task}</p>
                    <p><strong>A:</strong> {st.action} <strong>R:</strong> {st.result}</p>
                    {st.reflection && <p className="text-[#5D625D] dark:text-[#A5AAA4]"><strong>Reflection:</strong> {st.reflection}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Timeline */}
      {app.events && app.events.length > 0 && (
        <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-3">
          <h2 className="font-display text-base font-bold">Application Timeline</h2>
          <ul className="space-y-2.5 text-xs">
            {app.events.map((ev) => (
              <li key={ev.id} className="flex items-center justify-between gap-4 border-b border-[#DDE0DA] dark:border-[#30332F] pb-2 last:border-0">
                <div>
                  <span className="font-semibold capitalize">{ev.to_status.replace(/_/g, ' ')}</span>
                  {ev.note ? <span className="text-[#5D625D] dark:text-[#A5AAA4]"> · {ev.note}</span> : null}
                </div>
                <span className="font-mono text-[#5D625D] dark:text-[#A5AAA4] shrink-0">
                  {new Date(ev.created_at).toLocaleDateString('en-IN')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Confirmation Dialog for Marking Applied */}
      {showSubmitModal && (
        <div role="dialog" aria-modal="true" aria-labelledby="submit-dialog-title" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <h3 id="submit-dialog-title" className="font-display text-lg font-bold">
              Confirm Application Submission
            </h3>
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
              Confirm that you personally submitted your application on {app.job?.company}&rsquo;s site. We never auto-submit on your behalf.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="px-4 py-2 rounded-xl text-sm font-medium border border-[#DDE0DA] dark:border-[#30332F]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingApplied}
                onClick={handleConfirmApplied}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
              >
                {submittingApplied ? 'Updating...' : 'Yes, I submitted it'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* V2 Outcome Recording Modal (Rejected / Withdrawn / Offer) */}
      {outcomeTarget && (
        <div role="dialog" aria-modal="true" aria-labelledby="outcome-dialog-title" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveOutcome} className="max-w-md w-full rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <h3 id="outcome-dialog-title" className="font-display text-lg font-bold capitalize">
              Record Application {outcomeTarget}
            </h3>

            {outcomeTarget !== 'offer' && (
              <>
                <div>
                  <label htmlFor="out-stage" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                    Stage Reached
                  </label>
                  <select
                    id="out-stage"
                    value={outcomeStage}
                    onChange={(e) => setOutcomeStage(e.target.value as OutcomeStage)}
                    className="w-full px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
                  >
                    {OUTCOME_STAGES.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="out-reason" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                    Primary Reason
                  </label>
                  <select
                    id="out-reason"
                    value={outcomeReason}
                    onChange={(e) => setOutcomeReason(e.target.value as OutcomeReason)}
                    className="w-full px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
                  >
                    {OUTCOME_REASONS.map((r) => (
                      <option key={r.id} value={r.id}>{r.label}</option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {outcomeTarget === 'offer' && (
              <div>
                <label htmlFor="out-ctc" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                  Offer Compensation (LPA, optional)
                </label>
                <input
                  id="out-ctc"
                  type="number"
                  step="0.5"
                  min={0}
                  value={offerCtc}
                  onChange={(e) => setOfferCtc(e.target.value)}
                  placeholder="e.g. 12.5"
                  className="w-full px-3 py-2 rounded-xl text-sm font-mono border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
                />
              </div>
            )}

            <div>
              <label htmlFor="out-note" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                Notes / Feedback Received (optional)
              </label>
              <textarea
                id="out-note"
                rows={3}
                value={outcomeNote}
                onChange={(e) => setOutcomeNote(e.target.value)}
                placeholder="Topics asked or feedback to feed into Career Growth..."
                className="w-full px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setOutcomeTarget(null)} className="px-4 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]">
                Cancel
              </button>
              <button type="submit" disabled={savingOutcome} className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]">
                {savingOutcome ? 'Saving...' : 'Save Outcome'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
