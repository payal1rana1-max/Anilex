import type { AiringStatus, Anime, AnimeFormat, AudioTrack, Episode } from '../types/anime';
import { audioLabelToTrack, audioTrackToLabel, normalizeVideoUrl, sanitizeHttpUrl } from '../utils/videoSource';

const CATALOG_CACHE_KEY = 'anilex_catalog_cache_v1';
const CATALOG_CACHE_TTL_MS = 1000 * 60 * 5; // 5 minutes
const SUPABASE_OVERRIDE_KEY = 'anilex_supabase_override_v1';

export interface SupabaseRuntimeConfig {
  url: string;
  anonKey: string;
}

export interface SupabaseConnectionTestResult {
  ok: boolean;
  statusLabel: string;
  detail: string;
  titleCount?: number;
  episodeCount?: number;
}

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

// Safe browser-only public publishable fallback (NEVER store service_role or secret keys here)
const DEFAULT_PUBLIC_SUPABASE_URL = 'https://pmcqlvkegbqfhstegjfg.supabase.co';
const DEFAULT_PUBLIC_SUPABASE_KEY = 'sb_publishable_266Ro9U2JvjN2oTlflp1hw_wKEpreJN';

export const SUPABASE_SCHEMA_SQL = `create table if not exists public.anime_titles (
  id text primary key,
  anilist_id integer,
  title text not null,
  native_title text,
  romaji_title text,
  synopsis text,
  studio text,
  cover_image text,
  banner_image text,
  score numeric,
  popularity integer,
  rank integer,
  format text default 'TV',
  status text default 'Ongoing',
  season text,
  year integer,
  total_episodes integer,
  duration_minutes integer default 24,
  genres text[] default '{}',
  audio_tracks text[] default '{}',
  accent_color text,
  is_featured boolean default false,
  is_published boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.anime_episodes (
  id uuid primary key default gen_random_uuid(),
  anime_id text not null references public.anime_titles(id) on delete cascade,
  season integer not null default 1,
  episode_number integer not null,
  audio_track text not null default 'Original / Sub',
  title text,
  video_url text not null,
  server2_url text,
  duration_minutes integer default 24,
  thumbnail text,
  source_code text,
  created_at timestamptz default now(),
  unique (anime_id, season, episode_number, audio_track)
);

alter table public.anime_titles enable row level security;
alter table public.anime_episodes enable row level security;

drop policy if exists "Public full access anime_titles" on public.anime_titles;
create policy "Public full access anime_titles"
  on public.anime_titles for all using (true) with check (true);

drop policy if exists "Public full access anime_episodes" on public.anime_episodes;
create policy "Public full access anime_episodes"
  on public.anime_episodes for all using (true) with check (true);`;

export interface SupabaseEnvStatus {
  configured: boolean;
  missingUrl: boolean;
  missingAnonKey: boolean;
  invalidUrl: boolean;
  source: 'override' | 'env' | 'builtin' | 'none';
  effectiveUrl: string;
  shortLabel: string;
  message: string;
}

/**
 * Cleans mobile copy-pasted Supabase URLs: strips invisible chars, quotes, markdown wrappers,
 * VITE_SUPABASE_URL= prefixes, duplicate pastes, and returns the clean origin without trailing slash.
 */
export function cleanSupabaseUrl(raw?: string | null): string | null {
  if (!raw) return null;
  let cleaned = raw
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();

  if (!cleaned) return null;

  // Strip common env variable assignment prefixes (e.g. VITE_SUPABASE_URL=...)
  cleaned = cleaned.replace(/^(?:export\s+)?VITE_SUPABASE_URL\s*=\s*/i, '').trim();

  // Strip wrapping quotes/backticks
  cleaned = cleaned.replace(/^["'`]+|["'`]+$/g, '').trim();

  // Prefer extracting a valid *.supabase.co origin anywhere in the text (handles double-pastes)
  const supabaseMatch = cleaned.match(/https:\/\/[a-z0-9-]+\.supabase\.co/i);
  let candidate = supabaseMatch ? supabaseMatch[0] : '';

  // Fall back to unwrapping markdown link or taking first valid http(s) URL
  if (!candidate) {
    const mdMatch = cleaned.match(/\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/i);
    if (mdMatch) {
      candidate = mdMatch[1];
    } else {
      const urlMatch = cleaned.match(/https?:\/\/[^\s"'<>)\]]+/i);
      candidate = urlMatch ? urlMatch[0] : cleaned;
    }
  }

  candidate = candidate.replace(/^["'`]+|["'`.,;]+$/g, '').trim();

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      if (parsed.hostname !== 'localhost') return null;
    }
    return parsed.origin.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/**
 * Cleans mobile copy-pasted publishable/anon keys: strips invisible chars, quotes, newlines,
 * and VITE_SUPABASE_ANON_KEY= prefixes.
 */
export function cleanSupabaseKey(raw?: string | null): string {
  if (!raw) return '';
  let cleaned = raw
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
    .trim();

  cleaned = cleaned.replace(/^(?:export\s+)?(?:VITE_SUPABASE_ANON_KEY|SUPABASE_ANON_KEY|SUPABASE_KEY)\s*=\s*/i, '');
  cleaned = cleaned.replace(/[\s"'`;]+/g, '');

  const pubMatch = cleaned.match(/sb_publishable_[A-Za-z0-9_-]+/);
  if (pubMatch) return pubMatch[0];

  const jwtMatch = cleaned.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/);
  if (jwtMatch) return jwtMatch[0];

  return cleaned;
}

export function getSupabaseRuntimeOverride(): SupabaseRuntimeConfig | null {
  try {
    const raw = localStorage.getItem(SUPABASE_OVERRIDE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SupabaseRuntimeConfig>;
    const url = typeof parsed.url === 'string' ? parsed.url.trim() : '';
    const anonKey = typeof parsed.anonKey === 'string' ? parsed.anonKey.trim() : '';
    if (!url && !anonKey) return null;
    return { url, anonKey };
  } catch {
    return null;
  }
}

export function saveSupabaseRuntimeConfig(url: string, anonKey: string): SupabaseRuntimeConfig {
  const cleanUrl = cleanSupabaseUrl(url);
  const cleanKey = cleanSupabaseKey(anonKey);
  if (!cleanUrl) {
    throw new Error('Could not find a valid Supabase URL. Paste something like https://your-project.supabase.co.');
  }
  if (!cleanKey) {
    throw new Error('Please paste your Supabase Publishable (sb_publishable_...) or Anon (eyJ...) key.');
  }
  if (cleanKey.startsWith('sb_secret_')) {
    throw new Error('Never use a secret/service_role key in the browser. Use your public sb_publishable_... key instead.');
  }
  const payload: SupabaseRuntimeConfig = {
    url: cleanUrl,
    anonKey: cleanKey,
  };
  localStorage.setItem(SUPABASE_OVERRIDE_KEY, JSON.stringify(payload));
  clearCatalogCache();
  return payload;
}

export function clearSupabaseRuntimeConfig(): void {
  try {
    localStorage.removeItem(SUPABASE_OVERRIDE_KEY);
  } catch {
    // Ignore storage errors
  }
  clearCatalogCache();
}

function resolveRawSupabaseConfig(): {
  url: string;
  anonKey: string;
  source: 'override' | 'env' | 'builtin' | 'none';
} {
  // Tier 1: Valid saved Admin override in localStorage
  const override = getSupabaseRuntimeOverride();
  if (override) {
    const overrideUrl = cleanSupabaseUrl(override.url);
    const overrideKey = cleanSupabaseKey(override.anonKey);
    if (overrideUrl && overrideKey && !overrideKey.startsWith('sb_secret_')) {
      return { url: overrideUrl, anonKey: overrideKey, source: 'override' };
    }
  }

  // Tier 2: Valid Vite build environment variables
  const envUrl = cleanSupabaseUrl(import.meta.env.VITE_SUPABASE_URL);
  const envKey = cleanSupabaseKey(import.meta.env.VITE_SUPABASE_ANON_KEY);
  if (envUrl && envKey && !envKey.startsWith('sb_secret_')) {
    return { url: envUrl, anonKey: envKey, source: 'env' };
  }

  // Tier 3: Built-in safe public fallback (browser-only publishable key)
  const fallbackUrl = cleanSupabaseUrl(DEFAULT_PUBLIC_SUPABASE_URL);
  const fallbackKey = cleanSupabaseKey(DEFAULT_PUBLIC_SUPABASE_KEY);
  if (fallbackUrl && fallbackKey && !fallbackKey.startsWith('sb_secret_')) {
    return { url: fallbackUrl, anonKey: fallbackKey, source: 'builtin' };
  }

  return { url: '', anonKey: '', source: 'none' };
}

export function getSupabaseEnvStatus(): SupabaseEnvStatus {
  const { url, anonKey, source } = resolveRawSupabaseConfig();

  if (!url || !anonKey || source === 'none') {
    return {
      configured: false,
      missingUrl: !url,
      missingAnonKey: !anonKey,
      invalidUrl: false,
      source: 'none',
      effectiveUrl: '',
      shortLabel: 'Local Cache Only',
      message:
        'No valid Supabase project URL or publishable key found. Configure them in Supabase Cloud Setup below.',
    };
  }

  const shortLabel =
    source === 'override'
      ? 'Supabase (Saved Keys)'
      : source === 'env'
      ? 'Supabase (Env Config)'
      : 'Supabase Cloud (Built-In)';

  const message =
    source === 'override'
      ? 'Using your saved Admin Studio Supabase keys. Reads & syncs published anime_titles and anime_episodes live.'
      : source === 'env'
      ? 'Using build environment VITE_SUPABASE_* variables. Reads & syncs published anime_titles and anime_episodes live.'
      : 'Connected out of the box via built-in public publishable key — no Cloudflare env vars required.';

  return {
    configured: true,
    missingUrl: false,
    missingAnonKey: false,
    invalidUrl: false,
    source,
    effectiveUrl: url,
    shortLabel,
    message,
  };
}

function getSupabaseConfig(): { url: string; anonKey: string } | null {
  const resolved = resolveRawSupabaseConfig();
  if (!resolved.url || !resolved.anonKey || resolved.source === 'none') return null;
  return {
    url: resolved.url,
    anonKey: resolved.anonKey,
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
  const headers: Record<string, string> = {
    apikey: anonKey,
    'Content-Type': 'application/json',
    ...extra,
  };
  // Legacy anon JWTs start with "eyJ"; new sb_publishable_ keys must NOT be sent as Bearer JWT!
  if (anonKey.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${anonKey}`;
  }
  return headers;
}

function parseContentRangeCount(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const parts = headerValue.split('/');
  if (parts.length !== 2) return undefined;
  const total = Number(parts[1]);
  return Number.isFinite(total) && total >= 0 ? total : undefined;
}

async function diagnoseTableResponse(
  res: Response,
  tableName: string
): Promise<string | null> {
  if (res.ok) return null;
  let bodyText = '';
  try {
    bodyText = await res.text();
  } catch {
    bodyText = '';
  }
  const lower = bodyText.toLowerCase();
  if (
    res.status === 404 ||
    lower.includes('pgrst205') ||
    lower.includes('does not exist') ||
    lower.includes('could not find the table')
  ) {
    return `Table ${tableName} missing — run SQL schema`;
  }
  if (res.status === 401 || res.status === 403) {
    return `HTTP ${res.status} — check RLS policy or key`;
  }
  return `HTTP ${res.status} querying ${tableName}${bodyText ? `: ${bodyText.slice(0, 120)}` : ''}`;
}

export async function testSupabaseConnection(): Promise<SupabaseConnectionTestResult> {
  const status = getSupabaseEnvStatus();
  const config = getSupabaseConfig();
  if (!status.configured || !config) {
    return {
      ok: false,
      statusLabel: status.shortLabel,
      detail: status.message,
    };
  }

  try {
    const [titlesRes, episodesRes] = await Promise.all([
      fetch(`${config.url}/rest/v1/anime_titles?select=id&limit=1`, {
        method: 'GET',
        headers: supabaseHeaders(config.anonKey, { Prefer: 'count=exact' }),
      }),
      fetch(`${config.url}/rest/v1/anime_episodes?select=id&limit=1`, {
        method: 'GET',
        headers: supabaseHeaders(config.anonKey, { Prefer: 'count=exact' }),
      }),
    ]);

    const titlesErr = await diagnoseTableResponse(titlesRes, 'anime_titles');
    if (titlesErr) {
      return {
        ok: false,
        statusLabel: titlesRes.status === 404 ? 'Schema Missing' : `HTTP ${titlesRes.status}`,
        detail: titlesErr,
      };
    }

    const episodesErr = await diagnoseTableResponse(episodesRes, 'anime_episodes');
    if (episodesErr) {
      return {
        ok: false,
        statusLabel: episodesRes.status === 404 ? 'Schema Missing' : `HTTP ${episodesRes.status}`,
        detail: episodesErr,
      };
    }

    const titleCount = parseContentRangeCount(titlesRes.headers.get('content-range'));
    const episodeCount = parseContentRangeCount(episodesRes.headers.get('content-range'));

    const detail =
      typeof titleCount === 'number' && typeof episodeCount === 'number'
        ? `Connected! ${titleCount} title${titleCount === 1 ? '' : 's'} · ${episodeCount} episode${episodeCount === 1 ? '' : 's'} in Supabase`
        : typeof titleCount === 'number'
        ? `Connected! ${titleCount} title${titleCount === 1 ? '' : 's'} synced`
        : 'Connected! anime_titles & anime_episodes are reachable.';

    return {
      ok: true,
      statusLabel: 'Connected',
      detail,
      titleCount,
      episodeCount,
    };
  } catch (err) {
    return {
      ok: false,
      statusLabel: 'Connection Failed',
      detail:
        err instanceof Error
          ? `Could not reach Supabase: ${err.message}`
          : 'Network error while reaching Supabase.',
    };
  }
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
