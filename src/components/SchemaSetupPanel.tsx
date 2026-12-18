import React, { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Database, Loader2, LogOut, RefreshCw } from 'lucide-react';
import { api } from '../lib/api.ts';

interface SchemaSetupPanelProps {
  detail?: string | null;
  checking: boolean;
  onRecheck: () => Promise<boolean>;
  onSignOut?: () => void;
  compact?: boolean;
}

export function SchemaSetupPanel({
  detail,
  checking,
  onRecheck,
  onSignOut,
  compact = false,
}: SchemaSetupPanelProps) {
  const [sql, setSql] = useState<string>('');
  const [v2Sql, setV2Sql] = useState<string>('');
  const [sqlLoading, setSqlLoading] = useState<boolean>(false);
  const [sqlError, setSqlError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [copiedV2, setCopiedV2] = useState<boolean>(false);
  const [showSql, setShowSql] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'base' | 'v2'>('base');

  const loadSql = async (): Promise<{ base: string; v2: string } | null> => {
    if (sql) return { base: sql, v2: v2Sql };
    setSqlLoading(true);
    setSqlError(null);
    try {
      const res = await api.setupSchemaSql();
      setSql(res.sql);
      setV2Sql(res.v2_sql ?? '');
      return { base: res.sql, v2: res.v2_sql ?? '' };
    } catch (err) {
      setSqlError(err instanceof Error ? err.message : 'Unable to load schema SQL.');
      return null;
    } finally {
      setSqlLoading(false);
    }
  };

  useEffect(() => {
    if (!compact) {
      void loadSql();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact]);

  const handleCopySql = async (kind: 'base' | 'v2') => {
    const loaded = await loadSql();
    if (!loaded) return;
    const content = kind === 'v2' ? loaded.v2 : loaded.base;
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      if (kind === 'v2') {
        setCopiedV2(true);
        setTimeout(() => setCopiedV2(false), 2500);
      } else {
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      setActiveTab(kind);
      setShowSql(true);
    }
  };

  const handleTogglePreview = async () => {
    if (!showSql && !sql) {
      await loadSql();
    }
    setShowSql((v) => !v);
  };

  const content = (
    <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-[#1C1E1C] p-6 sm:p-8 space-y-5 shadow-xs">
      <div className="flex items-start gap-3">
        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 shrink-0">
          <Database className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#1B1D1B] dark:text-[#ECEDEA]">
            Initialize Supabase database tables
          </h2>
          <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
            Your Supabase keys are connected, but the CareerPilot tables (or V2 upgrade tables such as <code className="font-mono text-xs">public.job_evaluations</code>) have not been applied in your Supabase project yet.
          </p>
        </div>
      </div>

      {detail && (
        <div className="rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312] px-4 py-2.5 text-xs text-[#5D625D] dark:text-[#A5AAA4]">
          {detail}
        </div>
      )}

      <ol className="space-y-2 text-sm text-[#1B1D1B] dark:text-[#ECEDEA] list-decimal list-inside">
        <li>
          Copy <code className="font-mono text-xs">supabase/schema.sql</code> (fresh install) or <code className="font-mono text-xs">supabase/migrations/002_careerpilot_v2.sql</code> (V2 upgrade).
        </li>
        <li>
          Open your Supabase Dashboard &rarr; <strong>SQL Editor</strong> &rarr; <strong>New query</strong>, paste the SQL, and click <strong>Run</strong>.
        </li>
        <li>
          Return here and click <strong>Re-check Database</strong>.
        </li>
      </ol>

      {sqlError && (
        <p className="text-xs text-red-700 dark:text-red-300">{sqlError}</p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void handleCopySql('base')}
          disabled={sqlLoading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] hover:opacity-95"
        >
          {sqlLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : copied ? (
            <Check className="w-4 h-4" />
          ) : (
            <Copy className="w-4 h-4" />
          )}
          <span>{copied ? 'Schema SQL Copied' : 'Copy schema.sql'}</span>
        </button>

        {v2Sql && (
          <button
            type="button"
            onClick={() => void handleCopySql('v2')}
            disabled={sqlLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-[#1F6F5C] text-[#1F6F5C] dark:border-[#5CC2A7] dark:text-[#5CC2A7] hover:opacity-95"
          >
            {copiedV2 ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copiedV2 ? 'V2 SQL Copied' : 'Copy 002_careerpilot_v2.sql'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => void onRecheck()}
          disabled={checking}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312] hover:border-[#1F6F5C] dark:hover:border-[#5CC2A7]"
        >
          {checking ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          <span>{checking ? 'Checking...' : 'Re-check Database'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleTogglePreview()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] hover:text-[#1B1D1B] dark:hover:text-[#ECEDEA]"
        >
          {showSql ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          <span>{showSql ? 'Hide SQL' : 'View SQL'}</span>
        </button>

        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-[#5D625D] dark:text-[#A5AAA4] hover:text-[#1B1D1B] dark:hover:text-[#ECEDEA] ml-auto"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        )}
      </div>

      {showSql && (
        <div className="space-y-2">
          {v2Sql && (
            <div className="flex gap-2 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('base')}
                className={`px-3 py-1 rounded-lg border ${
                  activeTab === 'base'
                    ? 'border-[#1F6F5C] text-[#1F6F5C] dark:border-[#5CC2A7] dark:text-[#5CC2A7] font-semibold'
                    : 'border-[#DDE0DA] dark:border-[#30332F] text-[#5D625D]'
                }`}
              >
                supabase/schema.sql
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('v2')}
                className={`px-3 py-1 rounded-lg border ${
                  activeTab === 'v2'
                    ? 'border-[#1F6F5C] text-[#1F6F5C] dark:border-[#5CC2A7] dark:text-[#5CC2A7] font-semibold'
                    : 'border-[#DDE0DA] dark:border-[#30332F] text-[#5D625D]'
                }`}
              >
                002_careerpilot_v2.sql
              </button>
            </div>
          )}
          <textarea
            readOnly
            value={(activeTab === 'v2' ? v2Sql : sql) || 'Loading SQL...'}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Supabase schema SQL"
            className="w-full h-56 rounded-xl border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAFAF8] dark:bg-[#121312] p-3 font-mono text-xs text-[#1B1D1B] dark:text-[#ECEDEA] focus:outline-none"
          />
        </div>
      )}
    </div>
  );

  if (compact) {
    return content;
  }

  return (
    <div className="min-h-screen bg-[#FAFAF8] dark:bg-[#121312] text-[#1B1D1B] dark:text-[#ECEDEA] flex flex-col justify-center px-4 py-12">
      <div className="max-w-2xl w-full mx-auto">{content}</div>
    </div>
  );
}
