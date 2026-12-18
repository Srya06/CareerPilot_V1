import type { NextFunction, Request, Response } from 'express';
import type { RuntimeConfig } from './config.ts';
import type { CareerRepository } from './repository.ts';
import type { AuthenticatedRequest } from './auth.ts';

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}

export function corsAllowlistMiddleware(getConfig: () => RuntimeConfig) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const origin = req.headers.origin;
    if (!origin) {
      next();
      return;
    }

    const cfg = getConfig();
    const allowedOrigins = new Set<string>();
    if (cfg.appUrl) {
      try {
        allowedOrigins.add(new URL(cfg.appUrl).origin);
      } catch {
        // Ignore malformed APP_URL
      }
    }
    if (!cfg.isProd) {
      allowedOrigins.add('http://localhost:3000');
      allowedOrigins.add('http://127.0.0.1:3000');
    }

    // Also allow same-host Vercel preview/prod origin if matching Host header
    const hostHeader = req.headers.host;
    let originHostMatches = false;
    try {
      const originUrl = new URL(origin);
      if (hostHeader && originUrl.host === hostHeader) {
        originHostMatches = true;
      }
    } catch {
      originHostMatches = false;
    }

    if (allowedOrigins.has(origin) || originHostMatches) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key, X-Request-Id');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
      return;
    }

    if (req.method === 'OPTIONS') {
      res.status(403).json({ detail: 'Origin not allowed by CORS policy.', code: 'cors_forbidden' });
      return;
    }
    next();
  };
}

export function rateLimitMiddleware(
  getRepo: () => CareerRepository,
  opts: {
    prefix: string;
    limit: number;
    windowSeconds: number;
    scope: 'user' | 'ip';
  }
) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const keyPart =
        opts.scope === 'user' && req.user?.userId
          ? req.user.userId
          : (req.ip || req.socket.remoteAddress || 'unknown').replace(/[^a-zA-Z0-9.:_-]/g, '');
      const bucketKey = `${opts.prefix}:${keyPart}`;
      const repo = getRepo();
      const check = await repo.checkAndIncrementRateLimit(bucketKey, opts.limit, opts.windowSeconds);
      res.setHeader('X-RateLimit-Limit', String(opts.limit));
      res.setHeader('X-RateLimit-Remaining', String(check.remaining));
      res.setHeader('X-RateLimit-Reset', check.resetAt);

      if (!check.allowed) {
        res.status(429).json({
          detail: 'Too many requests in this window. Please try again later.',
          code: 'rate_limit_exceeded',
        });
        return;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export async function runWithIdempotency(
  req: AuthenticatedRequest,
  res: Response,
  repo: CareerRepository,
  routeKey: string,
  fn: () => Promise<{ statusCode: number; body: unknown }>
): Promise<void> {
  const userId = req.user?.userId;
  const rawKey = req.headers['idempotency-key'];
  const idempotencyKey =
    typeof rawKey === 'string' && rawKey.trim().length >= 8 && rawKey.trim().length <= 128
      ? rawKey.trim()
      : null;

  if (userId && idempotencyKey) {
    const cached = await repo.getIdempotencyResponse(userId, routeKey, idempotencyKey);
    if (cached) {
      res.setHeader('X-Idempotent-Replay', 'true');
      res.status(cached.statusCode).json(cached.body);
      return;
    }
  }

  const outcome = await fn();
  if (userId && idempotencyKey && outcome.statusCode >= 200 && outcome.statusCode < 300) {
    await repo.saveIdempotencyResponse(userId, routeKey, idempotencyKey, outcome.statusCode, outcome.body);
  }
  res.status(outcome.statusCode).json(outcome.body);
}
