import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getRuntimeConfig, type RuntimeConfig } from './config.ts';
import { logEvent } from './logger.ts';

let adminClient: SupabaseClient | null = null;
let adminClientKeySignature: string | null = null;

export function getPublicSupabaseConfig(cfg: RuntimeConfig = getRuntimeConfig()): {
  supabaseUrl: string | null;
  supabasePublishableKey: string | null;
} {
  return {
    supabaseUrl: cfg.supabaseUrl,
    supabasePublishableKey: cfg.supabasePublishableKey,
  };
}

export function isSupabaseEnvConfigured(cfg: RuntimeConfig = getRuntimeConfig()): boolean {
  return Boolean(cfg.supabaseUrl && cfg.supabaseSecretKey);
}

export function getSupabaseAdmin(cfg: RuntimeConfig = getRuntimeConfig()): SupabaseClient | null {
  if (!cfg.supabaseUrl || !cfg.supabaseSecretKey) return null;
  const sig = `${cfg.supabaseUrl}::${cfg.supabaseSecretKey.slice(0, 8)}`;
  if (!adminClient || adminClientKeySignature !== sig) {
    adminClientKeySignature = sig;
    adminClient = createClient(cfg.supabaseUrl, cfg.supabaseSecretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return adminClient;
}

let schemaReadyCache: { checkedAt: number; ready: boolean } | null = null;

export async function isSupabaseSchemaReady(
  force = false,
  cfg: RuntimeConfig = getRuntimeConfig()
): Promise<boolean> {
  const sb = getSupabaseAdmin(cfg);
  if (!sb) return false;
  const now = Date.now();
  if (!force && schemaReadyCache && now - schemaReadyCache.checkedAt < 15000) {
    return schemaReadyCache.ready;
  }
  try {
    const [pRes, jRes, lgRes] = await Promise.all([
      sb.from('profiles').select('user_id').limit(1),
      sb.from('job_sources').select('id').limit(1),
      sb.from('langgraph_checkpoints').select('thread_id').limit(1),
    ]);
    const ready = !pRes.error && !jRes.error && !lgRes.error;
    schemaReadyCache = { checkedAt: now, ready };
    return ready;
  } catch {
    schemaReadyCache = { checkedAt: now, ready: false };
    return false;
  }
}

export interface StorageUploadResult {
  ok: boolean;
  storagePath: string | null;
  signedUrl: string | null;
  error?: string;
}

async function ensurePrivateResumesBucket(sb: SupabaseClient): Promise<void> {
  try {
    const { data } = await sb.storage.getBucket('resumes');
    if (!data) {
      await sb.storage.createBucket('resumes', {
        public: false,
        fileSizeLimit: 5 * 1024 * 1024,
        allowedMimeTypes: ['application/pdf'],
      });
    } else if (data.public) {
      await sb.storage.updateBucket('resumes', {
        public: false,
        fileSizeLimit: 5 * 1024 * 1024,
        allowedMimeTypes: ['application/pdf'],
      });
    }
  } catch {
    // Ignore if bucket already exists or role lacks bucket DDL; upload check verifies real writeability
  }
}

export async function uploadResumePdfStrict(
  userId: string,
  resumeId: string,
  buffer: Buffer,
  cfg: RuntimeConfig = getRuntimeConfig()
): Promise<StorageUploadResult> {
  const sb = getSupabaseAdmin(cfg);
  if (!sb) {
    return { ok: false, storagePath: null, signedUrl: null, error: 'supabase_unconfigured' };
  }
  const storagePath = `${userId}/${resumeId}.pdf`;

  try {
    let uploadRes = await sb.storage.from('resumes').upload(storagePath, buffer, {
      contentType: 'application/pdf',
      upsert: true,
    });
    if (uploadRes.error && /not found|bucket/i.test(uploadRes.error.message)) {
      await ensurePrivateResumesBucket(sb);
      uploadRes = await sb.storage.from('resumes').upload(storagePath, buffer, {
        contentType: 'application/pdf',
        upsert: true,
      });
    }
    if (uploadRes.error) {
      logEvent('error', 'storage_upload_failed', { user_id: userId, resume_id: resumeId, reason: uploadRes.error.message });
      return { ok: false, storagePath: null, signedUrl: null, error: uploadRes.error.message };
    }

    // Read-back signed URL verification ensures object exists and is private-readable
    const signedRes = await sb.storage.from('resumes').createSignedUrl(storagePath, 300);
    if (signedRes.error || !signedRes.data?.signedUrl) {
      await sb.storage.from('resumes').remove([storagePath]).catch(() => undefined);
      return {
        ok: false,
        storagePath: null,
        signedUrl: null,
        error: signedRes.error?.message ?? 'signed_url_verification_failed',
      };
    }

    return { ok: true, storagePath, signedUrl: signedRes.data.signedUrl };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'storage_upload_exception';
    return { ok: false, storagePath: null, signedUrl: null, error: msg };
  }
}

export async function createResumeSignedUrl(
  storagePath: string,
  expiresInSeconds = 300,
  cfg: RuntimeConfig = getRuntimeConfig()
): Promise<string | null> {
  const sb = getSupabaseAdmin(cfg);
  if (!sb || !storagePath) return null;
  try {
    const { data, error } = await sb.storage.from('resumes').createSignedUrl(storagePath, expiresInSeconds);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

export async function deleteResumeObject(
  storagePath: string,
  cfg: RuntimeConfig = getRuntimeConfig()
): Promise<boolean> {
  const sb = getSupabaseAdmin(cfg);
  if (!sb || !storagePath) return true;
  try {
    const { error } = await sb.storage.from('resumes').remove([storagePath]);
    return !error;
  } catch {
    return false;
  }
}

export async function deleteUserStorageFolder(
  userId: string,
  cfg: RuntimeConfig = getRuntimeConfig()
): Promise<boolean> {
  const sb = getSupabaseAdmin(cfg);
  if (!sb) return true;
  try {
    const { data: files, error: listError } = await sb.storage.from('resumes').list(userId, { limit: 1000 });
    if (listError) {
      if (/not found/i.test(listError.message)) return true;
      return false;
    }
    if (!files || files.length === 0) return true;
    const paths = files.map((f) => `${userId}/${f.name}`);
    const { error: removeError } = await sb.storage.from('resumes').remove(paths);
    return !removeError;
  } catch {
    return false;
  }
}

export async function deleteSupabaseAuthUser(
  userId: string,
  cfg: RuntimeConfig = getRuntimeConfig()
): Promise<boolean> {
  const sb = getSupabaseAdmin(cfg);
  if (!sb) return true;
  try {
    const { error } = await sb.auth.admin.deleteUser(userId);
    if (error && !/not found|user_not_found/i.test(error.message)) {
      logEvent('error', 'auth_user_delete_failed', { user_id: userId, reason: error.message });
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
