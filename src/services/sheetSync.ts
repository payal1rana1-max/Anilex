import {
  ALL_AUDIO_TRACKS,
  type AiringStatus,
  type Anime,
  type AnimeFormat,
  type AudioTrack,
  type Episode,
} from '../types/anime';
import { normalizeVideoUrl, sanitizeHttpUrl } from '../utils/videoSource';

/**
 * Minimal RFC-4180 CSV parser supporting quoted values, escaped quotes, and CRLF/LF newlines.
 */
function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  return rows;
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseAudioTracks(raw: string | undefined): AudioTrack[] {
  if (!raw) return ['Hindi Dub', 'Eng Sub'];
  const tokens = raw
    .split(/[,;|/]/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  const matched = ALL_AUDIO_TRACKS.filter((track) =>
    tokens.some((tok) => track.toLowerCase() === tok || track.toLowerCase().includes(tok))
  );
  return matched.length > 0 ? matched : ['Hindi Dub', 'Eng Sub'];
}

function parseFormat(raw?: string): AnimeFormat {
  const upper = (raw || 'TV').trim().toUpperCase();
  if (upper === 'MOVIE' || upper === 'OVA' || upper === 'ONA' || upper === 'SPECIAL') {
    return upper;
  }
  return 'TV';
}

function parseStatus(raw?: string): AiringStatus {
  const lower = (raw || '').trim().toLowerCase();
  if (lower.includes('finish') || lower.includes('complete')) return 'Finished';
  if (lower.includes('upcom')) return 'Upcoming';
  return 'Ongoing';
}

/**
 * Fetches a published Google Sheet CSV URL and merges rows into the existing catalog.
 * Preserves existing watchlist progress and artwork when only episode links are supplied.
 */
export async function syncCatalogFromGoogleSheet(
  csvUrl: string,
  existingCatalog: Anime[]
): Promise<{ catalog: Anime[]; addedAnime: number; updatedEpisodes: number }> {
  const safeUrl = sanitizeHttpUrl(csvUrl);
  if (!safeUrl) {
    throw new Error('Enter a valid https:// published Google Sheet CSV URL.');
  }

  const parsedUrl = new URL(safeUrl);
  if (
    !parsedUrl.hostname.includes('google.com') &&
    !parsedUrl.hostname.includes('googleusercontent.com')
  ) {
    throw new Error('Please use a published Google Sheets CSV link (docs.google.com).');
  }

  const response = await fetch(safeUrl, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Google Sheet returned status ${response.status}. Ensure it is published as CSV.`);
  }

  const csvText = await response.text();
  if (csvText.trim().startsWith('<!DOCTYPE') || csvText.trim().startsWith('<html')) {
    throw new Error('Link returned HTML instead of CSV. Use File → Share → Publish to web → CSV.');
  }

  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('CSV sheet has no data rows.');
  }

  const headers = rows[0].map(normalizeHeader);
  const colIndex = (aliases: string[]): number =>
    headers.findIndex((h) => aliases.includes(h));

  const idxTitle = colIndex(['title', 'name', 'animetitle']);
  if (idxTitle === -1) {
    throw new Error('CSV must include a "title" column.');
  }

  const idxStudio = colIndex(['studio']);
  const idxSynopsis = colIndex(['synopsis', 'description']);
  const idxCover = colIndex(['coverimage', 'poster', 'posterurl', 'cover']);
  const idxBanner = colIndex(['bannerimage', 'banner', 'bannerurl']);
  const idxScore = colIndex(['score', 'rating']);
  const idxYear = colIndex(['year', 'releaseyear']);
  const idxTotalEps = colIndex(['episodes', 'totalepisodes', 'epcount']);
  const idxFormat = colIndex(['format', 'type']);
  const idxStatus = colIndex(['status']);
  const idxGenres = colIndex(['genres', 'genre', 'tags']);
  const idxAudio = colIndex(['audiotracks', 'audio', 'language', 'languages']);
  const idxEpNum = colIndex(['episodenumber', 'epnumber', 'ep']);
  const idxEpTitle = colIndex(['episodetitle', 'eptitle']);
  const idxEpUrl = colIndex(['episodeurl', 'videourl', 'url', 'link', 'streamurl']);
  const idxServer2 = colIndex(['server2url', 'backupurl', 'mirrorurl']);

  const nextCatalog = existingCatalog.map((a) => ({
    ...a,
    episodes: [...a.episodes],
    audioTracks: [...a.audioTracks],
  }));

  let addedAnime = 0;
  let updatedEpisodes = 0;

  for (let r = 1; r < rows.length; r += 1) {
    const cells = rows[r];
    const title = (cells[idxTitle] || '').trim();
    if (!title) continue;

    const key = title.toLowerCase();
    let target = nextCatalog.find((a) => a.title.toLowerCase() === key);

    const rawCover = idxCover >= 0 ? sanitizeHttpUrl(cells[idxCover]) : null;
    const rawBanner = idxBanner >= 0 ? sanitizeHttpUrl(cells[idxBanner]) : null;
    const rawAudio = idxAudio >= 0 ? cells[idxAudio] : undefined;
    const audioTracks = parseAudioTracks(rawAudio);

    if (!target) {
      const totalEps = Math.max(
        1,
        idxTotalEps >= 0 ? parseInt(cells[idxTotalEps], 10) || 12 : 12
      );
      const format = parseFormat(idxFormat >= 0 ? cells[idxFormat] : undefined);
      const genresRaw = idxGenres >= 0 ? cells[idxGenres] : '';
      const genres = genresRaw
        ? genresRaw.split(/[,;|]/).map((g) => g.trim()).filter(Boolean).slice(0, 5)
        : ['Action', 'Adventure'];

      target = {
        id: `sheet-${key.replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${r}`,
        title,
        studio: (idxStudio >= 0 && cells[idxStudio]) || 'Studio TBA',
        synopsis: (idxSynopsis >= 0 && cells[idxSynopsis]) || 'Synced from Google Sheet.',
        coverImage: rawCover || '',
        bannerImage: rawBanner || rawCover || '',
        score: idxScore >= 0 ? Math.min(10, Math.max(0, Number(cells[idxScore]) || 8.0)) : 8.0,
        popularity: 50000,
        rank: nextCatalog.length + 1,
        format,
        status: parseStatus(idxStatus >= 0 ? cells[idxStatus] : undefined),
        year: idxYear >= 0 ? parseInt(cells[idxYear], 10) || 2026 : 2026,
        totalEpisodes: format === 'MOVIE' ? 1 : totalEps,
        durationMinutes: format === 'MOVIE' ? 110 : 24,
        genres,
        audioTracks,
        episodes: [],
        characters: [],
        relations: [],
      };
      nextCatalog.unshift(target);
      addedAnime += 1;
    } else {
      if (rawCover) target.coverImage = rawCover;
      if (rawBanner) target.bannerImage = rawBanner;
      if (rawAudio) {
        const merged = new Set<AudioTrack>([...target.audioTracks, ...audioTracks]);
        target.audioTracks = Array.from(merged);
      }
    }

    const rawEpUrl = idxEpUrl >= 0 ? normalizeVideoUrl(cells[idxEpUrl] || '') : '';
    const rawServer2 = idxServer2 >= 0 ? normalizeVideoUrl(cells[idxServer2] || '') : '';
    if (rawEpUrl) {
      const epNum = Math.max(
        1,
        idxEpNum >= 0 ? parseInt(cells[idxEpNum], 10) || target.episodes.length + 1 : 1
      );
      const epTitle =
        (idxEpTitle >= 0 && cells[idxEpTitle]) || `Episode ${epNum}`;
      const existingIdx = target.episodes.findIndex((ep) => ep.number === epNum);
      const epData: Episode = {
        id:
          existingIdx >= 0
            ? target.episodes[existingIdx].id
            : `${target.id}-sheet-ep-${epNum}`,
        number: epNum,
        title: epTitle,
        durationMinutes: target.durationMinutes || 24,
        thumbnail: target.bannerImage || target.coverImage,
        videoUrl: rawEpUrl,
        server2Url: rawServer2 || undefined,
        audioTracks,
      };
      if (existingIdx >= 0) {
        target.episodes[existingIdx] = { ...target.episodes[existingIdx], ...epData };
      } else {
        target.episodes.push(epData);
        target.episodes.sort((a, b) => a.number - b.number);
      }
      target.totalEpisodes = Math.max(target.totalEpisodes, target.episodes.length);
      updatedEpisodes += 1;
    }
  }

  return { catalog: nextCatalog, addedAnime, updatedEpisodes };
}
