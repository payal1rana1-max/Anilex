import {
  isAllowedOkRuHost,
  isSameOriginRequest,
  jsonResponse,
  signStreamToken,
  verifyStreamToken,
  type OkRuPagesEnv,
  type PagesContext,
} from './_okruSecurity';

const MAX_REDIRECTS = 3;

async function rewriteHlsManifest(
  manifestText: string,
  baseUrl: URL,
  secret: string
): Promise<string> {
  const lines = manifestText.split(/\r?\n/);
  const output: string[] = [];

  const signResolved = async (rawRef: string): Promise<string | null> => {
    try {
      const resolved = new URL(rawRef.trim(), baseUrl);
      const allowed = isAllowedOkRuHost(resolved.toString());
      if (!allowed) return null;
      const token = await signStreamToken(allowed.toString(), secret);
      return `/api/okru-proxy?st=${encodeURIComponent(token)}`;
    } catch {
      return null;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      output.push(line);
      continue;
    }

    if (trimmed.startsWith('#')) {
      const uriMatch = line.match(/URI="([^"]+)"/i);
      if (uriMatch) {
        const proxied = await signResolved(uriMatch[1]);
        output.push(proxied ? line.replace(uriMatch[1], proxied) : line);
      } else {
        output.push(line);
      }
      continue;
    }

    const proxied = await signResolved(trimmed);
    output.push(proxied || '# disallowed-host-skipped');
  }

  return output.join('\n');
}

export async function onRequestGet(context: PagesContext<OkRuPagesEnv>): Promise<Response> {
  const { request, env } = context;

  if (!isSameOriginRequest(request)) {
    return jsonResponse({ error: 'Cross-origin requests are not allowed.' }, 403);
  }

  const signingSecret = (env.STREAM_SIGNING_SECRET || '').trim();
  if (!signingSecret) {
    return jsonResponse(
      { error: 'STREAM_SIGNING_SECRET is not configured on the server.' },
      500
    );
  }

  const reqUrl = new URL(request.url);
  const token = (reqUrl.searchParams.get('st') || '').trim();
  if (!token) {
    return jsonResponse({ error: 'Missing stream token.' }, 400);
  }

  const targetUrl = await verifyStreamToken(token, signingSecret);
  if (!targetUrl) {
    return jsonResponse({ error: 'Invalid, expired, or disallowed stream token.' }, 403);
  }

  const upstreamHeaders = new Headers({
    Referer: 'https://ok.ru/',
    Origin: 'https://ok.ru',
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Accept: '*/*',
  });

  const rangeHeader = request.headers.get('range');
  if (rangeHeader) {
    upstreamHeaders.set('Range', rangeHeader);
  }

  let currentUrl = targetUrl;
  let upstream: Response | null = null;

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      upstream = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: upstreamHeaders,
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get('location');
        if (!location || hop === MAX_REDIRECTS) {
          return jsonResponse({ error: 'Too many redirects from media CDN.' }, 502);
        }
        const nextUrl = isAllowedOkRuHost(new URL(location, currentUrl).toString());
        if (!nextUrl) {
          return jsonResponse({ error: 'Redirect to disallowed media host blocked.' }, 403);
        }
        currentUrl = nextUrl;
        continue;
      }
      break;
    }
  } catch {
    return jsonResponse({ error: 'Failed to reach upstream media CDN.' }, 502);
  }

  if (!upstream) {
    return jsonResponse({ error: 'No upstream response received.' }, 502);
  }

  const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
  const isPlaylist =
    currentUrl.pathname.toLowerCase().endsWith('.m3u8') ||
    contentType.includes('mpegurl') ||
    contentType.includes('x-mpegurl');

  if (isPlaylist) {
    if (!upstream.ok) {
      return jsonResponse({ error: `Upstream playlist returned HTTP ${upstream.status}.` }, upstream.status);
    }
    const manifestText = await upstream.text();
    const rewritten = await rewriteHlsManifest(manifestText, currentUrl, signingSecret);
    return new Response(rewritten, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const responseHeaders = new Headers();
  const passThrough = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag'];
  for (const name of passThrough) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  if (!responseHeaders.has('accept-ranges')) {
    responseHeaders.set('Accept-Ranges', 'bytes');
  }
  responseHeaders.set('Cache-Control', 'private, max-age=300');
  responseHeaders.set('X-Content-Type-Options', 'nosniff');

  return new Response(upstream.body, {
    status: upstream.status, // Preserves 206 Partial Content for range requests
    headers: responseHeaders,
  });
}
