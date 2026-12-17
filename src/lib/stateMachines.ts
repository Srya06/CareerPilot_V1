import type {
  ApplicationStatus,
  OutreachStatus,
  ReportStatus,
  ResumeParseStatus,
} from '../types.ts';

export const APPLICATION_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  saved: ['draft', 'applied', 'withdrawn', 'closed'],
  draft: ['ready_for_review', 'withdrawn', 'closed'],
  ready_for_review: ['approved', 'draft', 'withdrawn', 'closed'],
  approved: ['applied', 'draft', 'withdrawn', 'closed'],
  applied: ['interview', 'offer', 'rejected', 'withdrawn', 'closed'],
  interview: ['offer', 'rejected', 'withdrawn', 'closed'],
  offer: ['withdrawn', 'closed'],
  rejected: ['closed'],
  withdrawn: [],
  closed: [],
};

export const RESUME_TRANSITIONS: Record<ResumeParseStatus, ResumeParseStatus[]> = {
  uploaded: ['parsing', 'failed'],
  parsing: ['needs_review', 'failed'],
  needs_review: ['confirmed'],
  confirmed: [],
  failed: ['parsing'],
};

export const OUTREACH_TRANSITIONS: Record<OutreachStatus, OutreachStatus[]> = {
  draft: ['needs_review', 'discarded'],
  needs_review: ['approved_to_send', 'opened_externally', 'discarded'],
  approved_to_send: ['sending', 'opened_externally', 'discarded'],
  sending: ['sent', 'send_failed', 'send_unknown'],
  sent: [],
  send_failed: ['needs_review', 'discarded'],
  send_unknown: ['sent', 'send_failed'],
  opened_externally: ['sent', 'discarded'],
  discarded: [],
};

export const REPORT_TRANSITIONS: Record<ReportStatus, ReportStatus[]> = {
  submitted: ['triaged'],
  triaged: ['checking'],
  checking: ['needs_admin_review'],
  needs_admin_review: ['confirmed', 'rejected'],
  confirmed: ['resolved'],
  rejected: ['resolved'],
  resolved: ['closed'],
  closed: [],
};

export interface TransitionCheckResult {
  ok: boolean;
  code?: 'invalid_transition' | 'validation_error';
  detail?: string;
}

export function validateApplicationTransition(
  fromStatus: ApplicationStatus,
  toStatus: ApplicationStatus,
  opts?: { confirmed_by_user?: boolean }
): TransitionCheckResult {
  if (fromStatus === toStatus) {
    return { ok: true };
  }
  const allowed = APPLICATION_TRANSITIONS[fromStatus] ?? [];
  if (!allowed.includes(toStatus)) {
    return {
      ok: false,
      code: 'invalid_transition',
      detail: `Cannot transition application from '${fromStatus}' to '${toStatus}'.`,
    };
  }
  if (toStatus === 'applied' && !opts?.confirmed_by_user) {
    return {
      ok: false,
      code: 'validation_error',
      detail: 'Marking an application as applied requires explicit user confirmation (confirmed_by_user: true).',
    };
  }
  return { ok: true };
}

export function validateOutreachTransition(
  fromStatus: OutreachStatus,
  toStatus: OutreachStatus,
  opts?: { confirmed_by_user?: boolean }
): TransitionCheckResult {
  const allowed = OUTREACH_TRANSITIONS[fromStatus] ?? [];
  if (!allowed.includes(toStatus)) {
    return {
      ok: false,
      code: 'invalid_transition',
      detail: `Cannot transition outreach from '${fromStatus}' to '${toStatus}'.`,
    };
  }
  if (fromStatus === 'opened_externally' && toStatus === 'sent' && !opts?.confirmed_by_user) {
    return {
      ok: false,
      code: 'validation_error',
      detail: 'Confirming external email send requires explicit user confirmation.',
    };
  }
  return { ok: true };
}

export function validateResumeTransition(
  fromStatus: ResumeParseStatus,
  toStatus: ResumeParseStatus
): TransitionCheckResult {
  const allowed = RESUME_TRANSITIONS[fromStatus] ?? [];
  if (!allowed.includes(toStatus)) {
    return {
      ok: false,
      code: 'invalid_transition',
      detail: `Cannot transition resume from '${fromStatus}' to '${toStatus}'.`,
    };
  }
  return { ok: true };
}
