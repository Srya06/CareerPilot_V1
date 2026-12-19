import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Layers,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api } from '../../lib/api.ts';
import type { CareerDigitalTwin, SkillEvidenceTier, SkillGraphSnapshot } from '../../lib/careerTwin.ts';

interface CareerTwinViewProps {
  navigate: (path: string) => void;
}

const TIER_META: Record<
  SkillEvidenceTier,
  { label: string; badge: string; dot: string; description: string }
> = {
  verified_evidence: {
    label: 'Verified Evidence',
    badge: 'bg-[#E9F4EF] text-[#175949] dark:bg-[#1E332D] dark:text-[#5CC2A7]',
    dot: 'bg-[#1F6F5C] dark:bg-[#5CC2A7]',
    description: 'Confirmed skill backed by at least one project, experience, or certification quote.',
  },
  user_claimed_only: {
    label: 'Claimed Only',
    badge: 'bg-[#FBF3E0] text-[#7A5610] dark:bg-[#332A18] dark:text-[#E5B85B]',
    dot: 'bg-[#B7791F] dark:bg-[#E5B85B]',
    description: 'Listed on your profile, but no project/experience entry references it yet.',
  },
  missing_evidence: {
    label: 'Missing / Gap',
    badge: 'bg-[#F4ECEB] text-[#7C2D28] dark:bg-[#33201F] dark:text-[#E58E88]',
    dot: 'bg-[#A63A34] dark:bg-[#E58E88]',
    description: 'Requested in active target roles and missing from your confirmed skills.',
  },
};

function formatBand(band: CareerDigitalTwin['readiness_band']): string {
  switch (band) {
    case 'strong':
      return 'Strong Readiness';
    case 'developing':
      return 'Developing';
    case 'early_stage':
      return 'Early Stage';
    default:
      return 'Needs More Profile Data';
  }
}

export function CareerTwinView({ navigate }: CareerTwinViewProps) {
  const [twin, setTwin] = useState<CareerDigitalTwin | null>(null);
  const [graph, setGraph] = useState<SkillGraphSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<'all' | SkillEvidenceTier>('all');
  const [activeTab, setActiveTab] = useState<'skills' | 'diagram' | 'audit'>('skills');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [twinRes, graphRes] = await Promise.all([api.getCareerTwin(), api.getSkillGraph()]);
      setTwin(twinRes.twin);
      setGraph(graphRes.graph);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Career Digital Twin.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filteredSkills = useMemo(() => {
    if (!graph) return [];
    if (tierFilter === 'all') return graph.skills;
    return graph.skills.filter((s) => s.tier === tierFilter);
  }, [graph, tierFilter]);

  const diagramLayout = useMemo(() => {
    if (!graph) return null;
    const candidate = graph.nodes.find((n) => n.kind === 'candidate');
    const skills = graph.nodes.filter((n) => n.kind === 'skill').slice(0, 8);
    const evidence = graph.nodes
      .filter((n) => n.kind === 'project' || n.kind === 'experience' || n.kind === 'certification')
      .slice(0, 6);

    const skillPositions = new Map<string, { x: number; y: number }>();
    const evidencePositions = new Map<string, { x: number; y: number }>();
    const center = { x: 110, y: 215 };

    skills.forEach((s, i) => {
      const spacing = skills.length > 1 ? 300 / (skills.length - 1) : 0;
      skillPositions.set(s.id, { x: 360, y: skills.length === 1 ? 215 : 68 + i * spacing });
    });
    evidence.forEach((e, i) => {
      const spacing = evidence.length > 1 ? 280 / (evidence.length - 1) : 0;
      evidencePositions.set(e.id, { x: 640, y: evidence.length === 1 ? 215 : 78 + i * spacing });
    });

    return { candidate, skills, evidence, center, skillPositions, evidencePositions };
  }, [graph]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 rounded-lg bg-[#E7E4DC] dark:bg-[#272A27] animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-[#E7E4DC] dark:bg-[#272A27] animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-[#E7E4DC] dark:bg-[#272A27] animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#1F6F5C] dark:text-[#5CC2A7]">
            CareerPilot OS
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight">Career Digital Twin & Skill Graph</h1>
          <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
            A live, evidence-backed model of your readiness across confirmed skills, projects, and active job demand.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] hover:border-[#1F6F5C]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/app/profile')}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] hover:opacity-95"
          >
            Update Profile Evidence
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#E5B8B4] dark:border-[#5D302D] bg-[#FBF1F0] dark:bg-[#2A1B1A] p-4 text-sm text-[#7C2D28] dark:text-[#F0ABA5]">
          {error}
        </div>
      )}

      {twin && (
        <>
          {/* Headline KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 space-y-1">
              <p className="text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4]">Readiness Score</p>
              <div className="flex items-baseline gap-2">
                <span className="font-mono tabular-nums text-3xl font-bold text-[#1F6F5C] dark:text-[#5CC2A7]">
                  {twin.readiness_score}
                </span>
                <span className="font-mono text-xs text-[#5D625D] dark:text-[#A5AAA4]">/ 100</span>
              </div>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">{formatBand(twin.readiness_band)}</p>
            </div>

            <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 space-y-1">
              <p className="text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4]">Evidence Coverage</p>
              <p className="font-mono tabular-nums text-3xl font-bold">{twin.evidence_coverage_pct}%</p>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                {twin.skill_graph_summary.verified_count} verified · {twin.skill_graph_summary.claimed_only_count} claimed only
              </p>
            </div>

            <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 space-y-1">
              <p className="text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4]">Confirmed Proof Artifacts</p>
              <p className="font-mono tabular-nums text-3xl font-bold">
                {twin.career_snapshot.projects_count + twin.career_snapshot.experience_count}
              </p>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                {twin.career_snapshot.projects_count} projects · {twin.career_snapshot.experience_count} experience
              </p>
            </div>

            <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 space-y-1">
              <p className="text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4]">Live Pipeline Context</p>
              <p className="font-mono tabular-nums text-3xl font-bold">{twin.career_snapshot.applications_count}</p>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                {twin.career_snapshot.interviews_count} interviews · {twin.career_snapshot.offers_count} offers
              </p>
            </div>
          </div>

          {/* 4-Dimension Transparent Readiness + Priority Actions */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            <section className="lg:col-span-3 rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
                  <span>Transparent Readiness Breakdown</span>
                </h2>
                <span className="text-[11px] font-medium text-[#5D625D] dark:text-[#A5AAA4] uppercase tracking-wider">
                  {twin.segment.replace('_', ' ')}
                </span>
              </div>

              <div className="space-y-4">
                {twin.dimensions.map((dim) => {
                  const pct = dim.max_score > 0 ? Math.min(100, Math.round((dim.score / dim.max_score) * 100)) : 0;
                  return (
                    <div key={dim.key} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold">{dim.label}</span>
                        <span className="font-mono tabular-nums text-[#1F6F5C] dark:text-[#5CC2A7] font-semibold">
                          {dim.score} / {dim.max_score}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#F1F2EF] dark:bg-[#121312] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#1F6F5C] dark:bg-[#5CC2A7] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">{dim.explanation}</p>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#5D625D] dark:text-[#A5AAA4] pt-2 border-t border-[#E5E2DA] dark:border-[#30332F]">
                {twin.disclaimer}
              </p>
            </section>

            <section className="lg:col-span-2 rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
                <span>Highest-Leverage Next Steps</span>
              </h2>
              {twin.priority_actions.length === 0 ? (
                <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                  Add resume skills and project evidence to receive targeted readiness actions.
                </p>
              ) : (
                <div className="space-y-3">
                  {twin.priority_actions.slice(0, 4).map((act) => (
                    <div
                      key={`${act.priority}-${act.title}`}
                      className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-3.5 space-y-1 bg-[#FAF9F6] dark:bg-[#121312]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold">{act.title}</p>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#E9F4EF] text-[#175949] dark:bg-[#1E332D] dark:text-[#5CC2A7] shrink-0">
                          P{act.priority}
                        </span>
                      </div>
                      <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">{act.rationale}</p>
                    </div>
                  ))}
                </div>
              )}

              {twin.top_strengths.length > 0 && (
                <div className="pt-3 border-t border-[#E5E2DA] dark:border-[#30332F] space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5D625D] dark:text-[#A5AAA4]">
                    Backed Strengths
                  </p>
                  <div className="space-y-1.5">
                    {twin.top_strengths.slice(0, 3).map((s) => (
                      <div key={`${s.skill}-${s.evidence_title}`} className="text-xs flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#1F6F5C] dark:text-[#5CC2A7] mt-0.5 shrink-0" />
                        <span>
                          <strong>{s.skill}</strong> — <span className="text-[#5D625D] dark:text-[#A5AAA4]">{s.evidence_title}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* Evidence-Based Skill Graph */}
      {graph && (
        <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <h2 className="font-display text-lg font-bold flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
                <span>Evidence-Based Skill Graph</span>
              </h2>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Separates skills proven by real work from unbacked claims and active market gaps.
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-1 bg-[#FAF9F6] dark:bg-[#121312]">
              {(
                [
                  { id: 'all', label: 'Skill Table' },
                  { id: 'diagram', label: 'Graph View' },
                  { id: 'audit', label: `Claim Audit (${graph.unsupported_claims.length})` },
                ] as const
              ).map((t) => {
                const key = t.id === 'all' ? 'skills' : t.id;
                const active = activeTab === key;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                      active
                        ? 'bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]'
                        : 'text-[#5D625D] dark:text-[#A5AAA4] hover:text-[#1B1D1B] dark:hover:text-[#ECEDEA]'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {activeTab === 'skills' && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: 'all', label: `All (${graph.skills.length})` },
                    { key: 'verified_evidence', label: `Verified (${graph.summary.verified_count})` },
                    { key: 'user_claimed_only', label: `Claimed Only (${graph.summary.claimed_only_count})` },
                    { key: 'missing_evidence', label: `Gaps (${graph.summary.missing_evidence_count})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setTierFilter(f.key)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
                      tierFilter === f.key
                        ? 'border-[#1F6F5C] bg-[#E9F4EF] text-[#175949] dark:border-[#5CC2A7] dark:bg-[#1E332D] dark:text-[#5CC2A7]'
                        : 'border-[#DDE0DA] dark:border-[#30332F] text-[#5D625D] dark:text-[#A5AAA4]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {filteredSkills.length === 0 ? (
                <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4] py-4">
                  No skills match this filter yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#DDE0DA] dark:border-[#30332F] text-[#5D625D] dark:text-[#A5AAA4]">
                        <th className="text-left py-2.5 pr-4 font-medium">Skill</th>
                        <th className="text-left py-2.5 pr-4 font-medium">Evidence Tier</th>
                        <th className="text-left py-2.5 pr-4 font-medium">Supporting Artifacts</th>
                        <th className="text-right py-2.5 pr-4 font-medium">Job Demand</th>
                        <th className="text-left py-2.5 font-medium">Recommended Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
                      {filteredSkills.slice(0, 40).map((item) => {
                        const meta = TIER_META[item.tier];
                        return (
                          <tr key={item.canonical_name} className="align-top">
                            <td className="py-3 pr-4 font-semibold text-sm">{item.display_name}</td>
                            <td className="py-3 pr-4">
                              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap ${meta.badge}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                                {meta.label}
                              </span>
                            </td>
                            <td className="py-3 pr-4 text-[#5D625D] dark:text-[#A5AAA4] max-w-xs">
                              {item.supporting_titles.length > 0 ? (
                                <div className="space-y-0.5">
                                  <p className="text-[#1B1D1B] dark:text-[#ECEDEA] font-medium">
                                    {item.supporting_titles.slice(0, 2).join(' · ')}
                                  </p>
                                  {item.quotes[0] && (
                                    <p className="italic line-clamp-2">&ldquo;{item.quotes[0]}&rdquo;</p>
                                  )}
                                </div>
                              ) : (
                                <span>None linked yet</span>
                              )}
                            </td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums whitespace-nowrap">
                              {item.demand_jobs_count} jobs
                            </td>
                            <td className="py-3 text-[#5D625D] dark:text-[#A5AAA4] max-w-xs">
                              {item.recommended_action}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {graph.transferable_skills.length > 0 && (
                <div className="pt-3 border-t border-[#E5E2DA] dark:border-[#30332F] space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5D625D] dark:text-[#A5AAA4]">
                    Transferable Adjacent Skills
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {graph.transferable_skills.map((sk) => (
                      <span
                        key={sk}
                        className="px-2.5 py-1 rounded-lg text-xs border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312]"
                      >
                        {sk}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'diagram' && diagramLayout && (
            <div className="space-y-3">
              <div className="overflow-x-auto rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312] p-4">
                <svg viewBox="0 0 820 410" className="w-full min-w-[660px] h-[360px]" role="img" aria-label="Evidence-Based Skill Graph diagram">
                  {/* Edges: Candidate -> Skills */}
                  {diagramLayout.skills.map((s) => {
                    const sp = diagramLayout.skillPositions.get(s.id);
                    if (!sp) return null;
                    const verified = s.tier === 'verified_evidence';
                    return (
                      <line
                        key={`cs-${s.id}`}
                        x1={diagramLayout.center.x + 68}
                        y1={diagramLayout.center.y}
                        x2={sp.x - 68}
                        y2={sp.y}
                        stroke={verified ? '#1F6F5C' : '#B8BDB7'}
                        strokeWidth={verified ? 2 : 1.25}
                        strokeDasharray={verified ? undefined : '4 4'}
                        opacity={0.75}
                      />
                    );
                  })}

                  {/* Edges: Skills -> Evidence */}
                  {graph.edges
                    .filter((e) => e.relation === 'evidenced_by')
                    .map((e, idx) => {
                      const sp = diagramLayout.skillPositions.get(e.from);
                      const ep = diagramLayout.evidencePositions.get(e.to);
                      if (!sp || !ep) return null;
                      return (
                        <line
                          key={`se-${idx}`}
                          x1={sp.x + 68}
                          y1={sp.y}
                          x2={ep.x - 78}
                          y2={ep.y}
                          stroke="#1F6F5C"
                          strokeWidth={1.75}
                          opacity={0.65}
                        />
                      );
                    })}

                  {/* Candidate Node */}
                  <g transform={`translate(${diagramLayout.center.x}, ${diagramLayout.center.y})`}>
                    <rect x={-72} y={-24} width={144} height={48} rx={12} fill="#1F6F5C" />
                    <text textAnchor="middle" y={-3} fill="#FFFFFF" fontSize="11" fontWeight="700">
                      Candidate
                    </text>
                    <text textAnchor="middle" y={13} fill="#E9F4EF" fontSize="10">
                      {(diagramLayout.candidate?.label ?? 'You').slice(0, 18)}
                    </text>
                  </g>

                  {/* Skill Nodes */}
                  {diagramLayout.skills.map((s) => {
                    const pos = diagramLayout.skillPositions.get(s.id)!;
                    const verified = s.tier === 'verified_evidence';
                    return (
                      <g key={s.id} transform={`translate(${pos.x}, ${pos.y})`}>
                        <rect
                          x={-68}
                          y={-15}
                          width={136}
                          height={30}
                          rx={9}
                          fill={verified ? '#E9F4EF' : '#FBF3E0'}
                          stroke={verified ? '#1F6F5C' : '#B7791F'}
                          strokeWidth={1.25}
                        />
                        <text textAnchor="middle" y={4} fill="#1B1D1B" fontSize="11" fontWeight="600">
                          {s.label.slice(0, 18)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Evidence Nodes */}
                  {diagramLayout.evidence.map((e) => {
                    const pos = diagramLayout.evidencePositions.get(e.id)!;
                    return (
                      <g key={e.id} transform={`translate(${pos.x}, ${pos.y})`}>
                        <rect
                          x={-78}
                          y={-17}
                          width={156}
                          height={34}
                          rx={9}
                          fill="#FFFFFF"
                          stroke="#1F6F5C"
                          strokeWidth={1.25}
                        />
                        <text textAnchor="middle" y={-1} fill="#1F6F5C" fontSize="9" fontWeight="700">
                          {e.kind.toUpperCase()}
                        </text>
                        <text textAnchor="middle" y={11} fill="#1B1D1B" fontSize="10">
                          {e.label.slice(0, 22)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Column Labels */}
                  <text x={110} y={20} textAnchor="middle" fill="#5D625D" fontSize="10" fontWeight="600">
                    PROFILE
                  </text>
                  <text x={360} y={20} textAnchor="middle" fill="#5D625D" fontSize="10" fontWeight="600">
                    CONFIRMED SKILLS
                  </text>
                  <text x={640} y={20} textAnchor="middle" fill="#5D625D" fontSize="10" fontWeight="600">
                    PROOF ARTIFACTS
                  </text>
                </svg>
              </div>
              <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                Solid green lines link skills proven inside your projects, work experience, or certifications. Dashed lines mark claimed skills needing concrete evidence.
              </p>
            </div>
          )}

          {activeTab === 'audit' && (
            <div className="space-y-3">
              {graph.unsupported_claims.length === 0 ? (
                <div className="rounded-xl border border-[#CBE4D8] dark:border-[#2C4B3F] bg-[#F2F9F5] dark:bg-[#192822] p-4 flex items-center gap-3 text-sm">
                  <ShieldCheck className="w-5 h-5 text-[#1F6F5C] dark:text-[#5CC2A7] shrink-0" />
                  <span>Every confirmed skill is linked to at least one supporting resume entry.</span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {graph.unsupported_claims.map((claim) => (
                    <div
                      key={claim.fact_id}
                      className="rounded-xl border border-[#EDD7AE] dark:border-[#524322] bg-[#FCF8EE] dark:bg-[#241E12] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-[#A16B12] dark:text-[#E5B85B] mt-0.5 shrink-0" />
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold">{claim.skill}</p>
                          <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">{claim.reason}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('/app/profile')}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#1F6F5C] dark:text-[#5CC2A7] hover:underline shrink-0"
                      >
                        <span>Add Proof</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
