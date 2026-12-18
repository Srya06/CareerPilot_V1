const PRIVATE_HOST_EXACT = new Set([
  'localhost',
  'localhost.localdomain',
  '0.0.0.0',
  '::1',
  '169.254.169.254',
  'metadata.google.internal',
]);

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p))) {
    return false;
  }
  const nums = parts.map(Number);
  if (nums.some((n) => n < 0 || n > 255)) return true;
  const [a, b] = nums;
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  return false;
}

function isPrivateIpv6(host: string): boolean {
  const clean = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (!clean.includes(':')) return false;
  if (clean === '::1' || clean === '::') return true;
  if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) return true;
  if (clean.startsWith('::ffff:')) {
    const mapped = clean.slice('::ffff:'.length);
    return isPrivateIpv4(mapped);
  }
  return false;
}

/**
 * Validates external display/link URLs (blocks javascript:, data:, vbscript:, file:, etc.).
 */
export function safeExternalHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048 || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Validates server-side outbound fetch URLs (SSRF defense + optional host allowlist).
 */
export function validateSafeExternalFetchUrl(
  raw: string,
  allowedHosts?: ReadonlySet<string>
): { ok: true; url: URL } | { ok: false; detail: string } {
  const safe = safeExternalHref(raw);
  if (!safe) {
    return { ok: false, detail: 'URL must use http:// or https:// and contain valid characters.' };
  }
  const parsed = new URL(safe);
  const host = parsed.hostname.toLowerCase();

  if (
    PRIVATE_HOST_EXACT.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    isPrivateIpv4(host) ||
    isPrivateIpv6(host)
  ) {
    return { ok: false, detail: 'Private, loopback, or metadata network addresses are blocked.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, detail: 'Embedded credentials in URLs are not permitted.' };
  }

  if (allowedHosts && !allowedHosts.has(host)) {
    return { ok: false, detail: `Host "${host}" is not in the approved external source allowlist.` };
  }

  return { ok: true, url: parsed };
}
