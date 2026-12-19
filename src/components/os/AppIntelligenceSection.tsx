import React, { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { api } from '../../lib/api.ts';
import type {
  ApplicationIntelligenceReport,
  BucketConversionRow,
} from '../../lib/applicationIntelligence.ts';

function ConversionTable({ title, rows }: { title: string; rows: BucketConversionRow[] }) {
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5D625D] dark:text-[#A5AAA4]">
        {title}
      </h3>
      {rows.length === 0 ? (
        <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">No data recorded yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#DDE0DA] dark:border-[#30332F] text-[#5D625D] dark:text-[#A5AAA4]">
                <th className="text-left py-2 pr-2 font-medium">Segment</th>
                <th className="text-right py-2 pr-2 font-medium">Applied</th>
                <th className="text-right py-2 pr-2 font-medium">Interviews</th>
                <th className="text-right py-2 pr-2 font-medium">Rate</th>
                <th className="text-right py-2 font-medium">Confidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
              {rows.map((r) => (
                <tr key={r.label}>
                  <td className="py-2 pr-2 font-medium">{r.label}</td>
                  <td className="py-2 pr-2 text-right font-mono tabular-nums">{r.applied}</td>
                  <td className="py-2 pr-2 text-right font-mono tabular-nums">{r.interviews}</td>
                  <td className="py-2 pr-2 text-right font-mono tabular-nums font-semibold text-[#1F6F5C] dark:text-[#5CC2A7]">
                    {r.interview_rate_pct}%
                  </td>
                  <td className="py-2 text-right">
                    {r.uncertain ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#FBF3E0] text-[#7A5610] dark:bg-[#332A18] dark:text-[#E5B85B]">
                        Uncertain (n&lt;5)
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#E9F4EF] text-[#175949] dark:bg-[#1E332D] dark:text-[#5CC2A7]">
                        Directional
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AppIntelligenceSection() {
  const [report, setReport] = useState<ApplicationIntelligenceReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getApplicationIntelligence()
      .then((res) => {
        if (active) setReport(res.report);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : null);
      });
    return () => {
      active = false;
    };
  }, []);

  if (error || !report) return null;

  return (
    <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
            <span>Closed-Loop Application Intelligence</span>
          </h2>
          <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
            {report.methodology_note}
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs shrink-0">
          <div>
            <span className="text-[#5D625D] dark:text-[#A5AAA4]">Median to Apply: </span>
            <span className="font-mono tabular-nums font-semibold">
              {report.median_days_to_apply != null ? `${report.median_days_to_apply}d` : '—'}
            </span>
          </div>
          <div>
            <span className="text-[#5D625D] dark:text-[#A5AAA4]">Median to Interview: </span>
            <span className="font-mono tabular-nums font-semibold">
              {report.median_days_to_interview != null ? `${report.median_days_to_interview}d` : '—'}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ConversionTable title="By Resume Variant" rows={report.by_resume_variant} />
        <ConversionTable title="By Match Bucket" rows={report.by_match_bucket} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ConversionTable title="By Source Platform" rows={report.by_source} />
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5D625D] dark:text-[#A5AAA4]">
            Top Converting Skills
          </h3>
          {report.top_converting_skills.length === 0 ? (
            <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">
              Apply to scored jobs and record interviews to highlight converting skills.
            </p>
          ) : (
            <div className="space-y-2">
              {report.top_converting_skills.slice(0, 6).map((sk) => (
                <div
                  key={sk.skill}
                  className="flex items-center justify-between text-xs py-1.5 border-b border-[#DDE0DA] dark:border-[#30332F]"
                >
                  <span className="font-medium">{sk.skill}</span>
                  <span className="font-mono tabular-nums text-[#5D625D] dark:text-[#A5AAA4]">
                    {sk.interview_count} / {sk.total_applied} interviews
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
