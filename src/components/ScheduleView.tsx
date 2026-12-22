import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clock, Play, Star } from 'lucide-react';
import { MediaImage } from './MediaImage';
import type { Anime, DayOfWeek, WatchEntry } from '../types/anime';

interface ScheduleViewProps {
  catalog: Anime[];
  watchlist: Record<string, WatchEntry>;
  onWatch: (anime: Anime, episodeNumber?: number) => void;
  accentHex: string;
}

const DAYS: ('All' | DayOfWeek)[] = ['All', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_INDEX: Record<DayOfWeek, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getTodayDayOfWeek(now: Date): DayOfWeek {
  const map: DayOfWeek[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return map[now.getDay()];
}

function getNextAiringDiffMs(day: DayOfWeek, timeStr: string | undefined, now: Date): number {
  const targetDay = DAY_INDEX[day];
  const [rawH, rawM] = (timeStr || '21:00').split(':').map((n) => parseInt(n, 10));
  const hour = Number.isFinite(rawH) ? Math.min(23, Math.max(0, rawH)) : 21;
  const minute = Number.isFinite(rawM) ? Math.min(59, Math.max(0, rawM)) : 0;

  const candidate = new Date(now);
  candidate.setHours(hour, minute, 0, 0);

  let dayDiff = (targetDay - now.getDay() + 7) % 7;
  if (dayDiff === 0 && candidate.getTime() <= now.getTime()) {
    dayDiff = 7;
  }
  candidate.setDate(candidate.getDate() + dayDiff);

  return Math.max(0, candidate.getTime() - now.getTime());
}

function formatCountdown(diffMs: number): string {
  const totalMinutes = Math.floor(diffMs / 60000);
  if (totalMinutes <= 1) return 'airing soon';
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) return `in ${days}d ${hours}h`;
  if (hours > 0) return `in ${hours}h ${minutes}m`;
  return `in ${minutes}m`;
}

export function ScheduleView({ catalog, watchlist, onWatch, accentHex }: ScheduleViewProps) {
  const [selectedDay, setSelectedDay] = useState<'All' | DayOfWeek>('All');
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const today = getTodayDayOfWeek(now);

  const scheduled = useMemo(() => {
    const items = catalog
      .filter((a) => Boolean(a.airingDay))
      .map((anime) => ({
        anime,
        diffMs: getNextAiringDiffMs(anime.airingDay as DayOfWeek, anime.airingTime, now),
      }))
      .sort((a, b) => a.diffMs - b.diffMs);

    if (selectedDay === 'All') return items;
    return items.filter(({ anime }) => anime.airingDay === selectedDay);
  }, [catalog, selectedDay, now]);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Airing Schedule
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            Weekly broadcast times with live countdowns to the next episode
          </p>
        </div>
        <div className="inline-flex w-fit items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:text-zinc-300">
          <CalendarDays className="h-3.5 w-3.5" style={{ color: accentHex }} />
          <span>Today: {today}</span>
        </div>
      </div>

      {/* Day Filter Bar */}
      <div className="no-scrollbar mt-6 flex items-center gap-2 overflow-x-auto pb-2">
        {DAYS.map((day) => {
          const active = selectedDay === day;
          const isToday = day === today;
          const count =
            day === 'All'
              ? catalog.filter((a) => a.airingDay).length
              : catalog.filter((a) => a.airingDay === day).length;
          return (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDay(day)}
              className={`relative inline-flex whitespace-nowrap shrink-0 items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-all ${
                active
                  ? 'border-transparent text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:text-slate-950 dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:text-zinc-300 dark:hover:border-white/20 dark:hover:text-white'
              }`}
              style={
                active
                  ? { backgroundColor: accentHex, boxShadow: `0 0 14px ${accentHex}44` }
                  : undefined
              }
            >
              <span>{day}</span>
              {isToday && !active && (
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: accentHex }}
                  aria-label="Today"
                />
              )}
              <span className="tabular-nums opacity-75">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Schedule List */}
      <div className="mt-6 space-y-3">
        {scheduled.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center dark:border-white/[0.09] dark:bg-[#0d0f1a]">
            <p className="text-sm text-slate-600 dark:text-zinc-300">
              No simulcasts scheduled for {selectedDay}.
            </p>
          </div>
        ) : (
          scheduled.map(({ anime, diffMs }) => {
            const entry = watchlist[anime.id];
            const nextEp = Math.min(
              (entry?.watchedEpisodes.length || 0) + 1,
              anime.episodes.length || 1
            );
            const countdownText = formatCountdown(diffMs);
            const isSoon = diffMs < 24 * 60 * 60 * 1000;
            const isToday = anime.airingDay === today;

            return (
              <div
                key={anime.id}
                className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-slate-300 dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none dark:hover:border-white/20 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <MediaImage
                    src={anime.coverImage}
                    alt={anime.title}
                    fallbackTitle={anime.title}
                    accentColor={anime.accentColor}
                    className="h-20 w-14 shrink-0 rounded-lg object-cover ring-1 ring-white/10"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-900 tabular-nums dark:text-white">
                        <Clock className="h-3.5 w-3.5" style={{ color: accentHex }} />
                        {anime.airingDay} · {anime.airingTime || '21:00'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold tabular-nums ${
                          isSoon || isToday
                            ? 'text-[#ff2e63]'
                            : 'text-violet-600 dark:text-violet-400'
                        }`}
                      >
                        Ep {nextEp} airing {countdownText}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-amber-500 tabular-nums dark:text-amber-400">
                        <Star className="h-3 w-3 fill-amber-400" />
                        {anime.score.toFixed(1)}
                      </span>
                    </div>
                    <h2 className="mt-1 truncate font-display text-lg font-bold text-slate-900 dark:text-white">
                      {anime.title}
                    </h2>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-zinc-400">
                      {anime.studio} · {anime.audioTracks.slice(0, 3).join(' · ')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onWatch(anime, nextEp)}
                    className="inline-flex min-h-[40px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-transform active:scale-[0.98]"
                    style={{
                      backgroundColor: accentHex,
                      boxShadow: `0 0 16px ${accentHex}33`,
                    }}
                  >
                    <Play className="h-3.5 w-3.5 fill-white" />
                    Watch Ep {nextEp}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
