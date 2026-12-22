import { useMemo, useRef, useState } from 'react';
import { Award, Flame, Heart, Play, Sparkles, Star, Upload, UserCog, X } from 'lucide-react';
import { MediaImage } from './MediaImage';
import type { Anime, UserProfile, WatchEntry, WatchStatus } from '../types/anime';

interface ContinueItem {
  entry: WatchEntry;
  anime: Anime;
  episode?: { number: number; title: string; thumbnail?: string };
  minutesLeft: number;
  percent: number;
}

interface ProfileViewProps {
  profile: UserProfile;
  catalog: Anime[];
  watchlist: Record<string, WatchEntry>;
  stats: {
    watching: number;
    completed: number;
    planned: number;
    dropped: number;
    favorites: number;
    totalInList: number;
    totalEpisodesWatched: number;
    completionRate: number;
  };
  continueWatching: ContinueItem[];
  onWatch: (anime: Anime, episodeNumber?: number) => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  accentHex: string;
}

interface DonutSegment {
  key: WatchStatus;
  label: string;
  count: number;
  color: string;
}

const COLLECTION_TABS: { id: WatchStatus; label: string }[] = [
  { id: 'watching', label: 'Watching' },
  { id: 'planned', label: 'Planned' },
  { id: 'dropped', label: 'Dropped' },
  { id: 'completed', label: 'Completed' },
];

export function ProfileView({
  profile,
  catalog,
  watchlist,
  stats,
  continueWatching,
  onWatch,
  onUpdateProfile,
  accentHex,
}: ProfileViewProps) {
  const [hoveredKey, setHoveredKey] = useState<WatchStatus | null>(null);
  const [collectionTab, setCollectionTab] = useState<WatchStatus>('watching');
  const [editOpen, setEditOpen] = useState(false);
  const [draftName, setDraftName] = useState(profile.name);
  const [draftHandle, setDraftHandle] = useState(profile.handle);
  const [draftAvatar, setDraftAvatar] = useState(profile.avatar);
  const avatarFileRef = useRef<HTMLInputElement>(null);

  const segments: DonutSegment[] = [
    { key: 'watching', label: 'Watching', count: stats.watching, color: accentHex },
    { key: 'completed', label: 'Completed', count: stats.completed, color: '#10b981' },
    { key: 'planned', label: 'Planned', count: stats.planned, color: '#8b5cf6' },
    { key: 'dropped', label: 'Dropped', count: stats.dropped, color: '#71717a' },
  ];

  const total = Math.max(1, stats.totalInList);
  const radius = 58;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const renderedArcs = segments.map((seg) => {
    const ratio = seg.count / total;
    const dashLength = ratio * circumference;
    const offset = -cumulativeOffset;
    cumulativeOffset += dashLength;
    return { ...seg, dashLength, offset, pct: Math.round(ratio * 100) };
  });

  const activeSeg = hoveredKey
    ? renderedArcs.find((s) => s.key === hoveredKey)
    : undefined;

  const collectionItems = useMemo(() => {
    return Object.values(watchlist)
      .filter((entry) => entry.status === collectionTab)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((entry) => {
        const anime = catalog.find((a) => a.id === entry.animeId);
        return anime ? { entry, anime } : null;
      })
      .filter((x): x is { entry: WatchEntry; anime: Anime } => x !== null);
  }, [watchlist, collectionTab, catalog]);

  const openEditor = () => {
    setDraftName(profile.name);
    setDraftHandle(profile.handle);
    setDraftAvatar(profile.avatar);
    setEditOpen(true);
  };

  const handleAvatarUpload = (file?: File) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setDraftAvatar(canvas.toDataURL('image/webp', 0.85));
        } else {
          setDraftAvatar(String(reader.result));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile({
      name: draftName.trim() || profile.name,
      handle: draftHandle.trim() || profile.handle,
      avatar: draftAvatar.trim() || profile.avatar,
    });
    setEditOpen(false);
  };

  const statusCounts: Record<WatchStatus, number> = {
    watching: stats.watching,
    planned: stats.planned,
    dropped: stats.dropped,
    completed: stats.completed,
  };

  return (
    <div className="pb-14">
      {/* Subtle Dark Geometric Banner */}
      <div className="profile-grid-banner h-40 w-full border-b border-slate-200 dark:border-white/[0.09] sm:h-48" />

      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        {/* Identity Row */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="-mt-16 h-28 w-28 shrink-0 overflow-hidden rounded-full border-4 border-[#f5f6fa] bg-slate-200 shadow-xl dark:border-[#06070d] dark:bg-[#0d0f1a] sm:h-32 sm:w-32">
              <MediaImage
                src={profile.avatar}
                alt={profile.name}
                fallbackTitle={profile.name}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="pb-1">
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                {profile.name}
              </h1>
              <p className="text-sm text-slate-500 dark:text-zinc-400">{profile.handle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={openEditor}
            className="inline-flex h-10 w-fit items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-900 shadow-sm transition-colors hover:bg-slate-50 dark:border-white/15 dark:bg-[#0d0f1a] dark:text-white dark:shadow-none dark:hover:bg-white/[0.08]"
          >
            <UserCog className="h-4 w-4 text-slate-500 dark:text-zinc-300" />
            Edit Profile
          </button>
        </div>

        {/* Quick Summary Row */}
        <p className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-zinc-400 sm:text-sm">
          <span>
            <strong className="font-semibold text-slate-900 dark:text-white tabular-nums">
              {stats.completed}
            </strong>{' '}
            anime watched
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-semibold text-slate-900 dark:text-white tabular-nums">
              {stats.totalEpisodesWatched}
            </strong>{' '}
            episodes
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-semibold text-slate-900 dark:text-white tabular-nums">
              {stats.totalInList}
            </strong>{' '}
            in watchlist
          </span>
        </p>

        {/* Otaku Stats Bento Grid (2x2 on mobile, 4-col on desktop) */}
        <div className="mt-6 grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Current Streak
              </span>
              <Flame className="h-4 w-4 shrink-0" style={{ color: accentHex }} />
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="font-display text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums sm:text-3xl">
                {profile.currentStreak}
              </span>
              <span className="text-xs text-slate-500 dark:text-zinc-400">days</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Longest Streak
              </span>
              <Award className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" />
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="font-display text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums sm:text-3xl">
                {profile.longestStreak}
              </span>
              <span className="text-xs text-slate-500 dark:text-zinc-400">days</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Completion
              </span>
              <Sparkles className="h-4 w-4 shrink-0 text-violet-500 dark:text-violet-400" />
            </div>
            <div className="mt-3">
              <span className="font-display text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums sm:text-3xl">
                {stats.completionRate}%
              </span>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-violet-500 transition-all"
                  style={{ width: `${stats.completionRate}%` }}
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Favorites
              </span>
              <Heart className="h-4 w-4 shrink-0 fill-[#ff2e63] text-[#ff2e63]" />
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="font-display text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums sm:text-3xl">
                {stats.favorites}
              </span>
              <span className="text-xs text-slate-500 dark:text-zinc-400">shows</span>
            </div>
          </div>
        </div>

        {/* Analytics Donut + Continue Watching */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[380px_1fr] xl:grid-cols-[420px_1fr]">
          {/* Interactive Collection Status Donut */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Collection Status
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              Hover or tap a segment to inspect
            </p>

            <div className="mt-6 flex flex-col items-center gap-6 sm:flex-row">
              <div className="relative h-40 w-40 shrink-0">
                <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
                  <circle
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    className="stroke-slate-200 dark:stroke-white/[0.06]"
                    strokeWidth="22"
                  />
                  {renderedArcs.map((seg) => {
                    const isActive = hoveredKey === seg.key;
                    const dimmed = hoveredKey && !isActive;
                    return (
                      <circle
                        key={seg.key}
                        cx="80"
                        cy="80"
                        r={radius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={isActive ? 26 : 22}
                        strokeDasharray={`${seg.dashLength} ${circumference}`}
                        strokeDashoffset={seg.offset}
                        opacity={dimmed ? 0.35 : 1}
                        className="cursor-pointer transition-all duration-200"
                        onMouseEnter={() => setHoveredKey(seg.key)}
                        onMouseLeave={() => setHoveredKey(null)}
                        onClick={() => {
                          setHoveredKey((prev) => (prev === seg.key ? null : seg.key));
                          setCollectionTab(seg.key);
                        }}
                      />
                    );
                  })}
                </svg>

                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-display text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {activeSeg ? activeSeg.count : stats.totalInList}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {activeSeg ? activeSeg.label : 'Total Titles'}
                  </span>
                </div>
              </div>

              <div className="w-full flex-1 space-y-2.5">
                {renderedArcs.map((seg) => (
                  <button
                    key={seg.key}
                    type="button"
                    onMouseEnter={() => setHoveredKey(seg.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onClick={() => {
                      setHoveredKey((prev) => (prev === seg.key ? null : seg.key));
                      setCollectionTab(seg.key);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2 py-1 text-xs transition-colors ${
                      hoveredKey === seg.key
                        ? 'bg-slate-100 dark:bg-white/[0.06]'
                        : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <span className="flex items-center gap-2 text-slate-700 dark:text-zinc-300">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: seg.color }}
                      />
                      {seg.label}
                    </span>
                    <span className="font-medium text-slate-900 dark:text-white tabular-nums">
                      {seg.count}{' '}
                      <span className="text-slate-400 dark:text-zinc-500">({seg.pct}%)</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Continue Watching Grid */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Continue Watching
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              Resume your active episodes
            </p>

            {continueWatching.length === 0 ? (
              <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500 dark:border-white/[0.06] dark:bg-[#06070d] dark:text-zinc-400">
                No active episodes in progress yet. Start watching any title from Home.
              </div>
            ) : (
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {continueWatching.map(({ anime, entry, episode, minutesLeft, percent }) => (
                  <button
                    key={anime.id}
                    type="button"
                    onClick={() => onWatch(anime, entry.currentEpisode)}
                    className="group overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-left transition-all hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#131626] dark:hover:border-white/20"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-slate-900 dark:bg-black">
                      <MediaImage
                        src={episode?.thumbnail || anime.bannerImage || anime.coverImage}
                        alt={anime.title}
                        fallbackTitle={anime.title}
                        accentColor={anime.accentColor}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/15" />

                      <span className="absolute right-2.5 top-2.5 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm tabular-nums">
                        {minutesLeft}m left
                      </span>

                      <span
                        className="absolute bottom-3 left-3 flex h-9 w-9 items-center justify-center rounded-full text-white shadow-lg transition-transform group-hover:scale-110"
                        style={{ backgroundColor: accentHex }}
                      >
                        <Play className="ml-0.5 h-4 w-4 fill-white" />
                      </span>

                      <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/15">
                        <div
                          className="h-full"
                          style={{ width: `${percent}%`, backgroundColor: accentHex }}
                        />
                      </div>
                    </div>
                    <div className="p-3">
                      <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {anime.title}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                        Ep {entry.currentEpisode} · {entry.audioTrack}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Watchlist Collection Tabs + Poster Grid */}
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                My Watchlist Collection
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                Browse titles by tracking status
              </p>
            </div>
            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
              {COLLECTION_TABS.map((tab) => {
                const active = collectionTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCollectionTab(tab.id)}
                    className={`inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                      active
                        ? 'border-transparent text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#06070d] dark:text-zinc-400 dark:hover:border-white/20 dark:hover:text-white'
                    }`}
                    style={
                      active
                        ? { backgroundColor: accentHex, boxShadow: `0 0 12px ${accentHex}44` }
                        : undefined
                    }
                  >
                    <span>{tab.label}</span>
                    <span className="tabular-nums opacity-80">{statusCounts[tab.id]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {collectionItems.length === 0 ? (
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-10 text-center text-xs text-slate-500 dark:border-white/[0.06] dark:bg-[#06070d] dark:text-zinc-400">
              No titles in {collectionTab} yet.
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {collectionItems.map(({ anime, entry }) => {
                const hasNew =
                  anime.status === 'Ongoing' &&
                  entry.watchedEpisodes.length < Math.min(anime.episodes.length, anime.totalEpisodes);
                return (
                  <button
                    key={anime.id}
                    type="button"
                    onClick={() => onWatch(anime, entry.currentEpisode)}
                    className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-left transition-all hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#131626] dark:hover:border-white/25"
                  >
                    <div className="relative aspect-[2/3] w-full overflow-hidden bg-slate-900">
                      <MediaImage
                        src={anime.coverImage}
                        alt={anime.title}
                        fallbackTitle={anime.title}
                        accentColor={anime.accentColor}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/85 to-transparent" />

                      {hasNew && (
                        <span
                          className="absolute left-2 top-2 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white shadow"
                          style={{ backgroundColor: accentHex }}
                        >
                          NEW
                        </span>
                      )}

                      <span className="absolute right-2 top-2 inline-flex items-center gap-0.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-amber-400 backdrop-blur-sm tabular-nums">
                        <Star className="h-2.5 w-2.5 fill-amber-400" />
                        {anime.score.toFixed(1)}
                      </span>

                      <span className="absolute bottom-2 left-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm tabular-nums">
                        {anime.format === 'MOVIE'
                          ? 'Movie'
                          : `Ep ${entry.watchedEpisodes.length}/${anime.totalEpisodes}`}
                      </span>
                    </div>
                    <div className="p-2.5">
                      <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {anime.title}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-zinc-400">
                        {entry.audioTrack}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm dark:bg-black/75">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/[0.09] dark:bg-[#0d0f1a]">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Edit Profile
              </h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
                aria-label="Close edit profile modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                  Display Name
                </label>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:focus:border-white/30"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                  Handle
                </label>
                <input
                  type="text"
                  value={draftHandle}
                  onChange={(e) => setDraftHandle(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:focus:border-white/30"
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                    Avatar Image (URL, Preset, or Upload)
                  </label>
                  <button
                    type="button"
                    onClick={() => avatarFileRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-[#141726] dark:text-zinc-200 dark:hover:bg-white/10"
                  >
                    <Upload className="h-3 w-3" />
                    Upload
                  </button>
                  <input
                    ref={avatarFileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleAvatarUpload(e.target.files?.[0])}
                  />
                </div>
                <input
                  type="url"
                  value={draftAvatar.startsWith('data:') ? '' : draftAvatar}
                  onChange={(e) => setDraftAvatar(e.target.value)}
                  placeholder={draftAvatar.startsWith('data:') ? 'Custom image uploaded' : 'https://...'}
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:focus:border-white/30"
                />
                <div className="mt-2.5 flex items-center gap-2 overflow-x-auto pb-1">
                  {catalog.slice(0, 6).map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setDraftAvatar(a.coverImage)}
                      className={`h-10 w-10 shrink-0 overflow-hidden rounded-full border-2 ${
                        draftAvatar === a.coverImage ? 'border-[#ff2e63]' : 'border-transparent'
                      }`}
                    >
                      <MediaImage
                        src={a.coverImage}
                        alt={a.title}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="h-10 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/[0.06]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-10 rounded-xl px-5 text-xs font-semibold text-white"
                  style={{ backgroundColor: accentHex }}
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
