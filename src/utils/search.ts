import type { Anime } from '../types/anime';

/**
 * Strips punctuation/apostrophes and collapses whitespace for fast multi-token matching.
 */
export function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .replace(/['’`´".,:;!?()[\]{}\-–—_/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Multi-token search across title, romaji, native title, genres, studio, and year.
 * Every whitespace-separated token must appear somewhere in the searchable fields.
 */
export function matchesMultiTokenSearch(anime: Anime, rawQuery: string): boolean {
  const normalizedQuery = normalizeSearchText(rawQuery);
  if (!normalizedQuery) return true;

  const haystack = normalizeSearchText(
    [
      anime.title,
      anime.romajiTitle || '',
      anime.nativeTitle || '',
      anime.studio,
      String(anime.year),
      anime.season || '',
      anime.format,
      ...anime.genres,
      ...anime.audioTracks,
    ].join(' ')
  );

  // Also check concatenated version without spaces so "dandadan" matches "DAN DA DAN"
  const compactHaystack = haystack.replace(/\s+/g, '');
  const tokens = normalizedQuery.split(' ').filter(Boolean);

  return tokens.every(
    (token) => haystack.includes(token) || compactHaystack.includes(token)
  );
}

/**
 * Checks whether an anime title falls into the chosen A-Z quick bar bucket:
 * 'All', '#', '0-9', or 'A'..'Z'.
 */
export function matchesAzBucket(title: string, bucket: string): boolean {
  if (!bucket || bucket === 'All') return true;
  const first = title.trim().charAt(0).toUpperCase();
  if (!first) return bucket === '#';
  if (bucket === '0-9') return /^[0-9]$/.test(first);
  if (bucket === '#') return !/^[A-Z0-9]$/.test(first);
  return first === bucket;
}

export const AZ_BUCKETS = [
  '#',
  '0-9',
  ...Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)),
];

/**
 * Computes clean sub (CC) and dub (MIC) episode counts for trending chips.
 */
export function getAudioEpisodeCounts(anime: Anime): { sub: number; dub: number } {
  const total =
    anime.format === 'MOVIE'
      ? 1
      : Math.min(anime.totalEpisodes, anime.episodes.length || anime.totalEpisodes);
  const hasSub = anime.audioTracks.some((t) => t.includes('Sub'));
  const hasDub = anime.audioTracks.some((t) => t.includes('Dub'));
  return {
    sub: hasSub ? total : 0,
    dub: hasDub ? total : 0,
  };
}
