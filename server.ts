import 'dotenv/config';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Session TTL: 2 hours
const SESSION_TTL_MS = 1000 * 60 * 60 * 2;
const MAX_ATTEMPTS = 8;
const LOCKOUT_WINDOW_MS = 1000 * 60 * 15;
const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;

interface StoredCredential {
  saltHex: string;
  hashHex: string;
}

interface AttemptBucket {
  count: number;
  resetAt: number;
}

// In-memory state: claimed first-run credential hash, active Bearer sessions, and rate limit buckets
let claimedCredential: StoredCredential | null = null;
const sessions = new Map<string, number>();
const failedAttempts = new Map<string, AttemptBucket>();

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function getAuthSource(): 'env' | 'setup' | 'none' {
  if (getEnvPasscode().length > 0) return 'env';
  if (claimedCredential !== null) return 'setup';
  return 'none';
}

function hashPassword(password: string, saltHex?: string): StoredCredential {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { saltHex: salt, hashHex: derived };
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function verifyPassword(password: string): boolean {
  const envPass = getEnvPasscode();
  if (envPass.length > 0) {
    return timingSafeEqualStrings(password, envPass);
  }
  if (!claimedCredential) return false;
  const candidate = crypto
    .scryptSync(password, claimedCredential.saltHex, 64);
  const expected = Buffer.from(claimedCredential.hashHex, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  return token.trim();
}

function isValidSession(token: string | null): boolean {
  if (!token) return false;
  const expiresAt = sessions.get(token);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function issueSession(): { token: string; expiresAt: number } {
  // Clean up expired sessions lazily
  const now = Date.now();
  for (const [key, exp] of sessions.entries()) {
    if (now > exp) sessions.delete(key);
  }
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = now + SESSION_TTL_MS;
  sessions.set(token, expiresAt);
  return { token, expiresAt };
}

function getClientKey(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(clientKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const bucket = failedAttempts.get(clientKey);
  if (!bucket || now > bucket.resetAt) {
    return { allowed: true, retryAfterSec: 0 };
  }
  if (bucket.count >= MAX_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordFailure(clientKey: string): void {
  const now = Date.now();
  const bucket = failedAttempts.get(clientKey);
  if (!bucket || now > bucket.resetAt) {
    failedAttempts.set(clientKey, { count: 1, resetAt: now + LOCKOUT_WINDOW_MS });
  } else {
    bucket.count += 1;
  }
}

function clearFailures(clientKey: string): void {
  failedAttempts.delete(clientKey);
}

function validatePasswordInput(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.length < MIN_PASSWORD_LENGTH || raw.length > MAX_PASSWORD_LENGTH) return null;
  return raw;
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/admin/status', (req: Request, res: Response) => {
    const source = getAuthSource();
    const token = extractBearerToken(req);
    const authenticated = isValidSession(token);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      configured: source !== 'none',
      source,
      authenticated,
    });
  });

  app.post('/api/admin/setup', (req: Request, res: Response) => {
    if (getAuthSource() !== 'none') {
      res.status(409).json({
        error: 'Admin password is already configured. Please sign in instead.',
      });
      return;
    }

    const password = validatePasswordInput(req.body?.password);
    if (!password) {
      res.status(400).json({
        error: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
      });
      return;
    }

    // Atomically claim the first-run credential hash
    claimedCredential = hashPassword(password);
    const session = issueSession();
    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      source: 'setup',
    });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const source = getAuthSource();
    if (source === 'none') {
      res.status(409).json({
        error: 'No admin password configured yet. Please complete first-time setup.',
      });
      return;
    }

    const clientKey = getClientKey(req);
    const limit = checkRateLimit(clientKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: `Too many failed attempts. Try again in ${Math.ceil(limit.retryAfterSec / 60)} minute(s).`,
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password || password.length > MAX_PASSWORD_LENGTH || !verifyPassword(password)) {
      recordFailure(clientKey);
      res.status(401).json({ error: 'Incorrect admin password.' });
      return;
    }

    clearFailures(clientKey);
    const session = issueSession();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      source,
    });
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) sessions.delete(token);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  app.post('/api/admin/change-password', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!isValidSession(token)) {
      res.status(401).json({ error: 'Admin session expired. Please unlock again.' });
      return;
    }

    if (getAuthSource() === 'env') {
      res.status(403).json({
        error: 'Admin password is managed by the ADMIN_PASSCODE secret. Update it in Settings → Secrets.',
      });
      return;
    }

    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = validatePasswordInput(req.body?.newPassword);

    if (!verifyPassword(currentPassword)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (!newPassword) {
      res.status(400).json({
        error: `New password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
      });
      return;
    }

    claimedCredential = hashPassword(newPassword);
    // Invalidate all existing sessions except the current token
    for (const key of sessions.keys()) {
      if (key !== token) sessions.delete(key);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  // ---- Safe Media Download Proxy ----
  const MAX_DOWNLOAD_BYTES = 500 * 1024 * 1024; // 500 MB safety ceiling
  const MAX_REDIRECTS = 3;
  const ALLOWED_DOWNLOAD_TYPES = [
    'video/',
    'audio/',
    'image/',
    'application/octet-stream',
  ];

  function isBlockedIp(rawIp: string): boolean {
    const ip = rawIp.trim().toLowerCase();
    // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice('::ffff:'.length);
      if (net.isIPv4(mapped)) return isBlockedIp(mapped);
    }

    if (net.isIPv4(ip)) {
      const parts = ip.split('.').map(Number);
      if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
        return true;
      }
      const [a, b] = parts;
      if (a === 0 || a === 10 || a === 127) return true; // unspecified, RFC1918, loopback
      if (a === 169 && b === 254) return true; // link-local / cloud metadata
      if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
      if (a === 192 && b === 168) return true; // RFC1918
      if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
      if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
      if (a >= 224) return true; // multicast / reserved
      return false;
    }

    if (net.isIPv6(ip)) {
      if (ip === '::' || ip === '::1') return true;
      if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // unique local
      if (/^fe[89ab]/.test(ip)) return true; // link-local
      if (ip.startsWith('ff')) return true; // multicast
      return false;
    }

    return true;
  }

  async function validateExternalUrl(rawUrl: string): Promise<URL> {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error('Invalid download URL.');
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Only http and https URLs are allowed.');
    }
    if (parsed.username || parsed.password) {
      throw new Error('URLs with embedded credentials are not allowed.');
    }

    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !hostname ||
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal')
    ) {
      throw new Error('Download host is not allowed.');
    }

    if (net.isIP(hostname)) {
      if (isBlockedIp(hostname)) {
        throw new Error('Private or reserved IP addresses are not allowed.');
      }
      return parsed;
    }

    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records.length || records.some((rec) => isBlockedIp(rec.address))) {
      throw new Error('Download host resolves to a restricted network address.');
    }
    return parsed;
  }

  function sanitizeFilename(rawName: unknown, contentType: string, sourceUrl: URL): string {
    const extByMime: Record<string, string> = {
      'video/mp4': '.mp4',
      'video/webm': '.webm',
      'video/x-matroska': '.mkv',
      'video/quicktime': '.mov',
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
      'audio/mpeg': '.mp3',
      'audio/mp4': '.m4a',
      'audio/ogg': '.ogg',
    };

    const baseInput = typeof rawName === 'string' ? path.basename(rawName) : '';
    let cleaned = baseInput
      .replace(/[\r\n\0"\\/:*?<>|]/g, '')
      .replace(/[^a-zA-Z0-9._ -]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 110);

    if (!cleaned || cleaned === '.' || cleaned === '..') {
      const urlBase = path.basename(sourceUrl.pathname || '').replace(/[^a-zA-Z0-9._-]/g, '_');
      cleaned = urlBase && urlBase !== '.' ? urlBase.slice(0, 110) : 'anilex-download';
    }

    const normalizedMime = contentType.split(';')[0].trim().toLowerCase();
    const expectedExt = extByMime[normalizedMime];
    if (expectedExt && !path.extname(cleaned)) {
      cleaned += expectedExt;
    }
    return cleaned;
  }

  app.get('/api/download', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).json({ error: 'A valid media URL is required.' });
      return;
    }

    const controller = new AbortController();
    const connectTimer = setTimeout(() => controller.abort(), 30_000);
    let activeStream: Readable | null = null;
    res.on('close', () => {
      if (!res.writableEnded) {
        controller.abort();
        activeStream?.destroy();
      }
    });

    try {
      let currentUrl = await validateExternalUrl(rawUrl);
      let upstream: globalThis.Response | null = null;

      for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        upstream = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': 'AniLex-Downloader/1.0',
            Accept: 'video/*,audio/*,image/*,application/octet-stream;q=0.8',
          },
        });

        if (upstream.status >= 300 && upstream.status < 400) {
          const location = upstream.headers.get('location');
          await upstream.body?.cancel().catch(() => {});
          if (!location || hop === MAX_REDIRECTS) {
            throw new Error('Too many redirects from media host.');
          }
          const nextUrl = new URL(location, currentUrl);
          currentUrl = await validateExternalUrl(nextUrl.toString());
          continue;
        }
        break;
      }

      clearTimeout(connectTimer);

      if (!upstream || !upstream.ok || !upstream.body) {
        res.status(upstream ? upstream.status : 502).json({
          error: `Media host returned status ${upstream ? upstream.status : 502}.`,
        });
        return;
      }

      const contentType = (upstream.headers.get('content-type') || 'application/octet-stream')
        .split(';')[0]
        .trim()
        .toLowerCase();

      const allowed = ALLOWED_DOWNLOAD_TYPES.some((prefix) =>
        prefix.endsWith('/') ? contentType.startsWith(prefix) : contentType === prefix
      );
      if (!allowed) {
        await upstream.body.cancel().catch(() => {});
        res.status(415).json({
          error: 'This URL does not point to a downloadable video, audio, or image file.',
        });
        return;
      }

      const rawLength = upstream.headers.get('content-length');
      const contentLength = rawLength ? Number(rawLength) : 0;
      if (contentLength > MAX_DOWNLOAD_BYTES) {
        await upstream.body.cancel().catch(() => {});
        res.status(413).json({
          error: 'File exceeds the 500 MB download limit.',
        });
        return;
      }

      const safeName = sanitizeFilename(req.query.filename, contentType, currentUrl);

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      if (contentLength > 0 && Number.isFinite(contentLength)) {
        res.setHeader('Content-Length', String(contentLength));
      }

      const nodeStream = Readable.fromWeb(
        upstream.body as unknown as import('node:stream/web').ReadableStream
      );
      activeStream = nodeStream;
      let streamedBytes = 0;

      nodeStream.on('data', (chunk: Buffer) => {
        streamedBytes += chunk.length;
        if (streamedBytes > MAX_DOWNLOAD_BYTES) {
          nodeStream.destroy(new Error('File exceeded size limit.'));
        }
      });

      nodeStream.on('error', () => {
        if (!res.headersSent) {
          res.status(502).json({ error: 'Stream interrupted while downloading file.' });
        } else {
          res.destroy();
        }
      });

      nodeStream.pipe(res);
    } catch (err) {
      clearTimeout(connectTimer);
      activeStream?.destroy();
      if (!res.headersSent) {
        const message =
          err instanceof Error && err.name === 'AbortError'
            ? 'Download timed out or was cancelled.'
            : err instanceof Error
            ? err.message
            : 'Unable to download this file.';
        res.status(400).json({ error: message });
      }
    }
  });

  // Return 404 for unknown API paths instead of falling through to SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'anilex-disable-hmr-ws',
          transform(code, id) {
            if (id.includes('vite/dist/client/client.mjs')) {
              return code
                .replace(
                  /transport\.connect\(createHMRHandler\(handleMessage\)\);?/,
                  '/* HMR WebSocket disabled */'
                )
                .replace(
                  'else throw new SendBeforeConnectError("send was called before connect");',
                  'else return;'
                );
            }
            return null;
          },
        },
      ],
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AniLex server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start AniLex server:', err);
  process.exit(1);
});
