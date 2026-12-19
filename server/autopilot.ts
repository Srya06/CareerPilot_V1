import crypto from 'node:crypto';
import type { ApplicationRecord, FollowUpRecord, JobRecord, MatchRecord } from '../src/types.ts';
import { computeJobFreshness } from '../src/lib/jobIntelligence.ts';
import { emitCareerEvent } from './providerRegistry.ts';

export type AutopilotRuleKey =
  | 'daily_job_discovery'
  | 'high_match_alerts'
  | 'job_expiry_alerts'
  | 'application_follow_ups'
  | 'resume_improvement_tips'
  | 'interview_prep_reminders'
  | 'weekly_career_report'
  | 'skill_development_reminders'
  | 'status_reconciliation'
  | 'recruiter_reply_check';

export interface AutopilotRuleConfig {
  rule_key: AutopilotRuleKey;
  title: string;
  description: string;
  enabled: boolean;
  cadence: 'daily' | 'weekly' | 'on_event';
  threshold: number | null;
  requires_approval_for_external: true;
  external_scope_note?: string;
  last_run_at: string | null;
  last_status: 'idle' | 'succeeded' | 'skipped_locked' | 'dead_letter';
}

export interface AutopilotExecutionLog {
  id: string;
  user_id: string;
  rule_key: AutopilotRuleKey;
  run_key: string;
  status: 'succeeded' | 'skipped_duplicate' | 'skipped_paused' | 'failed' | 'dead_letter';
  attempts: number;
  summary: string;
  notifications_created: number;
  created_at: string;
}

export interface CareerNotification {
  id: string;
  user_id: string;
  rule_key: AutopilotRuleKey | 'system';
  severity: 'info' | 'action_needed' | 'warning';
  title: string;
  body: string;
  action_href?: string;
  read: boolean;
  dismissed: boolean;
  created_at: string;
}

const DEFAULT_RULE_TEMPLATES: Omit<AutopilotRuleConfig, 'last_run_at' | 'last_status'>[] = [
  {
    rule_key: 'daily_job_discovery',
    title: 'Daily Personalized Job Discovery',
    description: 'Highlights fresh roles ingested in the last 7 days matching your target cities & roles.',
    enabled: true,
    cadence: 'daily',
    threshold: 7,
    requires_approval_for_external: true,
  },
  {
    rule_key: 'high_match_alerts',
    title: 'High-Match Job Alerts',
    description: 'Creates an in-app alert when eligible roles score at or above your threshold.',
    enabled: true,
    cadence: 'daily',
    threshold: 70,
    requires_approval_for_external: true,
  },
  {
    rule_key: 'job_expiry_alerts',
    title: 'Job Expiry & Stale Alerts',
    description: 'Flags saved roles that are older than 30 days or marked closed on liveness checks.',
    enabled: true,
    cadence: 'daily',
    threshold: 30,
    requires_approval_for_external: true,
  },
  {
    rule_key: 'application_follow_ups',
    title: 'Application Follow-Up Reminders',
    description: 'Checks pending/overdue follow-ups so nothing slips after submitting an application.',
    enabled: true,
    cadence: 'daily',
    threshold: null,
    requires_approval_for_external: true,
  },
  {
    rule_key: 'resume_improvement_tips',
    title: 'Resume Evidence Recommendations',
    description: 'Surfaces skills missing project/experience proof so you can strengthen tailored CVs.',
    enabled: false,
    cadence: 'weekly',
    threshold: null,
    requires_approval_for_external: true,
  },
  {
    rule_key: 'interview_prep_reminders',
    title: 'Interview Preparation Reminders',
    description: 'Reminds you to run a mock interview lab session for active interview-stage roles.',
    enabled: true,
    cadence: 'on_event',
    threshold: null,
    requires_approval_for_external: true,
  },
  {
    rule_key: 'weekly_career_report',
    title: 'Weekly Career Intelligence Report',
    description: 'Summarizes active pipeline counts, interviews, and follow-up readiness once a week.',
    enabled: true,
    cadence: 'weekly',
    threshold: null,
    requires_approval_for_external: true,
  },
  {
    rule_key: 'skill_development_reminders',
    title: 'Skill Development Check-Ins',
    description: 'Keeps your 30/60/90 roadmap focus skills visible each week.',
    enabled: false,
    cadence: 'weekly',
    threshold: null,
    requires_approval_for_external: true,
  },
  {
    rule_key: 'status_reconciliation',
    title: 'Application Status Reconciliation',
    description: 'Flags applications stuck in external_opened or submitted_confirmed for over 14 days.',
    enabled: false,
    cadence: 'weekly',
    threshold: 14,
    requires_approval_for_external: true,
  },
  {
    rule_key: 'recruiter_reply_check',
    title: 'Recruiter Reply Check (Requires Read Scope)',
    description: 'Prepares inbox classification once gmail.readonly OAuth scope is explicitly approved.',
    enabled: false,
    cadence: 'daily',
    threshold: null,
    requires_approval_for_external: true,
    external_scope_note: 'Disabled safely until gmail.readonly OAuth scope is explicitly approved.',
  },
];

// Volatile per-user runtime store (additive alongside Postgres migration 004_careerpilot_os_innovations.sql)
const userRules = new Map<string, AutopilotRuleConfig[]>();
const userLogs = new Map<string, AutopilotExecutionLog[]>();
const userNotifications = new Map<string, CareerNotification[]>();
const activeLocks = new Set<string>();
const completedRunKeys = new Set<string>();

export function getOrInitAutopilotRules(userId: string): AutopilotRuleConfig[] {
  if (!userRules.has(userId)) {
    userRules.set(
      userId,
      DEFAULT_RULE_TEMPLATES.map((t) => ({ ...t, last_run_at: null, last_status: 'idle' }))
    );
  }
  return userRules.get(userId)!;
}

export function updateAutopilotRule(
  userId: string,
  ruleKey: AutopilotRuleKey,
  patch: { enabled?: boolean; cadence?: AutopilotRuleConfig['cadence']; threshold?: number | null }
): AutopilotRuleConfig | null {
  const rules = getOrInitAutopilotRules(userId);
  const target = rules.find((r) => r.rule_key === ruleKey);
  if (!target) return null;
  if (typeof patch.enabled === 'boolean') target.enabled = patch.enabled;
  if (patch.cadence) target.cadence = patch.cadence;
  if (patch.threshold !== undefined) target.threshold = patch.threshold;
  emitCareerEvent('autopilot.rule_updated', 'user', `${ruleKey}: enabled=${target.enabled}`);
  return target;
}

export function getAutopilotLogs(userId: string, limit = 25): AutopilotExecutionLog[] {
  return (userLogs.get(userId) ?? []).slice(0, limit);
}

export function getUserNotifications(userId: string): CareerNotification[] {
  return (userNotifications.get(userId) ?? []).filter((n) => !n.dismissed);
}

export function patchUserNotification(
  userId: string,
  notificationId: string,
  patch: { read?: boolean; dismissed?: boolean }
): CareerNotification | null {
  const list = userNotifications.get(userId) ?? [];
  const item = list.find((n) => n.id === notificationId);
  if (!item) return null;
  if (typeof patch.read === 'boolean') item.read = patch.read;
  if (typeof patch.dismissed === 'boolean') item.dismissed = patch.dismissed;
  return item;
}

function addNotification(userId: string, notif: Omit<CareerNotification, 'id' | 'user_id' | 'read' | 'dismissed' | 'created_at'>) {
  const list = userNotifications.get(userId) ?? [];
  const record: CareerNotification = {
    id: crypto.randomUUID(),
    user_id: userId,
    read: false,
    dismissed: false,
    created_at: new Date().toISOString(),
    ...notif,
  };
  list.unshift(record);
  if (list.length > 60) list.length = 60;
  userNotifications.set(userId, list);
  return record;
}

function addLog(userId: string, log: Omit<AutopilotExecutionLog, 'id' | 'user_id' | 'created_at'>): AutopilotExecutionLog {
  const list = userLogs.get(userId) ?? [];
  const record: AutopilotExecutionLog = {
    id: crypto.randomUUID(),
    user_id: userId,
    created_at: new Date().toISOString(),
    ...log,
  };
  list.unshift(record);
  if (list.length > 60) list.length = 60;
  userLogs.set(userId, list);
  return record;
}

export function executeAutopilotRule(params: {
  userId: string;
  ruleKey: AutopilotRuleKey;
  runKey: string;
  jobs: JobRecord[];
  matches: MatchRecord[];
  applications: ApplicationRecord[];
  followUps: FollowUpRecord[];
  now?: Date;
}): { log: AutopilotExecutionLog; created: CareerNotification[] } {
  const now = params.now ?? new Date();
  const rules = getOrInitAutopilotRules(params.userId);
  const rule = rules.find((r) => r.rule_key === params.ruleKey);
  if (!rule) {
    throw new Error(`Unknown autopilot rule: ${params.ruleKey}`);
  }
  const fullRunKey = `${params.userId}:${params.ruleKey}:${params.runKey}`;
  if (completedRunKeys.has(fullRunKey) || activeLocks.has(fullRunKey)) {
    const log = addLog(params.userId, {
      rule_key: params.ruleKey,
      run_key: params.runKey,
      status: 'skipped_duplicate',
      attempts: 1,
      summary: 'Skipped duplicate or in-flight execution (idempotency guard).',
      notifications_created: 0,
    });
    return { log, created: [] };
  }
  if (!rule.enabled) {
    const log = addLog(params.userId, {
      rule_key: params.ruleKey,
      run_key: params.runKey,
      status: 'skipped_paused',
      attempts: 1,
      summary: 'Rule is paused by user.',
      notifications_created: 0,
    });
    return { log, created: [] };
  }

  activeLocks.add(fullRunKey);
  const created: CareerNotification[] = [];
  let summary = 'Completed cleanly.';
  try {
    switch (params.ruleKey) {
      case 'daily_job_discovery': {
        const freshCount = params.jobs.filter(
          (j) => j.status === 'active' && computeJobFreshness(j.posted_at, j.first_seen_at, now.getTime()).band === 'fresh_7d'
        ).length;
        summary = `Scanned ${params.jobs.length} active roles; found ${freshCount} fresh (<7d) openings.`;
        if (freshCount > 0) {
          created.push(
            addNotification(params.userId, {
              rule_key: params.ruleKey,
              severity: 'info',
              title: `${freshCount} fresh roles ready to review`,
              body: 'Open All Jobs or Trust Index to inspect match scores before applying.',
              action_href: '/app/jobs',
            })
          );
        }
        break;
      }
      case 'high_match_alerts': {
        const threshold = rule.threshold ?? 70;
        const highMatches = params.matches.filter(
          (m) => (m.score ?? 0) >= threshold && m.eligibility !== 'not_eligible'
        ).length;
        summary = `Evaluated ${params.matches.length} matches; ${highMatches} meet >= ${threshold} threshold.`;
        if (highMatches > 0) {
          created.push(
            addNotification(params.userId, {
              rule_key: params.ruleKey,
              severity: 'action_needed',
              title: `${highMatches} high-match eligible role${highMatches === 1 ? '' : 's'}`,
              body: `Roles scoring ${threshold}+ are ready for your review (zero auto-apply).`,
              action_href: '/app/jobs',
            })
          );
        }
        break;
      }
      case 'job_expiry_alerts': {
        const jobsById = new Map(params.jobs.map((j) => [j.id, j]));
        const staleSaved = params.applications.filter((a) => {
          const j = jobsById.get(a.job_id);
          if (!j) return false;
          const stale = computeJobFreshness(j.posted_at, j.first_seen_at, now.getTime()).band === 'stale_gt_30d';
          return stale || j.liveness_status === 'closed';
        }).length;
        summary = `Checked ${params.applications.length} tracked applications; ${staleSaved} stale/closed warning(s).`;
        if (staleSaved > 0) {
          created.push(
            addNotification(params.userId, {
              rule_key: params.ruleKey,
              severity: 'warning',
              title: `${staleSaved} saved role(s) may be stale or closed`,
              body: 'Re-run liveness check before investing time tailoring a resume.',
              action_href: '/app/trust',
            })
          );
        }
        break;
      }
      case 'application_follow_ups': {
        const due = params.followUps.filter((f) => f.status === 'pending' && Date.parse(f.due_at) <= now.getTime()).length;
        summary = `Checked follow-ups; ${due} due today or overdue.`;
        if (due > 0) {
          created.push(
            addNotification(params.userId, {
              rule_key: params.ruleKey,
              severity: 'action_needed',
              title: `${due} follow-up${due === 1 ? '' : 's'} due`,
              body: 'Review suggested drafts in Applications or Outreach (approval required before sending).',
              action_href: '/app/applications',
            })
          );
        }
        break;
      }
      case 'interview_prep_reminders': {
        const interviewing = params.applications.filter((a) => a.status === 'interview').length;
        summary = `Found ${interviewing} application(s) in interview stage.`;
        if (interviewing > 0) {
          created.push(
            addNotification(params.userId, {
              rule_key: params.ruleKey,
              severity: 'action_needed',
              title: `Practice ready for ${interviewing} active interview(s)`,
              body: 'Open Interview Lab to rehearse project-defense and role-specific prompts.',
              action_href: '/app/interview-lab',
            })
          );
        }
        break;
      }
      case 'status_reconciliation': {
        const stuck = params.applications.filter((a) => {
          if (a.status !== 'applied') return false;
          const ageDays = (now.getTime() - Date.parse(a.updated_at)) / 86_400_000;
          return Number.isFinite(ageDays) && ageDays >= (rule.threshold ?? 14);
        }).length;
        summary = `Reconciliation check flagged ${stuck} stale in-flight application(s).`;
        if (stuck > 0) {
          created.push(
            addNotification(params.userId, {
              rule_key: params.ruleKey,
              severity: 'info',
              title: `${stuck} application(s) awaiting status update`,
              body: 'Update outcomes to sharpen your Application Intelligence dashboard.',
              action_href: '/app/applications',
            })
          );
        }
        break;
      }
      case 'recruiter_reply_check': {
        summary = 'Pending explicit gmail.readonly OAuth scope approval; no inbox data accessed.';
        break;
      }
      default: {
        const interviews = params.applications.filter((a) => a.status === 'interview').length;
        summary = `Weekly digest: ${params.applications.length} tracked applications, ${interviews} in interview, ${params.followUps.filter((f) => f.status === 'pending').length} pending follow-ups.`;
        created.push(
          addNotification(params.userId, {
            rule_key: params.ruleKey,
            severity: 'info',
            title: 'Weekly Career Snapshot ready',
            body: summary,
            action_href: '/app/growth',
          })
        );
        break;
      }
    }

    rule.last_run_at = now.toISOString();
    rule.last_status = 'succeeded';
    completedRunKeys.add(fullRunKey);
    emitCareerEvent('autopilot.rule_executed', 'system', `${params.ruleKey}: ${created.length} notification(s)`);
    const log = addLog(params.userId, {
      rule_key: params.ruleKey,
      run_key: params.runKey,
      status: 'succeeded',
      attempts: 1,
      summary,
      notifications_created: created.length,
    });
    return { log, created };
  } finally {
    activeLocks.delete(fullRunKey);
  }
}

export function resetAutopilotStateForTests(): void {
  userRules.clear();
  userLogs.clear();
  userNotifications.clear();
  activeLocks.clear();
  completedRunKeys.clear();
}
