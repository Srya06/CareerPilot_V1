import crypto from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { NextFunction, Request, Response } from 'express';
import { getRuntimeConfig, type RuntimeConfig } from './config.ts';
import { getSupabaseAdmin } from './supabaseSync.ts';
import type { CareerRepository } from './repository.ts';

// Strictly restricted to non-production dev/test mode when ENABLE_DEMO_AUTH allows it
const DEV_TEST_FALLBACK_SECRET = crypto.randomBytes(32);

function getDevDemoSecret(cfg: RuntimeConfig): Uint8Array {
  if (cfg.isProd) {
    throw new Error('Demo token signing is strictly prohibited in production.');
  }
  if (cfg.sessionSecret && cfg.sessionSecret.length >= 16) {
    return new TextEncoder().encode(cfg.sessionSecret);
  }
  return DEV_TEST_FALLBACK_SECRET;
}

let cachedJwksUrl: string | null = null;
let cachedJWKS: ReturnType<typeof createRemoteJWKSet> | null = null;

function getSupabaseJWKS(cfg: RuntimeConfig): ReturnType<typeof createRemoteJWKSet> | null {
  if (!cfg.supabaseUrl) return null;
  const target = `${cfg.supabaseUrl.replace(/\/$/, '')}/auth/v1/.well-known/jwks.json`;
  if (!cachedJWKS || cachedJwksUrl !== target) {
    cachedJwksUrl = target;
    cachedJWKS = createRemoteJWKSet(new URL(target), {
      cooldownDuration: 30_000,
      cacheMaxAge: 600_000,
    });
  }
  return cachedJWKS;
}

export interface VerifiedSession {
  userId: string;
  email: string;
  role: 'user' | 'admin';
  mode: 'supabase' | 'demo';
}

export function signDemoToken(userId: string, email: string, cfg: RuntimeConfig = getRuntimeConfig()): string {
  if (!cfg.demoAuthEnabled || cfg.isProd) {
    throw new Error('Demo authentication is disabled.');
  }
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      email,
      iss: 'ai-career-companion-demo',
      aud: 'authenticated',
      iat: now,
      exp: now + 60 * 60 * 24, // max 24h in dev
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getDevDemoSecret(cfg))
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${sig}`;
}

function decodeJwtHeaderAlg(token: string): string | null {
  try {
    const [headerB64] = token.split('.');
    if (!headerB64) return null;
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: unknown;
    };
    return typeof header.alg === 'string' ? header.alg : null;
  } catch {
    return null;
  }
}

export async function verifyBearerToken(
  token: string,
  cfg: RuntimeConfig = getRuntimeConfig()
): Promise<VerifiedSession | null> {
  if (!token || token.length > 8192) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const alg = decodeJwtHeaderAlg(token);
  if (!alg || alg.toLowerCase() === 'none') return null;

  // 1. Verify Supabase JWT via JWKS endpoint with pinned asymmetric algorithms first
  const jwks = getSupabaseJWKS(cfg);
  if (jwks && cfg.supabaseUrl && cfg.supabaseJwtAlgs.includes(alg as 'RS256' | 'ES256' | 'EdDSA')) {
    try {
      const { payload } = await jwtVerify(token, jwks, {
        algorithms: cfg.supabaseJwtAlgs,
        issuer: `${cfg.supabaseUrl.replace(/\/$/, '')}/auth/v1`,
        audience: 'authenticated',
        clockTolerance: 15,
      });
      if (typeof payload.sub === 'string' && payload.sub.length > 0) {
        return {
          userId: payload.sub,
          email: typeof payload.email === 'string' ? payload.email : '',
          role: 'user',
          mode: 'supabase',
        };
      }
    } catch {
      return null;
    }
  }

  // 2. Supabase admin fallback ONLY when JWKS unavailable (or HS256 legacy Supabase projects if configured)
  const admin = getSupabaseAdmin();
  if (admin && cfg.supabaseUrl) {
    try {
      const { data, error } = await admin.auth.getUser(token);
      if (!error && data.user) {
        return {
          userId: data.user.id,
          email: data.user.email ?? '',
          role: 'user',
          mode: 'supabase',
        };
      }
    } catch {
      return null;
    }
  }

  // 3. Strictly dev/test-only demo token verification when ENABLE_DEMO_AUTH allows it & never in prod
  if (!cfg.isProd && cfg.demoAuthEnabled && alg === 'HS256') {
    try {
      const [headerB64, payloadB64, sigB64] = parts;
      const expectedSig = crypto
        .createHmac('sha256', getDevDemoSecret(cfg))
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
          aud?: string;
        };
        const now = Math.floor(Date.now() / 1000);
        if (
          payload.iss === 'ai-career-companion-demo' &&
          payload.aud === 'authenticated' &&
          typeof payload.sub === 'string' &&
          payload.sub.length > 0 &&
          typeof payload.exp === 'number' &&
          payload.exp > now
        ) {
          return {
            userId: payload.sub,
            email: payload.email ?? 'candidate@example.in',
            role: 'user',
            mode: 'demo',
          };
        }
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

export function createAuthMiddlewares(
  getRepo: () => CareerRepository,
  getConfig: () => RuntimeConfig = getRuntimeConfig
) {
  const requireAuth = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ detail: 'Missing or invalid authorization token.', code: 'unauthorized' });
        return;
      }
      const token = authHeader.slice(7).trim();
      const cfg = getConfig();
      const session = await verifyBearerToken(token, cfg);
      if (!session) {
        res.status(401).json({ detail: 'Session expired or invalid token.', code: 'unauthorized' });
        return;
      }

      const repo = getRepo();
      const profile = await repo.ensureUser(session.userId, session.email);
      req.user = {
        ...session,
        role: profile.role === 'admin' ? 'admin' : 'user',
      };
      next();
    } catch (err) {
      next(err);
    }
  };

  // Non-admin callers receive 404 (not 403) per Blueprint §10 & §14 to conceal admin surface
  const requireAdmin = (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void => {
    if (!req.user || req.user.role !== 'admin') {
      res.status(404).json({ detail: 'Not found.', code: 'not_found' });
      return;
    }
    next();
  };

  const requireInternalSecret = (
    req: Request,
    res: Response,
    next: NextFunction
  ): void => {
    const cfg = getConfig();
    const expected = cfg.internalSecret;
    const provided = req.headers['x-internal-secret'];
    if (!expected || typeof provided !== 'string') {
      res.status(401).json({ detail: 'Unauthorized internal request.', code: 'unauthorized' });
      return;
    }
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ detail: 'Unauthorized internal request.', code: 'unauthorized' });
      return;
    }
    next();
  };

  return { requireAuth, requireAdmin, requireInternalSecret };
}
