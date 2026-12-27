import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  ListChecks,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  changeAdminPassword,
  getAdminAuthStatus,
  loginAdmin,
  logoutAdmin,
  setupAdminPassword,
} from '../services/adminAuth';
import { fetchFromAniList } from '../services/anilist';
import {
  clearSupabaseRuntimeConfig,
  deleteAnimeTitleFromSupabase,
  deleteEpisodeFromSupabase,
  getSupabaseEnvStatus,
  getSupabaseRuntimeOverride,
  saveSupabaseRuntimeConfig,
  SUPABASE_SCHEMA_SQL,
  testSupabaseConnection,
  upsertAnimeTitleToSupabase,
  upsertEpisodesToSupabase,
  type SupabaseConnectionTestResult,
} from '../services/catalogService';
import {
  audioTrackToLabel,
  getVideoSourceBadge,
  normalizeVideoUrl,
  parseBulkEpisodes,
  parseVideoSource,
} from '../utils/videoSource';
import {
  ALL_AUDIO_TRACKS,
  type AniLexBackupPayload,
  type Anime,
  type AudioTrack,
  type BrandSettings,
  type Episode,
} from '../types/anime';

interface AdminStudioModalProps {
  open: boolean;
  onClose: () => void;
  authToken: string | null;
  onAuthTokenChange: (token: string | null) => void;
  catalog: Anime[];
  brand: BrandSettings;
  onAddAnime: (anime: Anime) => void;
  onDeleteAnime: (animeId: string) => void;
  onAddEpisode: (animeId: string, episode: Episode) => void;
  onAddEpisodesBulk: (animeId: string, episodes: Episode[]) => void;
  onDeleteEpisode: (animeId: string, episodeId: string) => void;
  onToggleFeatured: (animeId: string) => void;
  onRefreshSupabase: () => Promise<number | null>;
  onExportBackup: () => AniLexBackupPayload;
  onImportBackup: (payload: AniLexBackupPayload) => void;
  onResetAll: () => void;
  onUpdateBrand: (patch: Partial<BrandSettings>) => void;
  onNotify: (message: string) => void;
}

type AdminTab = 'autofill' | 'episodes' | 'backup' | 'brand';

const ACCENT_PRESETS = [
  { name: 'Sakura', hex: '#ff2e63', soft: 'rgba(255, 46, 99, 0.14)' },
  { name: 'Violet', hex: '#8b5cf6', soft: 'rgba(139, 92, 246, 0.14)' },
  { name: 'Sky', hex: '#0ea5e9', soft: 'rgba(14, 165, 233, 0.14)' },
  { name: 'Emerald', hex: '#10b981', soft: 'rgba(16, 185, 129, 0.14)' },
  { name: 'Gold', hex: '#f59e0b', soft: 'rgba(245, 158, 11, 0.14)' },
];

export function AdminStudioModal({
  open,
  onClose,
  authToken,
  onAuthTokenChange,
  catalog,
  brand,
  onAddAnime,
  onDeleteAnime,
  onAddEpisode,
  onAddEpisodesBulk,
  onDeleteEpisode,
  onToggleFeatured,
  onRefreshSupabase,
  onExportBackup,
  onImportBackup,
  onResetAll,
  onUpdateBrand,
  onNotify,
}: AdminStudioModalProps) {
  const [tab, setTab] = useState<AdminTab>('autofill');

  // Auth gate state
  const [authChecking, setAuthChecking] = useState(true);
  const [authSource, setAuthSource] = useState<'env' | 'setup' | 'none'>('none');
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirm, setAuthConfirm] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');

  // Change password state (inside Brand & Telegram tab)
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmNewPw, setConfirmNewPw] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');

  // Auto-fill & Add form state
  const [anilistQuery, setAnilistQuery] = useState('');
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [fetchedDraft, setFetchedDraft] = useState<Anime | null>(null);

  const [title, setTitle] = useState('');
  const [studio, setStudio] = useState('Studio TBA');
  const [synopsis, setSynopsis] = useState('');
  const [coverImage, setCoverImage] = useState('');
  const [bannerImage, setBannerImage] = useState('');
  const [score, setScore] = useState('8.6');
  const [year, setYear] = useState('2026');
  const [totalEpisodes, setTotalEpisodes] = useState('12');
  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>(['Hindi Dub', 'Eng Sub']);

  // Episodes tab state
  const [selectedAnimeId, setSelectedAnimeId] = useState(catalog[0]?.id || '');
  const [epMode, setEpMode] = useState<'single' | 'bulk'>('single');
  const [newEpTitle, setNewEpTitle] = useState('');
  const [newEpDuration, setNewEpDuration] = useState('24');
  const [newEpUrl, setNewEpUrl] = useState('');
  const [newEpServer2, setNewEpServer2] = useState('');
  const [newEpAudio, setNewEpAudio] = useState<AudioTrack>(brand.defaultAudio || 'Hindi Dub');
  const [newEpSeason, setNewEpSeason] = useState('1');
  const [bulkText, setBulkText] = useState('');
  const [bulkError, setBulkError] = useState('');
  const [bulkSummary, setBulkSummary] = useState('');
  const [bulkSaving, setBulkSaving] = useState(false);

  // Backup + Supabase Cloud Sync state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [backupError, setBackupError] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [syncingSupabase, setSyncingSupabase] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [syncError, setSyncError] = useState('');
  const [configNonce, setConfigNonce] = useState(0);
  const [supabasePanelOpen, setSupabasePanelOpen] = useState(() => !getSupabaseEnvStatus().configured);
  const [sbUrlInput, setSbUrlInput] = useState(() => getSupabaseRuntimeOverride()?.url || '');
  const [sbKeyInput, setSbKeyInput] = useState(() => getSupabaseRuntimeOverride()?.anonKey || '');
  const [showSbKey, setShowSbKey] = useState(false);
  const [testingSupabase, setTestingSupabase] = useState(false);
  const [pushingCatalog, setPushingCatalog] = useState(false);
  const [sbTestResult, setSbTestResult] = useState<SupabaseConnectionTestResult | null>(null);
  const [sbPushMessage, setSbPushMessage] = useState('');
  const [sbPushError, setSbPushError] = useState('');
  const [sqlCopied, setSqlCopied] = useState(false);
  const supabaseEnvStatus = getSupabaseEnvStatus();
  const hasSavedOverride = Boolean(getSupabaseRuntimeOverride());
  const supabaseReady = supabaseEnvStatus.configured;
  void configNonce;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setAuthChecking(true);
    setAuthError('');
    setPwError('');
    setPwSuccess('');

    getAdminAuthStatus(authToken)
      .then((status) => {
        if (cancelled) return;
        setAuthSource(status.source);
        setIsUnlocked(status.authenticated);
        if (!status.authenticated && authToken) {
          onAuthTokenChange(null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setIsUnlocked(false);
        setAuthError(
          err instanceof Error ? err.message : 'Unable to reach admin security service.'
        );
      })
      .finally(() => {
        if (!cancelled) setAuthChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, authToken, onAuthTokenChange]);

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (!authPassword) {
      setAuthError('Please enter your admin password.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const session = await loginAdmin(authPassword);
      onAuthTokenChange(session.token);
      setAuthSource(session.source);
      setIsUnlocked(true);
      setAuthPassword('');
      onNotify('Admin Studio unlocked');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Incorrect admin password.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (authPassword.length < 6) {
      setAuthError('Choose a password with at least 6 characters.');
      return;
    }
    if (authPassword !== authConfirm) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const session = await setupAdminPassword(authPassword);
      onAuthTokenChange(session.token);
      setAuthSource(session.source);
      setIsUnlocked(true);
      setAuthPassword('');
      setAuthConfirm('');
      onNotify('Admin password saved and studio unlocked');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to set admin password.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLock = async () => {
    await logoutAdmin(authToken);
    onAuthTokenChange(null);
    setIsUnlocked(false);
    setAuthPassword('');
    setAuthConfirm('');
    setAuthError('');
    onNotify('Admin Studio locked');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    setPwSuccess('');
    if (!authToken) {
      setPwError('Session expired. Please unlock again.');
      return;
    }
    if (newPw.length < 6) {
      setPwError('New password must be at least 6 characters.');
      return;
    }
    if (newPw !== confirmNewPw) {
      setPwError('New passwords do not match.');
      return;
    }
    setPwSaving(true);
    try {
      await changeAdminPassword(authToken, currentPw, newPw);
      setCurrentPw('');
      setNewPw('');
      setConfirmNewPw('');
      setPwSuccess('Admin password updated.');
      onNotify('Admin password updated');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setPwSaving(false);
    }
  };

  if (!open) return null;

  const toggleTrack = (track: AudioTrack) => {
    setAudioTracks((prev) =>
      prev.includes(track) ? prev.filter((t) => t !== track) : [...prev, track]
    );
  };

  const handleAutoFill = async () => {
    setFetchError('');
    if (!anilistQuery.trim()) {
      setFetchError('Enter an anime name (e.g. Black Clover, Jujutsu Kaisen, One Piece).');
      return;
    }
    setFetching(true);
    try {
      const anime = await fetchFromAniList(anilistQuery);
      setFetchedDraft(anime);
      setTitle(anime.title);
      setStudio(anime.studio);
      setSynopsis(anime.synopsis);
      setCoverImage(anime.coverImage);
      setBannerImage(anime.bannerImage);
      setScore(String(anime.score));
      setYear(String(anime.year));
      setTotalEpisodes(String(anime.totalEpisodes));
      setAudioTracks(anime.audioTracks);
      onNotify(`Fetched "${anime.title}" from AniList`);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Failed to fetch from AniList.');
    } finally {
      setFetching(false);
    }
  };

  const handleAddAnimeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFetchError('Title is required.');
      return;
    }
    const epCount = Math.max(1, parseInt(totalEpisodes, 10) || 12);
    const chosenTracks = audioTracks.length > 0 ? audioTracks : (['Eng Sub'] as AudioTrack[]);

    const newAnime: Anime =
      fetchedDraft && fetchedDraft.title === title.trim()
        ? {
            ...fetchedDraft,
            studio: studio.trim() || fetchedDraft.studio,
            synopsis: synopsis.trim() || fetchedDraft.synopsis,
            coverImage: coverImage.trim() || fetchedDraft.coverImage,
            bannerImage: bannerImage.trim() || fetchedDraft.bannerImage,
            score: Number(score) || fetchedDraft.score,
            year: Number(year) || fetchedDraft.year,
            totalEpisodes: epCount,
            audioTracks: chosenTracks,
            rank: 1,
          }
        : {
            id: `custom-${Date.now()}`,
            title: title.trim(),
            studio: studio.trim() || 'Studio TBA',
            synopsis: synopsis.trim() || 'Added via Admin Studio.',
            coverImage: coverImage.trim(),
            bannerImage: bannerImage.trim() || coverImage.trim(),
            score: Math.min(10, Math.max(0, Number(score) || 8.0)),
            popularity: 50000,
            rank: catalog.length + 1,
            format: epCount === 1 ? 'MOVIE' : 'TV',
            status: 'Ongoing',
            year: Number(year) || 2026,
            totalEpisodes: epCount,
            durationMinutes: epCount === 1 ? 110 : 24,
            genres: ['Action', 'Adventure'],
            audioTracks: chosenTracks,
            episodes: Array.from({ length: Math.min(epCount, 24) }, (_, idx) => ({
              id: `custom-ep-${Date.now()}-${idx + 1}`,
              number: idx + 1,
              season: 1,
              title: `Episode ${idx + 1}`,
              durationMinutes: 24,
              audioLabel: audioTrackToLabel(chosenTracks[0]),
              thumbnail: bannerImage.trim() || coverImage.trim(),
            })),
            characters: [],
            relations: [],
          };

    onAddAnime(newAnime);
    try {
      const synced = await upsertAnimeTitleToSupabase(newAnime);
      onNotify(
        synced
          ? `Added "${newAnime.title}" & synced to Supabase`
          : `Added "${newAnime.title}" to catalog`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : `Saved "${newAnime.title}" locally`);
    }
    setFetchedDraft(null);
    setAnilistQuery('');
    setTitle('');
    setStudio('Studio TBA');
    setSynopsis('');
    setCoverImage('');
    setBannerImage('');
    setScore('8.6');
    setYear('2026');
    setTotalEpisodes('12');
    setFetchError('');
  };

  const selectedAnime =
    catalog.find((a) => a.id === selectedAnimeId) || catalog[0];

  const handleAddEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAnime) return;
    const seasonNum = Math.max(1, parseInt(newEpSeason, 10) || 1);
    const sameSeasonEps = selectedAnime.episodes.filter((ep) => (ep.season || 1) === seasonNum);
    const nextNum =
      sameSeasonEps.length > 0
        ? Math.max(...sameSeasonEps.map((ep) => ep.number)) + 1
        : 1;
    const normalizedMain = newEpUrl.trim() ? normalizeVideoUrl(newEpUrl) : '';
    const normalizedS2 = newEpServer2.trim() ? normalizeVideoUrl(newEpServer2) : '';
    const audioLabel = audioTrackToLabel(newEpAudio);

    const nextEpisode: Episode = {
      id: `${selectedAnime.id}-s${seasonNum}-ep-${Date.now()}`,
      number: nextNum,
      season: seasonNum,
      title: newEpTitle.trim() || (seasonNum > 1 ? `S${seasonNum} Episode ${nextNum}` : `Episode ${nextNum}`),
      durationMinutes: Math.max(1, parseInt(newEpDuration, 10) || 24),
      videoUrl: normalizedMain || undefined,
      server2Url: normalizedS2 || undefined,
      audioTracks: [newEpAudio],
      audioLabel,
      thumbnail: selectedAnime.bannerImage || selectedAnime.coverImage,
    };

    onAddEpisode(selectedAnime.id, nextEpisode);
    setNewEpTitle('');
    setNewEpUrl('');
    setNewEpServer2('');

    let remoteNote = '';
    if (normalizedMain) {
      try {
        const res = await upsertEpisodesToSupabase(selectedAnime.id, [nextEpisode]);
        if (res.syncedToSupabase) remoteNote = ' · Supabase synced';
      } catch (err) {
        remoteNote = err instanceof Error ? ` (${err.message})` : ' (local only)';
      }
    }

    const driveConverted =
      newEpUrl.includes('drive.google.com') && normalizedMain.includes('/preview');
    onNotify(
      driveConverted
        ? `Added S${seasonNum} Ep ${nextNum} (Drive /preview)${remoteNote}`
        : `Added S${seasonNum} Ep ${nextNum} to ${selectedAnime.title}${remoteNote}`
    );
  };

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBulkError('');
    setBulkSummary('');
    if (!selectedAnime) return;
    if (!bulkText.trim()) {
      setBulkError('Paste at least one episode line (e.g. HD1 = https://ok.ru/video/...).');
      return;
    }

    const defaultSeason = Math.max(1, parseInt(newEpSeason, 10) || 1);
    const sameSeasonEps = selectedAnime.episodes.filter((ep) => (ep.season || 1) === defaultSeason);
    const startNumber =
      sameSeasonEps.length > 0
        ? Math.max(...sameSeasonEps.map((ep) => ep.number)) + 1
        : 1;

    const { episodes, skipped, summary } = parseBulkEpisodes(bulkText, {
      startNumber,
      defaultDurationMinutes: selectedAnime.durationMinutes || 24,
      audioTrack: newEpAudio,
      defaultSeason,
      thumbnail: selectedAnime.bannerImage || selectedAnime.coverImage,
      animeId: selectedAnime.id,
    });

    if (episodes.length === 0) {
      setBulkError(
        'No valid links found. Use: HD1 = https://ok.ru/video/123456789 or S2 HD1 = https://...'
      );
      return;
    }

    setBulkSaving(true);
    try {
      // Immediately update local app state + cache so changes appear live without reloading
      onAddEpisodesBulk(selectedAnime.id, episodes);

      let syncedToSupabase = false;
      try {
        const result = await upsertEpisodesToSupabase(selectedAnime.id, episodes);
        syncedToSupabase = result.syncedToSupabase;
      } catch (err) {
        setBulkError(
          err instanceof Error
            ? `Saved locally, but Supabase sync failed: ${err.message}`
            : 'Saved locally, but Supabase upsert failed.'
        );
      }

      const breakdowns: string[] = [];
      if (summary.hindiDubbed > 0) breakdowns.push(`${summary.hindiDubbed} Hindi Dubbed`);
      if (summary.fanDubbed > 0) breakdowns.push(`${summary.fanDubbed} Fan Dubbed`);
      if (summary.originalSub > 0) breakdowns.push(`${summary.originalSub} Original / Sub`);
      const seasonNote =
        summary.seasons.length > 0 ? ` · ${summary.seasons.map((s) => `S${s}`).join(', ')}` : '';
      const skippedNote = skipped > 0 ? ` · ${skipped} skipped` : '';
      const destNote = syncedToSupabase ? ' → synced to Supabase' : ' → saved live to local cache';

      const message = `Upserted ${episodes.length} ep(s): ${breakdowns.join(' · ')}${seasonNote}${skippedNote}${destNote}`;
      setBulkSummary(message);
      setBulkText('');
      onNotify(message);
    } finally {
      setBulkSaving(false);
    }
  };

  const handleSupabaseRefresh = async () => {
    setSyncError('');
    setSyncMessage('');
    setSyncingSupabase(true);
    try {
      const count = await onRefreshSupabase();
      if (count === null) {
        setSyncError(supabaseEnvStatus.message);
      } else {
        const msg =
          count > 0
            ? `Refreshed ${count} published anime title(s) from Supabase.`
            : 'Connected to Supabase (no published titles found yet).';
        setSyncMessage(msg);
        onNotify(msg);
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Supabase refresh failed.');
    } finally {
      setSyncingSupabase(false);
    }
  };

  const handleSaveAndTestSupabase = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncError('');
    setSyncMessage('');
    setSbPushError('');
    setSbPushMessage('');
    setSbTestResult(null);

    try {
      if (sbUrlInput.trim() || sbKeyInput.trim()) {
        const saved = saveSupabaseRuntimeConfig(sbUrlInput, sbKeyInput);
        setSbUrlInput(saved.url);
        setSbKeyInput(saved.anonKey);
        setConfigNonce((n) => n + 1);
      }
    } catch (err) {
      setSbTestResult({
        ok: false,
        statusLabel: 'Invalid Input',
        detail: err instanceof Error ? err.message : 'Invalid Supabase URL or key.',
      });
      return;
    }

    setTestingSupabase(true);
    try {
      const result = await testSupabaseConnection();
      setSbTestResult(result);
      if (result.ok) {
        onNotify(result.detail);
        try {
          await onRefreshSupabase();
        } catch {
          // Keep live test success visible even if catalog refresh hits an unrelated edge case
        }
      }
    } finally {
      setTestingSupabase(false);
    }
  };

  const handleCopySqlSchema = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
      } else {
        throw new Error('Clipboard unavailable');
      }
    } catch {
      const ta = document.createElement('textarea');
      ta.value = SUPABASE_SCHEMA_SQL;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(ta);
      }
    }
    setSqlCopied(true);
    onNotify('Supabase SQL schema copied to clipboard');
    window.setTimeout(() => setSqlCopied(false), 2500);
  };

  const handleClearSupabaseOverride = () => {
    clearSupabaseRuntimeConfig();
    setSbUrlInput('');
    setSbKeyInput('');
    setSbTestResult(null);
    setSbPushMessage('');
    setSbPushError('');
    setConfigNonce((n) => n + 1);
    onNotify('Cleared saved in-app Supabase keys (reverted to default)');
  };

  const handlePushCatalogToCloud = async () => {
    setSbPushError('');
    setSbPushMessage('');
    if (!getSupabaseEnvStatus().configured) {
      setSbPushError('Configure and save your Supabase URL & key first.');
      return;
    }
    if (catalog.length === 0) {
      setSbPushError('Local catalog is empty — nothing to push.');
      return;
    }

    setPushingCatalog(true);
    let pushedTitles = 0;
    let pushedEpisodes = 0;
    const failures: string[] = [];

    try {
      for (const anime of catalog) {
        try {
          const synced = await upsertAnimeTitleToSupabase(anime);
          if (synced) pushedTitles += 1;
          const episodesWithUrls = anime.episodes.filter((ep) => Boolean(ep.videoUrl?.trim()));
          if (episodesWithUrls.length > 0) {
            const epRes = await upsertEpisodesToSupabase(anime.id, episodesWithUrls);
            if (epRes.syncedToSupabase) {
              pushedEpisodes += epRes.upserted;
            }
          }
        } catch (err) {
          failures.push(
            `${anime.title}: ${err instanceof Error ? err.message : 'sync failed'}`
          );
        }
      }

      if (failures.length > 0) {
        setSbPushError(
          `Pushed ${pushedTitles} title(s) & ${pushedEpisodes} episode(s), with ${failures.length} error(s): ${failures[0]}`
        );
      } else {
        const msg = `Pushed ${pushedTitles} title${pushedTitles === 1 ? '' : 's'} and ${pushedEpisodes} episode${pushedEpisodes === 1 ? '' : 's'} to Supabase!`;
        setSbPushMessage(msg);
        onNotify(msg);
      }
    } finally {
      setPushingCatalog(false);
    }
  };

  const handleExportDownload = () => {
    const data = onExportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `anilex-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Backup exported as JSON');
  };

  const handleImportFile = (file?: File) => {
    if (!file) return;
    setBackupError('');
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as AniLexBackupPayload;
        onImportBackup(parsed);
        onNotify(`Restored ${parsed.catalog.length} anime from backup`);
      } catch (err) {
        setBackupError(err instanceof Error ? err.message : 'Invalid JSON backup file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-md dark:bg-black/80 sm:p-4">
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.09] dark:bg-[#0d0f1a]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-studio-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/[0.08] sm:px-6">
          <div className="flex items-center gap-3">
            <span
              className="flex h-10 w-10 items-center justify-center rounded-xl"
              style={{ backgroundColor: `${brand.accentHex}24`, color: brand.accentHex }}
            >
              <Settings className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="admin-studio-title"
                className="font-display text-base font-bold text-slate-900 dark:text-white"
              >
                Mobile Admin Studio
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                AniList auto-fill, smart bulk episodes, Supabase sync &amp; brand controls
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isUnlocked && (
              <button
                type="button"
                onClick={handleLock}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:text-slate-900 dark:border-white/10 dark:bg-[#141726] dark:text-zinc-300 dark:hover:border-white/25 dark:hover:text-white"
                aria-label="Lock Admin Studio"
              >
                <Lock className="h-3.5 w-3.5" />
                Lock
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
              aria-label="Close Admin Studio"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Password Gate */}
        {authChecking ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-slate-400 dark:text-zinc-400" />
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Checking Admin Studio security status...
            </p>
          </div>
        ) : !isUnlocked ? (
          <div className="px-6 py-10">
            <div className="mx-auto max-w-sm">
              <div className="flex flex-col items-center text-center">
                <span
                  className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 dark:border-white/10"
                  style={{ backgroundColor: `${brand.accentHex}20`, color: brand.accentHex }}
                >
                  {authSource === 'none' ? (
                    <KeyRound className="h-5 w-5" />
                  ) : (
                    <Lock className="h-5 w-5" />
                  )}
                </span>
                <h3 className="mt-4 font-display text-lg font-bold text-slate-900 dark:text-white">
                  {authSource === 'none' ? 'Set Admin Password' : 'Admin Studio Locked'}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                  {authSource === 'none'
                    ? 'Create a password (6+ characters) to protect catalog edits, episode management, and backups.'
                    : 'Enter your admin password to manage catalog entries, episodes, and brand settings.'}
                </p>
              </div>

              <form
                onSubmit={authSource === 'none' ? handleSetupSubmit : handleUnlockSubmit}
                className="mt-6 space-y-3.5"
              >
                <div>
                  <label
                    htmlFor="admin-auth-password"
                    className="text-xs font-medium text-slate-600 dark:text-zinc-400"
                  >
                    {authSource === 'none' ? 'New Admin Password' : 'Password'}
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="admin-auth-password"
                      type={showAuthPassword ? 'text' : 'password'}
                      autoFocus
                      autoComplete={authSource === 'none' ? 'new-password' : 'current-password'}
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder={
                        authSource === 'none' ? 'At least 6 characters' : 'Enter password'
                      }
                      className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-3.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-white/15 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-white/35"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAuthPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:text-zinc-500 dark:hover:text-zinc-200"
                      aria-label={showAuthPassword ? 'Hide password' : 'Show password'}
                    >
                      {showAuthPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {authSource === 'none' && (
                  <div>
                    <label
                      htmlFor="admin-auth-confirm"
                      className="text-xs font-medium text-slate-600 dark:text-zinc-400"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="admin-auth-confirm"
                      type={showAuthPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={authConfirm}
                      onChange={(e) => setAuthConfirm(e.target.value)}
                      placeholder="Re-enter password"
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-white/15 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-white/35"
                    />
                  </div>
                )}

                {authError && (
                  <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-5 text-xs font-semibold text-white shadow-lg transition-transform active:scale-[0.98] disabled:opacity-60"
                  style={{ backgroundColor: brand.accentHex }}
                >
                  {authSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Verifying...
                    </>
                  ) : authSource === 'none' ? (
                    <>
                      <ShieldCheck className="h-4 w-4" />
                      Set Password &amp; Unlock
                    </>
                  ) : (
                    <>
                      <Lock className="h-4 w-4" />
                      Unlock Studio
                    </>
                  )}
                </button>
              </form>

              {authSource === 'none' && (
                <p className="mt-4 text-center text-[11px] leading-relaxed text-slate-500 dark:text-zinc-500">
                  Tip: For a persistent passcode across restarts, set{' '}
                  <span className="font-mono text-slate-700 dark:text-zinc-300">ADMIN_PASSCODE</span>{' '}
                  in Settings → Secrets.
                </p>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Tab Strip */}
            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-b border-slate-200 px-5 py-3 dark:border-white/[0.08] sm:px-6">
              {(
                [
                  { id: 'autofill', label: 'Add / Auto-Fill', Icon: Sparkles },
                  { id: 'episodes', label: 'Episodes & Bulk', Icon: ListChecks },
                  { id: 'backup', label: 'Sync & Backup', Icon: Database },
                  { id: 'brand', label: 'Brand & Hero', Icon: Settings },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-transparent text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#141726] dark:text-zinc-300 dark:hover:border-white/20 dark:hover:text-white'
                    }`}
                    style={active ? { backgroundColor: brand.accentHex } : undefined}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
              {tab === 'autofill' && (
                <form onSubmit={handleAddAnimeSubmit} className="space-y-4">
                  {/* Highlighted AniList Auto-Fill Card */}
                  <div className="rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-4 dark:border-violet-500/40 dark:from-violet-950/50 dark:to-[#111425]">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      1-Tap Auto-Fill from AniList Public GraphQL API
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-zinc-400">
                      Fetch real posters, banners, synopsis, studio, score, genres, episodes &amp; voice actors instantly.
                    </p>

                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={anilistQuery}
                        onChange={(e) => setAnilistQuery(e.target.value)}
                        placeholder="Type anime name (e.g. Black Clover, Jujutsu Kaisen)..."
                        className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-white/15 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-violet-400"
                      />
                      <button
                        type="button"
                        onClick={handleAutoFill}
                        disabled={fetching}
                        className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-60"
                      >
                        {fetching ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Fetching...
                          </>
                        ) : (
                          <>
                            <Zap className="h-3.5 w-3.5" />
                            Auto-Fill Anime Data
                          </>
                        )}
                      </button>
                    </div>

                    {fetchError && (
                      <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{fetchError}</p>
                    )}
                  </div>

                  {/* Manual / Prefilled Fields */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Title *
                      </label>
                      <input
                        type="text"
                        required
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Anime title"
                        className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-white/30"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Studio
                      </label>
                      <input
                        type="text"
                        value={studio}
                        onChange={(e) => setStudio(e.target.value)}
                        placeholder="Studio TBA"
                        className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:focus:border-white/30"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                      Synopsis
                    </label>
                    <textarea
                      rows={3}
                      value={synopsis}
                      onChange={(e) => setSynopsis(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-white/30"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Poster URL
                      </label>
                      <input
                        type="url"
                        value={coverImage}
                        onChange={(e) => setCoverImage(e.target.value)}
                        placeholder="https://..."
                        className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-white/30"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Wide Banner URL
                      </label>
                      <input
                        type="url"
                        value={bannerImage}
                        onChange={(e) => setBannerImage(e.target.value)}
                        placeholder="https://..."
                        className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-white/30"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Score
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="10"
                        value={score}
                        onChange={(e) => setScore(e.target.value)}
                        className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 tabular-nums focus:border-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:focus:border-white/30"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Year
                      </label>
                      <input
                        type="number"
                        value={year}
                        onChange={(e) => setYear(e.target.value)}
                        className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 tabular-nums focus:border-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:focus:border-white/30"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Episodes
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={totalEpisodes}
                        onChange={(e) => setTotalEpisodes(e.target.value)}
                        className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 tabular-nums focus:border-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:focus:border-white/30"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                      Audio Tracks
                    </label>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {ALL_AUDIO_TRACKS.map((track) => {
                        const active = audioTracks.includes(track);
                        return (
                          <button
                            key={track}
                            type="button"
                            onClick={() => toggleTrack(track)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                              active
                                ? 'text-slate-900 dark:text-white'
                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-[#06070d] dark:text-zinc-400 dark:hover:text-white'
                            }`}
                            style={
                              active
                                ? {
                                    borderColor: brand.accentHex,
                                    backgroundColor: `${brand.accentHex}22`,
                                  }
                                : undefined
                            }
                          >
                            {track}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="submit"
                      className="inline-flex h-10 items-center gap-2 rounded-xl px-5 text-xs font-semibold text-white shadow-lg transition-transform active:scale-[0.98]"
                      style={{ backgroundColor: brand.accentHex }}
                    >
                      <Plus className="h-4 w-4" />
                      Add Anime to Catalog
                    </button>
                  </div>
                </form>
              )}

              {tab === 'episodes' && (
                <div className="space-y-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <select
                      value={selectedAnime?.id || ''}
                      onChange={(e) => setSelectedAnimeId(e.target.value)}
                      className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 focus:outline-none dark:border-white/15 dark:bg-[#06070d] dark:text-white"
                    >
                      {catalog.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.title} ({a.episodes.length} eps)
                        </option>
                      ))}
                    </select>
                    {selectedAnime && catalog.length > 1 && (
                      <button
                        type="button"
                        onClick={async () => {
                          const targetId = selectedAnime.id;
                          const targetTitle = selectedAnime.title;
                          const next = catalog.find((a) => a.id !== targetId);
                          onDeleteAnime(targetId);
                          if (next) setSelectedAnimeId(next.id);
                          try {
                            await deleteAnimeTitleFromSupabase(targetId);
                            onNotify(`Removed "${targetTitle}"`);
                          } catch {
                            onNotify(`Removed "${targetTitle}" locally`);
                          }
                        }}
                        className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove Anime
                      </button>
                    )}
                  </div>

                  {/* Mode Switcher + Audio Category */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-white/[0.08] dark:bg-[#141726]">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEpMode('single')}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                          epMode === 'single'
                            ? 'text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white'
                        }`}
                        style={epMode === 'single' ? { backgroundColor: brand.accentHex } : undefined}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Single Ep
                      </button>
                      <button
                        type="button"
                        onClick={() => setEpMode('bulk')}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                          epMode === 'bulk'
                            ? 'text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white'
                        }`}
                        style={epMode === 'bulk' ? { backgroundColor: brand.accentHex } : undefined}
                      >
                        <Layers className="h-3.5 w-3.5" />
                        Bulk Paste
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={newEpSeason}
                        onChange={(e) => setNewEpSeason(e.target.value)}
                        aria-label="Default season"
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900 tabular-nums focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white"
                      >
                        {[1, 2, 3, 4, 5].map((s) => (
                          <option key={s} value={s}>
                            Season {s}
                          </option>
                        ))}
                      </select>
                      <select
                        value={newEpAudio}
                        onChange={(e) => setNewEpAudio(e.target.value as AudioTrack)}
                        aria-label="Episode audio category"
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white"
                      >
                        {ALL_AUDIO_TRACKS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {epMode === 'single' ? (
                    <form
                      onSubmit={handleAddEpisode}
                      className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/[0.08] dark:bg-[#141726]"
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        Add Single Episode (MP4, HLS .m3u8, Google Drive /view, or Embed)
                      </div>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_100px]">
                        <input
                          type="text"
                          value={newEpTitle}
                          onChange={(e) => setNewEpTitle(e.target.value)}
                          placeholder="Episode title"
                          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500"
                        />
                        <input
                          type="number"
                          min="1"
                          value={newEpDuration}
                          onChange={(e) => setNewEpDuration(e.target.value)}
                          placeholder="Min"
                          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 tabular-nums focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white"
                        />
                      </div>
                      <input
                        type="url"
                        value={newEpUrl}
                        onChange={(e) => setNewEpUrl(e.target.value)}
                        placeholder="Server 1 URL (MP4 / .m3u8 / Google Drive /view link)"
                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500"
                      />
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="url"
                          value={newEpServer2}
                          onChange={(e) => setNewEpServer2(e.target.value)}
                          placeholder="Optional Server 2 backup mirror URL"
                          className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500"
                        />
                        <button
                          type="submit"
                          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-semibold text-white"
                          style={{ backgroundColor: brand.accentHex }}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Ep
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form
                      onSubmit={handleBulkSubmit}
                      className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/[0.08] dark:bg-[#141726]"
                    >
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          Smart Bulk Episode Parser
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                          Auto-maps <span className="font-mono font-semibold">HD</span> → Hindi Dubbed,{' '}
                          <span className="font-mono font-semibold">FD</span> → Fan Dubbed,{' '}
                          <span className="font-mono font-semibold">OD</span> → Original / Sub. Supports optional seasons (<span className="font-mono">S2 HD1</span>), OK.ru, and Drive <span className="font-mono">/view</span> links.
                        </p>
                      </div>
                      <textarea
                        rows={6}
                        value={bulkText}
                        onChange={(e) => setBulkText(e.target.value)}
                        placeholder={`HD1 = https://ok.ru/video/123456789\nHD2 = https://ok.ru/video/987654321\nFD1 = https://ok.ru/video/112233445\nOD1 = https://ok.ru/video/556677889\nS2 HD1 = https://ok.ru/video/998877665`}
                        className="w-full rounded-xl border border-slate-200 bg-white p-3 font-mono text-[11px] text-slate-900 placeholder:text-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500"
                      />
                      {bulkError && (
                        <p className="text-xs text-rose-600 dark:text-rose-400">{bulkError}</p>
                      )}
                      {bulkSummary && (
                        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                          {bulkSummary}
                        </p>
                      )}
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={bulkSaving}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold text-white disabled:opacity-60"
                          style={{ backgroundColor: brand.accentHex }}
                        >
                          {bulkSaving ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Upserting...
                            </>
                          ) : (
                            <>
                              <Layers className="h-3.5 w-3.5" />
                              Upsert All Episodes
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  )}

                  {selectedAnime && (
                    <div className="max-h-60 divide-y divide-slate-200 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-[#06070d]">
                      {selectedAnime.episodes.map((ep) => {
                        const src = parseVideoSource(ep.videoUrl);
                        const seasonNum = ep.season || 1;
                        return (
                          <div
                            key={ep.id}
                            className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="font-semibold text-slate-900 tabular-nums dark:text-white">
                                {seasonNum > 1 ? `S${seasonNum} Ep ${ep.number}` : `Ep ${ep.number}`}
                              </span>
                              <span className="mx-2 text-slate-400 dark:text-zinc-600">·</span>
                              <span className="text-slate-600 dark:text-zinc-300">{ep.title}</span>
                              {ep.audioLabel && (
                                <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                  {ep.audioLabel}
                                </span>
                              )}
                              {ep.videoUrl && (
                                <span className="ml-1.5 rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-bold text-violet-600 dark:text-violet-300">
                                  {getVideoSourceBadge(src.kind)}
                                </span>
                              )}
                              {ep.server2Url && (
                                <span className="ml-1 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-300">
                                  S2
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                onDeleteEpisode(selectedAnime.id, ep.id);
                                try {
                                  await deleteEpisodeFromSupabase(ep.id);
                                } catch {
                                  // Already removed from local state & cache
                                }
                              }}
                              className="text-slate-400 hover:text-rose-500 dark:text-zinc-500 dark:hover:text-rose-400"
                              aria-label={`Delete episode ${ep.number}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 'backup' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/[0.08] dark:bg-[#141726]">
                      <div className="text-xs text-slate-500 dark:text-zinc-400">Catalog Titles</div>
                      <div className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
                        {catalog.length}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/[0.08] dark:bg-[#141726]">
                      <div className="text-xs text-slate-500 dark:text-zinc-400">Total Episodes</div>
                      <div className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
                        {catalog.reduce((sum, a) => sum + a.episodes.length, 0)}
                      </div>
                    </div>
                    <div className="col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/[0.08] dark:bg-[#141726] sm:col-span-1">
                      <div className="text-xs text-slate-500 dark:text-zinc-400">Storage Mode</div>
                      <div className={`mt-1 text-sm font-semibold ${supabaseReady ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                        {supabaseEnvStatus.shortLabel}
                      </div>
                      {!supabaseReady && (
                        <div className="mt-1 text-[10px] font-medium text-amber-700/90 dark:text-amber-300/80">
                          {supabaseEnvStatus.missingUrl && supabaseEnvStatus.missingAnonKey
                            ? 'Missing URL & Anon Key'
                            : supabaseEnvStatus.missingUrl
                            ? 'VITE_SUPABASE_URL unset'
                            : supabaseEnvStatus.missingAnonKey
                            ? 'VITE_SUPABASE_ANON_KEY unset'
                            : 'Check URL format'}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Supabase Cloud Sync */}
                  <div className={`rounded-xl border p-4 ${supabaseReady ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-950/20' : 'border-amber-200 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-950/20'}`}>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                          <CloudDownload className={`h-4 w-4 ${supabaseReady ? 'text-emerald-500' : 'text-amber-500'}`} />
                          Supabase Catalog Sync
                        </div>
                        <p className="mt-1 text-[11px] text-slate-600 dark:text-zinc-400">
                          {supabaseEnvStatus.message}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleSupabaseRefresh}
                        disabled={syncingSupabase}
                        className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        {syncingSupabase ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Refreshing...
                          </>
                        ) : (
                          'Refresh Catalog'
                        )}
                      </button>
                    </div>
                    {syncError && (
                      <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{syncError}</p>
                    )}
                    {syncMessage && (
                      <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-300">
                        {syncMessage}
                      </p>
                    )}
                  </div>

                  {/* Collapsible Supabase Cloud Setup & Test Panel */}
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-white/[0.08] dark:bg-[#141726]">
                    <button
                      type="button"
                      onClick={() => setSupabasePanelOpen((openNow) => !openNow)}
                      className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-slate-100/80 dark:hover:bg-white/[0.03]"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Database className="h-4 w-4 text-violet-500" />
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          Supabase Cloud Setup &amp; Test
                        </span>
                        {sbTestResult?.ok ? (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            Connected to Supabase Cloud
                            {typeof sbTestResult.titleCount === 'number'
                              ? ` (${sbTestResult.titleCount} titles${
                                  typeof sbTestResult.episodeCount === 'number'
                                    ? ` · ${sbTestResult.episodeCount} eps`
                                    : ''
                                })`
                              : ''}
                          </span>
                        ) : supabaseEnvStatus.source === 'override' ? (
                          <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-bold text-violet-600 dark:text-violet-300">
                            Saved Keys Active
                          </span>
                        ) : supabaseEnvStatus.source === 'env' ? (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                            Env Vars Active
                          </span>
                        ) : supabaseEnvStatus.source === 'builtin' ? (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                            Built-In Cloud Active
                          </span>
                        ) : null}
                      </div>
                      {supabasePanelOpen ? (
                        <ChevronUp className="h-4 w-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-400" />
                      )}
                    </button>

                    {supabasePanelOpen && (
                      <form
                        onSubmit={handleSaveAndTestSupabase}
                        className="space-y-3 border-t border-slate-200 px-4 py-4 dark:border-white/[0.08]"
                      >
                        <p className="text-[11px] leading-relaxed text-slate-600 dark:text-zinc-400">
                          Auto-cleans mobile copy-paste noise (quotes, duplicates, <span className="font-mono">VITE_SUPABASE_URL=</span> prefixes). Supports new <span className="font-mono font-semibold">sb_publishable_...</span> keys and legacy <span className="font-mono font-semibold">eyJ...</span> anon JWTs.
                        </p>

                        <div>
                          <label className="text-[11px] font-medium text-slate-600 dark:text-zinc-400">
                            Supabase Project URL
                          </label>
                          <input
                            type="text"
                            inputMode="url"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            value={sbUrlInput}
                            onChange={(e) => setSbUrlInput(e.target.value)}
                            placeholder={supabaseEnvStatus.effectiveUrl || 'https://your-project.supabase.co'}
                            className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-medium text-slate-600 dark:text-zinc-400">
                            Publishable / Anon Key
                          </label>
                          <div className="relative mt-1">
                            <input
                              type={showSbKey ? 'text' : 'password'}
                              autoCapitalize="none"
                              autoCorrect="off"
                              spellCheck={false}
                              value={sbKeyInput}
                              onChange={(e) => setSbKeyInput(e.target.value)}
                              placeholder="sb_publishable_... or eyJ..."
                              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-3 pr-9 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500"
                            />
                            <button
                              type="button"
                              onClick={() => setShowSbKey((v) => !v)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:text-zinc-500 dark:hover:text-zinc-200"
                              aria-label={showSbKey ? 'Hide Supabase key' : 'Show Supabase key'}
                            >
                              {showSbKey ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="submit"
                            disabled={testingSupabase}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-60"
                          >
                            {testingSupabase ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Testing...
                              </>
                            ) : (
                              <>
                                <ShieldCheck className="h-3.5 w-3.5" />
                                Save &amp; Test Connection
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={handlePushCatalogToCloud}
                            disabled={pushingCatalog || !supabaseReady}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
                          >
                            {pushingCatalog ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Pushing...
                              </>
                            ) : (
                              <>
                                <CloudUpload className="h-3.5 w-3.5" />
                                Push Local Catalog to Cloud
                              </>
                            )}
                          </button>

                          {hasSavedOverride && (
                            <button
                              type="button"
                              onClick={handleClearSupabaseOverride}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-[#06070d] dark:text-zinc-300 dark:hover:bg-white/10"
                            >
                              Clear Saved Keys
                            </button>
                          )}
                        </div>

                        {/* One-Tap Copy Supabase SQL Setup */}
                        <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/[0.08] dark:bg-[#06070d] sm:flex-row sm:items-center sm:justify-between">
                          <div className="text-[11px] leading-snug text-slate-600 dark:text-zinc-400">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              First-time table setup
                            </div>
                            Open Supabase → SQL Editor → Paste → Run (only needed once)
                          </div>
                          <button
                            type="button"
                            onClick={handleCopySqlSchema}
                            className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-violet-300 bg-violet-50 px-3 text-xs font-semibold text-violet-700 hover:bg-violet-100 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-500/25"
                          >
                            {sqlCopied ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                SQL Copied!
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Copy Supabase SQL Setup
                              </>
                            )}
                          </button>
                        </div>

                        {sbTestResult && (
                          <div
                            className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                              sbTestResult.ok
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                                : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
                            }`}
                          >
                            {sbTestResult.ok ? (
                              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                            ) : (
                              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                            )}
                            <div>
                              <span className="font-semibold">
                                {sbTestResult.ok ? 'Connected to Supabase Cloud' : sbTestResult.statusLabel}:
                              </span>{' '}
                              {sbTestResult.detail}
                            </div>
                          </div>
                        )}

                        {sbPushError && (
                          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                            {sbPushError}
                          </p>
                        )}
                        {sbPushMessage && (
                          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                            {sbPushMessage}
                          </p>
                        )}
                      </form>
                    )}
                  </div>

                  {/* JSON Backup Actions */}
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={handleExportDownload}
                      className="inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-semibold text-white"
                      style={{ backgroundColor: brand.accentHex }}
                    >
                      <Download className="h-4 w-4" />
                      Export JSON Backup
                    </button>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-900 hover:bg-slate-100 dark:border-white/15 dark:bg-[#141726] dark:text-white dark:hover:bg-white/10"
                    >
                      <Upload className="h-4 w-4" />
                      Import JSON Backup
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json"
                      className="hidden"
                      onChange={(e) => handleImportFile(e.target.files?.[0])}
                    />

                    {!confirmReset ? (
                      <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        className="inline-flex h-10 items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
                      >
                        <RotateCcw className="h-4 w-4" />
                        Reset Defaults
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onResetAll();
                            setConfirmReset(false);
                            onNotify('Catalog reset to starter AniList library');
                          }}
                          className="h-10 rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-500"
                        >
                          Confirm Reset
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReset(false)}
                          className="h-10 rounded-xl border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-transparent"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>

                  {backupError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{backupError}</p>
                  )}
                </div>
              )}

              {tab === 'brand' && (
                <div className="space-y-4">
                  <div>
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                      App Brand Name
                    </label>
                    <input
                      type="text"
                      value={brand.brandName}
                      onChange={(e) => onUpdateBrand({ brandName: e.target.value })}
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:focus:border-white/30"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                      Home Announcement Notice (leave blank to hide)
                    </label>
                    <input
                      type="text"
                      value={brand.announcement || ''}
                      onChange={(e) => onUpdateBrand({ announcement: e.target.value })}
                      placeholder="e.g. Solo Leveling Ep 9 Hindi Dub drops tonight at 10 PM IST!"
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-white/30"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Telegram Handle
                      </label>
                      <input
                        type="text"
                        value={brand.telegramHandle}
                        onChange={(e) => onUpdateBrand({ telegramHandle: e.target.value })}
                        className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:focus:border-white/30"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Telegram URL
                      </label>
                      <input
                        type="url"
                        value={brand.telegramUrl}
                        onChange={(e) => onUpdateBrand({ telegramUrl: e.target.value })}
                        className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:focus:border-white/30"
                      />
                    </div>
                  </div>

                  {/* Hero Spotlight Picks */}
                  <div>
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                      Hero Spotlight Picks (shown in Home carousel)
                    </label>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {catalog.slice(0, 12).map((a) => {
                        const active = Boolean(a.isFeatured);
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => onToggleFeatured(a.id)}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                              active
                                ? 'border-amber-400/60 bg-amber-400/15 text-amber-700 dark:text-amber-300'
                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-[#06070d] dark:text-zinc-400 dark:hover:text-white'
                            }`}
                          >
                            <Star
                              className={`h-3 w-3 ${active ? 'fill-amber-400 text-amber-400' : ''}`}
                            />
                            <span className="max-w-[120px] truncate">{a.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                      Accent Palette
                    </label>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {ACCENT_PRESETS.map((preset) => {
                        const active = brand.accentHex === preset.hex;
                        return (
                          <button
                            key={preset.hex}
                            type="button"
                            onClick={() =>
                              onUpdateBrand({ accentHex: preset.hex, accentSoft: preset.soft })
                            }
                            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors ${
                              active
                                ? 'border-slate-400 bg-slate-100 text-slate-900 dark:border-white/40 dark:bg-white/[0.08] dark:text-white'
                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-[#06070d] dark:text-zinc-400 dark:hover:text-white'
                            }`}
                          >
                            <span
                              className="h-3 w-3 rounded-full"
                              style={{ backgroundColor: preset.hex }}
                            />
                            {preset.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                      Default Audio Preference
                    </label>
                    <select
                      value={brand.defaultAudio}
                      onChange={(e) =>
                        onUpdateBrand({ defaultAudio: e.target.value as AudioTrack })
                      }
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white"
                    >
                      {ALL_AUDIO_TRACKS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Security & Admin Password Section */}
                  <div className="border-t border-slate-200 pt-5 dark:border-white/[0.08]">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                          Security &amp; Admin Password
                        </h3>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                          {authSource === 'env'
                            ? 'Managed by the ADMIN_PASSCODE secret in Settings → Secrets.'
                            : 'Update the password used to unlock Mobile Admin Studio.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleLock}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-[#141726] dark:text-zinc-200 dark:hover:bg-white/10"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Lock Now
                      </button>
                    </div>

                    {authSource !== 'env' && (
                      <form onSubmit={handleChangePassword} className="mt-3 space-y-2.5">
                        <input
                          type="password"
                          autoComplete="current-password"
                          value={currentPw}
                          onChange={(e) => setCurrentPw(e.target.value)}
                          placeholder="Current password"
                          className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500"
                        />
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <input
                            type="password"
                            autoComplete="new-password"
                            value={newPw}
                            onChange={(e) => setNewPw(e.target.value)}
                            placeholder="New password (6+ chars)"
                            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500"
                          />
                          <input
                            type="password"
                            autoComplete="new-password"
                            value={confirmNewPw}
                            onChange={(e) => setConfirmNewPw(e.target.value)}
                            placeholder="Confirm new password"
                            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:border-white/10 dark:bg-[#06070d] dark:text-white dark:placeholder:text-zinc-500"
                          />
                        </div>
                        {pwError && (
                          <p className="text-xs text-rose-600 dark:text-rose-400">{pwError}</p>
                        )}
                        {pwSuccess && (
                          <p className="text-xs text-emerald-600 dark:text-emerald-400">
                            {pwSuccess}
                          </p>
                        )}
                        <button
                          type="submit"
                          disabled={pwSaving}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3.5 text-xs font-semibold text-slate-900 hover:bg-slate-200 disabled:opacity-60 dark:border-white/15 dark:bg-[#141726] dark:text-white dark:hover:bg-white/10"
                        >
                          {pwSaving ? 'Updating...' : 'Update Password'}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
