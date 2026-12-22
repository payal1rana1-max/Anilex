import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Captions,
  Check,
  ChevronLeft,
  ChevronRight,
  Mic,
  Play,
  Plus,
  Star,
} from 'lucide-react';
import { MediaImage } from './MediaImage';
import { PWAInstallBanner } from './PWAInstallBanner';
import { getAudioEpisodeCounts } from '../utils/search';
import {
  ALL_AUDIO_TRACKS,
  type Anime,
  type AudioTrack,
  type ExplorePreset,
  type WatchEntry,
} from '../types/anime';

interface ContinueItem {
  entry: WatchEntry;
  anime: Anime;
  episode?: { number: number; title: string; thumbnail?: string };
  minutesLeft: number;
  percent: number;
}

interface HomeViewProps {
  catalog: Anime[];
  watchlist: Record<string, WatchEntry>;
  continueWatching: ContinueItem[];
  onWatch: (anime: Anime, episodeNumber?: number) => void;
  onToggleList: (animeId: string) => void;
  onNavigateExplore: (
    route: 'series' | 'movies' | 'trending' | 'explore' | 'az',
    preset?: ExplorePreset
  ) => void;
  accentHex: string;
  brandName: string;
  announcement?: string;
  onNotify: (msg: string) => void;
}

type TrendingPeriod = 'weekly' | 'monthly' | 'all';

export function HomeView({
  catalog,
  watchlist,
  continueWatching,
  onWatch,
  onToggleList,
  onNavigateExplore,
  accentHex,
  brandName,
  announcement,
  onNotify,
}: HomeViewProps) {
  const featured = useMemo(() => {
    const picked = catalog.filter((a) => a.isFeatured);
    return picked.length >= 2 ? picked.slice(0, 5) : catalog.slice(0, 3);
  }, [catalog]);

  const [slideIndex, setSlideIndex] = useState(0);
  const [audioFilter, setAudioFilter] = useState<'All' | AudioTrack>('All');
  const [trendingPeriod, setTrendingPeriod] = useState<TrendingPeriod>('weekly');
  const [announcementHidden, setAnnouncementHidden] = useState(false);

  useEffect(() => {
    if (featured.length <= 1) return;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % featured.length);
    }, 8500);
    return () => window.clearInterval(timer);
  }, [featured.length]);

  const safeIndex = slideIndex % Math.max(1, featured.length);
  const activeHero = featured[safeIndex] || catalog[0];

  const matchesAudio = (anime: Anime) =>
    audioFilter === 'All' || anime.audioTracks.includes(audioFilter);

  const filteredContinue = useMemo(
    () =>
      continueWatching.filter(
        (item) =>
          audioFilter === 'All' ||
          item.entry.audioTrack === audioFilter ||
          item.anime.audioTracks.includes(audioFilter)
      ),
    [continueWatching, audioFilter]
  );

  // Top 10 Trending with Weekly / Monthly / All ranking variations
  const top10List = useMemo(() => {
    const base = catalog.filter(matchesAudio);
    const sorted = [...base].sort((a, b) => {
      if (trendingPeriod === 'weekly') {
        const aBoost = a.status === 'Ongoing' ? -3 : 0;
        const bBoost = b.status === 'Ongoing' ? -3 : 0;
        return ((a.rank || 999) + aBoost) - ((b.rank || 999) + bBoost) || b.score - a.score;
      }
      if (trendingPeriod === 'monthly') {
        return b.popularity - a.popularity || b.score - a.score;
      }
      return b.score - a.score || b.popularity - a.popularity;
    });
    return sorted.slice(0, 10);
  }, [catalog, audioFilter, trendingPeriod]);

  const latestReleases = useMemo(
    () =>
      [...catalog]
        .filter(matchesAudio)
        .sort((a, b) => b.year - a.year || (b.status === 'Ongoing' ? 1 : 0) - (a.status === 'Ongoing' ? 1 : 0))
        .slice(0, 10),
    [catalog, audioFilter]
  );

  const actionPacked = useMemo(
    () =>
      catalog
        .filter((a) => matchesAudio(a) && a.genres.some((g) => /action|adventure|fantasy/i.test(g)))
        .slice(0, 10),
    [catalog, audioFilter]
  );

  const hiddenGems = useMemo(
    () =>
      [...catalog]
        .filter(matchesAudio)
        .sort((a, b) => a.popularity - b.popularity)
        .sort((a, b) => (b.score >= 8.2 ? 1 : 0) - (a.score >= 8.2 ? 1 : 0))
        .slice(0, 10),
    [catalog, audioFilter]
  );

  const topRated = useMemo(
    () =>
      [...catalog]
        .filter(matchesAudio)
        .sort((a, b) => b.score - a.score)
        .slice(0, 10),
    [catalog, audioFilter]
  );

  const moviesList = useMemo(
    () => catalog.filter((a) => a.format === 'MOVIE' && matchesAudio(a)),
    [catalog, audioFilter]
  );

  const romanceSliceList = useMemo(
    () =>
      catalog
        .filter(
          (a) =>
            matchesAudio(a) &&
            a.genres.some((g) => /romance|slice of life|drama|comedy|mystery/i.test(g))
        )
        .slice(0, 10),
    [catalog, audioFilter]
  );

  if (!activeHero) return null;

  const isHeroInList = Boolean(watchlist[activeHero.id]);
  const showAnnouncement = Boolean(announcement?.trim()) && !announcementHidden;

  return (
    <div className="pb-14">
      {showAnnouncement && (
        <div
          className="border-b border-white/[0.08] px-4 py-2 text-center text-xs font-semibold text-white"
          style={{
            background: `linear-gradient(90deg, ${accentHex}dd 0%, #8b5cf6dd 100%)`,
          }}
        >
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3">
            <span className="flex-1 truncate">{announcement}</span>
            <button
              type="button"
              onClick={() => setAnnouncementHidden(true)}
              className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold text-white/85 hover:bg-white/15 hover:text-white"
              aria-label="Dismiss announcement"
            >
              ✕
            </button>
          </div>
        </div>
      )}
      {/* 1. Full-Bleed Hero Spotlight Carousel */}
      <section className="relative h-[310px] w-full overflow-hidden sm:h-[340px] lg:h-[380px]">
        <MediaImage
          src={activeHero.bannerImage || activeHero.coverImage}
          alt={activeHero.title}
          fallbackTitle={activeHero.title}
          accentColor={activeHero.accentColor}
          loading="eager"
          className="h-full w-full object-cover object-center transition-opacity duration-500"
        />

        {/* Neo-Tokyo OLED Vignette Scrims */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#06070d]/95 via-[#06070d]/72 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#06070d] via-[#06070d]/35 to-[#06070d]/55" />

        <div className="relative mx-auto flex h-full max-w-[1440px] flex-col justify-between px-4 py-4 sm:px-6 sm:py-5 lg:px-8 lg:py-6">
          {/* Top-Left & Top-Right Action Buttons */}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onWatch(activeHero, watchlist[activeHero.id]?.currentEpisode || 1)}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold text-white shadow-lg backdrop-blur-sm transition-transform active:scale-[0.98] sm:h-11 sm:px-5 sm:text-sm"
              style={{
                backgroundColor: accentHex,
                boxShadow: `0 6px 20px ${accentHex}55`,
              }}
            >
              <Play className="h-3.5 w-3.5 fill-white sm:h-4 sm:w-4" />
              Watch Now
            </button>

            <button
              type="button"
              onClick={() => onToggleList(activeHero.id)}
              className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl border px-4 text-xs font-semibold backdrop-blur-md transition-colors sm:h-11 sm:px-5 sm:text-sm ${
                isHeroInList
                  ? 'border-[#8b5cf6]/75 bg-[#231942]/85 text-white hover:bg-[#2f2259]/90'
                  : 'border-white/25 bg-[#06070d]/55 text-white hover:bg-[#06070d]/75'
              }`}
            >
              {isHeroInList ? (
                <>
                  <Check className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  In My List
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  Add to List
                </>
              )}
            </button>
          </div>

          {/* Bottom Spotlight Info + Slide Controls */}
          <div className="flex flex-col gap-3">
            <div className="max-w-xl">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-200">
                <span
                  className="rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white shadow-sm sm:text-[11px]"
                  style={{ backgroundColor: accentHex }}
                >
                  #{activeHero.rank || 1} Trending
                </span>
                <span>{activeHero.format}</span>
                <span aria-hidden="true" className="text-zinc-500">·</span>
                <span className="tabular-nums">{activeHero.durationMinutes}m</span>
                <span aria-hidden="true" className="text-zinc-500">·</span>
                <span className="tabular-nums">{activeHero.year}</span>
                <span aria-hidden="true" className="text-zinc-500">·</span>
                <span className="inline-flex items-center gap-1 font-bold text-[#fbbf24] tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-[#fbbf24]" />
                  {activeHero.score.toFixed(1)}
                </span>
              </div>

              <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-white [text-wrap:balance] sm:text-4xl lg:text-[44px] lg:leading-[1.06]">
                {activeHero.title}
              </h1>

              <p className="mt-1.5 line-clamp-2 max-w-lg text-xs leading-relaxed text-zinc-300 sm:text-sm">
                {activeHero.synopsis}
              </p>

              {/* Audio Pills */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {activeHero.audioTracks.map((track, idx) => (
                  <span
                    key={track}
                    className="rounded-lg border px-2 py-0.5 text-[10px] font-semibold backdrop-blur-sm sm:px-2.5 sm:py-1 sm:text-[11px]"
                    style={
                      idx === 0
                        ? {
                            borderColor: `${accentHex}88`,
                            backgroundColor: `${accentHex}24`,
                            color: '#ffffff',
                          }
                        : {
                            borderColor: 'rgba(255,255,255,0.14)',
                            backgroundColor: 'rgba(13,15,26,0.58)',
                            color: '#e4e4e7',
                          }
                    }
                  >
                    {track}
                  </span>
                ))}
              </div>
            </div>

            {/* Slide Dots + Arrows */}
            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-2" role="tablist" aria-label="Featured slides">
                {featured.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === safeIndex}
                    aria-label={`Show ${item.title}`}
                    onClick={() => setSlideIndex(idx)}
                    className="h-1.5 rounded-full transition-all"
                    style={{
                      width: idx === safeIndex ? '28px' : '7px',
                      backgroundColor: idx === safeIndex ? accentHex : 'rgba(255,255,255,0.28)',
                    }}
                  />
                ))}
              </div>

              <div className="hidden sm:flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSlideIndex((prev) => (prev - 1 + featured.length) % featured.length)}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-white/15"
                  aria-label="Previous slide"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSlideIndex((prev) => (prev + 1) % featured.length)}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-white/15"
                  aria-label="Next slide"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Install App (PWA) Banner */}
      <PWAInstallBanner accentHex={accentHex} brandName={brandName} onNotify={onNotify} />

      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        {/* 2. Continue Watching Row */}
        {filteredContinue.length > 0 && (
          <section className="mt-8">
            <div className="mb-4 flex items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Continue Watching
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                  Resume at your exact saved timestamp
                </p>
              </div>
            </div>

            <div className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3 xl:grid-cols-4">
              {filteredContinue.map(({ anime, entry, episode, minutesLeft, percent }) => (
                <button
                  key={anime.id}
                  type="button"
                  onClick={() => onWatch(anime, entry.currentEpisode)}
                  className="group w-[272px] shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none dark:hover:border-white/25 sm:w-auto"
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-slate-900 dark:bg-[#131626]">
                    <MediaImage
                      src={episode?.thumbnail || anime.bannerImage || anime.coverImage}
                      alt={anime.title}
                      fallbackTitle={anime.title}
                      accentColor={anime.accentColor}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/15" />

                    <span className="absolute right-2.5 top-2.5 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm tabular-nums">
                      {minutesLeft}m left
                    </span>

                    <span
                      className="absolute bottom-3 left-3 flex h-9 w-9 items-center justify-center rounded-full text-white shadow-lg transition-transform group-hover:scale-110"
                      style={{ backgroundColor: accentHex }}
                    >
                      <Play className="h-4 w-4 fill-white ml-0.5" />
                    </span>

                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/15">
                      <div
                        className="h-full transition-all"
                        style={{ width: `${percent}%`, backgroundColor: accentHex }}
                      />
                    </div>
                  </div>
                  <div className="p-3">
                    <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {anime.title}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-zinc-400">
                      Ep {entry.currentEpisode}
                      {episode?.title ? ` · ${episode.title}` : ''} · {entry.audioTrack}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 3. Quick Language Pills (Indian Anime Audience) */}
        <div className="no-scrollbar -mx-4 mt-7 flex items-center gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
          {(['All', ...ALL_AUDIO_TRACKS] as const).map((track) => {
            const active = audioFilter === track;
            return (
              <button
                key={track}
                type="button"
                onClick={() => setAudioFilter(track)}
                className={`whitespace-nowrap shrink-0 rounded-xl border px-4 py-2 text-xs font-semibold transition-all ${
                  active
                    ? 'border-transparent text-white shadow-md'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:text-slate-950 dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:text-zinc-300 dark:hover:border-white/25 dark:hover:text-white'
                }`}
                style={
                  active
                    ? { backgroundColor: accentHex, boxShadow: `0 4px 16px ${accentHex}44` }
                    : undefined
                }
              >
                {track}
              </button>
            );
          })}
        </div>

        {/* 4. Top 10 Trending (with Weekly / Monthly / All tabs) */}
        <section className="mt-8">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                Top 10 Trending
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                Most watched right now{audioFilter !== 'All' ? ` in ${audioFilter}` : ''}
              </p>
            </div>

            <div className="inline-flex w-fit items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-white/[0.09] dark:bg-[#0d0f1a]">
              {(
                [
                  { id: 'weekly', label: 'Weekly' },
                  { id: 'monthly', label: 'Monthly' },
                  { id: 'all', label: 'All' },
                ] as const
              ).map((tab) => {
                const active = trendingPeriod === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTrendingPeriod(tab.id)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white'
                    }`}
                    style={active ? { backgroundColor: accentHex } : undefined}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {top10List.length === 0 ? (
            <EmptyFilterState audioFilter={audioFilter} onReset={() => setAudioFilter('All')} />
          ) : (
            <div className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0">
              {top10List.map((anime, idx) => {
                const counts = getAudioEpisodeCounts(anime);
                return (
                  <button
                    key={anime.id}
                    type="button"
                    onClick={() => onWatch(anime)}
                    className="group relative flex w-[166px] shrink-0 flex-col text-left transition-transform duration-200 hover:-translate-y-1 sm:w-[186px]"
                  >
                    <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-900 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none">
                      <MediaImage
                        src={anime.coverImage}
                        alt={anime.title}
                        fallbackTitle={anime.title}
                        accentColor={anime.accentColor}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />

                      {/* Rank Badge */}
                      <span
                        className="absolute left-2.5 top-2.5 flex h-8 min-w-[32px] items-center justify-center rounded-lg px-2 font-display text-sm font-extrabold text-white shadow-lg"
                        style={{
                          background:
                            idx < 3
                              ? `linear-gradient(135deg, ${accentHex} 0%, #8b5cf6 100%)`
                              : 'rgba(6,7,13,0.82)',
                          border: idx < 3 ? 'none' : '1px solid rgba(255,255,255,0.16)',
                        }}
                      >
                        #{idx + 1}
                      </span>

                      {/* Bottom Chips: Rating + CC/MIC counts */}
                      <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1 text-[10px] font-semibold text-white">
                        <span className="inline-flex items-center gap-0.5 text-[#fbbf24] tabular-nums">
                          <Star className="h-3 w-3 fill-[#fbbf24]" />
                          {anime.score.toFixed(1)}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 backdrop-blur-sm tabular-nums">
                          {counts.sub > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-sky-300">
                              <Captions className="h-2.5 w-2.5" />
                              {counts.sub}
                            </span>
                          )}
                          {counts.sub > 0 && counts.dub > 0 && (
                            <span className="text-white/30">·</span>
                          )}
                          {counts.dub > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-emerald-300">
                              <Mic className="h-2.5 w-2.5" />
                              {counts.dub}
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                    <h3 className="mt-2.5 line-clamp-1 text-sm font-bold text-slate-900 transition-colors group-hover:text-accent dark:text-white dark:group-hover:text-[#ff7096]">
                      {anime.title}
                    </h3>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-zinc-400">
                      {anime.format} · {anime.year}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 5. Curated Horizontal Rows */}
        {latestReleases.length > 0 && (
          <CuratedRow
            title="Latest Releases"
            subtitle="Fresh simulcasts and recent drops"
            items={latestReleases}
            onWatch={onWatch}
            accentHex={accentHex}
            onViewAll={() =>
              onNavigateExplore('explore', {
                sort: 'year',
                title: 'Latest Releases',
                subtitle: 'Newest anime series and movies',
              })
            }
          />
        )}

        {actionPacked.length > 0 && (
          <CuratedRow
            title="Action-Packed"
            subtitle="Fights, power and speed"
            items={actionPacked}
            onWatch={onWatch}
            accentHex={accentHex}
            onViewAll={() =>
              onNavigateExplore('explore', {
                genre: 'Action',
                title: 'Action-Packed',
                subtitle: 'Fights, power and speed',
              })
            }
          />
        )}

        {hiddenGems.length > 0 && (
          <CuratedRow
            title="Hidden Gems"
            subtitle="Lesser-known, highly rated"
            items={hiddenGems}
            onWatch={onWatch}
            accentHex={accentHex}
            onViewAll={() =>
              onNavigateExplore('explore', {
                sort: 'score',
                title: 'Hidden Gems',
                subtitle: 'Lesser-known, highly rated favorites',
              })
            }
          />
        )}

        {topRated.length > 0 && (
          <CuratedRow
            title="Top Rated"
            subtitle="Highest rating across all seasons"
            items={topRated}
            onWatch={onWatch}
            accentHex={accentHex}
            onViewAll={() =>
              onNavigateExplore('explore', {
                sort: 'score',
                title: 'Top Rated',
                subtitle: 'Highest rated anime on AniLex',
              })
            }
          />
        )}

        {/* Featured Anime Movies Widescreen Row */}
        {moviesList.length > 0 && (
          <section className="mt-10">
            <div className="mb-4 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Anime Movies
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                  Theatrical feature films
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateExplore('movies')}
                className="inline-flex whitespace-nowrap shrink-0 items-center gap-1 text-xs font-semibold text-slate-500 transition-colors hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white"
              >
                View All
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {moviesList.map((movie) => (
                <button
                  key={movie.id}
                  type="button"
                  onClick={() => onWatch(movie, 1)}
                  className="group relative aspect-[21/9] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-900 text-left shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none"
                >
                  <MediaImage
                    src={movie.bannerImage || movie.coverImage}
                    alt={movie.title}
                    fallbackTitle={movie.title}
                    accentColor={movie.accentColor}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 flex items-end justify-between gap-4 p-5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-zinc-300">
                        <span>Movie</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{movie.year}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{movie.durationMinutes}m</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-[#fbbf24] tabular-nums">
                          <Star className="h-3 w-3 fill-[#fbbf24]" />
                          {movie.score.toFixed(1)}
                        </span>
                      </div>
                      <h3 className="mt-1 truncate font-display text-xl font-bold text-white">
                        {movie.title}
                      </h3>
                    </div>
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow-lg transition-transform group-hover:scale-110"
                      style={{ backgroundColor: accentHex }}
                    >
                      <Play className="h-4 w-4 fill-white ml-0.5" />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {romanceSliceList.length > 0 && (
          <CuratedRow
            title="Romance & Slice of Life"
            subtitle="Heartfelt stories, drama, and quiet moments"
            items={romanceSliceList}
            onWatch={onWatch}
            accentHex={accentHex}
            onViewAll={() =>
              onNavigateExplore('explore', {
                genre: 'Drama',
                title: 'Romance & Slice of Life',
                subtitle: 'Heartfelt stories, drama, and everyday magic',
              })
            }
          />
        )}

        {/* Minimal Footer */}
        <footer className="mt-14 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-5 text-[11px] text-slate-500 dark:border-white/[0.08] dark:text-zinc-500">
          <span>
            <strong className="font-semibold text-slate-900 dark:text-zinc-300">{brandName}</strong> — Alex Anime Portal
          </span>
          <span>Neo-Tokyo OLED Cinema · Multi-Audio Discovery</span>
        </footer>
      </div>
    </div>
  );
}

function CuratedRow({
  title,
  subtitle,
  items,
  onWatch,
  onViewAll,
  accentHex,
}: {
  title: string;
  subtitle: string;
  items: Anime[];
  onWatch: (anime: Anime, episodeNumber?: number) => void;
  onViewAll: () => void;
  accentHex: string;
}) {
  return (
    <section className="mt-10">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            {title}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onViewAll}
          className="inline-flex whitespace-nowrap shrink-0 items-center gap-1 text-xs font-semibold text-slate-500 transition-colors hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white"
        >
          View All
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
        {items.map((anime) => (
          <div key={anime.id} className="w-[154px] shrink-0 sm:w-[178px]">
            <AnimePosterCard anime={anime} onWatch={onWatch} accentHex={accentHex} />
          </div>
        ))}
      </div>
    </section>
  );
}

interface PosterCardProps {
  anime: Anime;
  onWatch: (anime: Anime, episodeNumber?: number) => void;
  accentHex: string;
}

export function AnimePosterCard({ anime, onWatch, accentHex }: PosterCardProps) {
  const counts = getAudioEpisodeCounts(anime);
  return (
    <button
      type="button"
      onClick={() => onWatch(anime)}
      className="group flex w-full flex-col text-left transition-transform duration-200 hover:-translate-y-1"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-900 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none">
        <MediaImage
          src={anime.coverImage}
          alt={anime.title}
          fallbackTitle={anime.title}
          accentColor={anime.accentColor}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-70 transition-opacity group-hover:opacity-95" />
        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1 text-[11px] text-white">
          <span className="inline-flex items-center gap-0.5 font-bold tabular-nums text-[#fbbf24]">
            <Star className="h-3 w-3 fill-[#fbbf24] text-[#fbbf24]" />
            {anime.score.toFixed(1)}
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white/90 tabular-nums backdrop-blur-sm">
            {counts.sub > 0 && `CC ${counts.sub}`}
            {counts.sub > 0 && counts.dub > 0 && ' · '}
            {counts.dub > 0 && `DUB ${counts.dub}`}
          </span>
        </div>
        <span
          className="absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full text-white opacity-0 shadow-lg transition-all duration-200 group-hover:opacity-100"
          style={{ backgroundColor: accentHex }}
        >
          <Play className="h-3.5 w-3.5 fill-white ml-0.5" />
        </span>
      </div>
      <h3 className="mt-2.5 line-clamp-1 text-sm font-bold text-slate-900 transition-colors group-hover:text-accent dark:text-white dark:group-hover:text-[#ff7096]">
        {anime.title}
      </h3>
      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-zinc-400">
        {anime.studio} · {anime.year}
      </p>
    </button>
  );
}

function EmptyFilterState({
  audioFilter,
  onReset,
}: {
  audioFilter: string;
  onReset: () => void;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-white/[0.09] dark:bg-[#0d0f1a]">
      <p className="text-sm text-slate-600 dark:text-zinc-300">
        No titles currently offer{' '}
        <span className="font-semibold text-slate-900 dark:text-white">{audioFilter}</span>.
      </p>
      <button
        type="button"
        onClick={onReset}
        className="mt-3 text-xs font-semibold text-accent hover:underline"
      >
        Show all audio tracks
      </button>
    </div>
  );
}
