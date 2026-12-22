import { useMemo, useState } from 'react';
import {
  Bookmark,
  Download,
  FileJson,
  Film,
  ImageDown,
  LayoutTemplate,
  Play,
  Trash2,
} from 'lucide-react';
import { MediaImage } from './MediaImage';
import {
  buildSafeSlug,
  downloadEpisodeCard,
  downloadEpisodePack,
  downloadRemoteMedia,
  formatBytes,
} from '../services/downloadService';
import type { Anime, BrandSettings, DownloadKind, DownloadRecord } from '../types/anime';

interface DownloadsViewProps {
  downloads: DownloadRecord[];
  catalog: Anime[];
  brand: BrandSettings;
  onPlay: (anime: Anime, episodeNumber?: number) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  onExplore: () => void;
  onNotify: (msg: string) => void;
}

const KIND_META: Record<
  DownloadKind,
  { label: string; Icon: typeof Film; badgeClass: string }
> = {
  video: {
    label: 'Video',
    Icon: Film,
    badgeClass:
      'bg-rose-500/12 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300',
  },
  card: {
    label: 'Card PNG',
    Icon: LayoutTemplate,
    badgeClass:
      'bg-violet-500/12 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300',
  },
  image: {
    label: 'Artwork',
    Icon: ImageDown,
    badgeClass:
      'bg-sky-500/12 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300',
  },
  metadata: {
    label: 'Guide JSON',
    Icon: FileJson,
    badgeClass:
      'bg-amber-500/12 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300',
  },
  'offline-queue': {
    label: 'Saved',
    Icon: Bookmark,
    badgeClass:
      'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300',
  },
};

function formatDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function DownloadsView({
  downloads,
  catalog,
  brand,
  onPlay,
  onRemove,
  onClearAll,
  onExplore,
  onNotify,
}: DownloadsViewProps) {
  const [filterKind, setFilterKind] = useState<'all' | DownloadKind>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (filterKind === 'all') return downloads;
    return downloads.filter((d) => d.kind === filterKind);
  }, [downloads, filterKind]);

  const totalBytes = useMemo(
    () => downloads.reduce((sum, item) => sum + (item.sizeBytes || 0), 0),
    [downloads]
  );

  const handleRedownload = async (item: DownloadRecord) => {
    const anime = catalog.find((a) => a.id === item.animeId);
    const episode = anime?.episodes.find((e) => e.number === item.episodeNumber);
    setBusyId(item.id);
    try {
      if ((item.kind === 'video' || item.kind === 'image') && item.sourceUrl) {
        const res = await downloadRemoteMedia(item.sourceUrl, item.fileName);
        onNotify(`Downloaded ${res.fileName}`);
      } else if (item.kind === 'card' && anime) {
        const res = await downloadEpisodeCard(
          anime,
          episode,
          item.audioTrack,
          brand.accentHex
        );
        onNotify(`Downloaded ${res.fileName}`);
      } else if (item.kind === 'metadata' && anime) {
        const res = downloadEpisodePack(anime, episode, item.audioTrack);
        onNotify(`Downloaded ${res.fileName}`);
      } else if (item.sourceUrl) {
        const res = await downloadRemoteMedia(
          item.sourceUrl,
          `${buildSafeSlug(item.animeTitle)}-ep${item.episodeNumber}.mp4`
        );
        onNotify(`Downloaded ${res.fileName}`);
      } else {
        onNotify('Open the episode to choose a download format.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Downloads
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            {downloads.length === 0
              ? 'Save episode videos, HD summary cards, artwork, and guides for quick access.'
              : `${downloads.length} saved item${downloads.length === 1 ? '' : 's'}${
                  totalBytes > 0 ? ` · ${formatBytes(totalBytes)} downloaded` : ''
                }`}
          </p>
        </div>

        {downloads.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onClearAll();
              onNotify('Cleared download history');
            }}
            className="inline-flex h-9 w-fit items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear All
          </button>
        )}
      </div>

      {/* Filter Strip */}
      {downloads.length > 0 && (
        <div className="no-scrollbar mt-6 flex items-center gap-2 overflow-x-auto pb-1">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'video', label: 'Videos' },
              { id: 'card', label: 'Cards' },
              { id: 'image', label: 'Artwork' },
              { id: 'metadata', label: 'Guides' },
              { id: 'offline-queue', label: 'Saved' },
            ] as const
          ).map((tab) => {
            const active = filterKind === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterKind(tab.id)}
                className={`whitespace-nowrap shrink-0 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-transparent text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#11111a] dark:text-zinc-400 dark:hover:text-white'
                }`}
                style={active ? { backgroundColor: brand.accentHex } : undefined}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* List or Empty State */}
      {filtered.length === 0 ? (
        <div className="mt-8 flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center shadow-sm dark:border-white/[0.08] dark:bg-[#11111a] dark:shadow-none">
          <span
            className="flex h-14 w-14 items-center justify-center rounded-2xl"
            style={{ backgroundColor: `${brand.accentHex}1c`, color: brand.accentHex }}
          >
            <Download className="h-6 w-6" />
          </span>
          <h2 className="mt-4 font-display text-lg font-bold text-slate-900 dark:text-white">
            {downloads.length === 0 ? 'No downloads yet' : 'No matching items'}
          </h2>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
            Open any anime episode and click the Download button to save video files, artwork,
            HD episode cards, or episode guides.
          </p>
          <button
            type="button"
            onClick={onExplore}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl px-5 text-xs font-semibold text-white shadow-sm"
            style={{ backgroundColor: brand.accentHex }}
          >
            Browse Anime
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((item) => {
            const meta = KIND_META[item.kind];
            const Icon = meta.Icon;
            const anime = catalog.find((a) => a.id === item.animeId);
            const canRedownload =
              item.kind !== 'offline-queue' || Boolean(item.sourceUrl);

            return (
              <div
                key={item.id}
                className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm transition-colors hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#11111a] dark:shadow-none dark:hover:border-white/20"
              >
                <MediaImage
                  src={item.coverImage}
                  alt={item.animeTitle}
                  fallbackTitle={item.animeTitle}
                  accentColor={item.accentColor}
                  className="h-20 w-14 shrink-0 rounded-xl object-cover"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                    >
                      <Icon className="h-3 w-3" />
                      {meta.label}
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                      {formatDate(item.downloadedAt)}
                    </span>
                  </div>

                  <h3 className="mt-1 truncate text-sm font-bold text-slate-900 dark:text-white">
                    {item.animeTitle}
                  </h3>
                  <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                    Ep {item.episodeNumber} · {item.episodeTitle} · {item.audioTrack}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-400 dark:text-zinc-500">
                    {item.fileName}
                    {item.sizeBytes ? ` · ${formatBytes(item.sizeBytes)}` : ''}
                  </p>
                </div>

                <div className="flex shrink-0 flex-col gap-1.5 sm:flex-row">
                  {anime && (
                    <button
                      type="button"
                      onClick={() => onPlay(anime, item.episodeNumber)}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/10 dark:bg-[#171724] dark:text-zinc-200 dark:hover:bg-white/10"
                      title="Open episode"
                      aria-label={`Play ${item.animeTitle} episode ${item.episodeNumber}`}
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                    </button>
                  )}
                  {canRedownload && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleRedownload(item)}
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-white transition-transform active:scale-95 disabled:opacity-60"
                      style={{ backgroundColor: brand.accentHex }}
                      title="Download again"
                      aria-label={`Download ${item.fileName} again`}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemove(item.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-400 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-white/10 dark:bg-[#171724] dark:text-zinc-500 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                    title="Remove from downloads"
                    aria-label={`Remove ${item.fileName}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
