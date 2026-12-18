import { validateHeaderSafety } from './resumeGuard.ts';

export interface GmailMimeInput {
  to: string;
  subject: string;
  body: string;
}

/**
 * Encodes a UTF-8 email message into RFC 2822 base64url format for the Gmail REST API.
 * Strictly enforces header safety against CR/LF injection on `To` and `Subject`.
 */
export function buildRawGmailMime(input: GmailMimeInput): string {
  const to = input.to.trim();
  const subject = input.subject.trim();
  const body = input.body.replace(/\r?\n/g, '\r\n');

  if (!to || !validateHeaderSafety(to)) {
    throw new Error('Invalid recipient email header.');
  }
  if (!subject || !validateHeaderSafety(subject)) {
    throw new Error('Invalid email subject header.');
  }

  // RFC 2047 UTF-8 Base64 subject encoding when non-ASCII characters are present
  const hasNonAscii = /[^\x20-\x7E]/.test(subject);
  const encodedSubject = hasNonAscii
    ? `=?UTF-8?B?${utf8ToBase64(subject)}?=`
    : subject;

  const lines = [
    `To: ${to}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    body,
  ];
  const raw = lines.join('\r\n');
  return utf8ToBase64(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  // Fallback for Node runtimes without global btoa
  return Buffer.from(bytes).toString('base64');
}

export function formatGmailAuthError(err: unknown, hostname?: string): string {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? String((err as { code: string }).code)
      : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');

  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    msg.includes('popup-closed-by-user') ||
    msg.includes('cancelled-popup-request')
  ) {
    return 'Google sign-in popup was closed before completing authorization. If you see "Google hasn\'t verified this app" while in testing mode, click "Continue" on the left and check the Gmail permission boxes.';
  }

  if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
    return 'Your browser blocked the Google sign-in popup. Allow popups for this site and click Sign in with Google again.';
  }

  if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
    const hostLabel = hostname || (typeof window !== 'undefined' ? window.location.hostname : 'this domain');
    return `Domain "${hostLabel}" is not authorized in Firebase Authentication yet. Add it under Firebase Console -> Authentication -> Settings -> Authorized domains.`;
  }

  if (
    code === 'auth/access-denied' ||
    msg.includes('access_denied') ||
    msg.includes('org_internal')
  ) {
    return 'Gmail authorization was declined, or this Google account is not listed under Test users on the Google Cloud OAuth consent screen.';
  }

  return msg || 'Unable to connect Gmail with Google.';
}
