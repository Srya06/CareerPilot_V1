import React, { useEffect, useState } from 'react';
import { Bell, Check, Play, RefreshCw, ShieldCheck, X } from 'lucide-react';
import {
  api,
  type AutopilotExecutionLogDTO,
  type AutopilotRuleDTO,
  type CareerNotificationDTO,
} from '../../lib/api.ts';

interface AutopilotViewProps {
  navigate: (path: string) => void;
}

export function AutopilotView({ navigate }: AutopilotViewProps) {
  const [rules, setRules] = useState<AutopilotRuleDTO[]>([]);
  const [logs, setLogs] = useState<AutopilotExecutionLogDTO[]>([]);
  const [notifications, setNotifications] = useState<CareerNotificationDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAutopilot();
      setRules(Array.isArray(res.rules) ? res.rules.filter(Boolean) : []);
      setLogs(Array.isArray(res.logs) ? res.logs.filter(Boolean) : []);
      setNotifications(Array.isArray(res.notifications) ? res.notifications.filter(Boolean) : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Career Autopilot.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleToggle = async (rule: AutopilotRuleDTO) => {
    setBusyKey(rule.rule_key);
    try {
      const res = await api.patchAutopilotRule(rule.rule_key, { enabled: !rule.enabled });
      if (res.rule) {
        setRules((prev) => prev.map((r) => (r.rule_key === rule.rule_key ? res.rule : r)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update rule.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCadence = async (rule: AutopilotRuleDTO, cadence: 'daily' | 'weekly' | 'on_event') => {
    setBusyKey(rule.rule_key);
    try {
      const res = await api.patchAutopilotRule(rule.rule_key, { cadence });
      if (res.rule) {
        setRules((prev) => prev.map((r) => (r.rule_key === rule.rule_key ? res.rule : r)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cadence.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRun = async (rule: AutopilotRuleDTO) => {
    setBusyKey(rule.rule_key);
    setError(null);
    try {
      const res = await api.runAutopilotRule(rule.rule_key);
      if (res.rule) {
        setRules((prev) => prev.map((r) => (r.rule_key === rule.rule_key ? res.rule : r)));
      }
      if (res.log) {
        setLogs((prev) => [res.log, ...prev].slice(0, 25));
      }
      const newNotifications = Array.isArray(res.notifications) ? res.notifications.filter(Boolean) : [];
      if (newNotifications.length > 0) {
        setNotifications((prev) => [...newNotifications, ...prev]);
      }
      if (res.log?.summary) {
        flash(res.log.summary);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run automation rule.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleNotificationPatch = async (id: string, patch: { read?: boolean; dismissed?: boolean }) => {
    try {
      const res = await api.patchNotification(id, patch);
      setNotifications((prev) =>
        patch.dismissed
          ? prev.filter((n) => n.id !== id)
          : prev.map((n) => (n.id === id ? res.notification : n))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update notification.');
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 rounded-lg bg-[#E7E4DC] dark:bg-[#272A27] animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-32 rounded-2xl bg-[#E7E4DC] dark:bg-[#272A27] animate-pulse" />
          ))}
        </div>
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
          <h1 className="font-display text-2xl font-bold tracking-tight">Career Autopilot</h1>
          <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
            Idempotent workflow automation for alerts, reminders, and checks. External applications and emails always require your approval.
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

      {/* Explicit Human-Approval Boundary Banner */}
      <div className="rounded-xl border border-[#CBE4D8] dark:border-[#2C4B3F] bg-[#F2F9F5] dark:bg-[#192822] p-4 flex items-start gap-3 text-xs text-[#175949] dark:text-[#BFE7D8]">
        <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
        <span>
          <strong>Human-in-the-loop guarantee:</strong> Autopilot never sends emails, submits job applications, or accesses unapproved Gmail scopes automatically. It only prepares in-app alerts, reminders, and readiness checks.
        </span>
      </div>

      {toast && (
        <div className="rounded-xl border border-[#1F6F5C]/30 bg-white dark:bg-[#1C1E1C] px-4 py-3 text-xs font-medium">
          {toast}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#E5B8B4] dark:border-[#5D302D] bg-[#FBF1F0] dark:bg-[#2A1B1A] p-4 text-sm text-[#7C2D28] dark:text-[#F0ABA5]">
          {error}
        </div>
      )}

      {/* Configurable Automation Rules */}
      <section className="space-y-3">
        <h2 className="font-display text-base font-bold">Automation Rules ({rules.length})</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rules.map((rule) => {
            const busy = busyKey === rule.rule_key;
            const lockedByScope = Boolean(rule.external_scope_note);
            return (
              <div
                key={rule.rule_key}
                className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-bold">{rule.title}</h3>
                      <p className="text-xs text-[#5D625D] dark:text-[#A5AAA4]">{rule.description}</p>
                    </div>
                    <button
                      type="button"
                      disabled={busy || lockedByScope}
                      onClick={() => void handleToggle(rule)}
                      aria-label={`${rule.enabled ? 'Pause' : 'Enable'} ${rule.title}`}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 disabled:opacity-50 ${
                        rule.enabled
                          ? 'bg-[#E9F4EF] text-[#175949] dark:bg-[#1E332D] dark:text-[#5CC2A7]'
                          : 'bg-[#EFECE5] text-[#5D625D] dark:bg-[#272A27] dark:text-[#A5AAA4]'
                      }`}
                    >
                      {rule.enabled ? 'Enabled' : 'Paused'}
                    </button>
                  </div>
                  {rule.external_scope_note && (
                    <p className="text-[11px] text-[#7A5610] dark:text-[#E5B85B] bg-[#FCF8EE] dark:bg-[#241E12] rounded-lg px-2.5 py-1.5 border border-[#EDD7AE] dark:border-[#524322]">
                      {rule.external_scope_note}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E5E2DA] dark:border-[#30332F]">
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Cadence for ${rule.title}`}
                      value={rule.cadence}
                      disabled={busy || lockedByScope}
                      onChange={(e) =>
                        void handleCadence(rule, e.target.value as 'daily' | 'weekly' | 'on_event')
                      }
                      className="rounded-lg border border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312] px-2.5 py-1 text-xs"
                    >
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="on_event">On Event</option>
                    </select>
                    <span className="text-[11px] text-[#5D625D] dark:text-[#A5AAA4]">
                      {rule.last_run_at ? `Last: ${new Date(rule.last_run_at).toLocaleTimeString()}` : 'Not run yet'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busy || !rule.enabled || lockedByScope}
                    onClick={() => void handleRun(rule)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1F6F5C] text-white dark:bg-[#5CC2A7] dark:text-[#121312] hover:opacity-95 disabled:opacity-40"
                  >
                    <Play className="w-3 h-3" />
                    <span>{busy ? 'Running...' : 'Run Now'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Notifications & Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#1F6F5C] dark:text-[#5CC2A7]" />
            <span>Autopilot Inbox ({notifications.length})</span>
          </h2>
          {notifications.length === 0 ? (
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">
              No notifications yet. Click &ldquo;Run Now&rdquo; on any enabled rule to generate live alerts.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`rounded-xl border p-3.5 space-y-1.5 text-xs ${
                    n.read
                      ? 'border-[#DDE0DA] dark:border-[#30332F] bg-[#FAF9F6] dark:bg-[#121312] opacity-80'
                      : 'border-[#1F6F5C]/40 bg-white dark:bg-[#1C1E1C]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold">{n.title}</p>
                    <div className="flex items-center gap-1 shrink-0">
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => void handleNotificationPatch(n.id, { read: true })}
                          title="Mark read"
                          className="p-1 rounded hover:bg-[#E7E4DC] dark:hover:bg-[#272A27]"
                        >
                          <Check className="w-3.5 h-3.5 text-[#1F6F5C] dark:text-[#5CC2A7]" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleNotificationPatch(n.id, { dismissed: true })}
                        title="Dismiss"
                        className="p-1 rounded hover:bg-[#E7E4DC] dark:hover:bg-[#272A27]"
                      >
                        <X className="w-3.5 h-3.5 text-[#5D625D]" />
                      </button>
                    </div>
                  </div>
                  <p className="text-[#5D625D] dark:text-[#A5AAA4]">{n.body}</p>
                  {n.action_href && (
                    <button
                      type="button"
                      onClick={() => navigate(n.action_href!)}
                      className="text-[11px] font-semibold text-[#1F6F5C] dark:text-[#5CC2A7] hover:underline"
                    >
                      Open related view
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#DDE0DA] dark:border-[#30332F] bg-white dark:bg-[#1C1E1C] p-6 space-y-4">
          <h2 className="font-display text-base font-bold">Execution Logs</h2>
          {logs.length === 0 ? (
            <p className="text-sm text-[#5D625D] dark:text-[#A5AAA4]">No rule executions recorded yet.</p>
          ) : (
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#DDE0DA] dark:border-[#30332F] text-[#5D625D] dark:text-[#A5AAA4]">
                    <th className="text-left py-2 pr-2 font-medium">Rule</th>
                    <th className="text-left py-2 pr-2 font-medium">Status</th>
                    <th className="text-left py-2 font-medium">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DDE0DA] dark:divide-[#30332F]">
                  {logs.map((log) => (
                    <tr key={log.id} className="align-top">
                      <td className="py-2.5 pr-2 font-mono text-[11px] whitespace-nowrap">{log.rule_key}</td>
                      <td className="py-2.5 pr-2 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#E9F4EF] text-[#175949] dark:bg-[#1E332D] dark:text-[#5CC2A7]">
                          {log.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-[#5D625D] dark:text-[#A5AAA4]">{log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
