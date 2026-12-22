import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  SEED_ANIME,
  SEED_BRAND,
  SEED_COMMENTS,
  SEED_NOTIFICATIONS,
  SEED_PROFILE,
  SEED_WATCHLIST,
} from '../data/seedCatalog';
import type {
  AniLexBackupPayload,
  Anime,
  AudioTrack,
  BrandSettings,
  CommentItem,
  DownloadRecord,
  Episode,
  NotificationItem,
  UserProfile,
  WatchEntry,
  WatchStatus,
} from '../types/anime';

const STORAGE_KEY = 'anilex_state_v1';

interface PersistedState {
  catalog: Anime[];
  watchlist: Record<string, WatchEntry>;
  comments: CommentItem[];
  profile: UserProfile;
  brand: BrandSettings;
  notifications: NotificationItem[];
  downloads: DownloadRecord[];
}

function loadState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (Array.isArray(parsed.catalog) && parsed.catalog.length > 0) {
        return {
          catalog: parsed.catalog,
          watchlist: parsed.watchlist || SEED_WATCHLIST,
          comments: Array.isArray(parsed.comments) ? parsed.comments : SEED_COMMENTS,
          profile: parsed.profile || SEED_PROFILE,
          brand: parsed.brand || SEED_BRAND,
          notifications: Array.isArray(parsed.notifications)
            ? parsed.notifications
            : SEED_NOTIFICATIONS,
          downloads: Array.isArray(parsed.downloads) ? parsed.downloads : [],
        };
      }
    }
  } catch {
    // Fallback to seed state if storage is unreadable
  }
  return {
    catalog: SEED_ANIME,
    watchlist: SEED_WATCHLIST,
    comments: SEED_COMMENTS,
    profile: SEED_PROFILE,
    brand: SEED_BRAND,
    notifications: SEED_NOTIFICATIONS,
    downloads: [],
  };
}

export function useAniLexStore() {
  const [state, setState] = useState<PersistedState>(loadState);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors cleanly
    }
  }, [state]);

  // Apply brand accent variables to :root dynamically
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--accent-primary', state.brand.accentHex);
    root.style.setProperty('--accent-primary-hover', state.brand.accentHex);
    root.style.setProperty('--accent-soft', state.brand.accentSoft);
  }, [state.brand.accentHex, state.brand.accentSoft]);

  const setWatchStatus = useCallback((animeId: string, status: WatchStatus | null) => {
    setState((prev) => {
      const nextWatch = { ...prev.watchlist };
      if (status === null) {
        delete nextWatch[animeId];
      } else {
        const anime = prev.catalog.find((a) => a.id === animeId);
        const existing = nextWatch[animeId];
        const total = anime?.episodes.length || anime?.totalEpisodes || 12;
        const durationSec = (anime?.durationMinutes || 24) * 60;
        nextWatch[animeId] = {
          animeId,
          status,
          favorited: existing?.favorited ?? false,
          currentEpisode:
            status === 'completed' ? total : existing?.currentEpisode || 1,
          watchedEpisodes:
            status === 'completed'
              ? Array.from({ length: total }, (_, i) => i + 1)
              : existing?.watchedEpisodes || [],
          progressSeconds:
            status === 'completed' ? durationSec : existing?.progressSeconds || 0,
          durationSeconds: existing?.durationSeconds || durationSec,
          audioTrack: existing?.audioTrack || anime?.audioTracks[0] || prev.brand.defaultAudio,
          updatedAt: Date.now(),
        };
      }
      return { ...prev, watchlist: nextWatch };
    });
  }, []);

  const toggleInMyList = useCallback((animeId: string) => {
    setState((prev) => {
      const nextWatch = { ...prev.watchlist };
      if (nextWatch[animeId]) {
        delete nextWatch[animeId];
      } else {
        const anime = prev.catalog.find((a) => a.id === animeId);
        nextWatch[animeId] = {
          animeId,
          status: 'planned',
          favorited: false,
          currentEpisode: 1,
          watchedEpisodes: [],
          progressSeconds: 0,
          durationSeconds: (anime?.durationMinutes || 24) * 60,
          audioTrack: anime?.audioTracks[0] || prev.brand.defaultAudio,
          updatedAt: Date.now(),
        };
      }
      return { ...prev, watchlist: nextWatch };
    });
  }, []);

  const toggleFavorite = useCallback((animeId: string) => {
    setState((prev) => {
      const existing = prev.watchlist[animeId];
      const anime = prev.catalog.find((a) => a.id === animeId);
      const nextEntry: WatchEntry = existing
        ? { ...existing, favorited: !existing.favorited, updatedAt: Date.now() }
        : {
            animeId,
            status: 'watching',
            favorited: true,
            currentEpisode: 1,
            watchedEpisodes: [],
            progressSeconds: 0,
            durationSeconds: (anime?.durationMinutes || 24) * 60,
            audioTrack: anime?.audioTracks[0] || prev.brand.defaultAudio,
            updatedAt: Date.now(),
          };
      return {
        ...prev,
        watchlist: { ...prev.watchlist, [animeId]: nextEntry },
      };
    });
  }, []);

  const updatePlaybackProgress = useCallback(
    (
      animeId: string,
      episodeNumber: number,
      progressSeconds: number,
      durationSeconds: number,
      audioTrack?: AudioTrack,
      markWatched?: boolean
    ) => {
      setState((prev) => {
        const existing = prev.watchlist[animeId];
        const anime = prev.catalog.find((a) => a.id === animeId);
        const watchedSet = new Set(existing?.watchedEpisodes || []);
        if (markWatched || (durationSeconds > 0 && progressSeconds / durationSeconds >= 0.9)) {
          watchedSet.add(episodeNumber);
        }
        const total = anime?.episodes.length || 1;
        const allDone = watchedSet.size >= total && total > 0;
        const status: WatchStatus = allDone
          ? 'completed'
          : existing?.status === 'completed'
          ? 'completed'
          : 'watching';

        return {
          ...prev,
          watchlist: {
            ...prev.watchlist,
            [animeId]: {
              animeId,
              status,
              favorited: existing?.favorited ?? false,
              currentEpisode: episodeNumber,
              watchedEpisodes: Array.from(watchedSet).sort((a, b) => a - b),
              progressSeconds: Math.max(0, Math.min(progressSeconds, durationSeconds)),
              durationSeconds: Math.max(60, durationSeconds),
              audioTrack:
                audioTrack ||
                existing?.audioTrack ||
                anime?.audioTracks[0] ||
                prev.brand.defaultAudio,
              updatedAt: Date.now(),
            },
          },
        };
      });
    },
    []
  );

  const toggleEpisodeWatched = useCallback((animeId: string, episodeNumber: number) => {
    setState((prev) => {
      const existing = prev.watchlist[animeId];
      const anime = prev.catalog.find((a) => a.id === animeId);
      const watchedSet = new Set(existing?.watchedEpisodes || []);
      if (watchedSet.has(episodeNumber)) {
        watchedSet.delete(episodeNumber);
      } else {
        watchedSet.add(episodeNumber);
      }
      return {
        ...prev,
        watchlist: {
          ...prev.watchlist,
          [animeId]: {
            animeId,
            status: existing?.status || 'watching',
            favorited: existing?.favorited ?? false,
            currentEpisode: existing?.currentEpisode || episodeNumber,
            watchedEpisodes: Array.from(watchedSet).sort((a, b) => a - b),
            progressSeconds: existing?.progressSeconds || 0,
            durationSeconds: existing?.durationSeconds || (anime?.durationMinutes || 24) * 60,
            audioTrack: existing?.audioTrack || anime?.audioTracks[0] || prev.brand.defaultAudio,
            updatedAt: Date.now(),
          },
        },
      };
    });
  }, []);

  const addComment = useCallback(
    (animeId: string, content: string, episodeNumber?: number, isSpoiler?: boolean) => {
      const trimmed = content.trim();
      if (!trimmed) return;
      setState((prev) => {
        const comment: CommentItem = {
          id: `c-${Date.now()}`,
          animeId,
          author: prev.profile.name,
          handle: prev.profile.handle,
          avatar: prev.profile.avatar,
          episodeNumber,
          content: trimmed,
          createdAt: 'Just now',
          likes: 0,
          likedByMe: false,
          isSpoiler: Boolean(isSpoiler),
        };
        return {
          ...prev,
          comments: [comment, ...prev.comments],
        };
      });
    },
    []
  );

  const toggleCommentLike = useCallback((commentId: string) => {
    setState((prev) => ({
      ...prev,
      comments: prev.comments.map((c) =>
        c.id === commentId
          ? {
              ...c,
              likedByMe: !c.likedByMe,
              likes: c.likedByMe ? Math.max(0, c.likes - 1) : c.likes + 1,
            }
          : c
      ),
    }));
  }, []);

  const updateProfile = useCallback((patch: Partial<UserProfile>) => {
    setState((prev) => ({ ...prev, profile: { ...prev.profile, ...patch } }));
  }, []);

  const updateBrand = useCallback((patch: Partial<BrandSettings>) => {
    setState((prev) => ({ ...prev, brand: { ...prev.brand, ...patch } }));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  }, []);

  const markNotificationRead = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  }, []);

  const addDownloadRecord = useCallback((record: Omit<DownloadRecord, 'id' | 'downloadedAt'>) => {
    setState((prev) => {
      const next: DownloadRecord = {
        ...record,
        id: `dl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        downloadedAt: Date.now(),
      };
      // Deduplicate identical anime+episode+kind entries by bubbling newest to top
      const filtered = prev.downloads.filter(
        (item) =>
          !(
            item.animeId === record.animeId &&
            item.episodeNumber === record.episodeNumber &&
            item.kind === record.kind
          )
      );
      return {
        ...prev,
        downloads: [next, ...filtered].slice(0, 100),
      };
    });
  }, []);

  const removeDownloadRecord = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      downloads: prev.downloads.filter((item) => item.id !== id),
    }));
  }, []);

  const clearDownloads = useCallback(() => {
    setState((prev) => ({
      ...prev,
      downloads: [],
    }));
  }, []);

  // Admin catalog CRUD
  const addAnime = useCallback((anime: Anime) => {
    setState((prev) => {
      const existsIdx = prev.catalog.findIndex((a) => a.id === anime.id);
      const nextCatalog =
        existsIdx >= 0
          ? prev.catalog.map((item, i) => (i === existsIdx ? anime : item))
          : [anime, ...prev.catalog];
      const nextNotif: NotificationItem = {
        id: `n-${Date.now()}`,
        title: `${anime.title} added`,
        subtitle: `${anime.episodes.length} episodes synced to your catalog.`,
        timeAgo: 'Just now',
        read: false,
        animeId: anime.id,
        episodeNumber: 1,
      };
      return {
        ...prev,
        catalog: nextCatalog,
        notifications: [nextNotif, ...prev.notifications],
      };
    });
  }, []);

  const deleteAnime = useCallback((animeId: string) => {
    setState((prev) => {
      const nextWatch = { ...prev.watchlist };
      delete nextWatch[animeId];
      return {
        ...prev,
        catalog: prev.catalog.filter((a) => a.id !== animeId),
        watchlist: nextWatch,
      };
    });
  }, []);

  const addEpisodeToAnime = useCallback((animeId: string, episode: Episode) => {
    setState((prev) => ({
      ...prev,
      catalog: prev.catalog.map((a) => {
        if (a.id !== animeId) return a;
        const nextEps = [...a.episodes, episode].sort((x, y) => x.number - y.number);
        return {
          ...a,
          episodes: nextEps,
          totalEpisodes: Math.max(a.totalEpisodes, nextEps.length),
        };
      }),
    }));
  }, []);

  const updateEpisodeInAnime = useCallback((animeId: string, episode: Episode) => {
    setState((prev) => ({
      ...prev,
      catalog: prev.catalog.map((a) => {
        if (a.id !== animeId) return a;
        return {
          ...a,
          episodes: a.episodes.map((ep) => (ep.id === episode.id ? episode : ep)),
        };
      }),
    }));
  }, []);

  const addEpisodesBulk = useCallback((animeId: string, incoming: Episode[]) => {
    if (incoming.length === 0) return;
    setState((prev) => ({
      ...prev,
      catalog: prev.catalog.map((a) => {
        if (a.id !== animeId) return a;
        const byNum = new Map<number, Episode>();
        for (const ep of a.episodes) byNum.set(ep.number, ep);
        const audioSet = new Set<AudioTrack>(a.audioTracks);
        for (const ep of incoming) {
          const existing = byNum.get(ep.number);
          byNum.set(ep.number, existing ? { ...existing, ...ep, id: existing.id } : ep);
          (ep.audioTracks || []).forEach((t) => audioSet.add(t));
        }
        const nextEps = Array.from(byNum.values()).sort((x, y) => x.number - y.number);
        return {
          ...a,
          episodes: nextEps,
          audioTracks: Array.from(audioSet),
          totalEpisodes: Math.max(a.totalEpisodes, nextEps.length),
        };
      }),
    }));
  }, []);

  const toggleFeaturedAnime = useCallback((animeId: string) => {
    setState((prev) => ({
      ...prev,
      catalog: prev.catalog.map((a) =>
        a.id === animeId ? { ...a, isFeatured: !a.isFeatured } : a
      ),
    }));
  }, []);

  const replaceCatalog = useCallback((nextCatalog: Anime[]) => {
    if (!Array.isArray(nextCatalog) || nextCatalog.length === 0) return;
    setState((prev) => ({ ...prev, catalog: nextCatalog }));
  }, []);

  const deleteEpisodeFromAnime = useCallback((animeId: string, episodeId: string) => {
    setState((prev) => ({
      ...prev,
      catalog: prev.catalog.map((a) => {
        if (a.id !== animeId) return a;
        const nextEps = a.episodes.filter((ep) => ep.id !== episodeId);
        return { ...a, episodes: nextEps };
      }),
    }));
  }, []);

  const exportBackup = useCallback((): AniLexBackupPayload => {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      catalog: state.catalog,
      watchlist: state.watchlist,
      comments: state.comments,
      profile: state.profile,
      brand: state.brand,
    };
  }, [state]);

  const importBackup = useCallback((payload: AniLexBackupPayload) => {
    if (!Array.isArray(payload.catalog) || payload.catalog.length === 0) {
      throw new Error('Invalid backup file: catalog is empty.');
    }
    setState({
      catalog: payload.catalog,
      watchlist: payload.watchlist || {},
      comments: Array.isArray(payload.comments) ? payload.comments : [],
      profile: payload.profile || SEED_PROFILE,
      brand: payload.brand || SEED_BRAND,
      notifications: SEED_NOTIFICATIONS,
      downloads: [],
    });
  }, []);

  const resetAllData = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setState({
      catalog: SEED_ANIME,
      watchlist: SEED_WATCHLIST,
      comments: SEED_COMMENTS,
      profile: SEED_PROFILE,
      brand: SEED_BRAND,
      notifications: SEED_NOTIFICATIONS,
      downloads: [],
    });
  }, []);

  const stats = useMemo(() => {
    const entries = Object.values(state.watchlist);
    const watching = entries.filter((e) => e.status === 'watching').length;
    const completed = entries.filter((e) => e.status === 'completed').length;
    const planned = entries.filter((e) => e.status === 'planned').length;
    const dropped = entries.filter((e) => e.status === 'dropped').length;
    const favorites = entries.filter((e) => e.favorited).length;
    const totalEpisodesWatched = entries.reduce(
      (sum, entry) => sum + entry.watchedEpisodes.length,
      0
    );
    const activeTotal = watching + completed + dropped;
    const completionRate = activeTotal > 0 ? Math.round((completed / activeTotal) * 100) : 0;

    return {
      watching,
      completed,
      planned,
      dropped,
      favorites,
      totalInList: entries.length,
      totalEpisodesWatched,
      completionRate,
    };
  }, [state.watchlist]);

  const continueWatching = useMemo(() => {
    return Object.values(state.watchlist)
      .filter((entry) => entry.status === 'watching')
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((entry) => {
        const anime = state.catalog.find((a) => a.id === entry.animeId);
        if (!anime) return null;
        const ep =
          anime.episodes.find((e) => e.number === entry.currentEpisode) || anime.episodes[0];
        const leftSeconds = Math.max(0, entry.durationSeconds - entry.progressSeconds);
        const minutesLeft = Math.max(1, Math.ceil(leftSeconds / 60));
        const pct =
          entry.durationSeconds > 0
            ? Math.min(100, Math.round((entry.progressSeconds / entry.durationSeconds) * 100))
            : 0;
        return {
          entry,
          anime,
          episode: ep,
          minutesLeft,
          percent: Math.max(6, pct),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [state.watchlist, state.catalog]);

  const unreadCount = useMemo(
    () => state.notifications.filter((n) => !n.read).length,
    [state.notifications]
  );

  return {
    catalog: state.catalog,
    watchlist: state.watchlist,
    comments: state.comments,
    profile: state.profile,
    brand: state.brand,
    notifications: state.notifications,
    downloads: state.downloads,
    unreadCount,
    stats,
    continueWatching,
    setWatchStatus,
    toggleInMyList,
    toggleFavorite,
    updatePlaybackProgress,
    toggleEpisodeWatched,
    addComment,
    toggleCommentLike,
    updateProfile,
    updateBrand,
    markAllNotificationsRead,
    markNotificationRead,
    addDownloadRecord,
    removeDownloadRecord,
    clearDownloads,
    addAnime,
    deleteAnime,
    addEpisodeToAnime,
    addEpisodesBulk,
    updateEpisodeInAnime,
    deleteEpisodeFromAnime,
    toggleFeaturedAnime,
    replaceCatalog,
    exportBackup,
    importBackup,
    resetAllData,
  };
}
