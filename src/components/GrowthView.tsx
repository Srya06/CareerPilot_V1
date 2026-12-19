import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  FolderGit2,
  Loader2,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { CareerGrowthAnalytics, CareerRoadmap } from '../types.ts';
import { api } from '../lib/api.ts';
import { AppIntelligenceSection } from './os/AppIntelligenceSection.tsx';

const ROADMAP_CACHE_KEY = 'cp_cached_roadmap_v2';

function readCachedRoadmap(): CareerRoadmap | null {
  try {
    const raw = localStorage.getItem(ROADMAP_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CareerRoadmap;
    return parsed && Array.isArray(parsed.milestones_30_60_90) ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedRoadmap(roadmap: CareerRoadmap | null): void {
  try {
    if (roadmap) {
      localStorage.setItem(ROADMAP_CACHE_KEY, JSON.stringify(roadmap));
    } else {
      localStorage.removeItem(ROADMAP_CACHE_KEY);
    }
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

function formatStageOrReason(val: string): string {
  return val.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function GrowthView({ navigate }: { navigate: (path: string) => void }) {
  const [analytics, setAnalytics] = useState<CareerGrowthAnalytics | null>(null);
  const [roadmap, setRoadmap] = useState<CareerRoadmap | null>(null);
  const [roadmapPersisted, setRoadmapPersisted] = useState<boolean>(true);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const roadmapRef = useRef<HTMLDivElement | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsRes, roadmapRes] = await Promise.all([
        api.getCareerGrowthAnalytics(),
        api.getCareerRoadmap().catch(() => ({ roadmap: null })),
      ]);
      setAnalytics(statsRes);
      if (roadmapRes.roadmap) {
        setRoadmap(roadmapRes.roadmap);
        setRoadmapPersisted(true);
        writeCachedRoadmap(null);
      } else {
        const cached = readCachedRoadmap();
        setRoadmap(cached);
        setRoadmapPersisted(cached === null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load career growth analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleGenerateRoadmap = async () => {
    setGenerating(true);
    setError(null);
    try {
      const res = await api.generateCareerRoadmap();
      const persisted = res.persisted !== false;
      setRoadmap(res.roadmap);
      setRoadmapPersisted(persisted);
      writeCachedRoadmap(persisted ? null : res.roadmap);
      requestAnimationFrame(() => {
        roadmapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate 30/60/90 roadmap.');
    } finally {
      setGenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-32 rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#F1F2EF] dark:bg-[#1C1E1C] animate-pulse" />
        <div className="h-64 rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#F1F2EF] dark:bg-[#1C1E1C] animate-pulse" />
      </div>
    );
  }

  const stageBars = analytics
    ? [
        { label: 'Saved / Draft', count: analytics.stage_counts.saved_or_draft },
        { label: 'Ready / Approved', count: analytics.stage_counts.ready_or_approved },
        { label: 'Applied', count: analytics.stage_counts.applied },
        { label: 'Interview', count: analytics.stage_counts.interview },
        { label: 'Offer', count: analytics.stage_counts.offer },
        { label: 'Rejected', count: analytics.stage_counts.rejected },
        { label: 'Withdrawn / Closed', count: analytics.stage_counts.withdrawn_or_closed },
      ]
    : [];
  const maxStageCount = Math.max(1, ...stageBars.map((b) => b.count));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Career Growth &amp; Analytics
          </h1>
          <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
            Deterministic funnel metrics, rejection breakdown, recurring skill gaps, and your 30/60/90-day plan.
          </p>
        </div>
        <button
          type="button"
          disabled={generating}
          onClick={() => void handleGenerateRoadmap()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] whitespace-nowrap shrink-0"
        >
          {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          <span>{generating ? 'Building Roadmap...' : roadmap ? 'Regenerate 30/60/90 Roadmap' : 'Generate 30/60/90 Roadmap'}</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {analytics && (
        <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            <div>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">Tracked Roles</p>
              <p className="font-mono tabular-nums text-2xl font-bold mt-1">{analytics.total_tracked}</p>
            </div>
            <div>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">Submitted</p>
              <p className="font-mono tabular-nums text-2xl font-bold mt-1">{analytics.total_applied}</p>
            </div>
            <div>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">Interview Rate</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#1F6F5C] dark:text-[#5CC2A7] mt-1">
                {analytics.interview_rate_pct}%
              </p>
            </div>
            <div>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">Offer Rate</p>
              <p className="font-mono tabular-nums text-2xl font-bold mt-1">{analytics.offer_rate_pct}%</p>
            </div>
            <div>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">Rejected</p>
              <p className="font-mono tabular-nums text-2xl font-bold mt-1">{analytics.total_rejected}</p>
            </div>
          </div>
        </section>
      )}

      {/* 30/60/90 Roadmap + Learning + Portfolio Projects (above the fold) */}
      <div ref={roadmapRef}>
        {roadmap ? (
          <div className="space-y-6">
            {/* Milestones */}
            <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <Compass className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
                  <span>30 / 60 / 90-Day Progression Roadmap</span>
                </h2>
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                  <span>Focus: {roadmap.focus_skills.join(' · ') || 'Core fundamentals'}</span>
                  {!roadmapPersisted && (
                    <span className="font-medium text-[#1F6F5C] dark:text-[#5CC2A7]">
                      Saved in this browser
                    </span>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {roadmap.milestones_30_60_90.map((ms) => (
                  <div
                    key={ms.phase}
                    className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312] p-4 space-y-2"
                  >
                    <p className="font-mono text-xs font-semibold uppercase text-[#1F6F5C] dark:text-[#5CC2A7]">
                      {ms.phase.replace(/_/g, ' ')}
                    </p>
                    <p className="text-sm font-semibold">{ms.objective}</p>
                    <ul className="text-xs text-[#5D625D] dark:text-[#A5AAA4] space-y-1 list-disc list-inside">
                      {ms.actions.map((act) => (
                        <li key={act}>{act}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>

            {/* Learning Modules + Portfolio Projects */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
                    <span>Targeted Learning Modules</span>
                  </h2>
                  <span className="text-[11px] font-mono text-[#5D625D] dark:text-[#A5AAA4]">
                    ai_guidance_unverified
                  </span>
                </div>
                <div className="space-y-3">
                  {roadmap.learning_modules.map((mod, idx) => (
                    <div
                      key={`${mod.skill}-${idx}`}
                      className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-4 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">{mod.skill}</span>
                        <span className="font-mono tabular-nums text-[#5D625D] dark:text-[#A5AAA4]">
                          ~{mod.estimated_hours} hrs
                        </span>
                      </div>
                      <p className="text-[#5D625D] dark:text-[#A5AAA4]">{mod.why_needed}</p>
                      <p><span className="font-medium">Goal:</span> {mod.study_goal}</p>
                      <p className="text-[#5D625D] dark:text-[#A5AAA4]">
                        Suggested practice: {mod.resource_hint}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <FolderGit2 className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
                  <span>Portfolio Project Recommendations</span>
                </h2>
                <div className="space-y-3">
                  {roadmap.project_recommendations.map((proj, idx) => (
                    <div
                      key={`${proj.title}-${idx}`}
                      className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-4 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">{proj.title}</span>
                        <span className="font-mono tabular-nums text-[#5D625D] dark:text-[#A5AAA4]">
                          {proj.estimated_days} days
                        </span>
                      </div>
                      <p className="text-[#5D625D] dark:text-[#A5AAA4]">
                        Skills: {proj.target_skills.join(' · ')}
                      </p>
                      <p>{proj.problem_statement}</p>
                      <ul className="list-disc list-inside text-[#5D625D] dark:text-[#A5AAA4] space-y-0.5">
                        {proj.deliverables.map((d) => (
                          <li key={d}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        ) : (
          <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold">30 / 60 / 90-Day Upskilling Roadmap</h2>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Generate structured learning modules, buildable portfolio projects, and 30/60/90-day milestones tailored to your skill gaps.
              </p>
            </div>
            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerateRoadmap()}
              className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#DDE0DA] dark:border-[#30332F] hover:border-[#1F6F5C] whitespace-nowrap shrink-0"
            >
              Generate Roadmap
            </button>
          </section>
        )}
      </div>

      {analytics && (
        <>
          {/* Funnel Stages + Rejection Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
                  <span>Application Pipeline Stages</span>
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/app/applications')}
                  className="text-xs font-medium text-[#1F6F5C] dark:text-[#5CC2A7] hover:underline"
                >
                  Open Tracker
                </button>
              </div>
              <div className="space-y-3">
                {stageBars.map((bar) => (
                  <div key={bar.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#5D625D] dark:text-[#A5AAA4]">{bar.label}</span>
                      <span className="font-mono tabular-nums font-semibold">{bar.count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F1F2EF] dark:bg-[#121312] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#1F6F5C] dark:bg-[#5CC2A7]"
                        style={{ width: `${Math.round((bar.count / maxStageCount) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
              <h2 className="font-display text-base font-bold">Rejection Analytics</h2>
              {analytics.rejection_by_reason.length === 0 && analytics.rejection_by_stage.length === 0 ? (
                <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                  No rejection outcomes recorded yet. When updating a rejected application, record the stage and reason to unlock patterns.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <p className="font-semibold text-[#5D625D] dark:text-[#A5AAA4] uppercase tracking-wider text-[11px] mb-2">
                      By Reason
                    </p>
                    <table className="w-full">
                      <tbody className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
                        {analytics.rejection_by_reason.map((r) => (
                          <tr key={r.reason}>
                            <td className="py-2">{formatStageOrReason(r.reason)}</td>
                            <td className="py-2 text-right font-mono tabular-nums font-semibold">{r.count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div>
                    <p className="font-semibold text-[#5D625D] dark:text-[#A5AAA4] uppercase tracking-wider text-[11px] mb-2">
                      By Stage
                    </p>
                    <table className="w-full">
                      <tbody className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
                        {analytics.rejection_by_stage.map((s) => (
                          <tr key={s.stage}>
                            <td className="py-2">{formatStageOrReason(s.stage)}</td>
                            <td className="py-2 text-right font-mono tabular-nums font-semibold">{s.count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Recurring Missing Skills */}
          <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-bold">Recurring Missing Skills Across Tracked Jobs</h2>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Skills missing from your confirmed profile across saved, applied, and rejected listings, weighted by rejection signal.
              </p>
            </div>
            {analytics.top_missing_skills.length === 0 ? (
              <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                No recurring skill gaps detected yet. Save or apply to matched jobs to aggregate skill gaps.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#DDE0DA] dark:border-[#30332F] text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                      <th className="text-left py-2 font-medium">Skill</th>
                      <th className="text-right py-2 font-medium">Jobs Mentioning</th>
                      <th className="text-right py-2 font-medium">Rejected Roles</th>
                      <th className="text-right py-2 font-medium">Priority Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
                    {analytics.top_missing_skills.map((gap) => (
                      <tr key={gap.canonical_name}>
                        <td className="py-2.5 font-medium">{gap.display_name}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums">{gap.jobs_count}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums">{gap.rejected_jobs_count}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#1F6F5C] dark:text-[#5CC2A7]">
                          {gap.priority_score}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <AppIntelligenceSection />
    </div>
  );
}
