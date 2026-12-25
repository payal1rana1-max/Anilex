import type { AiringStatus, Anime, AnimeFormat, AudioTrack, Episode } from '../types/anime';
import { audioLabelToTrack, audioTrackToLabel, normalizeVideoUrl, sanitizeHttpUrl } from '../utils/videoSource';

const CATALOG_CACHE_KEY = 'anilex_catalog_cache_v1';
const CATALOG_CACHE_TTL_MS = 1000 * 60 * 5; // 5 minutes

export interface SupabaseAnimeTitleRow {
  id: string;
  anilist_id?: number | null;
  title: string;
  native_title?: string | null;
  romaji_title?: string | null;
  synopsis?: string | null;
  studio?: string | null;
  cover_image?: string | null;
  banner_image?: string | null;
  score?: number | null;
  popularity?: number | null;
  rank?: number | null;
  format?: string | null;
  status?: string | null;
  season?: string | null;
  year?: number | null;
  total_episodes?: number | null;
  duration_minutes?: number | null;
  genres?: string[] | null;
  audio_tracks?: string[] | null;
  accent_color?: string | null;
  is_featured?: boolean | null;
  is_published?: boolean | null;
}

export interface SupabaseAnimeEpisodeRow {
  id?: string;
  anime_id: string;
  season: number;
  episode_number: number;
  audio_track: string;
  title?: string | null;
  video_url: string;
  server2_url?: string | null;
  duration_minutes?: number | null;
  thumbnail?: string | null;
  source_code?: string | null;
}

export interface SeasonEpisodeGroup {
  season: number;
  episodes: Episode[];
  byAudio: Record<string, Episode[]>;
}

interface CachedCatalogPayload {
  savedAt: number;
  catalog: Anime[];
}

export interface UpsertEpisodesResult {
  upserted: number;
  syncedToSupabase: boolean;
  hindiDubbed: number;
  fanDubbed: number;
  originalSub: number;
  seasons: number[];
}

export interface SupabaseEnvStatus {
  configured: boolean;
  missingUrl: boolean;
  missingAnonKey: boolean;
  invalidUrl: boolean;
  shortLabel: string;
  message: string;
}

export function getSupabaseEnvStatus(): SupabaseEnvStatus {
  const rawUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const missingUrl = !rawUrl;
  const missingAnonKey = !anonKey;

  if (missingUrl && missingAnonKey) {
    return {
      configured: false,
      missingUrl: true,
      missingAnonKey: true,
      invalidUrl: false,
      shortLabel: 'Local Cache Only',
      message:
        'Missing both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. Add them to your environment (on Cloudflare Pages, rebuild/redeploy after adding VITE_* build variables).',
    };
  }
  if (missingUrl) {
    return {
      configured: false,
      missingUrl: true,
      missingAnonKey: false,
      invalidUrl: false,
      shortLabel: 'Missing VITE_SUPABASE_URL',
      message:
        'VITE_SUPABASE_URL is missing (VITE_SUPABASE_ANON_KEY is present). Add VITE_SUPABASE_URL and rebuild/redeploy to enable Supabase sync.',
    };
  }
  if (missingAnonKey) {
    return {
      configured: false,
      missingUrl: false,
      missingAnonKey: true,
      invalidUrl: false,
      shortLabel: 'Missing VITE_SUPABASE_ANON_KEY',
      message:
        'VITE_SUPABASE_ANON_KEY is missing (VITE_SUPABASE_URL is present). Add VITE_SUPABASE_ANON_KEY and rebuild/redeploy to enable Supabase sync.',
    };
  }

  const safeUrl = sanitizeHttpUrl(rawUrl);
  if (!safeUrl) {
    return {
      configured: false,
      missingUrl: false,
      missingAnonKey: false,
      invalidUrl: true,
      shortLabel: 'Invalid VITE_SUPABASE_URL',
      message:
        'VITE_SUPABASE_URL must be a valid https:// URL (e.g. https://your-project.supabase.co).',
    };
  }

  return {
    configured: true,
    missingUrl: false,
    missingAnonKey: false,
    invalidUrl: false,
    shortLabel: 'Supabase + Local Cache',
    message:
      'Reads published anime_titles & anime_episodes directly from Supabase and refreshes local cache live after edits.',
  };
}

function getSupabaseConfig(): { url: string; anonKey: string } | null {
  const status = getSupabaseEnvStatus();
  if (!status.configured) return null;
  const safeUrl = sanitizeHttpUrl((import.meta.env.VITE_SUPABASE_URL || '').trim());
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!safeUrl || !anonKey) return null;

  return {
    url: safeUrl.replace(/\/+$/, ''),
    anonKey,
  };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseEnvStatus().configured;
}

export function getEpisodeKey(ep: Pick<Episode, 'season' | 'number' | 'audioLabel' | 'audioTracks'>): string {
  const season = Math.max(1, ep.season || 1);
  const label = (ep.audioLabel || audioTrackToLabel(ep.audioTracks?.[0])).trim().toLowerCase();
  return `${season}::${ep.number}::${label}`;
}

export function groupEpisodesBySeasonAndAudio(episodes: Episode[]): SeasonEpisodeGroup[] {
  const seasonMap = new Map<number, Episode[]>();

  for (const ep of episodes) {
    const season = Math.max(1, ep.season || 1);
    const list = seasonMap.get(season) || [];
    list.push({
      ...ep,
      season,
      audioLabel: ep.audioLabel || audioTrackToLabel(ep.audioTracks?.[0]),
    });
    seasonMap.set(season, list);
  }

  return Array.from(seasonMap.entries())
    .sort(([a], [b]) => a - b)
    .map(([season, list]) => {
      const sorted = [...list].sort(
        (x, y) => x.number - y.number || (x.audioLabel || '').localeCompare(y.audioLabel || '')
      );
      const byAudio: Record<string, Episode[]> = {};
      for (const ep of sorted) {
        const key = ep.audioLabel || 'Original / Sub';
        if (!byAudio[key]) byAudio[key] = [];
        byAudio[key].push(ep);
      }
      return { season, episodes: sorted, byAudio };
    });
}

function supabaseHeaders(anonKey: string, extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

function normalizeFormat(raw?: string | null): AnimeFormat {
  const upper = (raw || 'TV').toUpperCase();
  if (upper === 'MOVIE' || upper === 'OVA' || upper === 'ONA' || upper === 'SPECIAL') {
    return upper;
  }
  return 'TV';
}

function normalizeStatus(raw?: string | null): AiringStatus {
  const lower = (raw || 'Ongoing').toLowerCase();
  if (lower.includes('finish') || lower.includes('complete')) return 'Finished';
  if (lower.includes('upcom') || lower.includes('soon')) return 'Upcoming';
  return 'Ongoing';
}

function mapTitleAndEpisodesToAnime(
  row: SupabaseAnimeTitleRow,
  epRows: SupabaseAnimeEpisodeRow[]
): Anime {
  const episodes: Episode[] = epRows
    .map((ep, idx) => {
      const label = ep.audio_track || 'Original / Sub';
      const track = audioLabelToTrack(label);
      const season = Math.max(1, Number(ep.season) || 1);
      const epNum = Math.max(1, Number(ep.episode_number) || idx + 1);
      return {
        id: ep.id || `${row.id}-s${season}-ep${epNum}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        number: epNum,
        season,
        title: ep.title || (season > 1 ? `S${season} Episode ${epNum}` : `Episode ${epNum}`),
        durationMinutes: Math.max(1, Number(ep.duration_minutes) || Number(row.duration_minutes) || 24),
        thumbnail: sanitizeHttpUrl(ep.thumbnail) || sanitizeHttpUrl(row.banner_image) || undefined,
        videoUrl: normalizeVideoUrl(ep.video_url) || undefined,
        server2Url: ep.server2_url ? normalizeVideoUrl(ep.server2_url) || undefined : undefined,
        audioTracks: [track],
        audioLabel: label,
        sourceCode: ep.source_code || undefined,
      };
    })
    .sort((a, b) => (a.season || 1) - (b.season || 1) || a.number - b.number);

  const audioSet = new Set<AudioTrack>();
  if (Array.isArray(row.audio_tracks)) {
    for (const item of row.audio_tracks) audioSet.add(audioLabelToTrack(item));
  }
  for (const ep of episodes) {
    (ep.audioTracks || []).forEach((t) => audioSet.add(t));
  }
  if (audioSet.size === 0) audioSet.add('Eng Sub');

  const coverSafe = sanitizeHttpUrl(row.cover_image) || '';
  const bannerSafe = sanitizeHttpUrl(row.banner_image) || coverSafe;

  return {
    id: row.id,
    anilistId: row.anilist_id ?? undefined,
    title: row.title,
    nativeTitle: row.native_title ?? undefined,
    romajiTitle: row.romaji_title ?? undefined,
    synopsis: row.synopsis || 'No synopsis provided yet.',
    studio: row.studio || 'Studio TBA',
    coverImage: coverSafe,
    bannerImage: bannerSafe,
    score: typeof row.score === 'number' ? row.score : 8.0,
    popularity: typeof row.popularity === 'number' ? row.popularity : 0,
    rank: row.rank ?? undefined,
    format: normalizeFormat(row.format),
    status: normalizeStatus(row.status),
    season: row.season ?? undefined,
    year: typeof row.year === 'number' ? row.year : new Date().getFullYear(),
    totalEpisodes: Math.max(Number(row.total_episodes) || 0, episodes.length || 1),
    durationMinutes: Math.max(1, Number(row.duration_minutes) || 24),
    genres: Array.isArray(row.genres) && row.genres.length > 0 ? row.genres : ['Anime'],
    audioTracks: Array.from(audioSet),
    accentColor: row.accent_color ?? undefined,
    episodes,
    characters: [],
    relations: [],
    isFeatured: Boolean(row.is_featured),
  };
}

export function loadCatalogCache(): Anime[] | null {
  try {
    const raw = localStorage.getItem(CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedCatalogPayload>;
    if (!Array.isArray(parsed.catalog) || parsed.catalog.length === 0) return null;
    if (typeof parsed.savedAt === 'number' && Date.now() - parsed.savedAt > CATALOG_CACHE_TTL_MS) {
      return null;
    }
    return parsed.catalog;
  } catch {
    return null;
  }
}

export function saveCatalogCache(catalog: Anime[]): void {
  try {
    const payload: CachedCatalogPayload = {
      savedAt: Date.now(),
      catalog,
    };
    localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota issues cleanly
  }
}

export function clearCatalogCache(): void {
  try {
    localStorage.removeItem(CATALOG_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Fetches published anime_titles + anime_episodes directly from Supabase REST API.
 * Uses localStorage lightly for instant loads and returns null when Supabase is unconfigured.
 */
export async function fetchPublishedCatalog(options?: { forceRefresh?: boolean }): Promise<Anime[] | null> {
  const config = getSupabaseConfig();
  if (!config) return null;

  if (!options?.forceRefresh) {
    const cached = loadCatalogCache();
    if (cached) return cached;
  }

  const titlesParams = new URLSearchParams({
    select: '*',
    is_published: 'eq.true',
    order: 'rank.asc.nullslast,popularity.desc.nullslast',
  });

  const episodesParams = new URLSearchParams({
    select: '*',
    order: 'season.asc,episode_number.asc',
  });

  const [titlesRes, episodesRes] = await Promise.all([
    fetch(`${config.url}/rest/v1/anime_titles?${titlesParams.toString()}`, {
      method: 'GET',
      headers: supabaseHeaders(config.anonKey),
    }),
    fetch(`${config.url}/rest/v1/anime_episodes?${episodesParams.toString()}`, {
      method: 'GET',
      headers: supabaseHeaders(config.anonKey),
    }),
  ]);

  if (!titlesRes.ok) {
    throw new Error(`Failed to fetch anime_titles (HTTP ${titlesRes.status}).`);
  }
  if (!episodesRes.ok) {
    throw new Error(`Failed to fetch anime_episodes (HTTP ${episodesRes.status}).`);
  }

  const titleRows = (await titlesRes.json()) as SupabaseAnimeTitleRow[];
  const episodeRows = (await episodesRes.json()) as SupabaseAnimeEpisodeRow[];

  if (!Array.isArray(titleRows) || titleRows.length === 0) {
    return [];
  }

  const episodesByAnime = new Map<string, SupabaseAnimeEpisodeRow[]>();
  for (const ep of Array.isArray(episodeRows) ? episodeRows : []) {
    if (!ep?.anime_id) continue;
    const list = episodesByAnime.get(ep.anime_id) || [];
    list.push(ep);
    episodesByAnime.set(ep.anime_id, list);
  }

  const catalog = titleRows.map((row) =>
    mapTitleAndEpisodesToAnime(row, episodesByAnime.get(row.id) || [])
  );

  saveCatalogCache(catalog);
  return catalog;
}

/**
 * Upserts an anime title into Supabase anime_titles when configured.
 */
export async function upsertAnimeTitleToSupabase(anime: Anime): Promise<boolean> {
  const config = getSupabaseConfig();
  if (!config) return false;

  const row: SupabaseAnimeTitleRow = {
    id: anime.id,
    anilist_id: anime.anilistId ?? null,
    title: anime.title,
    native_title: anime.nativeTitle ?? null,
    romaji_title: anime.romajiTitle ?? null,
    synopsis: anime.synopsis,
    studio: anime.studio,
    cover_image: sanitizeHttpUrl(anime.coverImage) || null,
    banner_image: sanitizeHttpUrl(anime.bannerImage) || null,
    score: anime.score,
    popularity: anime.popularity,
    rank: anime.rank ?? null,
    format: anime.format,
    status: anime.status,
    season: anime.season ?? null,
    year: anime.year,
    total_episodes: anime.totalEpisodes,
    duration_minutes: anime.durationMinutes,
    genres: anime.genres,
    audio_tracks: anime.audioTracks,
    accent_color: anime.accentColor ?? null,
    is_featured: Boolean(anime.isFeatured),
    is_published: true,
  };

  const res = await fetch(`${config.url}/rest/v1/anime_titles?on_conflict=id`, {
    method: 'POST',
    headers: supabaseHeaders(config.anonKey, {
      Prefer: 'resolution=merge-duplicates,return=minimal',
    }),
    body: JSON.stringify([row]),
  });

  if (!res.ok) {
    throw new Error(`Failed to save "${anime.title}" to Supabase (HTTP ${res.status}).`);
  }
  return true;
}

/**
 * Deletes an anime title from Supabase anime_titles when configured.
 */
export async function deleteAnimeTitleFromSupabase(animeId: string): Promise<boolean> {
  const config = getSupabaseConfig();
  if (!config) return false;

  const params = new URLSearchParams({ id: `eq.${animeId}` });
  const res = await fetch(`${config.url}/rest/v1/anime_titles?${params.toString()}`, {
    method: 'DELETE',
    headers: supabaseHeaders(config.anonKey),
  });

  if (!res.ok) {
    throw new Error(`Failed to delete anime from Supabase (HTTP ${res.status}).`);
  }
  return true;
}

/**
 * Upserts one or more episodes into Supabase anime_episodes in a single request.
 * Conflicts are merged on (anime_id, season, episode_number, audio_track).
 */
export async function upsertEpisodesToSupabase(
  animeId: string,
  episodes: Episode[]
): Promise<UpsertEpisodesResult> {
  const seasonSet = new Set<number>();
  let hindiDubbed = 0;
  let fanDubbed = 0;
  let originalSub = 0;

  const rows: SupabaseAnimeEpisodeRow[] = [];

  for (const ep of episodes) {
    const safeUrl = normalizeVideoUrl(ep.videoUrl || '');
    if (!safeUrl) continue;

    const season = Math.max(1, Number(ep.season) || 1);
    const audioLabel = ep.audioLabel || audioTrackToLabel(ep.audioTracks?.[0]);
    seasonSet.add(season);

    if (audioLabel === 'Hindi Dubbed') hindiDubbed += 1;
    else if (audioLabel === 'Fan Dubbed') fanDubbed += 1;
    else originalSub += 1;

    rows.push({
      anime_id: animeId,
      season,
      episode_number: Math.max(1, Number(ep.number) || 1),
      audio_track: audioLabel,
      title: ep.title || (season > 1 ? `S${season} Episode ${ep.number}` : `Episode ${ep.number}`),
      video_url: safeUrl,
      server2_url: ep.server2Url ? normalizeVideoUrl(ep.server2Url) || null : null,
      duration_minutes: Math.max(1, Number(ep.durationMinutes) || 24),
      thumbnail: sanitizeHttpUrl(ep.thumbnail) || null,
      source_code: ep.sourceCode || null,
    });
  }

  const summaryBase = {
    upserted: rows.length,
    hindiDubbed,
    fanDubbed,
    originalSub,
    seasons: Array.from(seasonSet).sort((a, b) => a - b),
  };

  if (rows.length === 0) {
    return { ...summaryBase, syncedToSupabase: false };
  }

  const config = getSupabaseConfig();
  if (!config) {
    return { ...summaryBase, syncedToSupabase: false };
  }

  const res = await fetch(
    `${config.url}/rest/v1/anime_episodes?on_conflict=anime_id,season,episode_number,audio_track`,
    {
      method: 'POST',
      headers: supabaseHeaders(config.anonKey, {
        Prefer: 'resolution=merge-duplicates,return=representation',
      }),
      body: JSON.stringify(rows),
    }
  );

  if (!res.ok) {
    throw new Error(`Failed to upsert episodes to Supabase (HTTP ${res.status}).`);
  }

  return {
    ...summaryBase,
    syncedToSupabase: true,
  };
}

/**
 * Deletes a single episode from Supabase anime_episodes when configured.
 */
export async function deleteEpisodeFromSupabase(episodeId: string): Promise<boolean> {
  const config = getSupabaseConfig();
  if (!config) return false;

  const params = new URLSearchParams({ id: `eq.${episodeId}` });
  const res = await fetch(`${config.url}/rest/v1/anime_episodes?${params.toString()}`, {
    method: 'DELETE',
    headers: supabaseHeaders(config.anonKey),
  });

  if (!res.ok) {
    throw new Error(`Failed to delete episode from Supabase (HTTP ${res.status}).`);
  }
  return true;
}
