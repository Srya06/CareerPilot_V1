import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const envKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim();

let client: SupabaseClient | null = null;
let initPromise: Promise<SupabaseClient | null> | null = null;

if (envUrl && envKey) {
  client = createClient(envUrl, envKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });
}

export function getSupabaseClient(): SupabaseClient | null {
  return client;
}

export async function initSupabaseClient(): Promise<SupabaseClient | null> {
  if (client) return client;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const res = await fetch('/api/auth/config');
      if (!res.ok) return null;
      const data = (await res.json()) as {
        supabase_configured?: boolean;
        supabase_url?: string | null;
        supabase_publishable_key?: string | null;
      };
      if (data.supabase_configured && data.supabase_url && data.supabase_publishable_key) {
        client = createClient(data.supabase_url, data.supabase_publishable_key, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
          },
        });
        return client;
      }
      return null;
    } catch {
      return null;
    }
  })();

  return initPromise;
}
