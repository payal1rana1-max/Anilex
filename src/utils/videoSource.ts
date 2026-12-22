import type { AudioTrack, Episode } from '../types/anime';

export type VideoSourceKind = 'mp4' | 'hls' | 'gdrive' | 'iframe' | 'none';

export interface ParsedVideoSource {
  kind: VideoSourceKind;
  url: string;
}

/**
 * Validates that a user-provided URL uses http: or https: to prevent javascript:/data: injection.
 */
export function sanitizeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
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
 * Auto-converts Google Drive /view, /edit, or /open?id= links to clean /preview embed URLs.
 */
export function normalizeVideoUrl(rawUrl: string): string {
  const safe = sanitizeHttpUrl(rawUrl);
  if (!safe) return '';
  const driveId = extractGoogleDriveFileId(safe);
  if (driveId) {
    return `https://drive.google.com/file/d/${driveId}/preview`;
  }
  return safe;
}

/**
 * Classifies a video URL into mp4, hls, gdrive, iframe, or none.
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
    case 'gdrive':
      return 'Drive';
    case 'iframe':
      return 'Embed';
    default:
      return 'Stream';
  }
}

/**
 * Parses bulk-pasted episode lines into structured Episode objects.
 * Supported formats per line:
 *   - Ep 1 | https://drive.google.com/file/d/ABC.../view
 *   - 1 | https://example.com/ep1.m3u8 | Episode Title
 *   - Ep 2 | https://example.com/s1.mp4 | https://example.com/s2.mp4 | Title
 *   - https://example.com/ep3.mp4
 */
export function parseBulkEpisodes(
  rawText: string,
  options: {
    startNumber: number;
    defaultDurationMinutes: number;
    audioTrack: AudioTrack;
    thumbnail?: string;
    animeId: string;
  }
): { episodes: Episode[]; skipped: number } {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const episodes: Episode[] = [];
  let nextNum = options.startNumber;
  let skipped = 0;

  lines.forEach((line, idx) => {
    const parts = line.split('|').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) return;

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
      title = `Episode ${epNum}`;
    } else {
      const numMatch = parts[0].match(/^(?:ep(?:isode)?\s*)?#?(\d+)$/i);
      const rest = numMatch ? parts.slice(1) : parts;
      if (numMatch) {
        epNum = Math.max(1, parseInt(numMatch[1], 10));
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
      title = textParts.join(' - ').trim() || `Episode ${epNum}`;
    }

    nextNum = Math.max(nextNum + 1, epNum + 1);
    episodes.push({
      id: `${options.animeId}-bulk-${Date.now()}-${idx}`,
      number: epNum,
      title,
      durationMinutes: options.defaultDurationMinutes,
      videoUrl: url,
      server2Url: server2Url || undefined,
      audioTracks: [options.audioTrack],
      thumbnail: options.thumbnail,
    });
  });

  return { episodes, skipped };
}
