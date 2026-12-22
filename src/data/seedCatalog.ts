import rawSeed from './anilistSeed.json';
import { mapAniListToAnime, type AniListRawMedia } from '../services/anilist';
import type {
  Anime,
  AudioTrack,
  BrandSettings,
  CommentItem,
  DayOfWeek,
  NotificationItem,
  UserProfile,
  WatchEntry,
} from '../types/anime';

interface SeedMetaOverride {
  rank: number;
  audioTracks: AudioTrack[];
  airingDay?: DayOfWeek;
  airingTime?: string;
  isFeatured?: boolean;
  displayEpisodes?: number;
}

const META_OVERRIDES: Record<number, SeedMetaOverride> = {
  // Solo Leveling
  151807: {
    rank: 1,
    audioTracks: ['Hindi Dub', 'Hindi Sub', 'Eng Sub', 'Eng Dub'],
    airingDay: 'Sat',
    airingTime: '22:00',
    isFeatured: true,
    displayEpisodes: 25,
  },
  // Frieren
  154587: {
    rank: 2,
    audioTracks: ['Eng Sub', 'Eng Dub', 'Hindi Sub'],
    airingDay: 'Fri',
    airingTime: '21:30',
    isFeatured: true,
  },
  // Dan Da Dan
  171018: {
    rank: 3,
    audioTracks: ['Hindi Dub', 'Hindi Sub', 'Eng Sub', 'Eng Dub', 'Fan Dub'],
    airingDay: 'Thu',
    airingTime: '21:00',
    isFeatured: true,
  },
  // Jujutsu Kaisen
  113415: {
    rank: 4,
    audioTracks: ['Hindi Dub', 'Eng Sub', 'Eng Dub'],
    airingDay: 'Thu',
    airingTime: '22:30',
  },
  // Demon Slayer
  101922: {
    rank: 5,
    audioTracks: ['Hindi Dub', 'Hindi Sub', 'Eng Sub', 'Eng Dub'],
    airingDay: 'Sun',
    airingTime: '20:45',
  },
  // One Piece
  21: {
    rank: 6,
    audioTracks: ['Hindi Dub', 'Eng Sub', 'Fan Dub'],
    airingDay: 'Sun',
    airingTime: '09:30',
  },
  // Attack on Titan
  16498: {
    rank: 7,
    audioTracks: ['Hindi Dub', 'Eng Sub', 'Eng Dub'],
    airingDay: 'Sat',
    airingTime: '23:00',
  },
  // Chainsaw Man
  127230: {
    rank: 8,
    audioTracks: ['Hindi Sub', 'Eng Sub', 'Eng Dub'],
    airingDay: 'Tue',
    airingTime: '21:00',
  },
  // Suzume
  142770: {
    rank: 9,
    audioTracks: ['Hindi Dub', 'Eng Sub', 'Eng Dub'],
  },
  // Your Name
  21519: {
    rank: 10,
    audioTracks: ['Hindi Dub', 'Hindi Sub', 'Eng Sub', 'Eng Dub'],
  },
  // Vinland Saga
  101348: {
    rank: 11,
    audioTracks: ['Eng Sub', 'Eng Dub', 'Fan Dub'],
    airingDay: 'Mon',
    airingTime: '22:00',
  },
  // The Apothecary Diaries
  161645: {
    rank: 12,
    audioTracks: ['Eng Sub', 'Hindi Sub', 'Eng Dub'],
    airingDay: 'Wed',
    airingTime: '21:15',
  },
};

export const SEED_ANIME: Anime[] = (rawSeed as AniListRawMedia[]).map((media, idx) => {
  const override = META_OVERRIDES[media.id] ?? {
    rank: idx + 1,
    audioTracks: ['Hindi Dub', 'Eng Sub'] as AudioTrack[],
  };
  const mapped = mapAniListToAnime(media, override);
  // Link relations to catalog entries where present
  const catalogIds = new Map(
    (rawSeed as AniListRawMedia[]).map((m) => [m.title.english || m.title.romaji || '', `al-${m.id}`])
  );
  mapped.relations = mapped.relations.map((rel) => ({
    ...rel,
    linkedAnimeId: catalogIds.get(rel.title),
  }));
  if (mapped.anilistId === 21) {
    mapped.status = 'Ongoing';
    mapped.totalEpisodes = 1122;
    mapped.episodes = mapped.episodes.slice(0, 24);
  }
  return mapped;
});

const NOW = Date.now();

export const SEED_WATCHLIST: Record<string, WatchEntry> = {
  // 4 Watching
  'al-151807': {
    animeId: 'al-151807',
    status: 'watching',
    favorited: true,
    currentEpisode: 8,
    watchedEpisodes: [1, 2, 3, 4, 5, 6, 7],
    progressSeconds: 120,
    durationSeconds: 1440,
    audioTrack: 'Hindi Dub',
    updatedAt: NOW - 1000 * 60 * 12,
  },
  'al-154587': {
    animeId: 'al-154587',
    status: 'watching',
    favorited: true,
    currentEpisode: 1,
    watchedEpisodes: [],
    progressSeconds: 60,
    durationSeconds: 1440,
    audioTrack: 'Eng Sub',
    updatedAt: NOW - 1000 * 60 * 5,
  },
  'al-171018': {
    animeId: 'al-171018',
    status: 'watching',
    favorited: true,
    currentEpisode: 5,
    watchedEpisodes: [1, 2, 3, 4],
    progressSeconds: 600,
    durationSeconds: 1440,
    audioTrack: 'Hindi Dub',
    updatedAt: NOW - 1000 * 60 * 42,
  },
  'al-113415': {
    animeId: 'al-113415',
    status: 'watching',
    favorited: false,
    currentEpisode: 14,
    watchedEpisodes: Array.from({ length: 13 }, (_, i) => i + 1),
    progressSeconds: 360,
    durationSeconds: 1440,
    audioTrack: 'Eng Sub',
    updatedAt: NOW - 1000 * 60 * 95,
  },
  // 4 Completed
  'al-101922': {
    animeId: 'al-101922',
    status: 'completed',
    favorited: true,
    currentEpisode: 26,
    watchedEpisodes: Array.from({ length: 26 }, (_, i) => i + 1),
    progressSeconds: 1440,
    durationSeconds: 1440,
    audioTrack: 'Hindi Dub',
    updatedAt: NOW - 1000 * 60 * 60 * 24 * 2,
  },
  'al-16498': {
    animeId: 'al-16498',
    status: 'completed',
    favorited: false,
    currentEpisode: 25,
    watchedEpisodes: Array.from({ length: 25 }, (_, i) => i + 1),
    progressSeconds: 1440,
    durationSeconds: 1440,
    audioTrack: 'Eng Dub',
    updatedAt: NOW - 1000 * 60 * 60 * 24 * 5,
  },
  'al-142770': {
    animeId: 'al-142770',
    status: 'completed',
    favorited: false,
    currentEpisode: 1,
    watchedEpisodes: [1],
    progressSeconds: 7320,
    durationSeconds: 7320,
    audioTrack: 'Hindi Dub',
    updatedAt: NOW - 1000 * 60 * 60 * 24 * 8,
  },
  'al-21519': {
    animeId: 'al-21519',
    status: 'completed',
    favorited: false,
    currentEpisode: 1,
    watchedEpisodes: [1],
    progressSeconds: 6360,
    durationSeconds: 6360,
    audioTrack: 'Eng Sub',
    updatedAt: NOW - 1000 * 60 * 60 * 24 * 14,
  },
  // 3 Planned
  'al-127230': {
    animeId: 'al-127230',
    status: 'planned',
    favorited: false,
    currentEpisode: 1,
    watchedEpisodes: [],
    progressSeconds: 0,
    durationSeconds: 1440,
    audioTrack: 'Eng Sub',
    updatedAt: NOW - 1000 * 60 * 60 * 24 * 3,
  },
  'al-101348': {
    animeId: 'al-101348',
    status: 'planned',
    favorited: false,
    currentEpisode: 1,
    watchedEpisodes: [],
    progressSeconds: 0,
    durationSeconds: 1440,
    audioTrack: 'Eng Sub',
    updatedAt: NOW - 1000 * 60 * 60 * 24 * 6,
  },
  'al-161645': {
    animeId: 'al-161645',
    status: 'planned',
    favorited: false,
    currentEpisode: 1,
    watchedEpisodes: [],
    progressSeconds: 0,
    durationSeconds: 1440,
    audioTrack: 'Hindi Sub',
    updatedAt: NOW - 1000 * 60 * 60 * 24 * 9,
  },
  // 1 Dropped
  'al-21': {
    animeId: 'al-21',
    status: 'dropped',
    favorited: false,
    currentEpisode: 42,
    watchedEpisodes: Array.from({ length: 42 }, (_, i) => i + 1),
    progressSeconds: 480,
    durationSeconds: 1440,
    audioTrack: 'Eng Sub',
    updatedAt: NOW - 1000 * 60 * 60 * 24 * 20,
  },
};

export const SEED_COMMENTS: CommentItem[] = [
  {
    id: 'c-1',
    animeId: 'al-151807',
    author: 'Rohan Verma',
    handle: '@rohan_k',
    episodeNumber: 7,
    content: 'The Hindi dub direction on the dungeon scenes hits surprisingly hard. Sound design + OST balance is immaculate.',
    createdAt: '2h ago',
    likes: 18,
  },
  {
    id: 'c-2',
    animeId: 'al-151807',
    author: 'Maya Lin',
    handle: '@mayalin',
    episodeNumber: 1,
    content: 'Rewatching from episode 1 before the next arc drops. That rooftop opening sequence never gets old.',
    createdAt: '1d ago',
    likes: 9,
  },
  {
    id: 'c-3',
    animeId: 'al-154587',
    author: 'Kenji Sato',
    handle: '@kenji_s',
    episodeNumber: 1,
    content: 'The pacing and score make every quiet scene feel unforgettable. Easily one of the finest fantasy series of the decade.',
    createdAt: '5h ago',
    likes: 24,
  },
  {
    id: 'c-4',
    animeId: 'al-171018',
    author: 'Priya Nair',
    handle: '@priya_anime',
    episodeNumber: 5,
    content: 'The color shifts and animation cuts in episode 5 are wild. Zero wasted frames.',
    createdAt: '3h ago',
    likes: 14,
  },
];

export const SEED_PROFILE: UserProfile = {
  name: 'Alex Senpai',
  handle: '@alex_anilex',
  bio: 'Collector of dark fantasy, sakuga cuts, and late-night Hindi dub marathons.',
  avatar: SEED_ANIME[0]?.coverImage || '',
  currentStreak: 14,
  longestStreak: 31,
};

export const SEED_BRAND: BrandSettings = {
  brandName: 'AniLex',
  telegramHandle: '@anilex_community',
  telegramUrl: 'https://t.me/telegram',
  accentHex: '#ff2e63',
  accentSoft: 'rgba(255, 46, 99, 0.14)',
  defaultAudio: 'Hindi Dub',
  notificationsEnabled: true,
};

export const SEED_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'n-1',
    title: 'Solo Leveling · Ep 8',
    subtitle: 'Hindi Dub & Eng Sub audio tracks are ready to stream.',
    timeAgo: '18m ago',
    read: false,
    animeId: 'al-151807',
    episodeNumber: 8,
  },
  {
    id: 'n-2',
    title: 'DAN DA DAN · Ep 6',
    subtitle: 'New episode airs Thursday at 21:00.',
    timeAgo: '2h ago',
    read: false,
    animeId: 'al-171018',
    episodeNumber: 6,
  },
  {
    id: 'n-3',
    title: '14-Day Watch Streak',
    subtitle: 'You kept your daily anime streak alive for two full weeks.',
    timeAgo: '1d ago',
    read: true,
  },
];
