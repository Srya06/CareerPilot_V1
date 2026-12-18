import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { buildRawGmailMime, formatGmailAuthError } from './gmailMime.ts';
export { formatGmailAuthError };

export const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.send',
] as const;

export interface GmailSessionState {
  connected: boolean;
  email: string | null;
  displayName: string | null;
  hasAccessToken: boolean;
}

// Keep Google Workspace OAuth access token strictly in JS memory (never persisted to Web Storage).
let cachedAccessToken: string | null = null;
let authListenerInitialized = false;

function getFirebaseApp() {
  return getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
}

function getFirebaseAuth() {
  const auth = getAuth(getFirebaseApp());
  if (!authListenerInitialized) {
    authListenerInitialized = true;
    onAuthStateChanged(auth, (user) => {
      if (!user) {
        cachedAccessToken = null;
      }
    });
  }
  return auth;
}

export function subscribeGmailAuth(callback: (state: GmailSessionState) => void): () => void {
  try {
    const auth = getFirebaseAuth();
    return onAuthStateChanged(auth, (user: User | null) => {
      if (!user) {
        cachedAccessToken = null;
        callback({
          connected: false,
          email: null,
          displayName: null,
          hasAccessToken: false,
        });
        return;
      }
      callback({
        connected: Boolean(cachedAccessToken),
        email: user.email,
        displayName: user.displayName,
        hasAccessToken: Boolean(cachedAccessToken),
      });
    });
  } catch {
    return () => {};
  }
}

export function getGmailSessionSnapshot(): GmailSessionState {
  try {
    const user = getFirebaseAuth().currentUser;
    return {
      connected: Boolean(user && cachedAccessToken),
      email: user?.email ?? null,
      displayName: user?.displayName ?? null,
      hasAccessToken: Boolean(cachedAccessToken),
    };
  } catch {
    return {
      connected: false,
      email: null,
      displayName: null,
      hasAccessToken: false,
    };
  }
}

export function clearGmailTokenInMemory(): void {
  cachedAccessToken = null;
}

export async function connectGmailWithGoogle(): Promise<GmailSessionState> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  for (const scope of GMAIL_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'consent select_account' });

  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken ?? null;
    if (!accessToken) {
      throw new Error('Google sign-in completed, but Gmail access permission was not granted.');
    }
    cachedAccessToken = accessToken;
    return {
      connected: true,
      email: result.user.email,
      displayName: result.user.displayName,
      hasAccessToken: true,
    };
  } catch (err) {
    const hostname = typeof window !== 'undefined' ? window.location.hostname : undefined;
    throw new Error(formatGmailAuthError(err, hostname));
  }
}

export async function disconnectGmail(): Promise<void> {
  cachedAccessToken = null;
  try {
    const auth = getFirebaseAuth();
    await signOut(auth);
  } catch {
    // Token is already cleared from memory
  }
}

async function ensureTokenForAction(): Promise<string> {
  if (cachedAccessToken) return cachedAccessToken;
  const session = await connectGmailWithGoogle();
  if (!session.hasAccessToken || !cachedAccessToken) {
    throw new Error('Connect your Gmail account first to continue.');
  }
  return cachedAccessToken;
}

export async function createGmailDraft(input: {
  to: string;
  subject: string;
  body: string;
}): Promise<{ draftId: string; messageId?: string }> {
  const token = await ensureTokenForAction();
  const raw = buildRawGmailMime(input);

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: { raw },
    }),
  });

  if (res.status === 401 || res.status === 403) {
    cachedAccessToken = null;
    throw new Error('Gmail session expired or missing permission. Click Connect Gmail to re-authorize.');
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Unable to save draft to Gmail (${res.status}). ${errText.slice(0, 120)}`.trim());
  }

  const json = (await res.json()) as { id?: string; message?: { id?: string } };
  return {
    draftId: String(json.id ?? ''),
    messageId: json.message?.id,
  };
}

export async function sendGmailMessage(input: {
  to: string;
  subject: string;
  body: string;
}): Promise<{ messageId: string; threadId?: string }> {
  const token = await ensureTokenForAction();
  const raw = buildRawGmailMime(input);

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (res.status === 401 || res.status === 403) {
    cachedAccessToken = null;
    throw new Error('Gmail session expired or missing permission. Click Connect Gmail to re-authorize.');
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gmail send failed (${res.status}). ${errText.slice(0, 120)}`.trim());
  }

  const json = (await res.json()) as { id?: string; threadId?: string };
  return {
    messageId: String(json.id ?? ''),
    threadId: json.threadId,
  };
}
