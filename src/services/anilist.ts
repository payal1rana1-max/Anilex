import type {
  AiringStatus,
  Anime,
  AnimeFormat,
  AudioTrack,
  CharacterInfo,
  DayOfWeek,
  Episode,
  RelationInfo,
} from '../types/anime';

export interface AniListRawMedia {
  id: number;
  title: { romaji?: string; english?: string; native?: string };
  format?: string;
  status?: string;
  episodes?: number | null;
  duration?: number | null;
  season?: string | null;
  seasonYear?: number | null;
  averageScore?: number | null;
  popularity?: number | null;
  genres?: string[];
  description?: string | null;
  coverImage?: { extraLarge?: string; large?: string; color?: string | null };
  bannerImage?: string | null;
  studios?: { nodes?: { name: string }[] };
  nextAiringEpisode?: { episode: number; airingAt: number; timeUntilAiring: number } | null;
  streamingEpisodes?: { title?: string; thumbnail?: string }[];
  characters?: {
    edges?: {
      role?: string;
      node?: { name?: { full?: string }; image?: { medium?: string } };
      voiceActors?: { name?: { full?: string }; image?: { medium?: string } }[];
    }[];
  };
  relations?: {
    edges?: {
      relationType?: string;
      node?: {
        id: number;
        title?: { english?: string; romaji?: string };
        format?: string;
        coverImage?: { large?: string };
      };
    }[];
  };
}

export function cleanSynopsis(raw?: string | null): string {
  if (!raw) return 'No synopsis available yet.';
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[^>]+(>|$)/g, '')
    .replace(/\s+/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&mdash;/g, '—')
    .replace(/\(Source:[^)]*\)/gi, '')
    .trim();
}

function mapFormat(fmt?: string): AnimeFormat {
  switch (fmt) {
    case 'MOVIE':
      return 'MOVIE';
    case 'OVA':
      return 'OVA';
    case 'ONA':
      return 'ONA';
    case 'SPECIAL':
      return 'SPECIAL';
    default:
      return 'TV';
  }
}

function mapStatus(st?: string): AiringStatus {
  switch (st) {
    case 'RELEASING':
      return 'Ongoing';
    case 'NOT_YET_RELEASED':
      return 'Upcoming';
    default:
      return 'Finished';
  }
}

const DAYS: DayOfWeek[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parseEpisodeTitle(rawTitle: string | undefined, index: number): string {
  if (!rawTitle) return `Episode ${index + 1}`;
  const cleaned = rawTitle.replace(/^Episode\s+\d+\s*[-–:]\s*/i, '').trim();
  return cleaned || `Episode ${index + 1}`;
}

export function mapAniListToAnime(
  raw: AniListRawMedia,
  options?: {
    rank?: number;
    audioTracks?: AudioTrack[];
    airingDay?: DayOfWeek;
    airingTime?: string;
    isFeatured?: boolean;
  }
): Anime {
  const title = raw.title.english || raw.title.romaji || 'Untitled Anime';
  const format = mapFormat(raw.format);
  const status = mapStatus(raw.status);
  const durationMinutes = raw.duration || (format === 'MOVIE' ? 112 : 24);
  const totalEpisodes =
    raw.episodes ||
    (format === 'MOVIE' ? 1 : Math.max(raw.streamingEpisodes?.length || 12, 12));
  const score = raw.averageScore ? Number((raw.averageScore / 10).toFixed(1)) : 8.2;
  const seasonLabel = raw.season
    ? `${raw.season.charAt(0)}${raw.season.slice(1).toLowerCase()}`
    : undefined;

  const streamEps = raw.streamingEpisodes ?? [];
  const episodeCap = Math.min(totalEpisodes, format === 'MOVIE' ? 1 : 28);
  const episodes: Episode[] = Array.from({ length: episodeCap }, (_, idx) => {
    const stream = streamEps[idx];
    return {
      id: `${raw.id}-ep-${idx + 1}`,
      number: idx + 1,
      title: format === 'MOVIE' ? title : parseEpisodeTitle(stream?.title, idx),
      durationMinutes,
      thumbnail: stream?.thumbnail || raw.bannerImage || raw.coverImage?.extraLarge || raw.coverImage?.large || '',
      audioTracks: options?.audioTracks,
    };
  });

  const characters: CharacterInfo[] = (raw.characters?.edges ?? []).slice(0, 6).map((edge, idx) => {
    const va = edge.voiceActors?.[0];
    return {
      id: `${raw.id}-ch-${idx}`,
      name: edge.node?.name?.full || 'Unknown Character',
      role: edge.role === 'MAIN' ? 'Main' : 'Supporting',
      image: edge.node?.image?.medium,
      voiceActor: va?.name?.full,
      voiceActorImage: va?.image?.medium,
      language: va ? 'Japanese' : undefined,
    };
  });

  const relations: RelationInfo[] = (raw.relations?.edges ?? [])
    .filter((edge) => edge.node && ['SEQUEL', 'PREQUEL', 'ADAPTATION', 'SIDE_STORY', 'SPIN_OFF', 'ALTERNATIVE'].includes(edge.relationType || ''))
    .slice(0, 6)
    .map((edge, idx) => ({
      id: `${raw.id}-rel-${idx}`,
      relationType: (edge.relationType || 'RELATED').replace(/_/g, ' '),
      title: edge.node?.title?.english || edge.node?.title?.romaji || 'Related Work',
      format: edge.node?.format || 'TV',
      coverImage: edge.node?.coverImage?.large,
    }));

  const airingDay: DayOfWeek | undefined =
    options?.airingDay ||
    (raw.nextAiringEpisode
      ? DAYS[new Date(raw.nextAiringEpisode.airingAt * 1000).getDay()]
      : undefined);

  const airingTime =
    options?.airingTime ||
    (raw.nextAiringEpisode
      ? new Date(raw.nextAiringEpisode.airingAt * 1000).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
      : undefined);

  return {
    id: `al-${raw.id}`,
    anilistId: raw.id,
    title,
    romajiTitle: raw.title.romaji,
    nativeTitle: raw.title.native,
    synopsis: cleanSynopsis(raw.description),
    studio: raw.studios?.nodes?.[0]?.name || 'Studio TBA',
    coverImage: raw.coverImage?.extraLarge || raw.coverImage?.large || '',
    bannerImage: raw.bannerImage || raw.coverImage?.extraLarge || raw.coverImage?.large || '',
    score,
    popularity: raw.popularity || 100000,
    rank: options?.rank,
    format,
    status,
    season: seasonLabel,
    year: raw.seasonYear || 2025,
    totalEpisodes,
    durationMinutes,
    genres: (raw.genres || []).slice(0, 4),
    audioTracks: options?.audioTracks || ['Hindi Dub', 'Eng Sub'],
    accentColor: raw.coverImage?.color || '#ff2e63',
    airingDay,
    airingTime,
    episodes,
    characters,
    relations,
    isFeatured: options?.isFeatured,
  };
}

const ANILIST_MEDIA_QUERY = `
query ($search: String) {
  Media(search: $search, type: ANIME, sort: POPULARITY_DESC) {
    id
    title { romaji english native }
    format
    status
    episodes
    duration
    season
    seasonYear
    averageScore
    popularity
    genres
    description(asHtml: false)
    coverImage { extraLarge large color }
    bannerImage
    studios(isMain: true) { nodes { name } }
    nextAiringEpisode { episode airingAt timeUntilAiring }
    streamingEpisodes { title thumbnail }
    characters(perPage: 6, sort: ROLE) {
      edges {
        role
        node { name { full } image { medium } }
        voiceActors(language: JAPANESE, sort: RELEVANCE) {
          name { full }
          image { medium }
        }
      }
    }
    relations {
      edges {
        relationType
        node { id title { english romaji } format coverImage { large } }
      }
    }
  }
}`;

export async function fetchFromAniList(searchName: string): Promise<Anime> {
  const trimmed = searchName.trim();
  if (!trimmed) {
    throw new Error('Please enter an anime title to search.');
  }

  const response = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      query: ANILIST_MEDIA_QUERY,
      variables: { search: trimmed },
    }),
  });

  if (!response.ok) {
    throw new Error(`AniList returned status ${response.status}. Try again in a moment.`);
  }

  const payload = await response.json();
  const media: AniListRawMedia | undefined = payload?.data?.Media;
  if (!media) {
    throw new Error(`No anime found matching "${trimmed}".`);
  }

  return mapAniListToAnime(media, {
    audioTracks: ['Hindi Dub', 'Eng Sub'],
  });
}
