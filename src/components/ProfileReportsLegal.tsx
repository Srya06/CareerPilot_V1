import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  ChevronRight,
  Compass,
  Copy,
  Database,
  Download,
  FileText,
  FileUp,
  Flag,
  Loader2,
  Lock,
  Moon,
  RefreshCw,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type { QualityReport, ReportTargetType } from '../types.ts';
import type { HealthResponse, ProfileBundle } from '../lib/api.ts';
import { api } from '../lib/api.ts';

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

  const [matchThreshold, setMatchThreshold] = useState(bundle?.settings.match_threshold ?? 65);
  const [dailyLimit, setDailyLimit] = useState(bundle?.settings.daily_draft_limit ?? 5);
  const [discoveryEnabled, setDiscoveryEnabled] = useState(bundle?.settings.discovery_enabled ?? true);

  const [stats, setStats] = useState({ saved: 0, drafted: 0, applied: 0 });
  const [deleteText, setDeleteText] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [checkingCloud, setCheckingCloud] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      setMatchThreshold(bundle.settings.match_threshold);
      setDailyLimit(bundle.settings.daily_draft_limit);
      setDiscoveryEnabled(bundle.settings.discovery_enabled);
    }
  }, [bundle]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await api.updateProfile({
        full_name: fullName,
        headline,
        degree: degree || null,
        branch: branch || null,
        grad_year: gradYear ? Number(gradYear) : null,
      });
      await onReload();
      setNotice('Profile saved.');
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

  const handleSaveSettings = async () => {
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await api.updateSettings({
        discovery_enabled: discoveryEnabled,
        match_threshold: matchThreshold,
        daily_draft_limit: dailyLimit,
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
    a.download = 'ai-career-companion-export.json';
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

  const handleCopySchema = async () => {
    setError(null);
    try {
      const { sql } = await api.getSupabaseSchemaSql();
      await navigator.clipboard.writeText(sql);
      setCopiedSql(true);
      setNotice('Supabase SQL schema copied. Run it once in your Supabase SQL Editor, then click Verify Sync.');
      setTimeout(() => setCopiedSql(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch schema SQL.');
    }
  };

  const handleRecheckCloud = async () => {
    setCheckingCloud(true);
    setError(null);
    try {
      const res = await api.recheckSupabaseSchema();
      const updatedHealth = await api.health();
      setHealth(updatedHealth);
      if (res.supabase_schema_ready) {
        setNotice('Supabase Postgres and private resume storage are connected and synced.');
      } else {
        setError('Supabase tables not found yet. Run the copied SQL in your Supabase SQL Editor first.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify cloud database.');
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
          {/* Editorial Profile Banner Card */}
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

          {/* 2x2 Stats Grid */}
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

          {/* LOOK Section */}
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
                    !darkMode
                      ? 'bg-white text-[#1B1D1B] shadow-2xs'
                      : 'text-[#A5AAA4]'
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
                    darkMode
                      ? 'bg-[#272A27] text-white shadow-2xs'
                      : 'text-[#5D625D]'
                  }`}
                >
                  Dark
                </button>
              </div>
            </div>
          </section>

          {/* PREFERENCES Section */}
          <section className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A7E78] dark:text-[#A5AAA4] px-1">
              Preferences
            </p>
            <div className="rounded-2xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] divide-y divide-[#E5E2DA] dark:divide-[#30332F] overflow-hidden">
              {[
                { id: 'profile' as const, label: 'Candidate Profile & Education', icon: UserCheck },
                { id: 'resume' as const, label: `Resume & Confirmed Skills (${bundle?.skills.length ?? 0})`, icon: FileUp },
                { id: 'assistance' as const, label: 'Application Assistance Controls', icon: Sliders },
                { id: 'cloud' as const, label: 'Cloud Sync & Supabase Storage', icon: Database },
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

          {/* MORE Section */}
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
                  <span>Account, Export &amp; Privacy</span>
                </span>
                <ChevronRight className="w-4 h-4 text-[#7A7E78]" />
              </button>
            </div>
          </section>
        </div>
      )}

      {section === 'profile' && (
        <form onSubmit={handleSaveProfile} className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <h2 className="font-display text-lg font-bold">Candidate Profile &amp; Education</h2>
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
          </div>
          <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]">
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      )}

      {section === 'resume' && (
        <div className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-lg font-bold">
              Confirmed Skills ({bundle?.skills.length ?? 0}) &amp; Resume
            </h2>
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F] cursor-pointer">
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

          <div className="rounded-2xl border border-[#E5E2DA] dark:border-[#30332F] bg-[#F2F0EB] dark:bg-[#121312] p-4 flex items-center justify-between gap-4 text-sm">
            <div>
              <p className="font-semibold">Review before submission: ON</p>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Locked safety rule. Applications and emails are never submitted automatically.
              </p>
            </div>
            <Lock className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7] shrink-0" />
          </div>

          <button type="button" onClick={handleSaveSettings} className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]">
            Save Assistance Settings
          </button>
        </div>
      )}

      {section === 'cloud' && (
        <div className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
            <h2 className="font-display text-lg font-bold">Cloud Sync &amp; Storage</h2>
          </div>
          {health?.supabase_configured ? (
            health.supabase_schema_ready ? (
              <p className="text-sm text-[#1F6F5C] dark:text-[#5CC2A7] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Connected to Supabase Postgres &amp; private PDF storage. Changes sync automatically.</span>
              </p>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                  Supabase credentials are active. Run the database schema once in your Supabase SQL Editor to enable Postgres sync and private resume storage.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopySchema()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedSql ? 'Copied Schema SQL' : 'Copy Supabase Schema SQL'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={checkingCloud}
                    onClick={() => void handleRecheckCloud()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F]"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingCloud ? 'animate-spin' : ''}`} />
                    <span>{checkingCloud ? 'Verifying...' : 'Verify Sync'}</span>
                  </button>
                </div>
              </div>
            )
          ) : (
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
              Using workspace local persistence. Connect Supabase credentials in environment settings for cloud Postgres backup.
            </p>
          )}
        </div>
      )}

      {section === 'account' && (
        <div className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <h2 className="font-display text-lg font-bold">Data Export &amp; Account Deletion</h2>
          <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
            Profile visibility: <span className="font-semibold">OFF</span> · Your data stays private to your account.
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
              This deletes your profile, confirmed resumes, drafts, applications, and reports. Type <span className="font-mono font-bold">DELETE</span> to confirm.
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
              </div>
              <span className="font-mono text-xs capitalize shrink-0">{r.status.replace(/_/g, ' ')}</span>
            </div>
          ))}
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
          Back to AI Career Companion
        </button>

        <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 sm:p-8 space-y-4 text-sm leading-relaxed">
          {page === 'privacy' && (
            <>
              <h1 className="font-display text-2xl font-bold">Privacy &amp; AI Data Disclosure</h1>
              <p>AI Career Companion is built for adults aged 18+ in India.</p>
              <p>
                <strong>What goes to the AI provider (Google Gemini API):</strong> Only when you explicitly request resume parsing, job extraction, application kit drafting, or outreach drafting do we send the relevant resume text/PDF or confirmed profile facts to Google Gemini using stateless processing (`store: false`).
              </p>
              <p>
                <strong>What goes to Google / Supabase Auth:</strong> When Supabase Google OAuth is enabled, basic identity details (email and user ID) authenticate your session. We never request inbox-reading permissions.
              </p>
              <p>
                <strong>Your rights:</strong> You can export all stored JSON data or permanently delete your account from Profile &gt; Account &amp; Privacy.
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
