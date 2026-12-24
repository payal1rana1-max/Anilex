export type AudioTrack = 'Hindi Dub' | 'Hindi Sub' | 'Eng Sub' | 'Eng Dub' | 'Fan Dub';

export const ALL_AUDIO_TRACKS: AudioTrack[] = [
  'Hindi Dub',
  'Hindi Sub',
  'Eng Sub',
  'Eng Dub',
  'Fan Dub',
];

export type WatchStatus = 'watching' | 'completed' | 'planned' | 'dropped';

export type AnimeFormat = 'TV' | 'MOVIE' | 'OVA' | 'ONA' | 'SPECIAL';

export type AiringStatus = 'Ongoing' | 'Finished' | 'Upcoming';

export type DayOfWeek = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export type ViewRoute =
  | 'home'
  | 'series'
  | 'movies'
  | 'trending'
  | 'languages'
  | 'az'
  | 'explore'
  | 'schedule'
  | 'mylist'
  | 'downloads'
  | 'profile'
  | 'player';

export interface ExplorePreset {
  genre?: string;
  audio?: 'All' | AudioTrack;
  az?: string;
  sort?: 'rank' | 'score' | 'year' | 'title';
  format?: 'All' | AnimeFormat;
  title?: string;
  subtitle?: string;
}

export type DownloadKind = 'video' | 'image' | 'metadata' | 'card' | 'offline-queue';

export interface DownloadRecord {
  id: string;
  animeId: string;
  animeTitle: string;
  coverImage: string;
  accentColor?: string;
  episodeNumber: number;
  episodeTitle: string;
  audioTrack: AudioTrack;
  kind: DownloadKind;
  fileName: string;
  sourceUrl?: string;
  sizeBytes?: number;
  downloadedAt: number;
}

export interface Episode {
  id: string;
  number: number;
  season?: number;
  title: string;
  durationMinutes: number;
  thumbnail?: string;
  videoUrl?: string;
  server2Url?: string;
  audioTracks?: AudioTrack[];
  audioLabel?: 'Hindi Dubbed' | 'Fan Dubbed' | 'Original / Sub' | string;
  sourceCode?: string;
  airDate?: string;
}

export interface CharacterInfo {
  id: string;
  name: string;
  role: 'Main' | 'Supporting' | string;
  image?: string;
  voiceActor?: string;
  voiceActorImage?: string;
  language?: string;
}

export interface RelationInfo {
  id: string;
  relationType: string;
  title: string;
  format: string;
  coverImage?: string;
  linkedAnimeId?: string;
}

export interface Anime {
  id: string;
  anilistId?: number;
  title: string;
  nativeTitle?: string;
  romajiTitle?: string;
  synopsis: string;
  studio: string;
  coverImage: string;
  bannerImage: string;
  score: number; // 0-10 scale
  popularity: number;
  rank?: number;
  format: AnimeFormat;
  status: AiringStatus;
  season?: string;
  year: number;
  totalEpisodes: number;
  durationMinutes: number;
  genres: string[];
  audioTracks: AudioTrack[];
  accentColor?: string;
  airingDay?: DayOfWeek;
  airingTime?: string;
  episodes: Episode[];
  characters: CharacterInfo[];
  relations: RelationInfo[];
  isFeatured?: boolean;
}

export interface WatchEntry {
  animeId: string;
  status: WatchStatus;
  favorited: boolean;
  currentEpisode: number;
  watchedEpisodes: number[];
  progressSeconds: number;
  durationSeconds: number;
  audioTrack: AudioTrack;
  updatedAt: number;
}

export interface CommentItem {
  id: string;
  animeId: string;
  author: string;
  handle: string;
  avatar?: string;
  episodeNumber?: number;
  content: string;
  createdAt: string;
  likes: number;
  likedByMe?: boolean;
  isSpoiler?: boolean;
}

export interface UserProfile {
  name: string;
  handle: string;
  bio: string;
  avatar: string;
  currentStreak: number;
  longestStreak: number;
}

export interface BrandSettings {
  brandName: string;
  telegramHandle: string;
  telegramUrl: string;
  accentHex: string;
  accentSoft: string;
  defaultAudio: AudioTrack;
  notificationsEnabled: boolean;
  announcement?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  subtitle: string;
  timeAgo: string;
  read: boolean;
  animeId?: string;
  episodeNumber?: number;
}

export interface AniLexBackupPayload {
  version: number;
  exportedAt: string;
  catalog: Anime[];
  watchlist: Record<string, WatchEntry>;
  comments: CommentItem[];
  profile: UserProfile;
  brand: BrandSettings;
}
