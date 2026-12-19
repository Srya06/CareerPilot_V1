import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  Globe,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { api, type JobTrustDirectoryItem, type ProviderRegistryItem } from '../../lib/api.ts';
import type { JobTrustBand, SharedIntelligenceNetworkSummary } from '../../lib/jobTrust.ts';
import { safeExternalHref } from '../../lib/urlSafety.ts';

interface TrustAndNetworkViewProps {
  navigate: (path: string) => void;
}

const BAND_META: Record<JobTrustBand, { label: string; badge: string }> = {
  high_trust: {
    label: 'High Trust',
    badge: 'bg-[#E9F4EF] text-[#175949] dark:bg-[#1E332D] dark:text-[#5CC2A7]',
  },
  verified_with_cautions: {
    label: 'Verify Cautions',
    badge: 'bg-[#FBF3E0] text-[#7A5610] dark:bg-[#332A18] dark:text-[#E5B85B]',
  },
  low_trust: {
    label: 'Low Trust',
    badge: 'bg-[#F4ECEB] text-[#7C2D28] dark:bg-[#33201F] dark:text-[#E58E88]',
  },
};

export function TrustAndNetworkView({ navigate }: TrustAndNetworkViewProps) {
  const [items, setItems] = useState<JobTrustDirectoryItem[]>([]);
  const [network, setNetwork] = useState<SharedIntelligenceNetworkSummary | null>(null);
  const [providers, setProviders] = useState<ProviderRegistryItem[]>([]);
  const [configuredBoards, setConfiguredBoards] = useState(0);
  const [activeBoards, setActiveBoards] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bandFilter, setBandFilter] = useState<'all' | JobTrustBand>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'trust' | 'network' | 'providers'>('trust');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [trustRes, netRes, provRes] = await Promise.all([
        api.getJobTrustIndex(),
        api.getSharedIntelligenceNetwork(),
        api.getProviderRegistry(),
      ]);
      setItems(trustRes.items);
      setNetwork(netRes.network);
      setProviders(provRes.providers);
      setConfiguredBoards(provRes.configured_boards_count);
      setActiveBoards(provRes.active_boards_count);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Job Trust Index.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filteredItems = useMemo(() => {
    if (bandFilter === 'all') return items;
    return items.filter((item) => item.trust.band === bandFilter);
  }, [items, bandFilter]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-72 rounded-lg bg-[#E7E4DC] dark:bg-[#272A27] animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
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
          <h1 className="font-display text-2xl font-bold tracking-tight">Job Trust Index & Intelligence Network</h1>
          <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
            Every listing clearly separates verified facts from inferred legitimacy signals — backed by anonymized network intelligence.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] hover:border-[#1F6F5C] shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#E5B8B4] dark:border-[#5D302D] bg-[#FBF1F0] dark:bg-[#2A1B1A] p-4 text-sm text-[#7C2D28] dark:text-[#F0ABA5]">
          {error}
        </div>
      )}

      {network && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 space-y-1">
            <p className="text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4]">Active Tracked Jobs</p>
            <p className="font-mono tabular-nums text-3xl font-bold">{network.total_active_jobs}</p>
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">{network.fresh_jobs_7d} fresh in 7d</p>
          </div>
          <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 space-y-1">
            <p className="text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4]">Live-Verified Links</p>
            <p className="font-mono tabular-nums text-3xl font-bold text-[#1F6F5C] dark:text-[#5CC2A7]">
              {network.live_verified_count}
            </p>
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">HTTP verified active</p>
          </div>
          <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 space-y-1">
            <p className="text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4]">Stale Listings (30d+)</p>
            <p className="font-mono tabular-nums text-3xl font-bold">{network.stale_jobs_30d}</p>
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">{network.flagged_scam_or_bond_count} risk-flagged</p>
          </div>
          <div className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 space-y-1">
            <p className="text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4]">Monitored Boards</p>
            <p className="font-mono tabular-nums text-3xl font-bold">{activeBoards}</p>
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">{configuredBoards} total configured</p>
          </div>
        </div>
      )}

      {/* Section Tabs */}
      <div className="inline-flex rounded-xl border border-[#DDE0DA] dark:border-[#30332F] p-1 bg-[#F2F0EB] dark:bg-[#1C1E1C]">
        {(
          [
            { id: 'trust', label: 'Job Trust Index', icon: Shield },
            { id: 'network', label: 'Shared Intelligence', icon: Globe },
            { id: 'providers', label: 'Provider Registry', icon: Database },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap ${
                active
                  ? 'bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]'
                  : 'text-[#5D625D] dark:text-[#A5AAA4] hover:text-[#1B1D1B] dark:hover:text-[#ECEDEA]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'trust' && (
        <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold">Listing Trust Breakdown</h2>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', label: `All (${items.length})` },
                  { id: 'high_trust', label: 'High Trust' },
                  { id: 'verified_with_cautions', label: 'Verify Cautions' },
                  { id: 'low_trust', label: 'Low Trust' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setBandFilter(f.id)}
                  className={`px-3 py-1 rounded-full text-xs font-medium border ${
                    bandFilter === f.id
                      ? 'border-[#1F6F5C] bg-[#E9F4EF] text-[#175949] dark:border-[#5CC2A7] dark:bg-[#1E332D] dark:text-[#5CC2A7]'
                      : 'border-[#DDE0DA] dark:border-[#30332F] text-[#5D625D] dark:text-[#A5AAA4]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">No jobs match this trust filter.</p>
          ) : (
            <div className="space-y-2.5">
              {filteredItems.map((item) => {
                const expanded = expandedId === item.job_id;
                const band = BAND_META[item.trust.band];
                const safeUrl = safeExternalHref(item.url);
                return (
                  <div
                    key={item.job_id}
                    className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : item.job_id)}
                      className="w-full p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-semibold truncate">
                          {item.title} <span className="text-[#5D625D] dark:text-[#A5AAA4] font-normal">at {item.company}</span>
                        </p>
                        <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
                          {item.source_type} · {item.city || 'Location flexible'} · Liveness: {item.liveness_status}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className={`px-2.5 py-1 rounded-full text-[11px] font-medium ${band.badge}`}>
                          {band.label}
                        </span>
                        <span className="font-mono tabular-nums text-base font-bold w-10 text-right">
                          {item.trust.score}
                        </span>
                        {expanded ? <ChevronUp className="w-4 h-4 text-[#5D625D]" /> : <ChevronDown className="w-4 h-4 text-[#5D625D]" />}
                      </div>
                    </button>

                    {expanded && (
                      <div className="px-4 pb-4 pt-2 border-t border-[#E5E2DA] dark:border-[#30332F] space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                          <div className="space-y-2">
                            <p className="font-semibold flex items-center gap-1.5 text-[#1F6F5C] dark:text-[#5CC2A7]">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>Verified Facts</span>
                            </p>
                            {item.trust.verified_facts.length === 0 ? (
                              <p className="text-[#5D625D] dark:text-[#A5AAA4]">No verified facts recorded.</p>
                            ) : (
                              item.trust.verified_facts.map((f) => (
                                <div key={f.key} className="rounded-lg border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-2.5 space-y-0.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold">{f.label}</span>
                                    <span className={`font-mono tabular-nums ${f.impact >= 0 ? 'text-[#1F6F5C] dark:text-[#5CC2A7]' : 'text-[#A63A34] dark:text-[#E58E88]'}`}>
                                      {f.impact >= 0 ? `+${f.impact}` : f.impact}
                                    </span>
                                  </div>
                                  <p className="text-[#5D625D] dark:text-[#A5AAA4]">{f.detail}</p>
                                </div>
                              ))
                            )}
                          </div>

                          <div className="space-y-2">
                            <p className="font-semibold flex items-center gap-1.5 text-[#7A5610] dark:text-[#E5B85B]">
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>Inferred Signals</span>
                            </p>
                            {item.trust.inferred_signals.length === 0 ? (
                              <p className="text-[#5D625D] dark:text-[#A5AAA4]">No extra risk or quality heuristics triggered.</p>
                            ) : (
                              item.trust.inferred_signals.map((s) => (
                                <div key={s.key} className="rounded-lg border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-2.5 space-y-0.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold">{s.label}</span>
                                    <span className={`font-mono tabular-nums ${s.impact >= 0 ? 'text-[#1F6F5C] dark:text-[#5CC2A7]' : 'text-[#A63A34] dark:text-[#E58E88]'}`}>
                                      {s.impact >= 0 ? `+${s.impact}` : s.impact}
                                    </span>
                                  </div>
                                  <p className="text-[#5D625D] dark:text-[#A5AAA4]">{s.detail}</p>
                                </div>
                              ))
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => navigate(`/app/jobs/${item.job_id}`)}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312]"
                          >
                            Open Job Details
                          </button>
                          {safeUrl && (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#1F6F5C] dark:text-[#5CC2A7] hover:underline"
                            >
                              <span>Original Posting</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === 'network' && network && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#CBE4D8] dark:border-[#2C4B3F] bg-[#F2F9F5] dark:bg-[#192822] p-4 text-xs text-[#175949] dark:text-[#BFE7D8]">
            {network.privacy_guarantee}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
              <h2 className="font-display text-base font-bold">Source Reliability Summary</h2>
              {network.source_reliability.length === 0 ? (
                <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">No source metrics available yet.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#DDE0DA] dark:border-[#30332F] text-[#5D625D] dark:text-[#A5AAA4]">
                      <th className="text-left py-2 font-medium">Source</th>
                      <th className="text-right py-2 font-medium">Active Jobs</th>
                      <th className="text-right py-2 font-medium">Avg Trust</th>
                      <th className="text-right py-2 font-medium">Live Verified</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
                    {network.source_reliability.map((s) => (
                      <tr key={s.source_type}>
                        <td className="py-2.5 font-medium capitalize">{s.source_type}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums">{s.active_jobs}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#1F6F5C] dark:text-[#5CC2A7]">
                          {s.avg_trust_score}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums">{s.verified_live_pct}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
              <h2 className="font-display text-base font-bold">Anonymized Community Reports</h2>
              {network.anonymized_report_counts.length === 0 ? (
                <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">No listing quality reports recorded yet.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#DDE0DA] dark:border-[#30332F] text-[#5D625D] dark:text-[#A5AAA4]">
                      <th className="text-left py-2 font-medium">Category</th>
                      <th className="text-right py-2 font-medium">Reports</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
                    {network.anonymized_report_counts.map((r) => (
                      <tr key={r.category}>
                        <td className="py-2.5 capitalize">{r.category.replace(/_/g, ' ')}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums font-semibold">{r.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>

          <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
            <h2 className="font-display text-base font-bold">Canonical Repost Clusters</h2>
            {network.canonical_repost_clusters.length === 0 ? (
              <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
                No duplicate cross-platform repost clusters detected in the active catalog.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#DDE0DA] dark:border-[#30332F] text-[#5D625D] dark:text-[#A5AAA4]">
                      <th className="text-left py-2 font-medium">Role</th>
                      <th className="text-left py-2 font-medium">Company</th>
                      <th className="text-left py-2 font-medium">Sources</th>
                      <th className="text-right py-2 font-medium">Copies</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
                    {network.canonical_repost_clusters.map((c) => (
                      <tr key={c.fingerprint}>
                        <td className="py-2.5 font-medium">{c.title}</td>
                        <td className="py-2.5 text-[#5D625D] dark:text-[#A5AAA4]">{c.company}</td>
                        <td className="py-2.5">{c.sources.join(', ')}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums font-semibold">{c.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'providers' && (
        <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-bold">Job Provider & Integration Registry</h2>
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
              Only terms-checked official APIs and approved public feeds are enabled. Planned connectors require compliance review before activation.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#DDE0DA] dark:border-[#30332F] text-[#5D625D] dark:text-[#A5AAA4]">
                  <th className="text-left py-2.5 pr-4 font-medium">Provider</th>
                  <th className="text-left py-2.5 pr-4 font-medium">Status</th>
                  <th className="text-left py-2.5 pr-4 font-medium">Category</th>
                  <th className="text-left py-2.5 pr-4 font-medium">Host</th>
                  <th className="text-left py-2.5 font-medium">Terms / Review Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
                {providers.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 pr-4 font-semibold">{p.display_name}</td>
                    <td className="py-3 pr-4">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${
                          p.status === 'live_active'
                            ? 'bg-[#E9F4EF] text-[#175949] dark:bg-[#1E332D] dark:text-[#5CC2A7]'
                            : 'bg-[#EFECE5] text-[#5D625D] dark:bg-[#272A27] dark:text-[#A5AAA4]'
                        }`}
                      >
                        {p.status === 'live_active' ? 'Live Active' : 'Planned Investigation'}
                      </span>
                    </td>
                    <td className="py-3 pr-4 uppercase text-[10px] tracking-wider text-[#5D625D] dark:text-[#A5AAA4]">
                      {p.category.replace('_', ' ')}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-[#5D625D] dark:text-[#A5AAA4]">
                      {p.host || 'Pending review'}
                    </td>
                    <td className="py-3 text-[#5D625D] dark:text-[#A5AAA4]">{p.terms_note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
