import { resolveFeatureFlags, type CareerPilotFeatureFlags } from './featureFlags.ts';

export interface RuntimeConfig {
  nodeEnv: string;
  isProd: boolean;
  appUrl: string | null;
  demoAuthEnabled: boolean;
  sessionSecret: string | null;
  internalSecret: string | null;
  allowRealPiiToLlm: boolean;
  useMockLlm: boolean;
  aiDailyUserCap: number;
  aiDailyGlobalCap: number;
  geminiConfigured: boolean;
  supabaseUrl: string | null;
  supabasePublishableKey: string | null;
  supabaseSecretKey: string | null;
  supabaseJwtAlgs: ('RS256' | 'ES256' | 'EdDSA')[];
  sentryDsn: string | null;
  featureFlags: CareerPilotFeatureFlags;
}

const ALLOWED_ASYMMETRIC_ALGS = new Set(['RS256', 'ES256', 'EdDSA']);

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

export function getRuntimeConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  const nodeEnv = (env.NODE_ENV || 'development').trim();
  const isProd = nodeEnv === 'production' || Boolean(env.VERCEL_ENV === 'production');

  const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim() || null;
  const supabasePublishableKey =
    (
      env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      env.SUPABASE_PUBLISHABLE_KEY ||
      env.SUPABASE_ANON_KEY ||
      ''
    ).trim() || null;
  const supabaseSecretKey =
    (env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim() || null;

  // Never allow demo auth in production builds/environments under any condition
  const demoAuthEnabled =
    !isProd &&
    (env.ENABLE_DEMO_AUTH === 'true' ||
      (!supabaseUrl && env.ENABLE_DEMO_AUTH !== 'false'));

  // Default deny for PII sent to LLM unless explicitly enabled post-H6
  const allowRealPiiToLlm = env.ALLOW_REAL_PII_TO_LLM === 'true';
  const useMockLlm = env.USE_MOCK_LLM === 'true';

  const rawAlgs = (env.SUPABASE_JWT_ALGS || 'RS256,ES256')
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is 'RS256' | 'ES256' | 'EdDSA' => ALLOWED_ASYMMETRIC_ALGS.has(s));

  const geminiKey = (env.GEMINI_API_KEY || '').trim();
  const geminiConfigured = Boolean(geminiKey && geminiKey !== 'MY_GEMINI_API_KEY');

  return {
    nodeEnv,
    isProd,
    appUrl: (env.APP_URL || '').trim() || null,
    demoAuthEnabled,
    sessionSecret: (env.SESSION_SECRET || '').trim() || null,
    internalSecret: (env.INTERNAL_SECRET || '').trim() || null,
    allowRealPiiToLlm,
    useMockLlm,
    aiDailyUserCap: parsePositiveInt(env.AI_DAILY_USER_CAP, 20),
    aiDailyGlobalCap: parsePositiveInt(env.AI_DAILY_GLOBAL_CAP, 500),
    geminiConfigured,
    supabaseUrl,
    supabasePublishableKey,
    supabaseSecretKey,
    supabaseJwtAlgs: rawAlgs.length > 0 ? rawAlgs : ['RS256', 'ES256'],
    sentryDsn: (env.SENTRY_DSN || '').trim() || null,
    featureFlags: resolveFeatureFlags(env),
  };
}
