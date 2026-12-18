import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileUp,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  EmploymentType,
  OnboardingStep,
  ParsedResumePayload,
  WorkMode,
} from '../types.ts';
import { api, ApiError } from '../lib/api.ts';

interface OnboardingFlowProps {
  initialStep: OnboardingStep;
  initialEmail: string;
  onComplete: () => Promise<void>;
}

const STEPS_ORDER: OnboardingStep[] = [
  'welcome',
  'consent',
  'sources',
  'roles',
  'locations',
  'employment',
  'resume_upload',
  'review',
  'done',
];

const ROLE_SUGGESTIONS = [
  'Backend Engineer',
  'Frontend Engineer',
  'Full-Stack Developer',
  'Software Engineer Intern',
  'Data Analyst',
  'QA / SDET',
];

const CITY_SUGGESTIONS = ['Bengaluru', 'Pune', 'Hyderabad', 'Mumbai', 'Delhi NCR', 'Chennai'];

export function OnboardingFlow({ initialStep, initialEmail, onComplete }: OnboardingFlowProps) {
  const [step, setStep] = useState<OnboardingStep>(
    initialStep === 'parsing' ? 'resume_upload' : initialStep
  );
  const [age18Checked, setAge18Checked] = useState(false);
  const [resumeConsentChecked, setResumeConsentChecked] = useState(false);

  const [sources, setSources] = useState<string[]>(['greenhouse', 'lever', 'ashby', 'remotive', 'arbeitnow']);
  const [roles, setRoles] = useState<string[]>(['Backend Engineer', 'Full-Stack Developer']);
  const [customRole, setCustomRole] = useState('');
  const [cities, setCities] = useState<string[]>(['Bengaluru']);
  const [workModes, setWorkModes] = useState<WorkMode[]>(['hybrid', 'remote']);
  const [relocate, setRelocate] = useState(true);
  const [employmentTypes, setEmploymentTypes] = useState<EmploymentType[]>(['full_time', 'internship']);
  const [experienceBand, setExperienceBand] = useState<'fresher' | '0_1_years' | '1_2_years'>('fresher');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pastedResumeText, setPastedResumeText] = useState('');
  const [uploadMode, setUploadMode] = useState<'pdf' | 'paste'>('pdf');
  const [parsing, setParsing] = useState(false);
  const [resumeId, setResumeId] = useState<string | null>(null);

  const [fullName, setFullName] = useState(
    initialEmail.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  );
  const [degree, setDegree] = useState('B.Tech');
  const [branch, setBranch] = useState('Computer Science');
  const [institution, setInstitution] = useState('');
  const [gradYear, setGradYear] = useState('2026');
  const [parsed, setParsed] = useState<ParsedResumePayload>({
    education: [],
    skills: [],
    projects: [],
    experience: [],
    certifications: [],
  });
  const [newSkillName, setNewSkillName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const stepIndex = Math.max(0, STEPS_ORDER.indexOf(step));
  const progressPct = Math.round(((stepIndex + 1) / STEPS_ORDER.length) * 100);

  const goStep = async (next: OnboardingStep) => {
    setError(null);
    setStep(next);
    try {
      await api.updateOnboardingStep(next);
    } catch {
      // Non-blocking step bookmark
    }
  };

  const handleBack = () => {
    if (stepIndex > 0) {
      void goStep(STEPS_ORDER[stepIndex - 1]);
    }
  };

  const handleConsentNext = async () => {
    if (!age18Checked || !resumeConsentChecked) {
      setError('Both checkboxes must be confirmed before continuing.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.grantConsent('age_18');
      await api.grantConsent('resume_processing');
      await goStep('sources');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save consent.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePrefsAndAdvance = async (next: OnboardingStep) => {
    if (step === 'sources' && sources.length === 0) {
      setError('Select at least one permitted job source.');
      return;
    }
    if (step === 'roles' && (roles.length < 1 || roles.length > 8)) {
      setError('Choose 1 to 8 target roles.');
      return;
    }
    if (step === 'locations' && cities.length === 0 && !workModes.includes('remote')) {
      setError('Select at least one city or choose Remote.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await api.updatePreferences({
        source_types: sources,
        roles,
        cities,
        work_modes: workModes,
        relocate,
        employment_types: employmentTypes,
        experience_band: experienceBand,
      });
      await goStep(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  const handleParseResume = async () => {
    setError(null);
    if (uploadMode === 'pdf' && !selectedFile) {
      setError('Select a PDF resume file (<= 5 MB), or switch to Paste Text / Manual Entry.');
      return;
    }
    if (uploadMode === 'paste' && pastedResumeText.trim().length < 40) {
      setError('Paste at least 40 characters of your resume text.');
      return;
    }

    setParsing(true);
    try {
      const res = await api.uploadResume(
        uploadMode === 'pdf' ? { file: selectedFile! } : { rawText: pastedResumeText }
      );
      setResumeId(res.id);
      if (res.parsed) {
        setParsed(res.parsed);
        const firstEdu = res.parsed.education[0];
        if (firstEdu?.degree) setDegree(firstEdu.degree);
        if (firstEdu?.branch) setBranch(firstEdu.branch);
        if (firstEdu?.institution) setInstitution(firstEdu.institution);
        if (firstEdu?.grad_year) setGradYear(String(firstEdu.grad_year));
      }
      await goStep('review');
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Resume parsing failed. You can retry or continue with Manual Entry.';
      setError(msg);
    } finally {
      setParsing(false);
    }
  };

  const handleSkipToManual = () => {
    setError(null);
    setResumeId(null);
    void goStep('review');
  };

  const handleConfirmProfile = async () => {
    const gy = Number(gradYear);
    if (Number.isNaN(gy) || gy < 2000 || gy > 2035) {
      setError('Graduation year must be between 2000 and 2035.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        full_name: fullName.trim() || 'Candidate',
        degree: degree.trim() || null,
        branch: branch.trim() || null,
        institution: institution.trim() || null,
        grad_year: gy,
        experience_years: experienceBand === 'fresher' ? 0 : 1,
        education: parsed.education.length
          ? parsed.education
          : [
              {
                degree: degree.trim() || null,
                branch: branch.trim() || null,
                institution: institution.trim() || null,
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

      if (resumeId) {
        await api.confirmResume(resumeId, payload);
      } else {
        await api.manualConfirmProfile(payload);
      }
      await goStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save confirmed profile.');
    } finally {
      setSaving(false);
    }
  };

  const toggleItem = <T extends string>(list: T[], val: T, setFn: (next: T[]) => void) => {
    setFn(list.includes(val) ? list.filter((i) => i !== val) : [...list, val]);
  };

  return (
    <div className="min-h-screen bg-[#FAFAF8] dark:bg-[#121312] text-[#1B1D1B] dark:text-[#ECEDEA] py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Progress Header */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-[#5D625D] dark:text-[#A5AAA4]">
            <span className="font-display font-semibold text-sm text-[#1B1D1B] dark:text-[#ECEDEA]">
              AI Career Companion · Setup
            </span>
            <span className="font-mono tabular-nums">{progressPct}%</span>
          </div>
          <div className="w-full h-1.5 bg-[#DDE0DA] dark:bg-[#30332F] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#1F6F5C] dark:bg-[#5CC2A7] transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 sm:p-8 space-y-6">
          {error && (
            <div role="alert" className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200">
              {error}
            </div>
          )}

          {step === 'welcome' && (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#F1F2EF] dark:bg-[#121312] p-4 text-sm leading-relaxed">
                Welcome. I will ask a few quick questions to match you with real fresher and internship roles in India, then review your resume facts with you before anything is scored.
              </div>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Why we ask: Your preferences and confirmed resume facts stay private to your account and are used only for matching and drafting when you ask.
              </p>
              <button
                type="button"
                onClick={() => void goStep('consent')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
              >
                <span>Start setup</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {step === 'consent' && (
            <div className="space-y-5">
              <div className="rounded-xl bg-[#F1F2EF] dark:bg-[#121312] p-4 text-sm font-medium">
                Before we start: are you 18 or older, and may we process your resume?
              </div>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Why we ask: Our AI features are strictly for adults (18+) and never process resume files without explicit consent.
              </p>

              <div className="space-y-3">
                <label className="flex items-start gap-3 p-3.5 rounded-xl border border-[#DDE0DA] dark:border-[#30332F] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={age18Checked}
                    onChange={(e) => setAge18Checked(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-[#1F6F5C]"
                  />
                  <span className="text-sm">I confirm I am 18 years of age or older.</span>
                </label>

                <label className="flex items-start gap-3 p-3.5 rounded-xl border border-[#DDE0DA] dark:border-[#30332F] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={resumeConsentChecked}
                    onChange={(e) => setResumeConsentChecked(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-[#1F6F5C]"
                  />
                  <span className="text-sm">
                    I consent to my resume and preferences being processed to calculate job matches and draft application materials I review.
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={handleBack} className="inline-flex items-center gap-1.5 text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleConsentNext}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>Continue</span>
                </button>
              </div>
            </div>
          )}

          {step === 'sources' && (
            <div className="space-y-5">
              <div className="rounded-xl bg-[#F1F2EF] dark:bg-[#121312] p-4 text-sm font-medium">
                Where should I look for opportunities?
              </div>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Why we ask: We only connect to permitted public ATS boards and never scrape restricted portals.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  { id: 'greenhouse', label: 'Greenhouse Boards' },
                  { id: 'lever', label: 'Lever Boards' },
                  { id: 'ashby', label: 'Ashby Boards' },
                  { id: 'remotive', label: 'Remotive Remote' },
                  { id: 'arbeitnow', label: 'Arbeitnow Public' },
                ].map((src) => {
                  const selected = sources.includes(src.id);
                  return (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => toggleItem(sources, src.id, setSources)}
                      className={`px-4 py-3 rounded-xl text-sm font-medium border text-left transition-colors ${
                        selected
                          ? 'border-[#1F6F5C] bg-[#1F6F5C]/10 text-[#1F6F5C] dark:border-[#5CC2A7] dark:bg-[#5CC2A7]/15 dark:text-[#5CC2A7]'
                          : 'border-[#DDE0DA] dark:border-[#30332F]'
                      }`}
                    >
                      {src.label}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={handleBack} className="inline-flex items-center gap-1.5 text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSavePrefsAndAdvance('roles')}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
                >
                  Continue
                </button>
              </div>
            </div>
          )}

          {step === 'roles' && (
            <div className="space-y-5">
              <div className="rounded-xl bg-[#F1F2EF] dark:bg-[#121312] p-4 text-sm font-medium">
                Which roles interest you? (Select 1 to 8)
              </div>
              <div className="flex flex-wrap gap-2">
                {ROLE_SUGGESTIONS.map((role) => {
                  const active = roles.includes(role);
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => toggleItem(roles, role, setRoles)}
                      className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-colors ${
                        active
                          ? 'border-[#1F6F5C] bg-[#1F6F5C] text-white dark:border-[#5CC2A7] dark:bg-[#5CC2A7] dark:text-[#121312]'
                          : 'border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]'
                      }`}
                    >
                      {role}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customRole}
                  maxLength={60}
                  onChange={(e) => setCustomRole(e.target.value)}
                  placeholder="Add custom role (e.g. ML Engineer Intern)"
                  className="flex-1 px-3.5 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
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
                  className="px-4 py-2 rounded-xl text-sm font-medium border border-[#DDE0DA] dark:border-[#30332F]"
                >
                  Add
                </button>
              </div>
              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={handleBack} className="inline-flex items-center gap-1.5 text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSavePrefsAndAdvance('locations')}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
                >
                  Continue
                </button>
              </div>
            </div>
          )}

          {step === 'locations' && (
            <div className="space-y-5">
              <div className="rounded-xl bg-[#F1F2EF] dark:bg-[#121312] p-4 text-sm font-medium">
                Where would you like to work?
              </div>
              <div className="flex flex-wrap gap-2">
                {CITY_SUGGESTIONS.map((c) => {
                  const active = cities.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => toggleItem(cities, c, setCities)}
                      className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-colors ${
                        active
                          ? 'border-[#1F6F5C] bg-[#1F6F5C] text-white dark:border-[#5CC2A7] dark:bg-[#5CC2A7] dark:text-[#121312]'
                          : 'border-[#DDE0DA] dark:border-[#30332F]'
                      }`}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4]">Work mode</p>
                <div className="flex flex-wrap gap-2">
                  {(['remote', 'hybrid', 'onsite'] as WorkMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => toggleItem(workModes, m, setWorkModes)}
                      className={`px-3.5 py-2 rounded-xl text-sm font-medium border capitalize ${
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

              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={relocate}
                  onChange={(e) => setRelocate(e.target.checked)}
                  className="h-4 w-4 accent-[#1F6F5C]"
                />
                <span>Open to relocating within India</span>
              </label>

              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={handleBack} className="inline-flex items-center gap-1.5 text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSavePrefsAndAdvance('employment')}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
                >
                  Continue
                </button>
              </div>
            </div>
          )}

          {step === 'employment' && (
            <div className="space-y-5">
              <div className="rounded-xl bg-[#F1F2EF] dark:bg-[#121312] p-4 text-sm font-medium">
                Internships, full-time, or both?
              </div>
              <div className="flex gap-3">
                {[
                  { id: 'full_time' as EmploymentType, label: 'Full-time' },
                  { id: 'internship' as EmploymentType, label: 'Internships' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleItem(employmentTypes, item.id, setEmploymentTypes)}
                    className={`flex-1 py-3 rounded-xl text-sm font-medium border ${
                      employmentTypes.includes(item.id)
                        ? 'border-[#1F6F5C] bg-[#1F6F5C] text-white dark:border-[#5CC2A7] dark:bg-[#5CC2A7] dark:text-[#121312]'
                        : 'border-[#DDE0DA] dark:border-[#30332F]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <label htmlFor="exp-band" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4]">
                  Experience band
                </label>
                <select
                  id="exp-band"
                  value={experienceBand}
                  onChange={(e) => setExperienceBand(e.target.value as 'fresher' | '0_1_years' | '1_2_years')}
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
                >
                  <option value="fresher">Fresher / Final-year student (0 years)</option>
                  <option value="0_1_years">0–1 years</option>
                  <option value="1_2_years">1–2 years</option>
                </select>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={handleBack} className="inline-flex items-center gap-1.5 text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSavePrefsAndAdvance('resume_upload')}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
                >
                  Continue
                </button>
              </div>
            </div>
          )}

          {step === 'resume_upload' && (
            <div className="space-y-5">
              <div className="rounded-xl bg-[#F1F2EF] dark:bg-[#121312] p-4 text-sm font-medium">
                Upload your latest resume (PDF, max 5 MB) or paste your resume text.
              </div>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Why we ask: Gemini reads only what is explicitly written so we can verify your skills and project evidence together.
              </p>

              <div className="flex gap-2 p-1 rounded-xl bg-[#F1F2EF] dark:bg-[#121312] w-fit">
                <button
                  type="button"
                  onClick={() => setUploadMode('pdf')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium ${
                    uploadMode === 'pdf'
                      ? 'bg-white dark:bg-[#1C1E1C] text-[#1B1D1B] dark:text-[#ECEDEA] shadow-sm'
                      : 'text-[#5D625D] dark:text-[#A5AAA4]'
                  }`}
                >
                  Upload PDF
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode('paste')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium ${
                    uploadMode === 'paste'
                      ? 'bg-white dark:bg-[#1C1E1C] text-[#1B1D1B] dark:text-[#ECEDEA] shadow-sm'
                      : 'text-[#5D625D] dark:text-[#A5AAA4]'
                  }`}
                >
                  Paste Resume Text
                </button>
              </div>

              {uploadMode === 'pdf' ? (
                <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-[#DDE0DA] dark:border-[#30332F] rounded-2xl p-8 cursor-pointer hover:border-[#1F6F5C] dark:hover:border-[#5CC2A7] transition-colors">
                  <FileUp className="w-6 h-6 text-[#1F6F5C] dark:text-[#5CC2A7]" />
                  <span className="text-sm font-medium">
                    {selectedFile ? selectedFile.name : 'Choose a PDF file (<= 5 MB)'}
                  </span>
                  <span className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                    Unencrypted PDF only
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              ) : (
                <textarea
                  rows={7}
                  value={pastedResumeText}
                  onChange={(e) => setPastedResumeText(e.target.value)}
                  placeholder="Paste your resume text here (education, skills, projects, internships)..."
                  className="w-full px-3.5 py-3 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
                />
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button type="button" onClick={handleBack} className="inline-flex items-center gap-1.5 text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleSkipToManual}
                    className="px-4 py-2.5 rounded-xl text-sm font-medium border border-[#DDE0DA] dark:border-[#30332F]"
                  >
                    Enter manually
                  </button>
                  <button
                    type="button"
                    disabled={parsing}
                    onClick={handleParseResume}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
                  >
                    {parsing ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    <span>{parsing ? 'Parsing with AI...' : 'Parse & Review'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 'review' && (
            <div className="space-y-5">
              <div className="rounded-xl bg-[#F1F2EF] dark:bg-[#121312] p-4 text-sm font-medium">
                Check what I understood. Edit or add anything before confirming.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ob-name" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                    Full Name
                  </label>
                  <input
                    id="ob-name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
                  />
                </div>
                <div>
                  <label htmlFor="ob-grad" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                    Graduation Year (2000–2035)
                  </label>
                  <input
                    id="ob-grad"
                    type="number"
                    min={2000}
                    max={2035}
                    value={gradYear}
                    onChange={(e) => setGradYear(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-sm font-mono border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
                  />
                </div>
                <div>
                  <label htmlFor="ob-degree" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                    Degree
                  </label>
                  <input
                    id="ob-degree"
                    value={degree}
                    onChange={(e) => setDegree(e.target.value)}
                    placeholder="B.Tech / B.E. / BCA"
                    className="w-full px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
                  />
                </div>
                <div>
                  <label htmlFor="ob-branch" className="block text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] mb-1">
                    Branch / Stream
                  </label>
                  <input
                    id="ob-branch"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    placeholder="Computer Science"
                    className="w-full px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
                  />
                </div>
              </div>

              {/* Confirmed Skills Editor */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4]">
                    Skills ({parsed.skills.length})
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {parsed.skills.map((sk, idx) => (
                    <div
                      key={`${sk.name}-${idx}`}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312] text-xs"
                    >
                      <span className="font-medium">{sk.name}</span>
                      <span className="font-mono text-[#5D625D] dark:text-[#A5AAA4]">
                        {Math.round(sk.confidence * 100)}%
                      </span>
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
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newSkillName}
                    onChange={(e) => setNewSkillName(e.target.value)}
                    placeholder="Add skill (e.g. Python, SQL, React)"
                    className="flex-1 px-3 py-2 rounded-xl text-sm border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]"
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
                            { name: clean, category: 'Technical', evidence: 'Added by candidate', confidence: 1 },
                          ],
                        });
                        setNewSkillName('');
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-sm font-medium border border-[#DDE0DA] dark:border-[#30332F]"
                  >
                    <Plus className="w-4 h-4" /> Add
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={handleBack} className="inline-flex items-center gap-1.5 text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleConfirmProfile}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>Confirm &amp; Continue</span>
                </button>
              </div>
            </div>
          )}

          {step === 'done' && (
            <div className="text-center space-y-5 py-4">
              <CheckCircle2 className="w-10 h-10 text-[#1F6F5C] dark:text-[#5CC2A7] mx-auto" />
              <div className="space-y-1.5">
                <h2 className="font-display text-xl font-bold">Your profile is ready.</h2>
                <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                  Every match score and draft will use only your confirmed profile facts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onComplete()}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
              >
                <span>Open Job Matches</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
