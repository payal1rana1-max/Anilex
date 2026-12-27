export interface OkRuPagesEnv {
  STREAM_SIGNING_SECRET?: string;
}

export interface PagesContext<Env = OkRuPagesEnv> {
  request: Request;
  env: Env;
}

export const ALLOWED_OKRU_HOSTS = ['ok.ru', 'okcdn.ru', 'mycdn.me', 'mail.ru'] as const;
export const DEFAULT_TOKEN_TTL_SEC = 60 * 60 * 2; // 2 hours
const DEFAULT_FALLBACK_SIGNING_SECRET = 'anilex-default-stream-hmac-key-v1';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function getSigningSecret(env?: OkRuPagesEnv): string {
  return (env?.STREAM_SIGNING_SECRET || '').trim() || DEFAULT_FALLBACK_SIGNING_SECRET;
}

export function isAllowedOkRuHost(rawUrl: string): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local')) return null;

  const allowed = ALLOWED_OKRU_HOSTS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`)
  );
  return allowed ? parsed : null;
}

export function extractOkRuId(rawUrl: string): string | null {
  const parsed = isAllowedOkRuHost(rawUrl);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  if (host !== 'ok.ru' && !host.endsWith('.ok.ru')) return null;
  const match = parsed.pathname.match(/^\/(?:video|videoembed)\/(\d{6,})/);
  return match ? match[1] : null;
}

function isTrustedPreviewOrigin(rawOrigin: string): boolean {
  try {
    const parsed = new URL(rawOrigin);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'aistudio.google.com' ||
      host.endsWith('.aistudio.google.com') ||
      host.endsWith('.run.app') ||
      host.endsWith('.pages.dev') ||
      host === 'localhost' ||
      host === '127.0.0.1'
    );
  } catch {
    return false;
  }
}

export function isSameOriginRequest(request: Request): boolean {
  const reqUrl = new URL(request.url);
  const reqOrigin = reqUrl.origin;

  const secFetchSite = request.headers.get('sec-fetch-site')?.toLowerCase();
  const secFetchDest = request.headers.get('sec-fetch-dest')?.toLowerCase();
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');

  // Always allow same-origin, same-site, or direct navigation contexts
  if (secFetchSite === 'same-origin' || secFetchSite === 'same-site' || secFetchSite === 'none') {
    return true;
  }

  // Allow exact matching Origin or trusted preview/WebView origins
  if (origin && (origin === reqOrigin || origin === 'null' || isTrustedPreviewOrigin(origin))) {
    return true;
  }

  // Allow in-app fetch() / <video> playback inside iframes & mobile WebViews
  if (secFetchDest === 'empty' || secFetchDest === 'video' || secFetchDest === 'audio') {
    return true;
  }

  // Allow requests without Origin when Referer is absent or matches same/preview origin
  if (!origin) {
    if (!referer) return true;
    try {
      const refOrigin = new URL(referer).origin;
      if (refOrigin === reqOrigin || isTrustedPreviewOrigin(refOrigin)) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function signStreamToken(
  targetUrl: string,
  secret: string,
  ttlSeconds = DEFAULT_TOKEN_TTL_SEC
): Promise<string> {
  const payload = JSON.stringify({
    u: targetUrl,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  });
  const payloadB64 = bytesToBase64Url(encoder.encode(payload));
  const key = await importHmacKey(secret);
  const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(payloadB64));
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuf));
  return `${payloadB64}.${sigB64}`;
}

export async function verifyStreamToken(
  token: string,
  secret: string
): Promise<URL | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const providedSig = base64UrlToBytes(sigB64);
  if (!providedSig) return null;

  const key = await importHmacKey(secret);
  const expectedBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(payloadB64));
  const expectedSig = new Uint8Array(expectedBuf);
  if (!timingSafeEqualBytes(providedSig, expectedSig)) return null;

  const payloadBytes = base64UrlToBytes(payloadB64);
  if (!payloadBytes) return null;

  let parsedPayload: { u?: unknown; exp?: unknown };
  try {
    parsedPayload = JSON.parse(decoder.decode(payloadBytes)) as { u?: unknown; exp?: unknown };
  } catch {
    return null;
  }

  if (typeof parsedPayload.u !== 'string' || typeof parsedPayload.exp !== 'number') {
    return null;
  }
  if (parsedPayload.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }

  return isAllowedOkRuHost(parsedPayload.u);
}

export function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
