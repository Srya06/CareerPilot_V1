import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  ChevronRight,
  Compass,
  Database,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  Flag,
  Loader2,
  Lock,
  Mail,
  Moon,
  RefreshCw,
  ShieldAlert,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type {
  AtsAuditResult,
  EmploymentType,
  JobSourceRecord,
  QualityReport,
  ReportStatus,
  ReportTargetType,
  WorkMode,
} from '../types.ts';
import type { HealthResponse, ProfileBundle } from '../lib/api.ts';
import { api } from '../lib/api.ts';
import {
  connectGmailWithGoogle,
  disconnectGmail,
  getGmailSessionSnapshot,
  subscribeGmailAuth,
  type GmailSessionState,
} from '../lib/gmail.ts';
import { safeExternalHref } from '../lib/urlSafety.ts';

export function ProfileSettingsView({
  bundle,
  navigate,
  onReload,
  onAccountDeleted,
  darkMode,
  onToggleDark,
}: {
  bundle: ProfileBundle | null;
  navigate: (path: string) => void;
  onReload: () => Promise<void>;
  onAccountDeleted: () => void;
  darkMode: boolean;
  onToggleDark: () => void;
}) {
  const [section, setSection] = useState<'overview' | 'profile' | 'resume' | 'assistance' | 'cloud' | 'account'>('overview');
  const [fullName, setFullName] = useState(bundle?.profile.full_name ?? '');
  const [headline, setHeadline] = useState(bundle?.profile.headline ?? '');
  const [degree, setDegree] = useState(bundle?.profile.degree ?? '');
  const [branch, setBranch] = useState(bundle?.profile.branch ?? '');
  const [gradYear, setGradYear] = useState(String(bundle?.profile.grad_year ?? ''));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [rolesInput, setRolesInput] = useState((bundle?.preferences.roles ?? []).join(', '));
  const [citiesInput, setCitiesInput] = useState((bundle?.preferences.cities ?? []).join(', '));
  const [workModes, setWorkModes] = useState<WorkMode[]>(bundle?.preferences.work_modes ?? ['hybrid', 'remote']);
  const [relocate, setRelocate] = useState(bundle?.preferences.relocate ?? true);
  const [employmentTypes, setEmploymentTypes] = useState<EmploymentType[]>(
    bundle?.preferences.employment_types ?? ['full_time', 'internship']
  );

  const [matchThreshold, setMatchThreshold] = useState(bundle?.settings.match_threshold ?? 65);
  const [dailyLimit, setDailyLimit] = useState(bundle?.settings.daily_draft_limit ?? 5);
  const [discoveryEnabled, setDiscoveryEnabled] = useState(bundle?.settings.discovery_enabled ?? true);
  const [includeRolesInput, setIncludeRolesInput] = useState((bundle?.settings.include_roles ?? []).join(', '));
  const [excludeRolesInput, setExcludeRolesInput] = useState((bundle?.settings.exclude_roles ?? []).join(', '));

  const [signedDownloadLinks, setSignedDownloadLinks] = useState<Record<string, string>>({});
  const [stats, setStats] = useState({ saved: 0, drafted: 0, applied: 0 });
  const [deleteText, setDeleteText] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [checkingCloud, setCheckingCloud] = useState(false);
  const [gmailSession, setGmailSession] = useState<GmailSessionState>(() => getGmailSessionSnapshot());
  const [gmailBusy, setGmailBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [atsAudit, setAtsAudit] = useState<AtsAuditResult | null>(null);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const activeResume = bundle?.resumes.find((r) => r.is_current) ?? bundle?.resumes[0] ?? null;

  useEffect(() => {
    const unsub = subscribeGmailAuth(setGmailSession);
    return () => unsub();
  }, []);

  const handleToggleGmail = async () => {
    setGmailBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (gmailSession.connected) {
        await disconnectGmail();
        setGmailSession({ connected: false, email: null, displayName: null, hasAccessToken: false });
        setNotice('Disconnected Gmail account.');
      } else {
        const next = await connectGmailWithGoogle();
        setGmailSession(next);
        setNotice(next.email ? `Connected Gmail (${next.email}).` : 'Connected Gmail account.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update Gmail connection.');
    } finally {
      setGmailBusy(false);
    }
  };

  const runAtsAudit = async (resumeId: string) => {
    setLoadingAudit(true);
    setAuditError(null);
    try {
      const res = await api.getResumeAtsAudit(resumeId);
      setAtsAudit(res);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Unable to run ATS health audit.');
    } finally {
      setLoadingAudit(false);
    }
  };

  useEffect(() => {
    if (section === 'resume' && activeResume?.id) {
      void runAtsAudit(activeResume.id);
    }
  }, [section, activeResume?.id]);

  useEffect(() => {
    void api.health().then(setHealth).catch(() => null);
    void api
      .listApplications()
      .then((res) => {
        const saved = res.items.filter((a) => a.status === 'saved').length;
        const drafted = res.items.filter((a) =>
          ['draft', 'ready_for_review', 'approved'].includes(a.status)
        ).length;
        const applied = res.items.filter((a) =>
          ['applied', 'interview', 'offer'].includes(a.status)
        ).length;
        setStats({ saved, drafted, applied });
      })
      .catch(() => null);
  }, [section]);

  useEffect(() => {
    if (bundle) {
      setFullName(bundle.profile.full_name);
      setHeadline(bundle.profile.headline);
      setDegree(bundle.profile.degree ?? '');
      setBranch(bundle.profile.branch ?? '');
      setGradYear(bundle.profile.grad_year ? String(bundle.profile.grad_year) : '');
      setRolesInput((bundle.preferences.roles ?? []).join(', '));
      setCitiesInput((bundle.preferences.cities ?? []).join(', '));
      setWorkModes(bundle.preferences.work_modes ?? ['hybrid', 'remote']);
      setRelocate(bundle.preferences.relocate);
      setEmploymentTypes(bundle.preferences.employment_types ?? ['full_time', 'internship']);
      setMatchThreshold(bundle.settings.match_threshold);
      setDailyLimit(bundle.settings.daily_draft_limit);
      setDiscoveryEnabled(bundle.settings.discovery_enabled);
      setIncludeRolesInput((bundle.settings.include_roles ?? []).join(', '));
      setExcludeRolesInput((bundle.settings.exclude_roles ?? []).join(', '));
    }
  }, [bundle]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const roles = rolesInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 8);
      const cities = citiesInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 12);

      await api.updateProfile({
        full_name: fullName,
        headline,
        degree: degree || null,
        branch: branch || null,
        grad_year: gradYear ? Number(gradYear) : null,
      });
      if (roles.length > 0) {
        await api.updatePreferences({
          roles,
          cities,
          work_modes: workModes,
          relocate,
          employment_types: employmentTypes,
        });
      }
      await onReload();
      setNotice('Profile and target preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadNewPdf = async (file: File) => {
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const res = (await api.uploadResume({ file })) as Awaited<ReturnType<typeof api.uploadResume>> & {
        extracted_name?: string | null;
      };
      if (res.parsed) {
        const firstEdu = res.parsed.education?.[0];
        await api.confirmResume(res.id, {
          ...res.parsed,
          full_name: fullName || res.extracted_name || bundle?.profile.full_name || 'Candidate',
          degree: firstEdu?.degree ?? (degree || null),
          branch: firstEdu?.branch ?? (branch || null),
          grad_year: firstEdu?.grad_year ?? (gradYear ? Number(gradYear) : null),
        });
        await onReload();
        setNotice(`Uploaded and confirmed ${file.name} (${res.parsed.skills.length} skills extracted).`);
      } else {
        setError('Could not extract facts from this PDF. Try another PDF or edit details directly.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleMintSignedUrl = async (resumeId: string) => {
    setError(null);
    try {
      const res = await api.getResumeSignedUrl(resumeId);
      const safe = safeExternalHref(res.signed_url);
      if (safe) {
        setSignedDownloadLinks((prev) => ({ ...prev, [resumeId]: safe }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate short-lived signed download URL.');
    }
  };

  const handleRetryResume = async (resumeId: string) => {
    setError(null);
    setNotice(null);
    try {
      await api.retryResume(resumeId);
      await onReload();
      setNotice('Resume parse retried.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retry failed.');
    }
  };

  const handleDeleteResume = async (resumeId: string) => {
    setError(null);
    try {
      await api.deleteResume(resumeId);
      await onReload();
      setNotice('Resume removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete resume.');
    }
  };

  const handleSaveSettings = async () => {
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await api.updateSettings({
        discovery_enabled: discoveryEnabled,
        match_threshold: matchThreshold,
        daily_draft_limit: dailyLimit,
        include_roles: includeRolesInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 15),
        exclude_roles: excludeRolesInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 15),
      });
      await onReload();
      setNotice('Application assistance settings updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    const data = await api.exportAccount();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'careerpilot-account-export.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async () => {
    if (deleteText !== 'DELETE') {
      setError('Type DELETE in uppercase to confirm.');
      return;
    }
    await api.deleteAccount();
    setShowDeleteModal(false);
    onAccountDeleted();
  };

  const handleRecheckCloud = async () => {
    setCheckingCloud(true);
    setError(null);
    setNotice(null);
    try {
      const updatedHealth = await api.health();
      setHealth(updatedHealth);
      if (updatedHealth.supabase_configured && updatedHealth.supabase_schema_ready) {
        setNotice('Supabase Postgres and private PDF storage are connected and synced.');
      } else if (updatedHealth.supabase_configured) {
        setError('Supabase credentials are set, but required Postgres tables are not ready yet.');
      } else {
        setNotice(`Running in ${updatedHealth.storage_mode ?? 'memory'} storage mode.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check storage health.');
    } finally {
      setCheckingCloud(false);
    }
  };

  const displayName = bundle?.profile.full_name || 'Your Profile';
  const degreeText = [bundle?.profile.degree, bundle?.profile.branch].filter(Boolean).join(' · ') || 'Complete profile';
  const citiesText = bundle?.preferences.cities.join(', ') || 'India & Remote';

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {section !== 'overview' && (
        <button
          type="button"
          onClick={() => setSection('overview')}
          className="text-sm font-medium text-[#1F6F5C] dark:text-[#5CC2A7] hover:underline"
        >
          Back to Profile Overview
        </button>
      )}

      {notice && (
        <div className="rounded-2xl border border-[#1F6F5C]/40 bg-[#1F6F5C]/10 px-4 py-3 text-sm text-[#1F6F5C] dark:text-[#5CC2A7]">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-2xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {section === 'overview' && (
        <div className="space-y-6">
          <div className="rounded-3xl bg-gradient-to-br from-[#F2F0EB] via-[#E4E1D8] to-[#D4D0C5] dark:from-[#232623] dark:to-[#181A18] border border-[#E5E2DA] dark:border-[#30332F] p-6 min-h-[168px] flex flex-col justify-between shadow-xs">
            <div className="flex items-start justify-between gap-4">
              <span className="text-xs font-mono uppercase tracking-wider text-[#5D625D] dark:text-[#A5AAA4]">
                Career Profile · Private
              </span>
              <div className="w-9 h-9 rounded-full bg-[#1B1D1B] dark:bg-[#5CC2A7] text-white dark:text-[#121312] flex items-center justify-center">
                <Compass className="w-4 h-4" />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pt-6">
              <div>
                <h1 className="font-display text-2xl font-bold tracking-tight text-[#1B1D1B] dark:text-[#ECEDEA]">
                  {displayName}
                </h1>
                <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4] mt-0.5">
                  {bundle?.preferences.roles.slice(0, 3).join(' · ') || 'No target roles set'}
                </p>
              </div>
              <div className="sm:text-right text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                <p className="font-semibold text-[#1B1D1B] dark:text-[#ECEDEA]">{degreeText}</p>
                <p>{citiesText}</p>
              </div>
            </div>
          </div>

          <section className="space-y-3">
            <h2 className="font-display text-sm font-bold text-[#1B1D1B] dark:text-[#ECEDEA]">
              Your stats
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Saved', value: stats.saved, icon: Briefcase, onClick: () => navigate('/app/applications') },
                { label: 'Kits Drafted', value: stats.drafted, icon: Sparkles, onClick: () => navigate('/app/applications') },
                { label: 'Applied', value: stats.applied, icon: UserCheck, onClick: () => navigate('/app/applications') },
                { label: 'Confirmed Skills', value: bundle?.skills.length ?? 0, icon: FileText, onClick: () => setSection('resume') },
              ].map((st) => {
                const Icon = st.icon;
                return (
                  <button
                    key={st.label}
                    type="button"
                    onClick={st.onClick}
                    className="rounded-2xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-4 text-left flex flex-col justify-between gap-4 hover:border-[#1F6F5C] dark:hover:border-[#5CC2A7] transition-colors"
                  >
                    <div className="flex items-center justify-between text-[#5D625D] dark:text-[#A5AAA4]">
                      <Icon className="w-4 h-4" />
                      <ChevronRight className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-mono tabular-nums text-2xl font-bold text-[#1B1D1B] dark:text-[#ECEDEA]">
                        {st.value}
                      </div>
                      <div className="text-xs text-[#5D625D] dark:text-[#A5AAA4] mt-0.5">
                        {st.label}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A7E78] dark:text-[#A5AAA4] px-1">
              Look
            </p>
            <div className="rounded-2xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {darkMode ? <Moon className="w-4 h-4 text-[#5CC2A7]" /> : <Sun className="w-4 h-4 text-[#1F6F5C]" />}
                <span className="text-sm font-medium">Appearance</span>
              </div>
              <div className="flex p-1 rounded-xl bg-[#F2F0EB] dark:bg-[#121312]">
                <button
                  type="button"
                  onClick={() => {
                    if (darkMode) onToggleDark();
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                    !darkMode ? 'bg-white text-[#1B1D1B] shadow-2xs' : 'text-[#A5AAA4]'
                  }`}
                >
                  Light
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!darkMode) onToggleDark();
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                    darkMode ? 'bg-[#272A27] text-white shadow-2xs' : 'text-[#5D625D]'
                  }`}
                >
                  Dark
                </button>
              </div>
            </div>
          </section>

          <section className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A7E78] dark:text-[#A5AAA4] px-1">
              Connected Email
            </p>
            <div className="rounded-2xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Mail className="w-4 h-4 mt-0.5 text-[#1F6F5C] dark:text-[#5CC2A7] shrink-0" />
                <div>
                  <p className="text-sm font-medium">
                    {gmailSession.connected
                      ? `Gmail connected (${gmailSession.email || 'Authorized'})`
                      : 'Gmail not connected'}
                  </p>
                  <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                    Used only when you explicitly save drafts or confirm sending HR outreach emails.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={gmailBusy}
                onClick={() => void handleToggleGmail()}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F] whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                {gmailBusy
                  ? 'Working...'
                  : gmailSession.connected
                  ? 'Disconnect Gmail'
                  : 'Connect Gmail'}
              </button>
            </div>
          </section>

          <section className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A7E78] dark:text-[#A5AAA4] px-1">
              Preferences
            </p>
            <div className="rounded-2xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] divide-y divide-[#E5E2DA] dark:divide-[#30332F] overflow-hidden">
              {[
                { id: 'profile' as const, label: 'Candidate Profile & Target Preferences', icon: UserCheck },
                { id: 'resume' as const, label: `Resume & Confirmed Skills (${bundle?.skills.length ?? 0})`, icon: FileUp },
                { id: 'assistance' as const, label: 'Application Assistance & Privacy Locks', icon: Sliders },
                { id: 'cloud' as const, label: 'Database & Storage Status', icon: Database },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => setSection(row.id)}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left text-sm font-medium hover:bg-[#FAF9F6] dark:hover:bg-[#272A27] transition-colors"
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4 text-[#5D625D] dark:text-[#A5AAA4]" />
                      <span>{row.label}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#7A7E78]" />
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A7E78] dark:text-[#A5AAA4] px-1">
              More
            </p>
            <div className="rounded-2xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] divide-y divide-[#E5E2DA] dark:divide-[#30332F] overflow-hidden">
              <button
                type="button"
                onClick={() => navigate('/app/reports')}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left text-sm font-medium hover:bg-[#FAF9F6] dark:hover:bg-[#272A27]"
              >
                <span className="flex items-center gap-3">
                  <Flag className="w-4 h-4 text-[#5D625D] dark:text-[#A5AAA4]" />
                  <span>Quality Reports</span>
                </span>
                <ChevronRight className="w-4 h-4 text-[#7A7E78]" />
              </button>
              <button
                type="button"
                onClick={() => setSection('account')}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left text-sm font-medium hover:bg-[#FAF9F6] dark:hover:bg-[#272A27]"
              >
                <span className="flex items-center gap-3">
                  <Lock className="w-4 h-4 text-[#5D625D] dark:text-[#A5AAA4]" />
                  <span>Account, Export &amp; Deletion</span>
                </span>
                <ChevronRight className="w-4 h-4 text-[#7A7E78]" />
              </button>
            </div>
          </section>
        </div>
      )}

      {section === 'profile' && (
        <form onSubmit={handleSaveProfile} className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-5">
          <h2 className="font-display text-lg font-bold">Candidate Profile &amp; Target Preferences</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">Full Name</label>
              <input id="prof-name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]" />
            </div>
            <div>
              <label htmlFor="prof-head" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">Headline</label>
              <input id="prof-head" value={headline} onChange={(e) => setHeadline(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]" />
            </div>
            <div>
              <label htmlFor="prof-deg" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">Degree</label>
              <input id="prof-deg" value={degree} onChange={(e) => setDegree(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]" />
            </div>
            <div>
              <label htmlFor="prof-branch" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">Branch</label>
              <input id="prof-branch" value={branch} onChange={(e) => setBranch(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]" />
            </div>
            <div>
              <label htmlFor="prof-year" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">Graduation Year</label>
              <input id="prof-year" type="number" min={2000} max={2035} value={gradYear} onChange={(e) => setGradYear(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm font-mono border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]" />
            </div>
            <div>
              <label htmlFor="prof-cities" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">Target Cities (comma-separated)</label>
              <input id="prof-cities" value={citiesInput} onChange={(e) => setCitiesInput(e.target.value)} placeholder="Bengaluru, Pune, Hyderabad" className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="prof-roles" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">Target Roles (1–8, comma-separated)</label>
              <input id="prof-roles" value={rolesInput} onChange={(e) => setRolesInput(e.target.value)} placeholder="Backend Engineer, Full-Stack Developer" className="w-full px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]" />
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <p className="font-medium text-[#5D625D] dark:text-[#A5AAA4]">Work modes</p>
            <div className="flex flex-wrap gap-2">
              {(['remote', 'hybrid', 'onsite'] as WorkMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() =>
                    setWorkModes(workModes.includes(m) ? workModes.filter((x) => x !== m) : [...workModes, m])
                  }
                  className={`px-3 py-1.5 rounded-lg border capitalize ${
                    workModes.includes(m)
                      ? 'border-[#1F6F5C] bg-[#1F6F5C]/10 text-[#1F6F5C] dark:border-[#5CC2A7] dark:text-[#5CC2A7]'
                      : 'border-[#DDE0DA] dark:border-[#30332F]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={relocate} onChange={(e) => setRelocate(e.target.checked)} className="h-4 w-4 accent-[#1F6F5C]" />
            <span>Open to relocating within India</span>
          </label>

          <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]">
            {saving ? 'Saving...' : 'Save Profile & Preferences'}
          </button>
        </form>
      )}

      {section === 'resume' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-lg font-bold">
                Confirmed Skills ({bundle?.skills.length ?? 0}) &amp; Resumes
              </h2>
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F] cursor-pointer whitespace-nowrap shrink-0">
                {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileUp className="w-3.5 h-3.5" />}
                <span>{uploading ? 'Parsing PDF...' : 'Upload New PDF'}</span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadNewPdf(f);
                  }}
                />
              </label>
            </div>
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4] leading-relaxed">
              {(bundle?.skills ?? []).map((s) => s.name).join(' · ') || 'No skills confirmed yet.'}
            </p>

            {(bundle?.resumes ?? []).length > 0 && (
              <div className="border-t border-[#DDE0DA] dark:border-[#30332F] pt-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5D625D] dark:text-[#A5AAA4]">
                  Uploaded Versions
                </h3>
                <div className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
                  {(bundle?.resumes ?? []).map((r) => (
                    <div
                      key={r.id}
                      className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-medium text-sm">
                          v{r.version} · {r.filename}
                          {r.is_current ? ' (Active)' : ''}
                        </p>
                        <p className="text-[#5D625D] dark:text-[#A5AAA4]">
                          Status: {r.parse_status.replace(/_/g, ' ')}
                          {r.page_count ? ` · ${r.page_count} page(s)` : ''}
                          {r.provenance ? ` · ${r.provenance}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {r.storage_path && !signedDownloadLinks[r.id] && (
                          <button
                            type="button"
                            onClick={() => void handleMintSignedUrl(r.id)}
                            className="px-3 py-1.5 rounded-lg border border-[#DDE0DA] dark:border-[#30332F] whitespace-nowrap shrink-0"
                          >
                            Get Signed Link
                          </button>
                        )}
                        {signedDownloadLinks[r.id] && (
                          <a
                            href={signedDownloadLinks[r.id]}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1F6F5C]/10 text-[#1F6F5C] dark:text-[#5CC2A7] font-semibold whitespace-nowrap shrink-0"
                          >
                            <span>Download PDF</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        {r.parse_status === 'failed' && (
                          <button
                            type="button"
                            onClick={() => void handleRetryResume(r.id)}
                            className="px-3 py-1.5 rounded-lg border border-[#1F6F5C] text-[#1F6F5C] whitespace-nowrap shrink-0"
                          >
                            Retry Parse
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteResume(r.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-[#DDE0DA] dark:border-[#30332F] text-red-600 whitespace-nowrap shrink-0"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <section className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-lg font-bold">ATS Resume Health Audit</h2>
                <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                  Deterministic structure, section-heading, word-budget, and quantified bullet check on your active resume.
                </p>
              </div>
              {activeResume && (
                <button
                  type="button"
                  disabled={loadingAudit}
                  onClick={() => void runAtsAudit(activeResume.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F] whitespace-nowrap shrink-0 self-start"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingAudit ? 'animate-spin' : ''}`} />
                  <span>{loadingAudit ? 'Auditing...' : 'Re-run Audit'}</span>
                </button>
              )}
            </div>

            {!activeResume ? (
              <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                Upload and confirm a resume above to inspect ATS readability and bullet quantification metrics.
              </p>
            ) : loadingAudit && !atsAudit ? (
              <div className="h-24 rounded-xl bg-[#F1F2EF] dark:bg-[#121312] animate-pulse" />
            ) : auditError ? (
              <div role="alert" className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-800 dark:text-red-200">
                {auditError}
              </div>
            ) : atsAudit ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-y border-[#DDE0DA] dark:border-[#30332F] py-4">
                  <div>
                    <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">ATS Score</p>
                    <p className="font-mono tabular-nums text-2xl font-bold text-[#1F6F5C] dark:text-[#5CC2A7] mt-0.5">
                      {atsAudit.overall_score}/100
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">Word Count</p>
                    <p className="font-mono tabular-nums text-2xl font-bold mt-0.5">{atsAudit.word_count}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">Pages</p>
                    <p className="font-mono tabular-nums text-2xl font-bold mt-0.5">
                      {atsAudit.page_count ?? '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">Quantified Bullets</p>
                    <p className="font-mono tabular-nums text-2xl font-bold mt-0.5">
                      {atsAudit.quantified_entries_count}/{atsAudit.total_entries_checked}
                    </p>
                  </div>
                </div>

                <div className="text-xs space-y-1 text-[#5D625D] dark:text-[#A5AAA4]">
                  <p>
                    <span className="font-semibold text-[#1B1D1B] dark:text-[#ECEDEA]">Detected sections:</span>{' '}
                    {atsAudit.sections_detected.length > 0 ? atsAudit.sections_detected.join(' · ') : 'None detected'}
                  </p>
                  {atsAudit.missing_sections.length > 0 && (
                    <p>
                      <span className="font-semibold text-amber-700 dark:text-amber-300">Missing headings:</span>{' '}
                      {atsAudit.missing_sections.join(' · ')}
                    </p>
                  )}
                </div>

                {atsAudit.issues.length === 0 ? (
                  <p className="text-xs text-[#1F6F5C] dark:text-[#5CC2A7] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>No structural ATS readability blockers detected.</span>
                  </p>
                ) : (
                  <div className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
                    {atsAudit.issues.map((issue) => (
                      <div key={issue.code} className="py-3 first:pt-0 last:pb-0 text-xs space-y-1">
                        <p className="font-semibold">
                          <span
                            className={`font-mono uppercase mr-2 ${
                              issue.severity === 'critical'
                                ? 'text-red-700 dark:text-red-300'
                                : issue.severity === 'warning'
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-[#1F6F5C] dark:text-[#5CC2A7]'
                            }`}
                          >
                            [{issue.severity}]
                          </span>
                          <span>{issue.message}</span>
                        </p>
                        <p className="text-[#5D625D] dark:text-[#A5AAA4]">{issue.recommendation}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </section>
        </div>
      )}

      {section === 'assistance' && (
        <div className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-5">
          <h2 className="font-display text-lg font-bold">Application Assistance Controls</h2>

          <label className="flex items-center justify-between gap-4 text-sm">
            <span>Enable matched job discovery</span>
            <input type="checkbox" checked={discoveryEnabled} onChange={(e) => setDiscoveryEnabled(e.target.checked)} className="h-4 w-4 accent-[#1F6F5C]" />
          </label>

          <div className="space-y-1">
            <label htmlFor="thresh-range" className="flex justify-between text-sm">
              <span>Draft suggestion threshold</span>
              <span className="font-mono tabular-nums font-semibold">{matchThreshold}/100</span>
            </label>
            <input id="thresh-range" type="range" min={0} max={100} value={matchThreshold} onChange={(e) => setMatchThreshold(Number(e.target.value))} className="w-full accent-[#1F6F5C]" />
          </div>

          <div className="space-y-1">
            <label htmlFor="daily-limit" className="block text-sm">Daily draft limit (1–10)</label>
            <input id="daily-limit" type="number" min={1} max={10} value={dailyLimit} onChange={(e) => setDailyLimit(Number(e.target.value))} className="w-28 px-3 py-2 rounded-xl text-sm font-mono border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="inc-roles" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                Include roles (comma-separated)
              </label>
              <input id="inc-roles" value={includeRolesInput} onChange={(e) => setIncludeRolesInput(e.target.value)} placeholder="backend, full-stack" className="w-full px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]" />
            </div>
            <div>
              <label htmlFor="exc-roles" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                Exclude roles (comma-separated)
              </label>
              <input id="exc-roles" value={excludeRolesInput} onChange={(e) => setExcludeRolesInput(e.target.value)} placeholder="sales, support" className="w-full px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]" />
            </div>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="rounded-2xl border border-[#E5E2DA] dark:border-[#30332F] bg-[#F2F0EB] dark:bg-[#121312] p-4 flex items-center justify-between gap-4">
              <div>
                <p className="font-semibold">Review before submission: ON</p>
                <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                  Locked safety rule. Applications and outreach emails are never sent automatically.
                </p>
              </div>
              <Lock className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7] shrink-0" />
            </div>

            <div className="rounded-2xl border border-[#E5E2DA] dark:border-[#30332F] bg-[#F2F0EB] dark:bg-[#121312] p-4 text-xs space-y-1 text-[#5D625D] dark:text-[#A5AAA4]">
              <p><strong className="text-[#1B1D1B] dark:text-[#ECEDEA]">Recruiter visibility: OFF</strong> — No recruiters can see profiles yet.</p>
              <p><strong className="text-[#1B1D1B] dark:text-[#ECEDEA]">WhatsApp alerts:</strong> Coming later.</p>
            </div>
          </div>

          <button type="button" onClick={handleSaveSettings} className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]">
            Save Assistance Settings
          </button>
        </div>
      )}

      {section === 'cloud' && (
        <div className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
              <h2 className="font-display text-lg font-bold">Database &amp; Storage Status</h2>
            </div>
            <button
              type="button"
              disabled={checkingCloud}
              onClick={() => void handleRecheckCloud()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingCloud ? 'animate-spin' : ''}`} />
              <span>{checkingCloud ? 'Checking...' : 'Check Status'}</span>
            </button>
          </div>

          {health?.supabase_configured && health.supabase_schema_ready ? (
            <p className="text-sm text-[#1F6F5C] dark:text-[#5CC2A7] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Connected to Supabase PostgreSQL &amp; private PDF storage.</span>
            </p>
          ) : health?.supabase_configured ? (
            <p className="text-sm text-amber-700 dark:text-amber-300">
              Supabase environment credentials detected, but schema tables are not ready. Apply <code className="font-mono">supabase/schema.sql</code> in the Supabase SQL Editor.
            </p>
          ) : (
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
              Active runtime storage mode: <span className="font-mono font-semibold">{health?.storage_mode ?? 'memory'}</span> (isolated in-memory non-production store; zero disk JSON writes). Configure Supabase PostgreSQL environment variables for persistent cloud storage.
            </p>
          )}
        </div>
      )}

      {section === 'account' && (
        <div className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <h2 className="font-display text-lg font-bold">Data Export &amp; Account Deletion</h2>
          <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
            Recruiter profile visibility: <span className="font-semibold">OFF</span> · No recruiters can see profiles yet.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export All My Data (JSON)</span>
            </button>
            <button
              type="button"
              onClick={() => setShowDeleteModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Account</span>
            </button>
          </div>
        </div>
      )}

      {showDeleteModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-red-700 dark:text-red-300">
              Permanently Delete Account
            </h3>
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
              This deletes your profile, confirmed resumes, PDF binaries, workflow checkpoints, drafts, applications, and reports. Type <span className="font-mono font-bold">DELETE</span> to confirm.
            </p>
            <input
              value={deleteText}
              onChange={(e) => setDeleteText(e.target.value)}
              placeholder="DELETE"
              className="w-full px-3.5 py-2 rounded-xl text-sm font-mono border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
            />
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setShowDeleteModal(false)} className="px-4 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]">
                Cancel
              </button>
              <button type="button" onClick={handleDelete} className="px-4 py-2 rounded-xl text-xs font-semibold bg-red-600 text-white">
                Permanently Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ReportsView() {
  const [reports, setReports] = useState<QualityReport[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .listReports()
      .then((res) => setReports(res.items))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">My Quality Reports</h1>
        <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
          Reports on expired jobs, inaccurate matches, or invalid recruiter emails are reviewed safely.
        </p>
      </div>

      {loading ? (
        <div className="h-32 rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#F1F2EF] dark:bg-[#1C1E1C] animate-pulse" />
      ) : reports.length === 0 ? (
        <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-8 text-sm text-[#5D625D] dark:text-[#A5AAA4]">
          You have not submitted any quality reports yet. Use the Report button on any job or contact to flag issues.
        </div>
      ) : (
        <div className="space-y-3">
          {reports.map((r) => (
            <div key={r.id} className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 flex items-center justify-between gap-4 text-sm">
              <div>
                <p className="font-semibold capitalize">
                  {r.target_type.replace(/_/g, ' ')} · {r.category.replace(/_/g, ' ')}
                </p>
                {r.description && <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4] mt-1">{r.description}</p>}
                {r.resolution_note && (
                  <p className="text-xs text-[#1F6F5C] dark:text-[#5CC2A7] mt-1">
                    Resolution: {r.resolution_note}
                  </p>
                )}
              </div>
              <span className="font-mono text-xs capitalize shrink-0">{r.status.replace(/_/g, ' ')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminModerationView() {
  const [activeTab, setActiveTab] = useState<'reports' | 'sources'>('reports');
  const [reports, setReports] = useState<QualityReport[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [invalidateContact, setInvalidateContact] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const [sources, setSources] = useState<JobSourceRecord[]>([]);
  const [loadingSources, setLoadingSources] = useState(false);
  const [sourceType, setSourceType] = useState<'greenhouse' | 'lever' | 'ashby'>('greenhouse');
  const [boardToken, setBoardToken] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [termsApproved, setTermsApproved] = useState(false);
  const [probingSource, setProbingSource] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    ok: boolean;
    raw_count: number;
    india_jobs_count: number;
    sample_titles: string[];
    error?: string;
  } | null>(null);

  const loadReports = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminListReports(statusFilter || undefined);
      setReports(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load moderation queue.');
    } finally {
      setLoading(false);
    }
  };

  const loadSources = async () => {
    setLoadingSources(true);
    setError(null);
    try {
      const res = await api.adminListSources();
      setSources(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load permitted ATS sources.');
    } finally {
      setLoadingSources(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'reports') {
      void loadReports();
    } else {
      void loadSources();
    }
  }, [activeTab, statusFilter]);

  const handleResolve = async (r: QualityReport, nextStatus: ReportStatus) => {
    setBusyId(r.id);
    setError(null);
    try {
      await api.adminResolveReport(r.id, {
        status: nextStatus,
        resolution_note: notes[r.id]?.trim() || `Marked ${nextStatus} by moderator`,
        invalidate_target_contact: r.target_type === 'recruiter_contact' ? Boolean(invalidateContact[r.id]) : undefined,
      });
      await loadReports();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update report.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSourceProbeOrSave = async (probeOnly: boolean) => {
    if (!boardToken.trim() || !companyName.trim()) {
      setError('Company name and ATS board token are required.');
      return;
    }
    if (!probeOnly && !termsApproved) {
      setError('Confirm public board terms approval before saving an ATS source.');
      return;
    }
    setProbingSource(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.adminAddOrProbeSource({
        source_type: sourceType,
        board_token: boardToken.trim(),
        company_name: companyName.trim(),
        terms_approved: termsApproved,
        probe_only: probeOnly,
      });
      setProbeResult(res.probe);
      if (!probeOnly && res.source) {
        setNotice(`Saved permitted ATS board for ${res.source.company_name}.`);
        setBoardToken('');
        setCompanyName('');
        setTermsApproved(false);
        await loadSources();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ATS board probe/save failed.');
    } finally {
      setProbingSource(false);
    }
  };

  const handlePatchSource = async (
    src: JobSourceRecord,
    patch: { enabled?: boolean; reset_circuit_breaker?: boolean }
  ) => {
    setBusyId(src.id);
    setError(null);
    setNotice(null);
    try {
      await api.adminPatchSource(src.id, patch);
      setNotice(`Updated ${src.company_name} (${src.source_type}).`);
      await loadSources();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update ATS source.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-[#1F6F5C] dark:text-[#5CC2A7]" />
            <span>Admin Operations &amp; Moderation</span>
          </h1>
          <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
            Triage duplicate-grouped reports and monitor permitted ATS board reliability &amp; circuit breakers.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F2F0EB] dark:bg-[#1C1E1C] border border-[#DDE0DA] dark:border-[#30332F] self-start">
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
              activeTab === 'reports'
                ? 'bg-white dark:bg-[#272A27] text-[#1B1D1B] dark:text-[#ECEDEA] shadow-2xs'
                : 'text-[#5D625D] dark:text-[#A5AAA4]'
            }`}
          >
            Moderation Queue
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sources')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
              activeTab === 'sources'
                ? 'bg-white dark:bg-[#272A27] text-[#1B1D1B] dark:text-[#ECEDEA] shadow-2xs'
                : 'text-[#5D625D] dark:text-[#A5AAA4]'
            }`}
          >
            Permitted ATS Sources
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-[#1F6F5C]/40 bg-[#1F6F5C]/10 px-4 py-3 text-sm text-[#1F6F5C] dark:text-[#5CC2A7]">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-red-300 dark:border-red-800 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {activeTab === 'reports' ? (
        <>
          <div className="flex justify-end">
            <select
              aria-label="Filter moderation reports by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C]"
            >
              <option value="">All statuses</option>
              <option value="submitted">Submitted</option>
              <option value="needs_admin_review">Needs Review</option>
              <option value="resolved">Resolved</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>

          {loading ? (
            <div className="h-32 rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#F1F2EF] dark:bg-[#1C1E1C] animate-pulse" />
          ) : reports.length === 0 ? (
            <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-8 text-sm text-[#5D625D] dark:text-[#A5AAA4]">
              No reports matching the active filter.
            </div>
          ) : (
            <div className="space-y-4">
              {reports.map((r) => (
                <div key={r.id} className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 space-y-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold capitalize">
                        {r.target_type.replace(/_/g, ' ')} · {r.category.replace(/_/g, ' ')}
                        {(r.duplicate_count ?? 1) > 1 && (
                          <span className="ml-2 font-mono text-xs text-amber-700 dark:text-amber-300">
                            ({r.duplicate_count} duplicate reports)
                          </span>
                        )}
                      </p>
                      <p className="text-xs font-mono text-[#5D625D] dark:text-[#A5AAA4]">
                        Target: {r.target_id}
                      </p>
                    </div>
                    <span className="font-mono text-xs capitalize text-[#5D625D] dark:text-[#A5AAA4]">
                      {r.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  {r.description && (
                    <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">{r.description}</p>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2 pt-2">
                    <input
                      value={notes[r.id] ?? ''}
                      onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
                      placeholder="Resolution note..."
                      className="flex-1 px-3 py-1.5 rounded-xl text-xs border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
                    />
                    {r.target_type === 'recruiter_contact' && (
                      <label className="inline-flex items-center gap-1.5 text-xs px-2">
                        <input
                          type="checkbox"
                          checked={Boolean(invalidateContact[r.id])}
                          onChange={(e) => setInvalidateContact({ ...invalidateContact, [r.id]: e.target.checked })}
                          className="h-3.5 w-3.5 accent-[#1F6F5C]"
                        />
                        <span>Invalidate contact</span>
                      </label>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void handleResolve(r, 'resolved')}
                        className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] whitespace-nowrap shrink-0"
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void handleResolve(r, 'rejected')}
                        className="px-3.5 py-1.5 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F] whitespace-nowrap shrink-0"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-6">
          <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-bold">Add or Probe Permitted ATS Board</h2>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Verify public Greenhouse, Lever, or Ashby board yield before activating scheduled ingestion.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label htmlFor="adm-src-type" className="block font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                  ATS Provider
                </label>
                <select
                  id="adm-src-type"
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value as 'greenhouse' | 'lever' | 'ashby')}
                  className="w-full px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]"
                >
                  <option value="greenhouse">Greenhouse</option>
                  <option value="lever">Lever</option>
                  <option value="ashby">Ashby</option>
                </select>
              </div>
              <div>
                <label htmlFor="adm-src-company" className="block font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                  Company Name
                </label>
                <input
                  id="adm-src-company"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Razorpay"
                  className="w-full px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]"
                />
              </div>
              <div>
                <label htmlFor="adm-src-token" className="block font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                  Board Token
                </label>
                <input
                  id="adm-src-token"
                  value={boardToken}
                  onChange={(e) => setBoardToken(e.target.value)}
                  placeholder="razorpaysoftwareprivatelimited"
                  className="w-full px-3 py-2 rounded-xl text-sm font-mono border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={termsApproved}
                onChange={(e) => setTermsApproved(e.target.checked)}
                className="h-4 w-4 accent-[#1F6F5C]"
              />
              <span>Confirm this board uses a permitted public ATS API feed (terms approved).</span>
            </label>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={probingSource}
                onClick={() => void handleSourceProbeOrSave(true)}
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F] whitespace-nowrap shrink-0"
              >
                {probingSource ? 'Probing...' : 'Probe Board'}
              </button>
              <button
                type="button"
                disabled={probingSource || !termsApproved}
                onClick={() => void handleSourceProbeOrSave(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Save Approved Source
              </button>
            </div>

            {probeResult && (
              <div className="border-t border-[#DDE0DA] dark:border-[#30332F] pt-3 text-xs space-y-1">
                <p className={probeResult.ok ? 'font-semibold text-[#1F6F5C] dark:text-[#5CC2A7]' : 'font-semibold text-red-700 dark:text-red-300'}>
                  {probeResult.ok ? 'Probe Succeeded' : 'Probe Failed'} ·{' '}
                  <span className="font-mono tabular-nums">{probeResult.raw_count}</span> total listings ·{' '}
                  <span className="font-mono tabular-nums">{probeResult.india_jobs_count}</span> India/Remote matches
                </p>
                {probeResult.sample_titles.length > 0 && (
                  <p className="text-[#5D625D] dark:text-[#A5AAA4]">
                    Samples: {probeResult.sample_titles.join(' · ')}
                  </p>
                )}
                {probeResult.error && (
                  <p className="text-red-700 dark:text-red-300">{probeResult.error}</p>
                )}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold">Permitted ATS Sources &amp; Circuit Breakers</h2>
              <button
                type="button"
                onClick={() => void loadSources()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingSources ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {loadingSources ? (
              <div className="h-28 rounded-xl bg-[#F1F2EF] dark:bg-[#121312] animate-pulse" />
            ) : sources.length === 0 ? (
              <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">No ATS sources registered.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#DDE0DA] dark:border-[#30332F] text-[#5D625D] dark:text-[#A5AAA4]">
                      <th className="text-left py-2 pr-3 font-medium">Company &amp; Feed</th>
                      <th className="text-right py-2 px-3 font-medium">Reliability</th>
                      <th className="text-right py-2 px-3 font-medium">Last Yield</th>
                      <th className="text-right py-2 px-3 font-medium">Latency</th>
                      <th className="text-right py-2 px-3 font-medium">Failures</th>
                      <th className="text-left py-2 px-3 font-medium">Status</th>
                      <th className="text-right py-2 pl-3 font-medium">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
                    {sources.map((src) => (
                      <tr key={src.id}>
                        <td className="py-3 pr-3">
                          <p className="font-semibold text-sm">{src.company_name}</p>
                          <p className="font-mono text-[#5D625D] dark:text-[#A5AAA4]">
                            {src.source_type} · {src.board_token}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {src.reliability_score ?? 100}%
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {src.last_yield_count ?? 0}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {src.last_latency_ms != null ? `${src.last_latency_ms}ms` : '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {src.consecutive_failures}
                        </td>
                        <td className="py-3 px-3">
                          <span className={src.enabled ? 'text-[#1F6F5C] dark:text-[#5CC2A7] font-semibold' : 'text-amber-700 dark:text-amber-300 font-semibold'}>
                            {src.enabled ? 'Enabled' : src.paused_reason ? `Paused (${src.paused_reason})` : 'Disabled'}
                          </span>
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === src.id}
                              onClick={() => void handlePatchSource(src, { enabled: !src.enabled })}
                              className="px-2.5 py-1 rounded-lg border border-[#DDE0DA] dark:border-[#30332F] whitespace-nowrap shrink-0"
                            >
                              {src.enabled ? 'Disable' : 'Enable'}
                            </button>
                            {(src.consecutive_failures > 0 || !src.enabled || Boolean(src.paused_reason)) && (
                              <button
                                type="button"
                                disabled={busyId === src.id}
                                onClick={() => void handlePatchSource(src, { reset_circuit_breaker: true })}
                                className="px-2.5 py-1 rounded-lg bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] font-semibold whitespace-nowrap shrink-0"
                              >
                                Reset Breaker
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

const REPORT_CATEGORIES: Record<ReportTargetType, string[]> = {
  job: ['expired', 'broken_link', 'inaccurate', 'duplicate', 'suspicious', 'wrong_category', 'other'],
  recruiter_contact: ['bad_email', 'left_company', 'outdated_title', 'unrelated', 'duplicate', 'remove_request', 'other'],
  match: ['wrong_skill', 'extraction_error', 'wrong_eligibility', 'preference_ignored', 'misleading_score', 'other'],
  outreach: ['inaccurate', 'other'],
};

export function ReportModal({
  target,
  onClose,
}: {
  target: { targetType: ReportTargetType; targetId: string; label: string } | null;
  onClose: () => void;
}) {
  const [category, setCategory] = useState('expired');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (target) {
      setCategory(REPORT_CATEGORIES[target.targetType][0]);
      setDescription('');
      setDone(false);
    }
  }, [target]);

  if (!target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.submitReport({
        target_type: target.targetType,
        target_id: target.targetId,
        category,
        description: description || undefined,
      });
      setDone(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
        <h3 className="font-display text-lg font-bold">Report Issue</h3>
        <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">{target.label}</p>

        {done ? (
          <div className="space-y-4">
            <p className="text-sm text-[#1F6F5C] dark:text-[#5CC2A7]">
              Report submitted. You can track its status under Reports.
            </p>
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]">
              Close
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="rep-cat" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                Category
              </label>
              <select
                id="rep-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
              >
                {REPORT_CATEGORIES[target.targetType].map((cat) => (
                  <option key={cat} value={cat}>
                    {cat.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rep-desc" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                Details (optional)
              </label>
              <textarea
                id="rep-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
              />
            </div>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]">
                {submitting ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function PublicInfoPage({
  page,
  onBack,
}: {
  page: 'privacy' | 'terms' | 'contact' | 'report-listing';
  onBack: () => void;
}) {
  const [url, setUrl] = useState('');
  const [reason, setReason] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handlePublicReport = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.submitPublicReport(url, reason);
    setSubmitted(true);
  };

  return (
    <div className="min-h-screen bg-[#FAFAF8] dark:bg-[#121312] text-[#1B1D1B] dark:text-[#ECEDEA] py-12 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <button type="button" onClick={onBack} className="text-sm text-[#1F6F5C] dark:text-[#5CC2A7] hover:underline">
          Back to CareerPilot
        </button>

        <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 sm:p-8 space-y-4 text-sm leading-relaxed">
          {page === 'privacy' && (
            <>
              <h1 className="font-display text-2xl font-bold">Privacy &amp; AI Data Disclosure</h1>
              <p>CareerPilot is built for adults aged 18+ in India.</p>
              <p>
                <strong>PII Scrubber &amp; Stateless Processing:</strong> Before resume text is sent to our AI provider (Google Gemini, <code className="font-mono">store: false</code>), raw email addresses, phone numbers, Aadhaar, and PAN identifiers are scrubbed by default unless explicitly permitted.
              </p>
              <p>
                <strong>Authentication &amp; Storage:</strong> When Supabase Auth is enabled, email/user identity secures row-level access. Uploaded resume PDFs live in a private bucket and are only retrieved using short-lived signed URLs.
              </p>
              <p>
                <strong>Your rights:</strong> You can export all stored JSON data or permanently delete your account (including stored PDFs and workflow checkpoints) from Profile &gt; Account, Export &amp; Deletion.
              </p>
            </>
          )}

          {page === 'terms' && (
            <>
              <h1 className="font-display text-2xl font-bold">Terms of Use</h1>
              <p>You confirm you are 18 years or older and located in India.</p>
              <p>Match scores reflect fit to listed job requirements and are never a guarantee or probability of hiring.</p>
              <p>You are responsible for reviewing every application draft and email before submitting or sending externally.</p>
            </>
          )}

          {page === 'contact' && (
            <>
              <h1 className="font-display text-2xl font-bold">Contact &amp; Support</h1>
              <p>For privacy, removal requests, or bug reports, use the Report Listing page or reach out to the workspace maintainer listed in your deployment README.</p>
            </>
          )}

          {page === 'report-listing' && (
            <>
              <h1 className="font-display text-2xl font-bold">Report a Public Listing</h1>
              {submitted ? (
                <p className="text-[#1F6F5C] dark:text-[#5CC2A7]">Thank you. Your listing report has been logged for review.</p>
              ) : (
                <form onSubmit={handlePublicReport} className="space-y-4">
                  <div>
                    <label htmlFor="pub-url" className="block text-xs font-medium mb-1">Listing URL</label>
                    <input id="pub-url" type="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." className="w-full px-3.5 py-2 rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]" />
                  </div>
                  <div>
                    <label htmlFor="pub-reason" className="block text-xs font-medium mb-1">Reason</label>
                    <textarea id="pub-reason" rows={3} required minLength={5} value={reason} onChange={(e) => setReason(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]" />
                  </div>
                  <button type="submit" className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]">
                    Submit Report
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
