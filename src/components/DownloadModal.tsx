import { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  Download,
  FileJson,
  Film,
  ImageDown,
  LayoutTemplate,
  Loader2,
  X,
} from 'lucide-react';
import { MediaImage } from './MediaImage';
import {
  buildSafeSlug,
  downloadEpisodeCard,
  downloadEpisodePack,
  downloadRemoteMedia,
  formatBytes,
  isHttpUrl,
} from '../services/downloadService';
import type {
  Anime,
  AudioTrack,
  BrandSettings,
  DownloadRecord,
  Episode,
} from '../types/anime';

interface DownloadModalProps {
  open: boolean;
  onClose: () => void;
  anime: Anime;
  episode?: Episode;
  audioTrack: AudioTrack;
  brand: BrandSettings;
  isSavedInLibrary: boolean;
  onRecordDownload: (record: Omit<DownloadRecord, 'id' | 'downloadedAt'>) => void;
  onNotify: (msg: string) => void;
}

type ActiveAction = 'video' | 'image' | 'card' | 'metadata' | null;

export function DownloadModal({
  open,
  onClose,
  anime,
  episode,
  audioTrack,
  brand,
  isSavedInLibrary,
  onRecordDownload,
  onNotify,
}: DownloadModalProps) {
  const [customUrl, setCustomUrl] = useState(episode?.videoUrl || '');
  const [activeAction, setActiveAction] = useState<ActiveAction>(null);
  const [progressText, setProgressText] = useState('');
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [doneMsg, setDoneMsg] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const epNum = episode?.number ?? 1;
  const epTitle = episode?.title || `Episode ${epNum}`;
  const slug = buildSafeSlug(anime.title);

  useEffect(() => {
    if (open) {
      setCustomUrl(episode?.videoUrl || '');
      setActiveAction(null);
      setProgressText('');
      setProgressPct(null);
      setErrorMsg('');
      setDoneMsg('');
    } else {
      abortRef.current?.abort();
      abortRef.current = null;
    }
  }, [open, anime.id, episode?.id, episode?.videoUrl]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (!open) return null;

  const handleVideoDownload = async () => {
    const targetUrl = customUrl.trim();
    if (!targetUrl) {
      setErrorMsg('Paste a direct video link (.mp4 or .webm) first, or use the artwork/guide downloads below.');
      return;
    }
    if (!isHttpUrl(targetUrl)) {
      setErrorMsg('Please enter a valid http:// or https:// video URL.');
      return;
    }

    setErrorMsg('');
    setDoneMsg('');
    setActiveAction('video');
    setProgressPct(null);
    setProgressText('Connecting to media host...');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const desired = `${slug}-ep${epNum}.mp4`;
      const result = await downloadRemoteMedia(targetUrl, desired, {
        signal: controller.signal,
        onProgress: ({ loadedBytes, totalBytes, percent }) => {
          setProgressPct(percent);
          if (totalBytes > 0) {
            setProgressText(`${formatBytes(loadedBytes)} / ${formatBytes(totalBytes)}`);
          } else {
            setProgressText(`Downloaded ${formatBytes(loadedBytes)}`);
          }
        },
      });

      onRecordDownload({
        animeId: anime.id,
        animeTitle: anime.title,
        coverImage: anime.coverImage,
        accentColor: anime.accentColor,
        episodeNumber: epNum,
        episodeTitle: epTitle,
        audioTrack,
        kind: 'video',
        fileName: result.fileName,
        sourceUrl: targetUrl,
        sizeBytes: result.sizeBytes,
      });

      const msg = result.usedNativeStream
        ? `Started download: ${result.fileName}`
        : `Downloaded ${result.fileName} (${formatBytes(result.sizeBytes)})`;
      setDoneMsg(msg);
      onNotify(msg);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setErrorMsg('Download cancelled.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to download this video file.');
      }
    } finally {
      setActiveAction(null);
      abortRef.current = null;
    }
  };

  const handlePosterDownload = async () => {
    const imgUrl = anime.bannerImage || anime.coverImage;
    if (!imgUrl) return;
    setErrorMsg('');
    setDoneMsg('');
    setActiveAction('image');
    setProgressPct(null);
    setProgressText('Downloading artwork...');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await downloadRemoteMedia(imgUrl, `${slug}-ep${epNum}-artwork.jpg`, {
        signal: controller.signal,
      });
      onRecordDownload({
        animeId: anime.id,
        animeTitle: anime.title,
        coverImage: anime.coverImage,
        accentColor: anime.accentColor,
        episodeNumber: epNum,
        episodeTitle: epTitle,
        audioTrack,
        kind: 'image',
        fileName: result.fileName,
        sourceUrl: imgUrl,
        sizeBytes: result.sizeBytes,
      });
      setDoneMsg(`Saved artwork: ${result.fileName}`);
      onNotify(`Downloaded ${result.fileName}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to download artwork.');
    } finally {
      setActiveAction(null);
      abortRef.current = null;
    }
  };

  const handleCardDownload = async () => {
    setErrorMsg('');
    setDoneMsg('');
    setActiveAction('card');
    setProgressPct(null);
    setProgressText('Rendering PNG episode card...');

    try {
      const result = await downloadEpisodeCard(anime, episode, audioTrack, brand.accentHex);
      onRecordDownload({
        animeId: anime.id,
        animeTitle: anime.title,
        coverImage: anime.coverImage,
        accentColor: anime.accentColor,
        episodeNumber: epNum,
        episodeTitle: epTitle,
        audioTrack,
        kind: 'card',
        fileName: result.fileName,
        sizeBytes: result.sizeBytes,
      });
      setDoneMsg(`Saved episode card: ${result.fileName}`);
      onNotify(`Downloaded ${result.fileName}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not render episode card.');
    } finally {
      setActiveAction(null);
    }
  };

  const handleGuideDownload = () => {
    setErrorMsg('');
    setDoneMsg('');
    setActiveAction('metadata');
    try {
      const result = downloadEpisodePack(anime, episode, audioTrack);
      onRecordDownload({
        animeId: anime.id,
        animeTitle: anime.title,
        coverImage: anime.coverImage,
        accentColor: anime.accentColor,
        episodeNumber: epNum,
        episodeTitle: epTitle,
        audioTrack,
        kind: 'metadata',
        fileName: result.fileName,
        sizeBytes: result.sizeBytes,
      });
      setDoneMsg(`Saved episode guide: ${result.fileName}`);
      onNotify(`Downloaded ${result.fileName}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not export episode guide.');
    } finally {
      setActiveAction(null);
    }
  };

  const handleSaveToQueue = () => {
    onRecordDownload({
      animeId: anime.id,
      animeTitle: anime.title,
      coverImage: anime.coverImage,
      accentColor: anime.accentColor,
      episodeNumber: epNum,
      episodeTitle: epTitle,
      audioTrack,
      kind: 'offline-queue',
      fileName: `${anime.title} · Ep ${epNum}`,
      sourceUrl: episode?.videoUrl || customUrl.trim() || undefined,
    });
    setDoneMsg(`Saved Ep ${epNum} to your Downloads shelf.`);
    onNotify(`Saved Ep ${epNum} to Downloads`);
  };

  const isBusy = activeAction !== null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-md dark:bg-black/75"
      onClick={() => !isBusy && onClose()}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#101018]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="download-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/[0.06]">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{ backgroundColor: `${brand.accentHex}20`, color: brand.accentHex }}
            >
              <Download className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="download-modal-title"
                className="font-display text-base font-bold text-slate-900 dark:text-white"
              >
                Download Episode
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                {anime.title} · Ep {epNum} ({audioTrack})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
            aria-label="Close download modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[78vh] space-y-4 overflow-y-auto px-5 py-5">
          {/* Episode Summary Strip */}
          <div className="flex items-center gap-3.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/[0.06] dark:bg-[#161622]">
            <MediaImage
              src={anime.coverImage}
              alt={anime.title}
              fallbackTitle={anime.title}
              accentColor={anime.accentColor}
              className="h-16 w-12 shrink-0 rounded-lg object-cover"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                Ep {epNum} · {epTitle}
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                {episode?.durationMinutes || anime.durationMinutes} min · {anime.studio} · {audioTrack}
              </div>
              <div className="mt-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                {episode?.videoUrl
                  ? 'Direct video file linked & ready to download'
                  : 'No direct video URL attached yet — paste one below or save pack'}
              </div>
            </div>
          </div>

          {/* Direct Video Download Section */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/[0.08] dark:bg-[#14141f]">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
              <Film className="h-4 w-4" style={{ color: brand.accentHex }} />
              Direct Video File (.mp4 / .webm)
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-zinc-400">
              {episode?.videoUrl
                ? 'Stream this episode directly to your device with live download progress.'
                : 'Attach a direct video URL (.mp4, .webm, .mkv) to download it straight to your device.'}
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://example.com/episode.mp4"
                disabled={isBusy}
                className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none disabled:opacity-60 dark:border-white/15 dark:bg-[#0b0b12] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-white/35"
              />
              {activeAction === 'video' ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl border border-rose-300 bg-rose-50 px-4 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300"
                >
                  Cancel
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleVideoDownload}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white shadow-sm transition-transform active:scale-[0.98] disabled:opacity-60"
                  style={{ backgroundColor: brand.accentHex }}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Video
                </button>
              )}
            </div>

            {isBusy && (
              <div className="mt-3 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-zinc-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    {progressText}
                  </span>
                  {progressPct !== null && (
                    <span className="font-mono tabular-nums">{progressPct}%</span>
                  )}
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                  <div
                    className="h-full rounded-full transition-all duration-150"
                    style={{
                      width: `${progressPct !== null ? progressPct : 45}%`,
                      backgroundColor: brand.accentHex,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Instant Working Downloads */}
          <div>
            <div className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
              Instant Downloads
            </div>
            <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={handleCardDownload}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60 dark:border-white/[0.08] dark:bg-[#161622] dark:hover:border-white/20 dark:hover:bg-[#1b1b29]"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-500/12 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300">
                  <LayoutTemplate className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Episode Card (.png)
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
                    Shareable HD summary
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={handlePosterDownload}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60 dark:border-white/[0.08] dark:bg-[#161622] dark:hover:border-white/20 dark:hover:bg-[#1b1b29]"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/12 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300">
                  <ImageDown className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Cover Artwork (.jpg)
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
                    Full banner image
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={handleGuideDownload}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60 dark:border-white/[0.08] dark:bg-[#161622] dark:hover:border-white/20 dark:hover:bg-[#1b1b29]"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/12 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300">
                  <FileJson className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Episode Guide (.json)
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
                    Metadata & details
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={handleSaveToQueue}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60 dark:border-white/[0.08] dark:bg-[#161622] dark:hover:border-white/20 dark:hover:bg-[#1b1b29]"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300">
                  <BookmarkPlus className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {isSavedInLibrary ? 'Update in Downloads' : 'Save to Downloads'}
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
                    Bookmark for quick access
                  </div>
                </div>
              </button>
            </div>
          </div>

          {errorMsg && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {errorMsg}
            </p>
          )}
          {doneMsg && (
            <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {doneMsg}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
