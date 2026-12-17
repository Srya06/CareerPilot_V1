import crypto from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Request, Response, NextFunction } from 'express';
import { hydrateUserIfNeeded } from './store.ts';
import { getSupabaseAdmin } from './supabaseSync.ts';

// Ephemeral fallback secret for local demo session signing (never hardcoded)
const EPHEMERAL_SECRET = crypto.randomBytes(32);

function getSessionSecret(): Uint8Array {
  const envSecret = process.env.SESSION_SECRET;
  if (envSecret && envSecret.length >= 16) {
    return new TextEncoder().encode(envSecret);
  }
  return EPHEMERAL_SECRET;
}

let cachedJWKS: ReturnType<typeof createRemoteJWKSet> | null = null;
function getSupabaseJWKS(): ReturnType<typeof createRemoteJWKSet> | null {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  if (!supabaseUrl) return null;
  if (!cachedJWKS) {
    const jwksUrl = new URL(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/.well-known/jwks.json`);
    cachedJWKS = createRemoteJWKSet(jwksUrl);
  }
  return cachedJWKS;
}

export interface VerifiedSession {
  userId: string;
  email: string;
  mode: 'supabase' | 'demo';
}

export function signDemoToken(userId: string, email: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      email,
      iss: 'ai-career-companion-demo',
      aud: 'authenticated',
      iat: now,
      exp: now + 60 * 60 * 24 * 7,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${sig}`;
}

export async function verifyBearerToken(token: string): Promise<VerifiedSession | null> {
  if (!token) return null;

  // 1. Try local demo HMAC-SHA256 JWT first if issuer matches
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const [headerB64, payloadB64, sigB64] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url');

    const sigBuf = Buffer.from(sigB64);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf)) {
      const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
        sub?: string;
        email?: string;
        exp?: number;
        iss?: string;
      };
      if (
        payload.iss === 'ai-career-companion-demo' &&
        payload.sub &&
        payload.exp &&
        payload.exp > Math.floor(Date.now() / 1000)
      ) {
        return {
          userId: payload.sub,
          email: payload.email ?? 'candidate@example.in',
          mode: 'demo',
        };
      }
    }
  } catch {
    // Fall through to Supabase JWKS check
  }

  // 2. Verify Supabase JWT via project JWKS endpoint or Supabase Auth API (Blueprint §2.2 F06 & §7.1)
  const jwks = getSupabaseJWKS();
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  if (jwks && supabaseUrl) {
    try {
      const { payload } = await jwtVerify(token, jwks, {
        issuer: `${supabaseUrl.replace(/\/$/, '')}/auth/v1`,
        audience: 'authenticated',
      });
      if (typeof payload.sub === 'string') {
        return {
          userId: payload.sub,
          email: typeof payload.email === 'string' ? payload.email : '',
          mode: 'supabase',
        };
      }
    } catch {
      // Fall through to Supabase admin getUser for HS256 projects
    }
  }

  const admin = getSupabaseAdmin();
  if (admin) {
    try {
      const { data, error } = await admin.auth.getUser(token);
      if (!error && data.user) {
        return {
          userId: data.user.id,
          email: data.user.email ?? '',
          mode: 'supabase',
        };
      }
    } catch {
      return null;
    }
  }

  return null;
}

export interface AuthenticatedRequest extends Request {
  user?: VerifiedSession;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ detail: 'Missing or invalid authorization token.', code: 'unauthorized' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const session = await verifyBearerToken(token);
  if (!session) {
    res.status(401).json({ detail: 'Session expired or invalid token.', code: 'unauthorized' });
    return;
  }
  req.user = session;
  await hydrateUserIfNeeded(session.userId, session.email);
  next();
}
