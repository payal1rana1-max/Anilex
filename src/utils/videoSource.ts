import type { AudioTrack, Episode } from '../types/anime';

export type VideoSourceKind = 'mp4' | 'hls' | 'okru' | 'gdrive' | 'iframe' | 'none';

export interface ParsedVideoSource {
  kind: VideoSourceKind;
  url: string;
}

export type AudioCode = 'HD' | 'FD' | 'OD';
export type EpisodeAudioLabel = 'Hindi Dubbed' | 'Fan Dubbed' | 'Original / Sub';

export const AUDIO_CODE_MAP: Record<AudioCode, { label: EpisodeAudioLabel; track: AudioTrack }> = {
  HD: { label: 'Hindi Dubbed', track: 'Hindi Dub' },
  FD: { label: 'Fan Dubbed', track: 'Fan Dub' },
  OD: { label: 'Original / Sub', track: 'Eng Sub' },
};

export function audioLabelToTrack(label?: string | null): AudioTrack {
  const normalized = (label || '').trim().toLowerCase();
  if (normalized === 'hindi dubbed' || normalized === 'hindi dub' || normalized === 'hd') {
    return 'Hindi Dub';
  }
  if (normalized === 'fan dubbed' || normalized === 'fan dub' || normalized === 'fd') {
    return 'Fan Dub';
  }
  if (normalized === 'hindi sub') return 'Hindi Sub';
  if (normalized === 'eng dub' || normalized === 'english dub') return 'Eng Dub';
  return 'Eng Sub';
}

export function audioTrackToLabel(track?: AudioTrack | string | null): EpisodeAudioLabel {
  const normalized = (track || '').trim().toLowerCase();
  if (normalized === 'hindi dub' || normalized === 'hindi dubbed' || normalized === 'hd') {
    return 'Hindi Dubbed';
  }
  if (normalized === 'fan dub' || normalized === 'fan dubbed' || normalized === 'fd') {
    return 'Fan Dubbed';
  }
  return 'Original / Sub';
}

/**
 * Unwraps markdown-formatted links like [https://ok.ru/video/123](https://ok.ru/video/123).
 */
function unwrapPossibleMarkdownUrl(raw: string): string {
  const trimmed = raw.trim();
  const mdMatch = trimmed.match(/^\[[^\]]*\]\((https?:\/\/[^\s)]+)\)$/i);
  return mdMatch ? mdMatch[1].trim() : trimmed;
}

/**
 * Validates that a user-provided URL uses http: or https: to prevent javascript:/data: injection.
 */
export function sanitizeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const unwrapped = unwrapPossibleMarkdownUrl(raw);
  if (!unwrapped) return null;
  try {
    const parsed = new URL(unwrapped);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Extracts a Google Drive file ID from common sharing URLs (/view, /preview, /edit, ?id=...).
 */
export function extractGoogleDriveFileId(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl.trim());
    const host = url.hostname.toLowerCase();
    if (!host.includes('drive.google.com') && !host.includes('docs.google.com')) {
      return null;
    }
    const fileMatch = url.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
    if (fileMatch) return fileMatch[1];

    const idParam = url.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam)) return idParam;

    return null;
  } catch {
    return null;
  }
}

/**
 * Extracts an OK.ru video ID from /video/{id} or /videoembed/{id} URLs.
 */
export function extractOkRuVideoId(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl.trim());
    const host = url.hostname.toLowerCase();
    if (host !== 'ok.ru' && host !== 'www.ok.ru' && host !== 'm.ok.ru') {
      return null;
    }
    const match = url.pathname.match(/^\/(?:video|videoembed)\/(\d{6,})/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

/**
 * Auto-converts Google Drive sharing links to /preview embeds and keeps OK.ru as canonical /video/{id} URLs
 * so the player always resolves them via /api/okru-stream into native HTML5/HLS playback.
 */
export function normalizeVideoUrl(rawUrl: string): string {
  const safe = sanitizeHttpUrl(rawUrl);
  if (!safe) return '';
  const driveId = extractGoogleDriveFileId(safe);
  if (driveId) {
    return `https://drive.google.com/file/d/${driveId}/preview`;
  }
  const okId = extractOkRuVideoId(safe);
  if (okId) {
    return `https://ok.ru/video/${okId}`;
  }
  return safe;
}

/**
 * Classifies a video URL into mp4, hls, okru, gdrive, iframe, or none.
 */
export function parseVideoSource(rawUrl?: string | null): ParsedVideoSource {
  const safe = sanitizeHttpUrl(rawUrl);
  if (!safe) return { kind: 'none', url: '' };

  const driveId = extractGoogleDriveFileId(safe);
  if (driveId) {
    return {
      kind: 'gdrive',
      url: `https://drive.google.com/file/d/${driveId}/preview`,
    };
  }

  const okId = extractOkRuVideoId(safe);
  if (okId) {
    return {
      kind: 'okru',
      url: `https://ok.ru/video/${okId}`,
    };
  }

  let pathname = '';
  try {
    pathname = new URL(safe).pathname.toLowerCase();
  } catch {
    pathname = safe.toLowerCase();
  }

  if (pathname.endsWith('.m3u8') || safe.toLowerCase().includes('.m3u8?')) {
    return { kind: 'hls', url: safe };
  }

  if (
    pathname.endsWith('.mp4') ||
    pathname.endsWith('.webm') ||
    pathname.endsWith('.mov') ||
    pathname.endsWith('.m4v') ||
    pathname.endsWith('.ogg')
  ) {
    return { kind: 'mp4', url: safe };
  }

  // Known embed/mirror URLs or any generic HTTPS link
  return { kind: 'iframe', url: safe };
}

export function getVideoSourceBadge(kind: VideoSourceKind): string {
  switch (kind) {
    case 'hls':
      return 'HLS';
    case 'mp4':
      return 'MP4';
    case 'okru':
      return 'OK.ru';
    case 'gdrive':
      return 'Drive';
    case 'iframe':
      return 'Embed';
    default:
      return 'Stream';
  }
}

export interface BulkParseResult {
  episodes: Episode[];
  skipped: number;
  summary: {
    hindiDubbed: number;
    fanDubbed: number;
    originalSub: number;
    seasons: number[];
  };
}

/**
 * Parses bulk-pasted episode lines into structured Episode objects.
 * Supported formats per line:
 *   - HD1 = https://ok.ru/video/123456789
 *   - FD1 = https://ok.ru/video/112233445
 *   - OD1 = https://ok.ru/video/556677889
 *   - S2 HD1 = https://ok.ru/video/998877665
 *   - Ep 1 | https://drive.google.com/file/d/ABC.../view
 *   - 1 | https://example.com/ep1.m3u8 | Episode Title
 *   - Ep 2 | https://example.com/s1.mp4 | https://example.com/s2.mp4 | Title
 *   - https://example.com/ep3.mp4
 * Auto-maps HD -> Hindi Dubbed, FD -> Fan Dubbed, OD -> Original / Sub.
 */
export function parseBulkEpisodes(
  rawText: string,
  options: {
    startNumber: number;
    defaultDurationMinutes: number;
    audioTrack: AudioTrack;
    defaultSeason?: number;
    thumbnail?: string;
    animeId: string;
  }
): BulkParseResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const episodes: Episode[] = [];
  const seasonSet = new Set<number>();
  let hindiDubbed = 0;
  let fanDubbed = 0;
  let originalSub = 0;
  let nextNum = options.startNumber;
  let skipped = 0;
  const baseSeason = Math.max(1, options.defaultSeason || 1);

  const countAudio = (label: EpisodeAudioLabel) => {
    if (label === 'Hindi Dubbed') hindiDubbed += 1;
    else if (label === 'Fan Dubbed') fanDubbed += 1;
    else originalSub += 1;
  };

  lines.forEach((line, idx) => {
    // 1. Smart code syntax: [S2] HD1 = https://... (also supports markdown link syntax)
    const smartMatch = line.match(
      /^(?:S(?:eason)?\s*(\d+)\s+)?(HD|FD|OD)\s*#?(\d+)\s*[=:]\s*(.+)$/i
    );
    if (smartMatch) {
      const season = smartMatch[1] ? Math.max(1, parseInt(smartMatch[1], 10)) : baseSeason;
      const code = smartMatch[2].toUpperCase() as AudioCode;
      const epNum = Math.max(1, parseInt(smartMatch[3], 10));
      const rawTail = smartMatch[4].trim();
      const normalized = normalizeVideoUrl(rawTail);
      if (!normalized) {
        skipped += 1;
        return;
      }

      const mapped = AUDIO_CODE_MAP[code];
      const sourceCode = season > 1 ? `S${season} ${code}${epNum}` : `${code}${epNum}`;
      seasonSet.add(season);
      countAudio(mapped.label);
      nextNum = Math.max(nextNum, epNum + 1);

      episodes.push({
        id: `${options.animeId}-s${season}-ep${epNum}-${code.toLowerCase()}-${Date.now()}-${idx}`,
        number: epNum,
        season,
        title: season > 1 ? `S${season} Episode ${epNum}` : `Episode ${epNum}`,
        durationMinutes: options.defaultDurationMinutes,
        videoUrl: normalized,
        audioTracks: [mapped.track],
        audioLabel: mapped.label,
        sourceCode,
        thumbnail: options.thumbnail,
      });
      return;
    }

    // 2. Existing pipe-delimited or plain URL formats
    const parts = line.split('|').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) return;

    let season = baseSeason;
    let epNum = nextNum;
    let url = '';
    let server2Url = '';
    let title = '';

    if (parts.length === 1) {
      const safe = normalizeVideoUrl(parts[0]);
      if (!safe) {
        skipped += 1;
        return;
      }
      url = safe;
      title = season > 1 ? `S${season} Episode ${epNum}` : `Episode ${epNum}`;
    } else {
      const numMatch = parts[0].match(/^(?:S(\d+)\s+)?(?:ep(?:isode)?\s*)?#?(\d+)$/i);
      const rest = numMatch ? parts.slice(1) : parts;
      if (numMatch) {
        if (numMatch[1]) season = Math.max(1, parseInt(numMatch[1], 10));
        epNum = Math.max(1, parseInt(numMatch[2], 10));
      }

      const urls: string[] = [];
      const textParts: string[] = [];
      for (const token of rest) {
        const normalized = normalizeVideoUrl(token);
        if (normalized) {
          urls.push(normalized);
        } else {
          textParts.push(token);
        }
      }

      if (urls.length === 0) {
        skipped += 1;
        return;
      }

      url = urls[0];
      if (urls.length > 1) server2Url = urls[1];
      title =
        textParts.join(' - ').trim() ||
        (season > 1 ? `S${season} Episode ${epNum}` : `Episode ${epNum}`);
    }

    const label = audioTrackToLabel(options.audioTrack);
    seasonSet.add(season);
    countAudio(label);
    nextNum = Math.max(nextNum + 1, epNum + 1);

    episodes.push({
      id: `${options.animeId}-s${season}-bulk-${Date.now()}-${idx}`,
      number: epNum,
      season,
      title,
      durationMinutes: options.defaultDurationMinutes,
      videoUrl: url,
      server2Url: server2Url || undefined,
      audioTracks: [options.audioTrack],
      audioLabel: label,
      thumbnail: options.thumbnail,
    });
  });

  return {
    episodes,
    skipped,
    summary: {
      hindiDubbed,
      fanDubbed,
      originalSub,
      seasons: Array.from(seasonSet).sort((a, b) => a - b),
    },
  };
}
