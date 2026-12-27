import { useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FastForward,
  Heart,
  LightbulbOff,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  Server,
  SlidersHorizontal,
  Star,
  Sun,
  SunDim,
  SunMedium,
  ThumbsUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DownloadModal } from './DownloadModal';
import { MediaImage } from './MediaImage';
import { extractOkRuVideoId, getVideoSourceBadge, parseVideoSource } from '../utils/videoSource';
import type {
  Anime,
  AudioTrack,
  BrandSettings,
  CommentItem,
  DownloadRecord,
  Episode,
  WatchEntry,
  WatchStatus,
} from '../types/anime';

interface PlayerViewProps {
  anime: Anime;
  initialEpisode?: number;
  entry?: WatchEntry;
  comments: CommentItem[];
  catalog: Anime[];
  brand: BrandSettings;
  onBack: () => void;
  onSelectAnime: (anime: Anime, episodeNumber?: number) => void;
  onSetStatus: (animeId: string, status: WatchStatus | null) => void;
  onToggleFavorite: (animeId: string) => void;
  onUpdateProgress: (
    animeId: string,
    episodeNumber: number,
    progressSeconds: number,
    durationSeconds: number,
    audioTrack?: AudioTrack,
    markWatched?: boolean
  ) => void;
  onToggleEpisodeWatched: (animeId: string, episodeNumber: number) => void;
  onAddComment: (
    animeId: string,
    content: string,
    episodeNumber?: number,
    isSpoiler?: boolean
  ) => void;
  onToggleCommentLike: (commentId: string) => void;
  downloads: DownloadRecord[];
  onRecordDownload: (record: Omit<DownloadRecord, 'id' | 'downloadedAt'>) => void;
  onNotify: (msg: string) => void;
}

type DetailTab = 'watch' | 'overview' | 'characters' | 'comments';
const EPISODE_RANGE_SIZE = 25;
const MIN_BRIGHTNESS = 0.25;
const MAX_BRIGHTNESS = 1;
const BRIGHTNESS_DEADZONE_PX = 10;
const CONTROLS_AUTOHIDE_MS = 2800;

interface OkRuQualityOption {
  quality: string;
  label: string;
  url: string;
}

interface OkRuStreamData {
  hlsUrl: string | null;
  qualities: OkRuQualityOption[];
}

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends HTMLDivElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface WebkitVideoElement extends HTMLVideoElement {
  webkitEnterFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
}

async function lockLandscapeOrientation(): Promise<void> {
  if (typeof window === 'undefined' || !window.screen?.orientation) return;
  const orientation = window.screen.orientation;
  if (typeof orientation.lock !== 'function') return;
  try {
    await orientation.lock('landscape');
  } catch {
    // Orientation lock is only supported on compatible mobile devices/PWAs in fullscreen.
  }
}

function unlockScreenOrientation(): void {
  if (typeof window === 'undefined' || !window.screen?.orientation) return;
  const orientation = window.screen.orientation;
  if (typeof orientation.unlock !== 'function') return;
  try {
    orientation.unlock();
  } catch {
    // Ignore unsupported unlock calls on desktop browsers.
  }
}

function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as FullscreenDocument;
  return doc.fullscreenElement || doc.webkitFullscreenElement || null;
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function PlayerView({
  anime,
  initialEpisode,
  entry,
  comments,
  catalog,
  brand,
  onBack,
  onSelectAnime,
  onSetStatus,
  onToggleFavorite,
  onUpdateProgress,
  onToggleEpisodeWatched,
  onAddComment,
  onToggleCommentLike,
  downloads,
  onRecordDownload,
  onNotify,
}: PlayerViewProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('watch');
  const [currentEpNum, setCurrentEpNum] = useState<number>(
    initialEpisode || entry?.currentEpisode || 1
  );
  const [epQuery, setEpQuery] = useState('');
  const [epRangeIndex, setEpRangeIndex] = useState(0);
  const [activeServer, setActiveServer] = useState<1 | 2>(1);
  const [audioTrack, setAudioTrack] = useState<AudioTrack>(
    entry?.audioTrack || anime.audioTracks[0] || brand.defaultAudio
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(
    entry && entry.currentEpisode === (initialEpisode || entry.currentEpisode)
      ? entry.progressSeconds
      : 0
  );
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [brightness, setBrightness] = useState(1);
  const [showBrightnessHud, setShowBrightnessHud] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [autoNext, setAutoNext] = useState(true);
  const [lightsOff, setLightsOff] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [postAsSpoiler, setPostAsSpoiler] = useState(false);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [downloadTargetEp, setDownloadTargetEp] = useState<Episode | null>(null);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [okruLoading, setOkruLoading] = useState(false);
  const [okruStream, setOkruStream] = useState<OkRuStreamData | null>(null);
  const [okruRetryNonce, setOkruRetryNonce] = useState(0);
  const [useOkruEmbedFallback, setUseOkruEmbedFallback] = useState(false);
  const [selectedQuality, setSelectedQuality] = useState<string>('auto');
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [hlsLevels, setHlsLevels] = useState<{ index: number; label: string }[]>([]);
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [controlsVisible, setControlsVisible] = useState(true);

  const playerBoxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const brightnessRef = useRef(1);
  const hudHideTimerRef = useRef<number | null>(null);
  const controlsHideTimerRef = useRef<number | null>(null);
  const pendingResumeTimeRef = useRef<number | null>(null);
  const pendingAutoPlayRef = useRef<boolean>(false);
  const brightnessGestureRef = useRef<{
    startX: number;
    startY: number;
    startBrightness: number;
    locked: boolean;
  } | null>(null);

  // Reset when switching anime or initial episode
  useEffect(() => {
    const nextEp = initialEpisode || entry?.currentEpisode || 1;
    setCurrentEpNum(nextEp);
    setAudioTrack(entry?.audioTrack || anime.audioTracks[0] || brand.defaultAudio);
    setCurrentTime(entry?.currentEpisode === nextEp ? entry.progressSeconds : 0);
    setIsPlaying(autoPlay);
    setActiveTab('watch');
    setActiveServer(1);
    setStreamError(null);
    setOkruStream(null);
    setUseOkruEmbedFallback(false);
    setSelectedQuality('auto');
    setQualityMenuOpen(false);
    setHlsLevels([]);
    setVideoDuration(null);
    setControlsVisible(true);
    const epIdx = Math.max(
      0,
      anime.episodes.findIndex((e) => e.number === nextEp)
    );
    setEpRangeIndex(Math.floor(epIdx / EPISODE_RANGE_SIZE));
  }, [anime.id, initialEpisode]);

  const currentEpisode = useMemo(
    () => anime.episodes.find((e) => e.number === currentEpNum) || anime.episodes[0],
    [anime.episodes, currentEpNum]
  );

  const hasServer2 = Boolean(currentEpisode?.server2Url);
  const selectedStreamUrl =
    activeServer === 2 && currentEpisode?.server2Url
      ? currentEpisode.server2Url
      : currentEpisode?.videoUrl;

  const parsedSource = useMemo(
    () => parseVideoSource(selectedStreamUrl),
    [selectedStreamUrl]
  );

  const isOkRu = parsedSource.kind === 'okru';
  const okruVideoId = useMemo(
    () => (isOkRu && parsedSource.url ? extractOkRuVideoId(parsedSource.url) : null),
    [isOkRu, parsedSource.url]
  );
  const isOkRuEmbedActive = Boolean(isOkRu && useOkruEmbedFallback && okruVideoId);
  const isHtml5Video =
    (parsedSource.kind === 'mp4' || parsedSource.kind === 'hls' || isOkRu) && !isOkRuEmbedActive;
  const isEmbedFrame = parsedSource.kind === 'gdrive' || parsedSource.kind === 'iframe' || isOkRuEmbedActive;
  const hasRealMedia = isHtml5Video || isEmbedFrame;

  const fallbackDurationSeconds =
    (currentEpisode?.durationMinutes || anime.durationMinutes || 24) * 60;
  const durationSeconds =
    videoDuration && Number.isFinite(videoDuration) && videoDuration > 0
      ? videoDuration
      : fallbackDurationSeconds;

  const currentTimeRef = useRef(currentTime);
  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  // Resolve OK.ru video links via Cloudflare Pages Function / Express (/api/okru-stream)
  useEffect(() => {
    if (!isOkRu || !parsedSource.url || useOkruEmbedFallback) {
      if (!isOkRu || !parsedSource.url) setOkruStream(null);
      setOkruLoading(false);
      return;
    }

    const controller = new AbortController();
    setOkruLoading(true);
    setOkruStream(null);
    setStreamError(null);
    setHlsLevels([]);
    setQualityMenuOpen(false);
    setVideoDuration(null);

    fetch(`/api/okru-stream?url=${encodeURIComponent(parsedSource.url)}`, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          hlsUrl?: string | null;
          qualities?: OkRuQualityOption[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || `Failed to resolve OK.ru stream (HTTP ${res.status}).`);
        }
        const qualities = Array.isArray(data.qualities) ? data.qualities : [];
        const hlsUrl = typeof data.hlsUrl === 'string' && data.hlsUrl ? data.hlsUrl : null;
        if (!hlsUrl && qualities.length === 0) {
          throw new Error('No playable MP4 or HLS streams returned for this OK.ru video.');
        }
        setOkruStream({ hlsUrl, qualities });
        setSelectedQuality(hlsUrl ? 'auto' : qualities[0].quality);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setStreamError(
          err instanceof Error
            ? err.message
            : 'Unable to resolve OK.ru stream via /api/okru-stream.'
        );
        setIsPlaying(false);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setOkruLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [isOkRu, parsedSource.url, okruRetryNonce, useOkruEmbedFallback]);

  // Compute the concrete playback URL + kind for HTML5 <video> / hls.js
  const effectiveMedia = useMemo((): { kind: 'hls' | 'mp4' | 'none'; url: string } => {
    if (parsedSource.kind === 'hls') {
      return { kind: 'hls', url: parsedSource.url };
    }
    if (parsedSource.kind === 'mp4') {
      return { kind: 'mp4', url: parsedSource.url };
    }
    if (isOkRu && okruStream) {
      if (selectedQuality === 'auto' || selectedQuality.startsWith('hls:')) {
        if (okruStream.hlsUrl) return { kind: 'hls', url: okruStream.hlsUrl };
      }
      const match = okruStream.qualities.find((q) => q.quality === selectedQuality);
      if (match) return { kind: 'mp4', url: match.url };
      if (okruStream.hlsUrl) return { kind: 'hls', url: okruStream.hlsUrl };
      if (okruStream.qualities[0]) return { kind: 'mp4', url: okruStream.qualities[0].url };
    }
    return { kind: 'none', url: '' };
  }, [parsedSource.kind, parsedSource.url, isOkRu, okruStream, selectedQuality]);

  // Attach HLS.js for .m3u8 streams or direct src for MP4/WebM (including proxied OK.ru streams)
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!isOkRu) {
      setStreamError(null);
    }

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    setHlsLevels([]);

    if (!videoEl || !isHtml5Video || effectiveMedia.kind === 'none' || !effectiveMedia.url) {
      return;
    }

    const restorePlayback = () => {
      const resumeAt = pendingResumeTimeRef.current;
      if (resumeAt !== null && Number.isFinite(resumeAt) && resumeAt > 0) {
        try {
          videoEl.currentTime = resumeAt;
        } catch {
          // Ignore seek errors before metadata is ready
        }
        pendingResumeTimeRef.current = null;
      }
      if (pendingAutoPlayRef.current || isPlayingRef.current) {
        pendingAutoPlayRef.current = false;
        videoEl.play().catch(() => setIsPlaying(false));
      }
    };

    if (effectiveMedia.kind === 'hls') {
      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
        });
        hlsRef.current = hls;
        hls.loadSource(effectiveMedia.url);
        hls.attachMedia(videoEl);
        hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
          const levels = data.levels
            .map((lvl, index) => ({
              index,
              label: lvl.height ? `${lvl.height}p` : `Level ${index + 1}`,
            }))
            .sort((a, b) => parseInt(b.label, 10) - parseInt(a.label, 10));
          setHlsLevels(levels);
          restorePlayback();
        });
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (data.fatal) {
            if (isOkRu && okruStream?.qualities.length) {
              // Automatically fall back to highest direct proxied MP4 quality if HLS fails
              pendingResumeTimeRef.current = currentTimeRef.current;
              pendingAutoPlayRef.current = isPlayingRef.current;
              setSelectedQuality(okruStream.qualities[0].quality);
              return;
            }
            setStreamError('HLS stream failed to load. Try switching quality or Server 2.');
            setIsPlaying(false);
          }
        });
      } else if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
        videoEl.src = effectiveMedia.url;
        videoEl.addEventListener('loadedmetadata', restorePlayback, { once: true });
      } else if (isOkRu && okruStream?.qualities.length) {
        setSelectedQuality(okruStream.qualities[0].quality);
      } else {
        setStreamError('HLS playback is not supported in this browser.');
      }
    } else {
      videoEl.src = effectiveMedia.url;
      videoEl.addEventListener('loadedmetadata', restorePlayback, { once: true });
    }

    return () => {
      videoEl.removeEventListener('loadedmetadata', restorePlayback);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [isHtml5Video, isOkRu, effectiveMedia.kind, effectiveMedia.url, okruStream]);

  // Auto-hide overlay controls while playing after brief inactivity
  const revealControls = () => {
    setControlsVisible(true);
    if (controlsHideTimerRef.current !== null) {
      window.clearTimeout(controlsHideTimerRef.current);
      controlsHideTimerRef.current = null;
    }
    if (isPlayingRef.current && !qualityMenuOpen && !streamError && !okruLoading) {
      controlsHideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
        controlsHideTimerRef.current = null;
      }, CONTROLS_AUTOHIDE_MS);
    }
  };

  useEffect(() => {
    if (controlsHideTimerRef.current !== null) {
      window.clearTimeout(controlsHideTimerRef.current);
      controlsHideTimerRef.current = null;
    }
    if (!isPlaying || qualityMenuOpen || streamError || okruLoading || isEmbedFrame) {
      setControlsVisible(true);
      return;
    }
    controlsHideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
      controlsHideTimerRef.current = null;
    }, CONTROLS_AUTOHIDE_MS);
    return () => {
      if (controlsHideTimerRef.current !== null) {
        window.clearTimeout(controlsHideTimerRef.current);
        controlsHideTimerRef.current = null;
      }
    };
  }, [isPlaying, qualityMenuOpen, streamError, okruLoading, isEmbedFrame]);

  const handleSelectQuality = (nextQuality: string) => {
    setQualityMenuOpen(false);
    setStreamError(null);

    if (nextQuality.startsWith('hls:') && hlsRef.current) {
      const idx = Number(nextQuality.slice(4));
      if (!Number.isNaN(idx)) {
        hlsRef.current.currentLevel = idx;
        setSelectedQuality(nextQuality);
        return;
      }
    }

    if (nextQuality === 'auto' && hlsRef.current && effectiveMedia.kind === 'hls') {
      hlsRef.current.currentLevel = -1;
      setSelectedQuality('auto');
      return;
    }

    // Preserve current playback position when switching between HLS & MP4 streams
    pendingResumeTimeRef.current = currentTimeRef.current;
    pendingAutoPlayRef.current = isPlayingRef.current;
    setSelectedQuality(nextQuality);
  };

  // Simulated timer playback when no direct media URL is provided
  useEffect(() => {
    if (!isPlaying || hasRealMedia) return;
    const id = window.setInterval(() => {
      const next = currentTimeRef.current + 1;
      if (next >= durationSeconds) {
        onUpdateProgress(anime.id, currentEpNum, durationSeconds, durationSeconds, audioTrack, true);
        if (autoNext && currentEpNum < anime.episodes.length) {
          currentTimeRef.current = 0;
          setCurrentTime(0);
          setCurrentEpNum(currentEpNum + 1);
        } else {
          currentTimeRef.current = durationSeconds;
          setCurrentTime(durationSeconds);
          setIsPlaying(false);
        }
        return;
      }

      currentTimeRef.current = next;
      setCurrentTime(next);
      if (next % 15 === 0) {
        onUpdateProgress(anime.id, currentEpNum, next, durationSeconds, audioTrack, false);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [
    isPlaying,
    hasRealMedia,
    durationSeconds,
    autoNext,
    anime.id,
    anime.episodes.length,
    currentEpNum,
    audioTrack,
    onUpdateProgress,
  ]);

  // Sync real HTML5 video element playback & mute
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !isHtml5Video || effectiveMedia.kind === 'none' || !effectiveMedia.url) return;
    el.muted = isMuted;
    if (isPlaying) {
      el.play().catch(() => setIsPlaying(false));
    } else {
      el.pause();
    }
  }, [isPlaying, isMuted, isHtml5Video, effectiveMedia.kind, effectiveMedia.url]);

  const seekTo = (nextTime: number) => {
    const clamped = Math.max(0, Math.min(nextTime, durationSeconds));
    setCurrentTime(clamped);
    if (videoRef.current && isHtml5Video) {
      videoRef.current.currentTime = clamped;
    }
    onUpdateProgress(anime.id, currentEpNum, clamped, durationSeconds, audioTrack, false);
  };

  const selectEpisode = (epNum: number) => {
    setCurrentEpNum(epNum);
    setCurrentTime(0);
    setActiveServer(1);
    setStreamError(null);
    setUseOkruEmbedFallback(false);
    setIsPlaying(true);
    onUpdateProgress(anime.id, epNum, 0, durationSeconds, audioTrack, false);
    const epIdx = anime.episodes.findIndex((e) => e.number === epNum);
    if (epIdx >= 0) setEpRangeIndex(Math.floor(epIdx / EPISODE_RANGE_SIZE));
  };

  // Track fullscreen state and automatically lock/unlock screen orientation
  useEffect(() => {
    const syncFullscreen = () => {
      const active = Boolean(getFullscreenElement());
      setIsFullscreen(active);
      if (active) {
        void lockLandscapeOrientation();
      } else {
        unlockScreenOrientation();
      }
    };

    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
      unlockScreenOrientation();
    };
  }, []);

  const handleFullscreen = async () => {
    const el = playerBoxRef.current as FullscreenElement | null;
    if (!el) return;
    const doc = document as FullscreenDocument;

    if (getFullscreenElement()) {
      try {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // Ignore exit errors if browser already exited fullscreen.
      }
      unlockScreenOrientation();
      setIsFullscreen(false);
      return;
    }

    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen();
        await lockLandscapeOrientation();
        setIsFullscreen(true);
        return;
      }
      if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
        await lockLandscapeOrientation();
        setIsFullscreen(true);
        return;
      }
      // Fallback for iOS Safari where fullscreen is only exposed on <video>
      const videoEl = videoRef.current as WebkitVideoElement | null;
      if (videoEl && typeof videoEl.webkitEnterFullscreen === 'function') {
        videoEl.webkitEnterFullscreen();
        await lockLandscapeOrientation();
      }
    } catch {
      onNotify('Fullscreen is blocked or unsupported on this device.');
    }
  };

  // Vertical touch swipe gesture to adjust screen brightness inside the player
  useEffect(() => {
    const el = playerBoxRef.current;
    if (!el || activeTab !== 'watch' || isEmbedFrame) return;

    const clearHudTimer = () => {
      if (hudHideTimerRef.current !== null) {
        window.clearTimeout(hudHideTimerRef.current);
        hudHideTimerRef.current = null;
      }
    };

    const scheduleHudHide = () => {
      clearHudTimer();
      hudHideTimerRef.current = window.setTimeout(() => {
        setShowBrightnessHud(false);
        hudHideTimerRef.current = null;
      }, 900);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        brightnessGestureRef.current = null;
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, input, select, textarea, [role="slider"]')) {
        brightnessGestureRef.current = null;
        return;
      }
      const touch = e.touches[0];
      brightnessGestureRef.current = {
        startX: touch.clientX,
        startY: touch.clientY,
        startBrightness: brightnessRef.current,
        locked: false,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const gesture = brightnessGestureRef.current;
      if (!gesture || e.touches.length !== 1) return;

      const touch = e.touches[0];
      const dx = touch.clientX - gesture.startX;
      const dy = touch.clientY - gesture.startY;

      if (!gesture.locked) {
        if (Math.abs(dy) < BRIGHTNESS_DEADZONE_PX && Math.abs(dx) < BRIGHTNESS_DEADZONE_PX) {
          return;
        }
        if (Math.abs(dx) > Math.abs(dy)) {
          brightnessGestureRef.current = null;
          return;
        }
        gesture.locked = true;
        clearHudTimer();
        setShowBrightnessHud(true);
      }

      if (e.cancelable) e.preventDefault();

      const travel = Math.max(160, el.clientHeight);
      const delta = (-dy / travel) * (MAX_BRIGHTNESS - MIN_BRIGHTNESS);
      const next = Math.min(
        MAX_BRIGHTNESS,
        Math.max(MIN_BRIGHTNESS, Math.round((gesture.startBrightness + delta) * 100) / 100)
      );
      brightnessRef.current = next;
      setBrightness(next);
    };

    const onTouchEnd = () => {
      if (brightnessGestureRef.current?.locked) {
        scheduleHudHide();
      }
      brightnessGestureRef.current = null;
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      clearHudTimer();
    };
  }, [activeTab, isEmbedFrame]);

  // Episode range tabs (1-25, 26-50, etc. for long-running shows)
  const episodeRanges = useMemo(() => {
    const total = anime.episodes.length;
    if (total <= EPISODE_RANGE_SIZE) return [];
    const ranges: { index: number; label: string; start: number; end: number }[] = [];
    for (let i = 0; i < total; i += EPISODE_RANGE_SIZE) {
      const slice = anime.episodes.slice(i, i + EPISODE_RANGE_SIZE);
      ranges.push({
        index: ranges.length,
        label: `${slice[0].number}–${slice[slice.length - 1].number}`,
        start: i,
        end: i + EPISODE_RANGE_SIZE,
      });
    }
    return ranges;
  }, [anime.episodes]);

  const filteredEpisodes = useMemo(() => {
    const q = epQuery.trim().toLowerCase();
    if (q) {
      return anime.episodes.filter(
        (ep) =>
          ep.title.toLowerCase().includes(q) ||
          `ep ${ep.number}`.includes(q) ||
          String(ep.number) === q
      );
    }
    if (episodeRanges.length > 0) {
      const range = episodeRanges[epRangeIndex] || episodeRanges[0];
      return anime.episodes.slice(range.start, range.end);
    }
    return anime.episodes;
  }, [anime.episodes, epQuery, episodeRanges, epRangeIndex]);

  const recommendedAnime = useMemo(() => {
    return catalog
      .filter((item) => item.id !== anime.id)
      .map((item) => ({
        item,
        overlap: item.genres.filter((g) => anime.genres.includes(g)).length,
      }))
      .sort((a, b) => b.overlap - a.overlap || b.item.score - a.item.score)
      .slice(0, 6)
      .map((x) => x.item);
  }, [catalog, anime.id, anime.genres]);

  const animeComments = useMemo(
    () => comments.filter((c) => c.animeId === anime.id),
    [comments, anime.id]
  );

  const handleCommentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    onAddComment(anime.id, commentText, currentEpNum, postAsSpoiler);
    setCommentText('');
    setPostAsSpoiler(false);
  };

  const percentScore = Math.round(anime.score * 10);
  const progressPct = durationSeconds > 0 ? Math.min(100, (currentTime / durationSeconds) * 100) : 0;

  return (
    <div className="relative min-h-screen pb-14">
      {/* Lights Off Theater Dimmer */}
      {lightsOff && (
        <div
          className="fixed inset-0 z-30 bg-black/90 transition-opacity"
          onClick={() => setLightsOff(false)}
          aria-hidden="true"
        />
      )}

      {/* Top Blurred Backdrop */}
      <div className="relative w-full overflow-hidden">
        <div className="absolute inset-0 h-[360px] sm:h-[400px]">
          <MediaImage
            src={anime.bannerImage || anime.coverImage}
            alt={anime.title}
            fallbackTitle={anime.title}
            accentColor={anime.accentColor}
            loading="eager"
            className="h-full w-full scale-105 object-cover blur-[2px]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#f5f6fa] via-[#f5f6fa]/85 to-[#f5f6fa]/50 dark:from-[#06070d] dark:via-[#06070d]/78 dark:to-[#06070d]/45" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#f5f6fa]/90 via-[#f5f6fa]/60 to-[#f5f6fa]/25 dark:from-[#06070d]/90 dark:via-[#06070d]/55 dark:to-transparent" />
        </div>

        <div className="relative mx-auto max-w-[1440px] px-4 pt-5 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300/80 bg-white/80 px-3.5 py-2 text-xs font-medium text-slate-900 backdrop-blur-md transition-colors hover:bg-white dark:border-white/15 dark:bg-[#0d0f1a]/80 dark:text-white dark:hover:bg-white/15"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>

          {/* Anime Header Row */}
          <div className="mt-8 flex flex-col gap-5 sm:mt-14 sm:flex-row sm:items-end">
            <div className="w-28 shrink-0 overflow-hidden rounded-xl border border-slate-200/80 shadow-2xl dark:border-white/20 sm:w-36 lg:w-40">
              <MediaImage
                src={anime.coverImage}
                alt={anime.title}
                fallbackTitle={anime.title}
                accentColor={anime.accentColor}
                className="aspect-[2/3] w-full object-cover"
              />
            </div>

            <div className="min-w-0 flex-1 pb-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-700 dark:text-zinc-300">
                <span style={{ color: brand.accentHex }} className="font-bold">
                  Rank #{anime.rank || 1}
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-amber-500 tabular-nums dark:text-amber-400">
                  <Star className="h-3.5 w-3.5 fill-amber-400" />
                  {percentScore}% ({anime.score.toFixed(1)})
                </span>
                <span aria-hidden="true" className="text-slate-400 dark:text-zinc-500">·</span>
                <span>{anime.status}</span>
                <span aria-hidden="true" className="text-slate-400 dark:text-zinc-500">·</span>
                <span>{anime.format}</span>
                <span aria-hidden="true" className="text-slate-400 dark:text-zinc-500">·</span>
                <span className="tabular-nums">
                  {anime.format === 'MOVIE'
                    ? `${anime.durationMinutes}m`
                    : `${anime.totalEpisodes} Eps`}
                </span>
              </div>

              <h1 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-slate-900 [text-wrap:balance] dark:text-white sm:text-4xl">
                {anime.title}
              </h1>

              <p className="mt-1 text-xs text-slate-600 dark:text-zinc-300/90 sm:text-sm">
                {anime.studio}
                {anime.season ? ` · ${anime.season} ${anime.year}` : ` · ${anime.year}`}
                {anime.romajiTitle && anime.romajiTitle !== anime.title
                  ? ` · ${anime.romajiTitle}`
                  : ''}
              </p>

              {/* Status & Favorite Controls */}
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <select
                  value={entry?.status || ''}
                  onChange={(e) =>
                    onSetStatus(
                      anime.id,
                      (e.target.value || null) as WatchStatus | null
                    )
                  }
                  aria-label="Watchlist status"
                  className="h-10 min-w-[160px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-900 focus:border-slate-500 focus:outline-none dark:border-white/15 dark:bg-[#0d0f1a] dark:text-white dark:focus:border-white/35"
                >
                  <option value="">+ Add to List</option>
                  <option value="watching">Watching</option>
                  <option value="planned">Planned</option>
                  <option value="completed">Completed</option>
                  <option value="dropped">Dropped</option>
                </select>

                <button
                  type="button"
                  onClick={() => onToggleFavorite(anime.id)}
                  className={`inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-colors ${
                    entry?.favorited
                      ? 'border-[#ff2e63]/60 bg-[#ff2e63]/12 text-[#e11d53] dark:bg-[#ff2e63]/15 dark:text-[#ff7aa0]'
                      : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400 dark:border-white/15 dark:bg-[#0d0f1a] dark:text-zinc-200 dark:hover:border-white/30'
                  }`}
                >
                  <Heart
                    className={`h-3.5 w-3.5 ${
                      entry?.favorited ? 'fill-[#ff2e63] text-[#ff2e63]' : ''
                    }`}
                  />
                  {entry?.favorited ? 'Favorited' : 'Favorite'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDownloadTargetEp(currentEpisode || null);
                    setDownloadModalOpen(true);
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-semibold text-white shadow-sm transition-transform active:scale-[0.98]"
                  style={{ backgroundColor: brand.accentHex }}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
              </div>
            </div>
          </div>

          {/* Underline Tab Bar (natural scroll, never stuck awkwardly) */}
          <div className="no-scrollbar mt-7 flex items-center gap-6 overflow-x-auto border-b border-slate-200 dark:border-white/[0.09]">
            {(
              [
                { id: 'watch', label: 'Watch / Episodes' },
                { id: 'overview', label: 'Overview & Relations' },
                { id: 'characters', label: 'Characters & VAs' },
                { id: 'comments', label: `Comments (${animeComments.length})` },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative whitespace-nowrap shrink-0 pb-3 text-xs font-semibold transition-colors sm:text-sm ${
                    active
                      ? 'text-slate-950 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span
                      className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full"
                      style={{
                        backgroundColor: brand.accentHex,
                        boxShadow: `0 0 8px ${brand.accentHex}`,
                      }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tab Content */}
      <div className="mx-auto mt-6 max-w-[1440px] px-4 sm:px-6 lg:px-8">
        {activeTab === 'watch' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px] xl:grid-cols-[1fr_400px]">
            {/* Left: Locked 16:9 Player + Controls + Server/Audio Switcher */}
            <div className={lightsOff ? 'relative z-40' : ''}>
              <div
                ref={playerBoxRef}
                onMouseMove={() => {
                  if (!isEmbedFrame) revealControls();
                }}
                onMouseLeave={() => {
                  if (!isEmbedFrame && isPlaying && !qualityMenuOpen) {
                    setControlsVisible(false);
                  }
                }}
                className={`relative w-full overflow-hidden bg-black shadow-2xl ${
                  !isEmbedFrame ? 'touch-pan-x select-none' : ''
                } ${
                  isFullscreen
                    ? 'flex h-screen w-screen items-center justify-center rounded-none border-0'
                    : 'aspect-video rounded-2xl border border-white/[0.1]'
                }`}
              >
                {isEmbedFrame ? (
                  <iframe
                    key={
                      isOkRuEmbedActive && okruVideoId
                        ? `okru-embed-${okruVideoId}`
                        : `${parsedSource.kind}-${parsedSource.url}`
                    }
                    src={
                      isOkRuEmbedActive && okruVideoId
                        ? `https://ok.ru/videoembed/${okruVideoId}?autoplay=1`
                        : parsedSource.url
                    }
                    title={`${anime.title} Episode ${currentEpNum}`}
                    className="h-full w-full border-0 bg-black"
                    allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="no-referrer"
                    sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                  />
                ) : isHtml5Video ? (
                  <video
                    ref={videoRef}
                    poster={currentEpisode?.thumbnail || anime.bannerImage}
                    className="h-full w-full object-contain bg-black"
                    style={brightness !== 1 ? { filter: `brightness(${brightness})` } : undefined}
                    playsInline
                    controls={false}
                    onClick={() => {
                      if (!controlsVisible) {
                        revealControls();
                      } else {
                        setIsPlaying((p) => !p);
                        revealControls();
                      }
                    }}
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d) && d > 0) setVideoDuration(d);
                    }}
                    onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                    onError={() => {
                      setStreamError(
                        isOkRu
                          ? 'Stream playback failed. Try another quality or tap Retry.'
                          : 'Unable to play this video source. Try Server 2 or Download.'
                      );
                      setIsPlaying(false);
                    }}
                    onEnded={() => {
                      onUpdateProgress(
                        anime.id,
                        currentEpNum,
                        durationSeconds,
                        durationSeconds,
                        audioTrack,
                        true
                      );
                      if (autoNext && currentEpNum < anime.episodes.length) {
                        selectEpisode(currentEpNum + 1);
                      } else {
                        setIsPlaying(false);
                      }
                    }}
                  />
                ) : (
                  <div
                    className="h-full w-full"
                    style={brightness !== 1 ? { filter: `brightness(${brightness})` } : undefined}
                  >
                    <MediaImage
                      src={currentEpisode?.thumbnail || anime.bannerImage || anime.coverImage}
                      alt={`${anime.title} Episode ${currentEpNum}`}
                      fallbackTitle={anime.title}
                      accentColor={anime.accentColor}
                      loading="eager"
                      className={`h-full w-full object-cover transition-transform duration-700 ${
                        isPlaying ? 'animate-ambient-drift opacity-90' : 'opacity-80'
                      }`}
                    />
                  </div>
                )}

                {/* Non-embed overlay chrome (iframes keep their native controls unobstructed) */}
                {!isEmbedFrame && (
                  <>
                    <div
                      className={`pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/45 transition-opacity duration-200 ${
                        controlsVisible ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Top Overlay Info */}
                    <div
                      className={`absolute left-3 right-3 top-3 flex items-center justify-between gap-2 transition-opacity duration-200 sm:left-4 sm:right-4 sm:top-4 ${
                        controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
                      }`}
                    >
                      <span className="max-w-[68%] truncate rounded-lg bg-black/70 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">
                        Ep {currentEpNum} · {currentEpisode?.title || `Episode ${currentEpNum}`}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {brightness !== 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              brightnessRef.current = 1;
                              setBrightness(1);
                              setShowBrightnessHud(true);
                              if (hudHideTimerRef.current !== null) {
                                window.clearTimeout(hudHideTimerRef.current);
                              }
                              hudHideTimerRef.current = window.setTimeout(() => {
                                setShowBrightnessHud(false);
                                hudHideTimerRef.current = null;
                              }, 700);
                            }}
                            title="Tap to reset brightness to 100%"
                            aria-label={`Brightness ${Math.round(brightness * 100)}%, tap to reset`}
                            className="inline-flex items-center gap-1 rounded-md bg-black/70 px-2 py-1 text-[10px] font-bold text-amber-300 backdrop-blur-sm tabular-nums hover:bg-black/85"
                          >
                            <Sun className="h-3 w-3" />
                            {Math.round(brightness * 100)}%
                          </button>
                        )}
                        <span className="rounded-md bg-black/70 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white/90 backdrop-blur-sm">
                          {getVideoSourceBadge(parsedSource.kind)} · S{activeServer}
                        </span>
                      </div>
                    </div>

                    {/* Vertical Touch-Swipe Brightness HUD */}
                    {showBrightnessHud && (
                      <div
                        className="pointer-events-none absolute left-4 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-2 rounded-2xl border border-white/15 bg-black/75 px-3 py-3.5 text-white shadow-2xl backdrop-blur-md"
                        aria-live="polite"
                      >
                        {brightness < 0.5 ? (
                          <SunDim className="h-4 w-4 text-amber-300" />
                        ) : brightness < 0.85 ? (
                          <SunMedium className="h-4 w-4 text-amber-300" />
                        ) : (
                          <Sun className="h-4 w-4 text-amber-300" />
                        )}
                        <div className="relative h-24 w-1.5 overflow-hidden rounded-full bg-white/20">
                          <div
                            className="absolute bottom-0 left-0 right-0 rounded-full bg-amber-400 transition-[height] duration-75"
                            style={{
                              height: `${Math.round(
                                ((brightness - MIN_BRIGHTNESS) / (MAX_BRIGHTNESS - MIN_BRIGHTNESS)) *
                                  100
                              )}%`,
                            }}
                          />
                        </div>
                        <span className="font-mono text-[11px] font-bold tabular-nums">
                          {Math.round(brightness * 100)}%
                        </span>
                      </div>
                    )}

                    {/* Resolving OK.ru stream indicator */}
                    {okruLoading && !streamError && (
                      <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 rounded-2xl border border-white/10 bg-black/75 px-5 py-4 text-xs font-medium text-white backdrop-blur-md">
                        <Loader2 className="h-6 w-6 animate-spin text-white" />
                        Resolving direct OK.ru stream...
                      </div>
                    )}

                    {streamError && (
                      <div className="absolute inset-x-4 top-1/2 z-20 -translate-y-1/2 rounded-xl border border-rose-500/40 bg-black/85 p-4 text-center text-xs text-rose-200 backdrop-blur-md">
                        <AlertTriangle className="mx-auto mb-1.5 h-5 w-5 text-rose-400" />
                        <p>{streamError}</p>
                        <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                          {isOkRu && okruVideoId && (
                            <button
                              type="button"
                              onClick={() => {
                                setStreamError(null);
                                setUseOkruEmbedFallback(true);
                                setIsPlaying(true);
                              }}
                              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:opacity-90"
                              style={{ backgroundColor: brand.accentHex }}
                            >
                              Play via Direct Embed
                            </button>
                          )}
                          {isOkRu && (
                            <button
                              type="button"
                              onClick={() => {
                                setStreamError(null);
                                setUseOkruEmbedFallback(false);
                                setOkruRetryNonce((n) => n + 1);
                              }}
                              className="rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                            >
                              Retry Stream
                            </button>
                          )}
                          {hasServer2 && activeServer === 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                setStreamError(null);
                                setUseOkruEmbedFallback(false);
                                setActiveServer(2);
                              }}
                              className="rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                            >
                              Switch to Server 2
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Center Play/Pause Button */}
                    {!streamError && !okruLoading && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsPlaying((p) => !p);
                          revealControls();
                        }}
                        className={`absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-white shadow-2xl transition-all hover:scale-105 active:scale-95 sm:h-16 sm:w-16 ${
                          controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
                        }`}
                        style={{
                          backgroundColor: isPlaying ? 'rgba(0,0,0,0.45)' : brand.accentHex,
                        }}
                        aria-label={isPlaying ? 'Pause playback' : 'Start playback'}
                      >
                        {isPlaying ? (
                          <Pause className="h-6 w-6 fill-white sm:h-7 sm:w-7" />
                        ) : (
                          <Play className="ml-0.5 h-6 w-6 fill-white sm:h-7 sm:w-7" />
                        )}
                      </button>
                    )}

                    {/* Bottom Scrubber Bar + Quality Selector */}
                    <div
                      className={`absolute bottom-0 left-0 right-0 px-3 pb-2.5 pt-6 transition-opacity duration-200 sm:px-4 sm:pb-3 ${
                        controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
                      }`}
                    >
                      <div className="flex items-center gap-2 sm:gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setIsPlaying((p) => !p);
                            revealControls();
                          }}
                          className="text-white hover:opacity-80"
                          aria-label={isPlaying ? 'Pause' : 'Play'}
                        >
                          {isPlaying ? (
                            <Pause className="h-4 w-4 fill-white" />
                          ) : (
                            <Play className="h-4 w-4 fill-white" />
                          )}
                        </button>

                        <span className="font-mono text-[11px] text-white/90 tabular-nums">
                          {formatTime(currentTime)}
                        </span>

                        <div
                          className="relative flex-1 cursor-pointer py-2"
                          onClick={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            const ratio = (e.clientX - rect.left) / rect.width;
                            seekTo(ratio * durationSeconds);
                            revealControls();
                          }}
                          role="slider"
                          aria-label="Seek timeline"
                          aria-valuemin={0}
                          aria-valuemax={durationSeconds}
                          aria-valuenow={Math.floor(currentTime)}
                          tabIndex={0}
                        >
                          <div className="h-1.5 w-full rounded-full bg-white/25">
                            <div
                              className="relative h-full rounded-full"
                              style={{ width: `${progressPct}%`, backgroundColor: brand.accentHex }}
                            >
                              <span
                                className="absolute right-0 top-1/2 h-3.5 w-3.5 -translate-y-1/2 translate-x-1/2 rounded-full border-2 border-white shadow"
                                style={{ backgroundColor: brand.accentHex }}
                              />
                            </div>
                          </div>
                        </div>

                        <span className="font-mono text-[11px] text-white/80 tabular-nums">
                          {formatTime(durationSeconds)}
                        </span>

                        {(okruStream || hlsLevels.length > 0) && (
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => {
                                setQualityMenuOpen((v) => !v);
                                revealControls();
                              }}
                              aria-label="Select video quality"
                              title="Quality"
                              className="inline-flex h-6 items-center gap-1 rounded-md bg-white/15 px-2 text-[10px] font-bold uppercase text-white backdrop-blur-sm hover:bg-white/25"
                            >
                              <SlidersHorizontal className="h-3 w-3" />
                              {selectedQuality === 'auto'
                                ? 'Auto'
                                : selectedQuality.startsWith('hls:')
                                ? hlsLevels.find((l) => `hls:${l.index}` === selectedQuality)?.label ||
                                  'HLS'
                                : selectedQuality}
                            </button>

                            {qualityMenuOpen && (
                              <div className="absolute bottom-8 right-0 z-30 min-w-[132px] overflow-hidden rounded-xl border border-white/15 bg-[#0b0d17]/95 p-1 shadow-2xl backdrop-blur-md">
                                {(effectiveMedia.kind === 'hls' || okruStream?.hlsUrl) && (
                                  <button
                                    type="button"
                                    onClick={() => handleSelectQuality('auto')}
                                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors ${
                                      selectedQuality === 'auto'
                                        ? 'bg-white/15 text-white'
                                        : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                                    }`}
                                  >
                                    <span>Auto (HLS)</span>
                                    {selectedQuality === 'auto' && (
                                      <Check className="h-3 w-3 text-emerald-400" />
                                    )}
                                  </button>
                                )}

                                {hlsLevels.map((lvl) => {
                                  const key = `hls:${lvl.index}`;
                                  const active = selectedQuality === key;
                                  return (
                                    <button
                                      key={key}
                                      type="button"
                                      onClick={() => handleSelectQuality(key)}
                                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] font-semibold tabular-nums transition-colors ${
                                        active
                                          ? 'bg-white/15 text-white'
                                          : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                                      }`}
                                    >
                                      <span>{lvl.label} (HLS)</span>
                                      {active && <Check className="h-3 w-3 text-emerald-400" />}
                                    </button>
                                  );
                                })}

                                {okruStream?.qualities.map((q) => {
                                  const active = selectedQuality === q.quality;
                                  return (
                                    <button
                                      key={q.quality}
                                      type="button"
                                      onClick={() => handleSelectQuality(q.quality)}
                                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] font-semibold tabular-nums transition-colors ${
                                        active
                                          ? 'bg-white/15 text-white'
                                          : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                                      }`}
                                    >
                                      <span>{q.label}</span>
                                      {active && <Check className="h-3 w-3 text-emerald-400" />}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setIsMuted((m) => !m);
                            revealControls();
                          }}
                          className="text-white/90 hover:text-white"
                          aria-label={isMuted ? 'Unmute' : 'Mute'}
                        >
                          {isMuted ? (
                            <VolumeX className="h-4 w-4" />
                          ) : (
                            <Volume2 className="h-4 w-4" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={handleFullscreen}
                          className="text-white/90 transition-colors hover:text-white"
                          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen (Landscape)'}
                          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen (Landscape)'}
                        >
                          {isFullscreen ? (
                            <Minimize2 className="h-4 w-4" />
                          ) : (
                            <Maximize2 className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Pro Anime Toolbar */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentEpNum <= 1}
                    onClick={() => selectEpisode(currentEpNum - 1)}
                    className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-white/[0.08] dark:bg-[#141726] dark:text-zinc-200 dark:hover:bg-white/10"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={currentEpNum >= anime.episodes.length}
                    onClick={() => selectEpisode(currentEpNum + 1)}
                    className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-white/[0.08] dark:bg-[#141726] dark:text-zinc-200 dark:hover:bg-white/10"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  {!isEmbedFrame && (
                    <>
                      <button
                        type="button"
                        onClick={() => seekTo(currentTime - 10)}
                        className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#141726] dark:text-zinc-200 dark:hover:bg-white/10"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        -10s
                      </button>
                      <button
                        type="button"
                        onClick={() => seekTo(currentTime + 10)}
                        className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#141726] dark:text-zinc-200 dark:hover:bg-white/10"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        +10s
                      </button>
                      <button
                        type="button"
                        onClick={() => seekTo(currentTime + 85)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors hover:brightness-95 dark:hover:brightness-110"
                        style={{
                          borderColor: `${brand.accentHex}66`,
                          backgroundColor: `${brand.accentHex}1a`,
                          color: brand.accentHex,
                        }}
                      >
                        <FastForward className="h-3.5 w-3.5" />
                        Skip Intro (+85s)
                      </button>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAutoPlay((v) => !v)}
                    className={`h-9 rounded-lg border px-3 text-xs font-medium transition-colors ${
                      autoPlay
                        ? 'border-violet-500/60 bg-violet-500/15 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#141726] dark:text-zinc-400 dark:hover:text-white'
                    }`}
                  >
                    Auto Play
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutoNext((v) => !v)}
                    className={`h-9 rounded-lg border px-3 text-xs font-medium transition-colors ${
                      autoNext
                        ? 'border-violet-500/60 bg-violet-500/15 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#141726] dark:text-zinc-400 dark:hover:text-white'
                    }`}
                  >
                    Auto Next
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightsOff((v) => !v)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                      lightsOff
                        ? 'border-amber-500/50 bg-amber-400/20 text-amber-800 dark:border-amber-400/50 dark:bg-amber-400/15 dark:text-amber-200'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#141726] dark:text-zinc-300 dark:hover:text-white'
                    }`}
                  >
                    <LightbulbOff className="h-3.5 w-3.5" />
                    Lights Off
                  </button>
                  <button
                    type="button"
                    onClick={handleFullscreen}
                    className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                      isFullscreen
                        ? 'border-violet-500/60 bg-violet-500/15 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#141726] dark:text-zinc-300 dark:hover:text-white'
                    }`}
                    aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen (Landscape)'}
                    title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen (Landscape)'}
                  >
                    {isFullscreen ? (
                      <Minimize2 className="h-3.5 w-3.5" />
                    ) : (
                      <Maximize2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDownloadTargetEp(currentEpisode || null);
                      setDownloadModalOpen(true);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors hover:brightness-95 dark:hover:brightness-110"
                    style={{
                      borderColor: `${brand.accentHex}55`,
                      backgroundColor: `${brand.accentHex}16`,
                      color: brand.accentHex,
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </button>
                  <a
                    href={brand.telegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/12 px-3 text-xs font-semibold text-sky-700 transition-colors hover:bg-sky-500/20 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Telegram
                  </a>
                </div>
              </div>

              {/* Audio & Server Switcher Row */}
              <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                    Audio
                  </span>
                  {anime.audioTracks.map((track) => {
                    const active = audioTrack === track;
                    return (
                      <button
                        key={track}
                        type="button"
                        onClick={() => {
                          setAudioTrack(track);
                          onUpdateProgress(
                            anime.id,
                            currentEpNum,
                            currentTime,
                            durationSeconds,
                            track,
                            false
                          );
                          onNotify(`Switched audio to ${track}`);
                        }}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-transparent text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#141726] dark:text-zinc-300 dark:hover:text-white'
                        }`}
                        style={active ? { backgroundColor: brand.accentHex } : undefined}
                      >
                        {track}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                    <Server className="h-3 w-3" />
                    Server
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveServer(1);
                      setStreamError(null);
                      setUseOkruEmbedFallback(false);
                    }}
                    className={`rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                      activeServer === 1
                        ? 'border-violet-500/60 bg-violet-500/15 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#141726] dark:text-zinc-400 dark:hover:text-white'
                    }`}
                  >
                    Server 1
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveServer(2);
                      setStreamError(null);
                      setUseOkruEmbedFallback(false);
                      if (!hasServer2) {
                        onNotify('Server 2 mirror not linked yet — using primary stream');
                      }
                    }}
                    className={`rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                      activeServer === 2
                        ? 'border-violet-500/60 bg-violet-500/15 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#141726] dark:text-zinc-400 dark:hover:text-white'
                    }`}
                  >
                    Server 2{hasServer2 ? '' : ' (Auto)'}
                  </button>
                </div>
              </div>
            </div>

            {/* Right: Episodes Panel with Range Tabs */}
            <aside className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none lg:max-h-[600px]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 tabular-nums dark:text-white">
                    Episodes ({anime.totalEpisodes})
                  </h2>
                  <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-zinc-400">
                    Now Playing: Ep {currentEpNum} — {currentEpisode?.title || `Episode ${currentEpNum}`}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 dark:border-white/[0.08] dark:bg-[#06070d]">
                <Search className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-zinc-500" />
                <input
                  type="text"
                  value={epQuery}
                  onChange={(e) => setEpQuery(e.target.value)}
                  placeholder="Find episode number or title..."
                  className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-zinc-500"
                />
              </div>

              {/* Episode Range Tabs (1-25, 26-50, ...) */}
              {!epQuery.trim() && episodeRanges.length > 0 && (
                <div className="no-scrollbar mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-1">
                  {episodeRanges.map((r) => {
                    const active = r.index === epRangeIndex;
                    return (
                      <button
                        key={r.label}
                        type="button"
                        onClick={() => setEpRangeIndex(r.index)}
                        className={`whitespace-nowrap shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-bold tabular-nums transition-colors ${
                          active
                            ? 'border-transparent text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-white/[0.08] dark:bg-[#06070d] dark:text-zinc-400'
                        }`}
                        style={active ? { backgroundColor: brand.accentHex } : undefined}
                      >
                        {r.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mt-3 grid grid-cols-2 gap-2 overflow-y-auto pr-1">
                {filteredEpisodes.map((ep) => {
                  const isCurrent = ep.number === currentEpNum;
                  const isWatched = entry?.watchedEpisodes.includes(ep.number);
                  return (
                    <div
                      key={ep.id}
                      onClick={() => selectEpisode(ep.number)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') selectEpisode(ep.number);
                      }}
                      className={`group flex cursor-pointer flex-col justify-between rounded-xl border p-2.5 text-left transition-colors ${
                        isCurrent
                          ? 'border-[#ff2e63]/70 bg-gradient-to-br from-[#ff2e63]/14 to-rose-50 dark:from-[#ff2e63]/20 dark:to-[#181426]'
                          : 'border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-white/[0.06] dark:bg-[#131626] dark:hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-slate-900 tabular-nums dark:text-white">
                          Ep {ep.number}
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDownloadTargetEp(ep);
                              setDownloadModalOpen(true);
                            }}
                            title={`Download Ep ${ep.number}`}
                            aria-label={`Download Episode ${ep.number}`}
                            className="flex h-5 w-5 items-center justify-center rounded-full text-slate-400 opacity-75 transition-colors hover:bg-slate-200/70 hover:text-slate-900 group-hover:opacity-100 dark:text-zinc-500 dark:hover:bg-white/10 dark:hover:text-white"
                          >
                            <Download className="h-3 w-3" />
                          </button>
                          {isCurrent ? (
                            <span
                              className="text-[10px] font-bold"
                              style={{ color: brand.accentHex }}
                            >
                              Playing
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleEpisodeWatched(anime.id, ep.number);
                              }}
                              title={isWatched ? 'Mark unwatched' : 'Mark watched'}
                              className={`flex h-5 w-5 items-center justify-center rounded-full transition-colors ${
                                isWatched
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-400 opacity-0 group-hover:opacity-100 hover:text-slate-700 dark:text-zinc-600 dark:hover:text-zinc-300'
                              }`}
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <span className="mt-1 truncate text-[11px] text-slate-500 dark:text-zinc-400">
                        {ep.title}
                      </span>
                    </div>
                  );
                })}
              </div>
            </aside>
          </div>
        )}

        {activeTab === 'overview' && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[2fr_1fr]">
              <div className="space-y-6">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none">
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Synopsis
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
                    {anime.synopsis}
                  </p>

                  <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
                    {anime.genres.map((g) => (
                      <span
                        key={g}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 dark:border-white/[0.09] dark:bg-[#141726] dark:text-zinc-200"
                      >
                        {g}
                      </span>
                    ))}
                  </div>
                </div>

                {anime.relations.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none">
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      Prequel, Sequel &amp; Relations
                    </h2>
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {anime.relations.map((rel) => {
                        const linked = rel.linkedAnimeId
                          ? catalog.find((c) => c.id === rel.linkedAnimeId)
                          : undefined;
                        return (
                          <button
                            key={rel.id}
                            type="button"
                            disabled={!linked}
                            onClick={() => linked && onSelectAnime(linked)}
                            className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-left transition-colors enabled:hover:border-slate-300 disabled:cursor-default dark:border-white/[0.07] dark:bg-[#131626] dark:enabled:hover:border-white/20"
                          >
                            <MediaImage
                              src={rel.coverImage}
                              alt={rel.title}
                              fallbackTitle={rel.title}
                              className="h-16 w-12 shrink-0 rounded-lg object-cover"
                            />
                            <div className="min-w-0">
                              <div
                                className="text-[11px] font-bold uppercase tracking-wide"
                                style={{ color: brand.accentHex }}
                              >
                                {rel.relationType}
                              </div>
                              <div className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-white">
                                {rel.title}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-zinc-400">
                                {rel.format}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="h-fit rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Details
                </h2>
                <dl className="mt-4 divide-y divide-slate-100 text-xs dark:divide-white/[0.06]">
                  {[
                    ['Studio', anime.studio],
                    ['Format', anime.format],
                    ['Status', anime.status],
                    ['Episodes', String(anime.totalEpisodes)],
                    ['Duration', `${anime.durationMinutes} min`],
                    ['Year', anime.season ? `${anime.season} ${anime.year}` : String(anime.year)],
                    ['Score', `${anime.score.toFixed(1)} / 10`],
                    ['Audio', anime.audioTracks.join(', ')],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-start justify-between gap-4 py-3">
                      <dt className="text-slate-500 dark:text-zinc-400">{label}</dt>
                      <dd className="text-right font-medium text-slate-900 tabular-nums dark:text-white">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>

            {/* Recommended Anime Grid */}
            {recommendedAnime.length > 0 && (
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white sm:text-xl">
                  Recommended For You
                </h2>
                <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-6">
                  {recommendedAnime.map((rec) => (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => onSelectAnime(rec)}
                      className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition-all hover:border-slate-300 dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:hover:border-white/25"
                    >
                      <div className="relative aspect-[2/3] w-full overflow-hidden bg-slate-900">
                        <MediaImage
                          src={rec.coverImage}
                          alt={rec.title}
                          fallbackTitle={rec.title}
                          accentColor={rec.accentColor}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <span className="absolute right-2 top-2 inline-flex items-center gap-0.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-amber-400 backdrop-blur-sm tabular-nums">
                          <Star className="h-2.5 w-2.5 fill-amber-400" />
                          {rec.score.toFixed(1)}
                        </span>
                      </div>
                      <div className="p-2.5">
                        <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          {rec.title}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-zinc-400">
                          {rec.format} · {rec.year}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'characters' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {anime.characters.length === 0 ? (
              <div className="col-span-full rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:text-zinc-400">
                No character cast information available for this title yet.
              </div>
            ) : (
              anime.characters.map((ch) => (
                <div
                  key={ch.id}
                  className="flex items-stretch justify-between gap-3 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none"
                >
                  {/* Character side */}
                  <div className="flex items-center gap-3 min-w-0">
                    <MediaImage
                      src={ch.image}
                      alt={ch.name}
                      fallbackTitle={ch.name}
                      className="h-20 w-16 shrink-0 object-cover"
                    />
                    <div className="min-w-0 py-2">
                      <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {ch.name}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                        {ch.role}
                      </div>
                    </div>
                  </div>

                  {/* Voice Actor side */}
                  {ch.voiceActor && (
                    <div className="flex items-center gap-3 text-right min-w-0">
                      <div className="min-w-0 py-2">
                        <div className="truncate text-xs font-semibold text-slate-800 dark:text-zinc-200">
                          {ch.voiceActor}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400 dark:text-zinc-500">
                          {ch.language || 'Japanese'}
                        </div>
                      </div>
                      <MediaImage
                        src={ch.voiceActorImage}
                        alt={ch.voiceActor}
                        fallbackTitle={ch.voiceActor}
                        className="h-20 w-16 shrink-0 object-cover"
                      />
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'comments' && (
          <div className="max-w-3xl space-y-5">
            <form
              onSubmit={handleCommentSubmit}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none"
            >
              <label
                htmlFor="comment-input"
                className="text-xs font-semibold text-slate-700 dark:text-zinc-300"
              >
                Leave a comment on Ep {currentEpNum}
              </label>
              <textarea
                id="comment-input"
                rows={3}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Share your thoughts on this episode..."
                className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-white/[0.09] dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-white/25"
              />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={postAsSpoiler}
                    onChange={(e) => setPostAsSpoiler(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-[#ff2e63]"
                  />
                  Mark as Spoiler
                </label>

                <button
                  type="submit"
                  className="inline-flex h-10 items-center gap-2 rounded-xl px-5 text-xs font-semibold text-white transition-transform active:scale-[0.98]"
                  style={{ backgroundColor: brand.accentHex }}
                >
                  Post Comment
                </button>
              </div>
            </form>

            <div className="space-y-3">
              {animeComments.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:text-zinc-400">
                  Be the first to share a reaction to {anime.title}.
                </div>
              ) : (
                animeComments.map((comment) => {
                  const isHiddenSpoiler =
                    Boolean(comment.isSpoiler) && !revealedSpoilers[comment.id];
                  return (
                    <div
                      key={comment.id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:shadow-none"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {comment.author}
                          </span>
                          <span className="text-slate-400 dark:text-zinc-500">
                            {comment.handle}
                          </span>
                          {comment.episodeNumber && (
                            <>
                              <span
                                aria-hidden="true"
                                className="text-slate-300 dark:text-zinc-600"
                              >
                                ·
                              </span>
                              <span style={{ color: brand.accentHex }} className="font-semibold">
                                Ep {comment.episodeNumber}
                              </span>
                            </>
                          )}
                          {comment.isSpoiler && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                              Spoiler
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                          {comment.createdAt}
                        </span>
                      </div>

                      {isHiddenSpoiler ? (
                        <div className="mt-2.5 flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-700 dark:text-amber-200">
                          <span className="font-medium">
                            This comment contains episode spoilers.
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedSpoilers((prev) => ({
                                ...prev,
                                [comment.id]: true,
                              }))
                            }
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1 text-[11px] font-bold hover:bg-amber-500/30"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Reveal
                          </button>
                        </div>
                      ) : (
                        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
                          {comment.content}
                        </p>
                      )}

                      <div className="mt-3 flex items-center gap-4">
                        <button
                          type="button"
                          onClick={() => onToggleCommentLike(comment.id)}
                          className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
                            comment.likedByMe
                              ? 'text-[#e11d53] dark:text-[#ff7aa0]'
                              : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white'
                          }`}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                          <span className="tabular-nums">{comment.likes}</span>
                        </button>
                        {comment.isSpoiler && revealedSpoilers[comment.id] && (
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedSpoilers((prev) => ({
                                ...prev,
                                [comment.id]: false,
                              }))
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-slate-700 dark:text-zinc-500 dark:hover:text-zinc-300"
                          >
                            <EyeOff className="h-3.5 w-3.5" />
                            Hide Spoiler
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      <DownloadModal
        open={downloadModalOpen}
        onClose={() => setDownloadModalOpen(false)}
        anime={anime}
        episode={downloadTargetEp || currentEpisode}
        audioTrack={audioTrack}
        brand={brand}
        isSavedInLibrary={downloads.some(
          (d) =>
            d.animeId === anime.id &&
            d.episodeNumber === (downloadTargetEp?.number ?? currentEpisode?.number ?? 1)
        )}
        onRecordDownload={onRecordDownload}
        onNotify={onNotify}
      />
    </div>
  );
}
