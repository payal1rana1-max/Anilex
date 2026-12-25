import {
  extractOkRuId,
  isAllowedOkRuHost,
  isSameOriginRequest,
  jsonResponse,
  signStreamToken,
  type OkRuPagesEnv,
  type PagesContext,
} from './_okruSecurity';

interface OkRuQualityEntry {
  name?: string;
  url?: string;
}

interface OkRuMetadataPayload {
  videos?: OkRuQualityEntry[];
  hlsManifestUrl?: string;
  hlsMasterPlaylistUrl?: string;
}

const QUALITY_MAP: Record<string, { label: string; rank: number }> = {
  full: { label: '1080p', rank: 1080 },
  hd: { label: '720p', rank: 720 },
  sd: { label: '480p', rank: 480 },
  low: { label: '360p', rank: 360 },
  lowest: { label: '240p', rank: 240 },
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseOkRuMetadata(html: string): OkRuMetadataPayload | null {
  const optionsMatch = html.match(/data-options="([^"]+)"/i);
  if (!optionsMatch) return null;

  let optionsObj: { flashvars?: { metadata?: string | OkRuMetadataPayload } };
  try {
    optionsObj = JSON.parse(decodeHtmlEntities(optionsMatch[1])) as {
      flashvars?: { metadata?: string | OkRuMetadataPayload };
    };
  } catch {
    return null;
  }

  const rawMeta = optionsObj?.flashvars?.metadata;
  if (!rawMeta) return null;

  if (typeof rawMeta === 'string') {
    try {
      return JSON.parse(rawMeta) as OkRuMetadataPayload;
    } catch {
      return null;
    }
  }
  return rawMeta;
}

async function fetchOkRuPageHtml(videoId: string): Promise<string | null> {
  const candidates = [
    `https://ok.ru/videoembed/${videoId}`,
    `https://ok.ru/video/${videoId}`,
  ];

  for (const target of candidates) {
    let currentUrl = isAllowedOkRuHost(target);
    if (!currentUrl) continue;

    for (let hop = 0; hop <= 3; hop += 1) {
      const res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Referer: 'https://ok.ru/',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location || hop === 3) break;
        const nextUrl = isAllowedOkRuHost(new URL(location, currentUrl).toString());
        if (!nextUrl) break;
        currentUrl = nextUrl;
        continue;
      }

      if (!res.ok) break;
      const html = await res.text();
      if (html.includes('data-options=')) {
        return html;
      }
      break;
    }
  }

  return null;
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
  const rawVideoUrl = (reqUrl.searchParams.get('url') || '').trim();
  if (!rawVideoUrl || rawVideoUrl.length > 1024) {
    return jsonResponse({ error: 'A valid OK.ru video URL is required.' }, 400);
  }

  const videoId = extractOkRuId(rawVideoUrl);
  if (!videoId) {
    return jsonResponse({ error: 'Only valid ok.ru/video/ URLs are allowed.' }, 400);
  }

  let html: string | null = null;
  try {
    html = await fetchOkRuPageHtml(videoId);
  } catch {
    return jsonResponse({ error: 'Unable to reach OK.ru to resolve stream metadata.' }, 502);
  }

  if (!html) {
    return jsonResponse({ error: 'Could not read OK.ru video metadata.' }, 502);
  }

  const metadata = parseOkRuMetadata(html);
  if (!metadata) {
    return jsonResponse({ error: 'No playable video metadata found for this OK.ru link.' }, 404);
  }

  const seenLabels = new Set<string>();
  const qualities: { quality: string; label: string; rank: number; url: string }[] = [];

  for (const item of Array.isArray(metadata.videos) ? metadata.videos : []) {
    const key = (item.name || '').toLowerCase();
    const mapped = QUALITY_MAP[key];
    if (!mapped || !item.url) continue;

    const safeCdnUrl = isAllowedOkRuHost(item.url);
    if (!safeCdnUrl || seenLabels.has(mapped.label)) continue;

    seenLabels.add(mapped.label);
    const token = await signStreamToken(safeCdnUrl.toString(), signingSecret);
    qualities.push({
      quality: mapped.label,
      label: mapped.label,
      rank: mapped.rank,
      url: `/api/okru-proxy?st=${encodeURIComponent(token)}`,
    });
  }

  qualities.sort((a, b) => b.rank - a.rank);

  let hlsUrl: string | null = null;
  const rawHls = metadata.hlsManifestUrl || metadata.hlsMasterPlaylistUrl;
  if (rawHls) {
    const safeHlsUrl = isAllowedOkRuHost(rawHls);
    if (safeHlsUrl) {
      const hlsToken = await signStreamToken(safeHlsUrl.toString(), signingSecret);
      hlsUrl = `/api/okru-proxy?st=${encodeURIComponent(hlsToken)}`;
    }
  }

  if (!hlsUrl && qualities.length === 0) {
    return jsonResponse({ error: 'No allowed CDN streams returned by OK.ru.' }, 404);
  }

  return jsonResponse({
    ok: true,
    videoId,
    hlsUrl,
    qualities: qualities.map(({ quality, label, url }) => ({ quality, label, url })),
  });
}
