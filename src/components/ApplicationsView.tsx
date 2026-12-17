import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ApplicationRecord, ApplicationStatus } from '../types.ts';
import { api } from '../lib/api.ts';

const STATUS_TABS: { id: string; label: string }[] = [
  { id: '', label: 'All' },
  { id: 'saved', label: 'Saved' },
  { id: 'draft', label: 'Draft' },
  { id: 'ready_for_review', label: 'Needs Review' },
  { id: 'approved', label: 'Approved' },
  { id: 'applied', label: 'Applied' },
  { id: 'interview', label: 'Interview' },
  { id: 'offer', label: 'Offer' },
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
  const [questionsText, setQuestionsText] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [approving, setApproving] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submittingApplied, setSubmittingApplied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [bulletsEdit, setBulletsEdit] = useState<{ text: string; fact_ids: string[] }[]>([]);
  const [coverEdit, setCoverEdit] = useState<{ text: string; fact_ids: string[] }[]>([]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getApplication(appId);
      setApp(data);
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

  const handleApprove = async (override = false) => {
    if (!app?.latest_draft) return;
    setApproving(true);
    setError(null);
    try {
      await api.approveKit(app.id, app.latest_draft.version, override);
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
            </p>
          </div>
          {app.job?.url && (
            <a
              href={app.job.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F] shrink-0"
            >
              <span>Open Company Site</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#DDE0DA] dark:border-[#30332F]">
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
                onClick={() => void handleStatusChange('rejected')}
                className="px-3.5 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
              >
                Mark Rejected
              </button>
            </>
          )}
          {app.status === 'interview' && (
            <button
              type="button"
              onClick={() => void handleStatusChange('offer')}
              className="px-3.5 py-2 rounded-xl text-xs font-medium bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
            >
              Mark Offer
            </button>
          )}
        </div>
      </div>

      {/* AI Kit Generator */}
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

      {/* Draft Review & Fact-Check Editor */}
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

          {/* Resume Bullets */}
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

          {/* Cover Letter */}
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
              <button
                type="button"
                disabled={approving}
                onClick={() => void handleApprove(!draft.fact_check.passed)}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
              >
                {approving
                  ? 'Approving...'
                  : draft.fact_check.passed
                    ? 'Approve Kit'
                    : 'Confirm Flagged Claims & Approve'}
              </button>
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
    </div>
  );
}
