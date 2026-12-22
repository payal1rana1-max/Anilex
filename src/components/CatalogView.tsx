import { useEffect, useMemo, useState } from 'react';
import { Heart, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { AnimePosterCard } from './HomeView';
import { AZ_BUCKETS, matchesAzBucket, matchesMultiTokenSearch } from '../utils/search';
import {
  ALL_AUDIO_TRACKS,
  type Anime,
  type AnimeFormat,
  type AudioTrack,
  type ExplorePreset,
  type WatchEntry,
  type WatchStatus,
} from '../types/anime';

export type CatalogMode =
  | 'series'
  | 'movies'
  | 'trending'
  | 'languages'
  | 'az'
  | 'explore'
  | 'mylist';

interface CatalogViewProps {
  mode: CatalogMode;
  preset?: ExplorePreset;
  catalog: Anime[];
  watchlist: Record<string, WatchEntry>;
  onWatch: (anime: Anime, episodeNumber?: number) => void;
  accentHex: string;
}

const HEADINGS: Record<CatalogMode, { title: string; subtitle: string }> = {
  series: {
    title: 'Anime Series',
    subtitle: 'Seasonal TV broadcasts, OVAs, ONAs, and multi-arc epics',
  },
  movies: {
    title: 'Anime Movies',
    subtitle: 'Feature-length theatrical releases and cinema editions',
  },
  trending: {
    title: 'Trending Charts',
    subtitle: 'Ranked by global popularity and viewer score',
  },
  languages: {
    title: 'Languages & Dubs',
    subtitle: 'Filter Hindi Dub, Hindi Sub, Eng Sub, Eng Dub, and Fan Dub releases',
  },
  az: {
    title: 'A–Z Catalog Index',
    subtitle: 'Jump straight to any title alphabetically or by number',
  },
  explore: {
    title: 'Explore Catalog',
    subtitle: 'Instant multi-token search with AniList-style filters',
  },
  mylist: {
    title: 'My List',
    subtitle: 'Track watching progress, completed shows, and saved favorites',
  },
};

const SEASONS = ['All', 'Winter', 'Spring', 'Summer', 'Fall'] as const;
const FORMATS: ('All' | AnimeFormat)[] = ['All', 'TV', 'MOVIE', 'OVA', 'ONA'];

export function CatalogView({
  mode,
  preset,
  catalog,
  watchlist,
  onWatch,
  accentHex,
}: CatalogViewProps) {
  const [genreFilter, setGenreFilter] = useState<string>(preset?.genre || 'All');
  const [audioFilter, setAudioFilter] = useState<'All' | AudioTrack>(preset?.audio || 'All');
  const [yearFilter, setYearFilter] = useState<string>('All');
  const [seasonFilter, setSeasonFilter] = useState<string>('All');
  const [formatFilter, setFormatFilter] = useState<'All' | AnimeFormat>(preset?.format || 'All');
  const [azFilter, setAzFilter] = useState<string>(preset?.az || 'All');
  const [listFilter, setListFilter] = useState<'all' | WatchStatus | 'favorites'>('all');
  const [sortBy, setSortBy] = useState<'rank' | 'score' | 'year' | 'title'>(
    preset?.sort || (mode === 'az' ? 'title' : 'rank')
  );
  const [localSearch, setLocalSearch] = useState('');

  useEffect(() => {
    setGenreFilter(preset?.genre || 'All');
    setAudioFilter(preset?.audio || 'All');
    setFormatFilter(preset?.format || 'All');
    setAzFilter(preset?.az || 'All');
    setYearFilter('All');
    setSeasonFilter('All');
    setListFilter('all');
    setSortBy(preset?.sort || (mode === 'az' ? 'title' : 'rank'));
    setLocalSearch('');
  }, [mode, preset]);

  const genres = useMemo(() => {
    const set = new Set<string>();
    catalog.forEach((a) => a.genres.forEach((g) => set.add(g)));
    return ['All', ...Array.from(set).sort()];
  }, [catalog]);

  const years = useMemo(() => {
    const set = new Set<number>();
    catalog.forEach((a) => {
      if (a.year) set.add(a.year);
    });
    return ['All', ...Array.from(set).sort((a, b) => b - a).map(String)];
  }, [catalog]);

  const items = useMemo(() => {
    let base = [...catalog];
    if (mode === 'series') {
      base = base.filter((a) => a.format !== 'MOVIE');
    } else if (mode === 'movies') {
      base = base.filter((a) => a.format === 'MOVIE');
    } else if (mode === 'mylist') {
      base = base.filter((a) => {
        const entry = watchlist[a.id];
        if (!entry) return false;
        if (listFilter === 'all') return true;
        if (listFilter === 'favorites') return entry.favorited;
        return entry.status === listFilter;
      });
    }

    if (formatFilter !== 'All') {
      base = base.filter((a) => a.format === formatFilter);
    }

    if (genreFilter !== 'All') {
      base = base.filter((a) => a.genres.includes(genreFilter));
    }

    if (audioFilter !== 'All') {
      base = base.filter((a) => a.audioTracks.includes(audioFilter));
    }

    if (yearFilter !== 'All') {
      base = base.filter((a) => String(a.year) === yearFilter);
    }

    if (seasonFilter !== 'All') {
      base = base.filter(
        (a) => (a.season || '').toLowerCase() === seasonFilter.toLowerCase()
      );
    }

    if (azFilter !== 'All') {
      base = base.filter((a) => matchesAzBucket(a.title, azFilter));
    }

    if (localSearch.trim()) {
      base = base.filter((a) => matchesMultiTokenSearch(a, localSearch));
    }

    base.sort((a, b) => {
      switch (sortBy) {
        case 'score':
          return b.score - a.score;
        case 'year':
          return b.year - a.year;
        case 'title':
          return a.title.localeCompare(b.title);
        default:
          return (a.rank || 999) - (b.rank || 999) || b.popularity - a.popularity;
      }
    });
    return base;
  }, [
    catalog,
    mode,
    watchlist,
    listFilter,
    formatFilter,
    genreFilter,
    audioFilter,
    yearFilter,
    seasonFilter,
    azFilter,
    localSearch,
    sortBy,
  ]);

  const activeFilterCount =
    (genreFilter !== 'All' ? 1 : 0) +
    (audioFilter !== 'All' ? 1 : 0) +
    (yearFilter !== 'All' ? 1 : 0) +
    (seasonFilter !== 'All' ? 1 : 0) +
    (formatFilter !== 'All' ? 1 : 0) +
    (azFilter !== 'All' ? 1 : 0) +
    (localSearch.trim() ? 1 : 0);

  const resetAllFilters = () => {
    setGenreFilter('All');
    setAudioFilter('All');
    setYearFilter('All');
    setSeasonFilter('All');
    setFormatFilter('All');
    setAzFilter('All');
    setListFilter('all');
    setLocalSearch('');
    setSortBy(mode === 'az' ? 'title' : 'rank');
  };

  const baseHeading = HEADINGS[mode];
  const heading = {
    title: preset?.title || baseHeading.title,
    subtitle: preset?.subtitle || baseHeading.subtitle,
  };

  const showAzStrip = mode === 'az' || mode === 'explore' || Boolean(preset?.az);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            {heading.title}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            {heading.subtitle}
            <span className="ml-2 text-xs font-semibold tabular-nums text-slate-400 dark:text-zinc-500">
              ({items.length} {items.length === 1 ? 'title' : 'titles'})
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 transition-colors focus-within:border-slate-400 dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:focus-within:border-white/25 sm:w-64">
            <Search className="h-4 w-4 shrink-0 text-slate-400 dark:text-zinc-400" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Title, romaji, studio, year..."
              aria-label="Search anime catalog"
              className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-zinc-500"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            aria-label="Sort catalog"
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-slate-400 focus:outline-none dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:text-white dark:focus:border-white/25"
          >
            <option value="rank">Trending</option>
            <option value="score">Top Rated</option>
            <option value="year">Newest</option>
            <option value="title">Title A–Z</option>
          </select>
        </div>
      </div>

      {/* Watchlist Status Tabs */}
      {mode === 'mylist' && (
        <div className="no-scrollbar mt-6 flex items-center gap-2 overflow-x-auto pb-1">
          {(
            [
              { id: 'all', label: 'All Saved' },
              { id: 'watching', label: 'Watching' },
              { id: 'completed', label: 'Completed' },
              { id: 'planned', label: 'Planned' },
              { id: 'dropped', label: 'Dropped' },
              { id: 'favorites', label: 'Favorites' },
            ] as const
          ).map((tab) => {
            const active = listFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setListFilter(tab.id)}
                className={`inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-transparent text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:text-zinc-300 dark:hover:border-white/20'
                }`}
                style={active ? { backgroundColor: accentHex } : undefined}
              >
                {tab.id === 'favorites' && <Heart className="h-3.5 w-3.5" />}
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* AniList-Style Filter Bar */}
      <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {/* Language */}
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
              Language
            </span>
            <select
              value={audioFilter}
              onChange={(e) => setAudioFilter(e.target.value as 'All' | AudioTrack)}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 focus:border-slate-400 focus:outline-none dark:border-white/[0.08] dark:bg-[#06070d] dark:text-zinc-200 dark:focus:border-white/25"
            >
              <option value="All">All Audio</option>
              {ALL_AUDIO_TRACKS.map((track) => (
                <option key={track} value={track}>
                  {track}
                </option>
              ))}
            </select>
          </label>

          {/* Genre */}
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
              Genre
            </span>
            <select
              value={genreFilter}
              onChange={(e) => setGenreFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 focus:border-slate-400 focus:outline-none dark:border-white/[0.08] dark:bg-[#06070d] dark:text-zinc-200 dark:focus:border-white/25"
            >
              {genres.map((g) => (
                <option key={g} value={g}>
                  {g === 'All' ? 'All Genres' : g}
                </option>
              ))}
            </select>
          </label>

          {/* Year */}
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
              Year
            </span>
            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 focus:border-slate-400 focus:outline-none dark:border-white/[0.08] dark:bg-[#06070d] dark:text-zinc-200 dark:focus:border-white/25"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y === 'All' ? 'All Years' : y}
                </option>
              ))}
            </select>
          </label>

          {/* Season */}
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
              Season
            </span>
            <select
              value={seasonFilter}
              onChange={(e) => setSeasonFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 focus:border-slate-400 focus:outline-none dark:border-white/[0.08] dark:bg-[#06070d] dark:text-zinc-200 dark:focus:border-white/25"
            >
              {SEASONS.map((s) => (
                <option key={s} value={s}>
                  {s === 'All' ? 'All Seasons' : s}
                </option>
              ))}
            </select>
          </label>

          {/* Format */}
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
              Format
            </span>
            <select
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value as 'All' | AnimeFormat)}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 focus:border-slate-400 focus:outline-none dark:border-white/[0.08] dark:bg-[#06070d] dark:text-zinc-200 dark:focus:border-white/25"
            >
              {FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f === 'All' ? 'All Formats' : f === 'MOVIE' ? 'Movie' : f}
                </option>
              ))}
            </select>
          </label>

          {/* Reset */}
          <div className="flex flex-col justify-end">
            <button
              type="button"
              onClick={resetAllFilters}
              disabled={activeFilterCount === 0}
              className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                activeFilterCount > 0
                  ? 'border-slate-300 bg-slate-100 text-slate-900 hover:bg-slate-200 dark:border-white/20 dark:bg-white/[0.07] dark:text-white dark:hover:bg-white/[0.12]'
                  : 'cursor-not-allowed border-slate-200/70 bg-transparent text-slate-400 dark:border-white/[0.06] dark:text-zinc-600'
              }`}
            >
              {activeFilterCount > 0 ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear ({activeFilterCount})
                </>
              ) : (
                <>
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Filters
                </>
              )}
            </button>
          </div>
        </div>

        {/* Quick Language Strip */}
        <div className="no-scrollbar mt-3 flex items-center gap-1.5 overflow-x-auto border-t border-slate-100 pt-3 dark:border-white/[0.06]">
          {(['All', ...ALL_AUDIO_TRACKS] as const).map((track) => {
            const active = audioFilter === track;
            return (
              <button
                key={track}
                type="button"
                onClick={() => setAudioFilter(track)}
                className={`whitespace-nowrap shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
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
                {track}
              </button>
            );
          })}
        </div>

        {/* A–Z Letter Strip */}
        {showAzStrip && (
          <div className="no-scrollbar mt-3 flex items-center gap-1 overflow-x-auto border-t border-slate-100 pt-3 dark:border-white/[0.06]">
            {['All', ...AZ_BUCKETS].map((bucket) => {
              const active = azFilter === bucket;
              return (
                <button
                  key={bucket}
                  type="button"
                  onClick={() => setAzFilter(bucket)}
                  className={`flex h-7 min-w-[28px] shrink-0 items-center justify-center rounded-md border px-2 text-[11px] font-bold transition-colors ${
                    active
                      ? 'border-transparent text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-950 dark:border-white/[0.07] dark:bg-[#06070d] dark:text-zinc-400 dark:hover:border-white/20 dark:hover:text-white'
                  }`}
                  style={active ? { backgroundColor: accentHex } : undefined}
                >
                  {bucket}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Results Grid */}
      {items.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-12 text-center dark:border-white/[0.09] dark:bg-[#0d0f1a]">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            No anime match these filters.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Try clearing your search, year, season, or audio track filters.
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="mt-4 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-transform active:scale-[0.98]"
            style={{ backgroundColor: accentHex }}
          >
            Reset all filters
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {items.map((anime) => (
            <AnimePosterCard
              key={anime.id}
              anime={anime}
              onWatch={(a) => onWatch(a, watchlist[a.id]?.currentEpisode || 1)}
              accentHex={accentHex}
            />
          ))}
        </div>
      )}
    </div>
  );
}
