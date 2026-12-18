import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const SENSITIVE_KEY_RE =
  /password|secret|token|authorization|cookie|api_key|apikey|raw_text|rawtext|pdfbase64|email|full_name|phone|address/i;

export function redactForLog(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[depth-limit]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (value.length > 180) return `[redacted-len:${value.length}]`;
    if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(value)) {
      return '[redacted-email]';
    }
    return value;
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return `[array:${value.length}]`;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_RE.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactForLog(v, depth + 1);
    }
  }
  return out;
}

function dispatchScrubbedSentryEvent(
  event: string,
  scrubbedMeta: Record<string, unknown>
): void {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn || !dsn.startsWith('https://')) return;
  try {
    const parsed = new URL(dsn);
    const projectId = parsed.pathname.replace(/^\//, '');
    const publicKey = parsed.username;
    if (!projectId || !publicKey) return;
    const storeUrl = `${parsed.protocol}//${parsed.host}/api/${projectId}/store/`;
    const body = JSON.stringify({
      event_id: crypto.randomUUID().replace(/-/g, ''),
      timestamp: new Date().toISOString(),
      platform: 'node',
      level: 'error',
      logger: 'careerpilot.server',
      message: { formatted: event },
      extra: scrubbedMeta,
    });
    void fetch(storeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=careerpilot/2.0`,
      },
      body,
      signal: AbortSignal.timeout(2000),
    }).catch(() => {});
  } catch {
    // Ignore malformed DSN
  }
}

export function logEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta: Record<string, unknown> = {}
): void {
  const scrubbedMeta = redactForLog(meta) as Record<string, unknown>;
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...scrubbedMeta,
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
    dispatchScrubbedSentryEvent(event, scrubbedMeta);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.info(line);
  }
}

export interface RequestWithId extends Request {
  requestId?: string;
}

export function correlationMiddleware(
  req: RequestWithId,
  res: Response,
  next: NextFunction
): void {
  const incoming = req.headers['x-request-id'];
  const requestId =
    typeof incoming === 'string' && /^[a-zA-Z0-9._-]{8,64}$/.test(incoming)
      ? incoming
      : crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = Date.now();
  res.on('finish', () => {
    logEvent('info', 'http_request', {
      request_id: requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      duration_ms: Date.now() - startedAt,
    });
  });
  next();
}
