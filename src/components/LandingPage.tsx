import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api.ts';

interface LandingPageProps {
  onGetStarted: () => void;
  onQuickDemo: () => void;
  navigate: (path: string) => void;
  darkMode: boolean;
  onToggleDark: () => void;
}

export function LandingPage({
  onGetStarted,
  onQuickDemo,
  navigate,
  darkMode,
  onToggleDark,
}: LandingPageProps) {
  const [demoEnabled, setDemoEnabled] = useState(false);

  useEffect(() => {
    void api
      .authConfig()
      .then((cfg) => setDemoEnabled(Boolean(cfg.demo_auth_enabled)))
      .catch(() => setDemoEnabled(false));
  }, []);

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-[#1B1D1B] dark:bg-[#121312] dark:text-[#ECEDEA] flex flex-col">
      <header className="w-full border-b border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312]">
        <div className="max-w-6xl mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className="font-display text-lg font-bold tracking-tight text-[#1B1D1B] dark:text-[#ECEDEA] whitespace-nowrap shrink-0"
          >
            CareerPilot
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#5D625D] dark:text-[#A5AAA4]">
            <a href="#how-it-works" className="hover:text-[#1B1D1B] dark:hover:text-[#ECEDEA] transition-colors whitespace-nowrap shrink-0">
              How it works
            </a>
            <a href="#safety" className="hover:text-[#1B1D1B] dark:hover:text-[#ECEDEA] transition-colors whitespace-nowrap shrink-0">
              Safety rules
            </a>
            <button
              type="button"
              onClick={() => navigate('/privacy')}
              className="hover:text-[#1B1D1B] dark:hover:text-[#ECEDEA] transition-colors whitespace-nowrap shrink-0"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => navigate('/report-listing')}
              className="hover:text-[#1B1D1B] dark:hover:text-[#ECEDEA] transition-colors whitespace-nowrap shrink-0"
            >
              Report listing
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onGetStarted}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
            >
              Get Started
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="max-w-6xl mx-auto px-4 md:px-8 py-12 md:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <p className="text-sm font-medium text-[#1F6F5C] dark:text-[#5CC2A7]">
              For final-year students and freshers in India (18+)
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#1B1D1B] dark:text-[#ECEDEA] leading-[1.12] [text-wrap:balance]">
              Find real fresher jobs, know why you fit, apply with confidence.
            </h1>
            <p className="text-base sm:text-lg text-[#5D625D] dark:text-[#A5AAA4] leading-relaxed max-w-xl">
              Upload your PDF resume, confirm the exact facts extracted from your work, see deterministic match scores against approved public ATS boards, and prepare fact-checked application kits without fabricated claims.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              {demoEnabled ? (
                <>
                  <button
                    type="button"
                    onClick={onQuickDemo}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] hover:opacity-95 transition-opacity whitespace-nowrap"
                  >
                    <span>Start Guided Setup (Dev Demo)</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onGetStarted}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-medium border border-[#DDE0DA] dark:border-[#30332F] bg-[#F1F2EF] dark:bg-[#1C1E1C] text-[#1B1D1B] dark:text-[#ECEDEA] hover:border-[#1F6F5C] dark:hover:border-[#5CC2A7] transition-colors whitespace-nowrap"
                  >
                    <span>Sign in with Account</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onGetStarted}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] hover:opacity-95 transition-opacity whitespace-nowrap"
                >
                  <span>Sign in to Start Setup</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-3xl border border-[#E5E2DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4 shadow-xs">
              <p className="text-xs font-mono uppercase tracking-wider text-[#5D625D] dark:text-[#A5AAA4]">
                Guided Onboarding &amp; Match Pipeline
              </p>
              <div className="space-y-2.5">
                <div className="rounded-2xl bg-[#EFEDE8] dark:bg-[#121312] px-4 py-2.5 text-sm">
                  01. Confirm 18+ consent, approved ATS sources, target roles, and Indian cities.
                </div>
                <div className="rounded-2xl bg-[#1F6F5C]/10 dark:bg-[#5CC2A7]/15 px-4 py-2.5 text-sm font-medium">
                  02. Upload PDF resume (&le; 10 pages) &amp; confirm extracted skills and evidence quotes.
                </div>
                <div className="rounded-2xl bg-[#EFEDE8] dark:bg-[#121312] px-4 py-2.5 text-sm">
                  03. Review deterministic fit scores and fact-checked application kits before applying.
                </div>
              </div>
              <div className="pt-3 border-t border-[#DDE0DA] dark:border-[#30332F] text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Live Public Boards · Greenhouse, Lever, Ashby, Remotive &amp; Arbeitnow
              </div>
            </div>
          </div>
        </section>

        <section id="how-it-works" className="border-t border-[#DDE0DA] dark:border-[#30332F] bg-[#F1F2EF] dark:bg-[#1C1E1C] py-14">
          <div className="max-w-6xl mx-auto px-4 md:px-8 space-y-8">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl font-bold tracking-tight">
                Built around verifiable facts, not black-box guesses
              </h2>
              <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4] mt-2">
                Every stage keeps you in control before anything is scored, drafted, or sent.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312] p-6 space-y-2">
                <p className="font-mono text-xs text-[#1F6F5C] dark:text-[#5CC2A7]">01. Resume Intelligence</p>
                <h3 className="font-display text-base font-semibold">Evidence-quoted extraction</h3>
                <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4] leading-relaxed">
                  Structured workflows extract only what is explicitly written in your resume with verbatim quotes. Unconfirmed or injected claims are dropped before scoring.
                </p>
              </div>

              <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312] p-6 space-y-2">
                <p className="font-mono text-xs text-[#1F6F5C] dark:text-[#5CC2A7]">02. Deterministic Matching</p>
                <h3 className="font-display text-base font-semibold">Explainable fit &amp; eligibility</h3>
                <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4] leading-relaxed">
                  Pure scoring separates fit to listed requirements from hard degree, branch, and graduation year eligibility—never claiming hiring probability.
                </p>
              </div>

              <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312] p-6 space-y-2">
                <p className="font-mono text-xs text-[#1F6F5C] dark:text-[#5CC2A7]">03. Kit &amp; Outreach Guardrails</p>
                <h3 className="font-display text-base font-semibold">Human approval before submit</h3>
                <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4] leading-relaxed">
                  Tailored cover letters, resume bullets, and Bengaluru recruiter emails cite your confirmed fact IDs and require passing fact checks before approval.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="safety" className="max-w-6xl mx-auto px-4 md:px-8 py-14">
          <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 md:p-8 grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#1F6F5C] dark:text-[#5CC2A7]">
                <ShieldCheck className="w-4 h-4" />
                <span>Safety &amp; Compliance Commitments</span>
              </div>
              <h2 className="font-display text-2xl font-bold tracking-tight">
                No auto-apply bots. No scraped portals. No invented credentials.
              </h2>
            </div>
            <ul className="space-y-2.5 text-sm text-[#5D625D] dark:text-[#A5AAA4]">
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7] mt-0.5 shrink-0" />
                <span>Real-time public job boards (Greenhouse, Lever, Ashby, Remotive, Arbeitnow), verified HR contact discovery, and Gmail outreach drafting.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7] mt-0.5 shrink-0" />
                <span>Explicit 18+ age and resume-processing consent before uploading any PDF.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7] mt-0.5 shrink-0" />
                <span>One-click JSON data export and permanent account deletion whenever you choose.</span>
              </li>
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#DDE0DA] dark:border-[#30332F] py-6 px-4 md:px-8">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#5D625D] dark:text-[#A5AAA4]">
          <span>CareerPilot · India Early-Career Workspace</span>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => navigate('/privacy')} className="hover:underline">
              Privacy
            </button>
            <button type="button" onClick={() => navigate('/terms')} className="hover:underline">
              Terms
            </button>
            <button type="button" onClick={() => navigate('/contact')} className="hover:underline">
              Contact
            </button>
            <button type="button" onClick={() => navigate('/report-listing')} className="hover:underline">
              Report Listing
            </button>
            <button type="button" onClick={onToggleDark} className="hover:underline">
              {darkMode ? 'Light mode' : 'Dark mode'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
