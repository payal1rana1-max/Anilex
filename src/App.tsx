import { useEffect, useState } from 'react';
import { AdminStudioModal } from './components/AdminStudioModal';
import { CatalogView } from './components/CatalogView';
import { DownloadsView } from './components/DownloadsView';
import { HomeView } from './components/HomeView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PlayerView } from './components/PlayerView';
import { ProfileView } from './components/ProfileView';
import { ScheduleView } from './components/ScheduleView';
import { TelegramModal } from './components/TelegramModal';
import { TopNav } from './components/TopNav';
import { useAniLexStore } from './hooks/useAniLexStore';
import type { Anime, ExplorePreset, ViewRoute } from './types/anime';

export default function App() {
  const store = useAniLexStore();
  const [view, setView] = useState<ViewRoute>('home');
  const [previousView, setPreviousView] = useState<ViewRoute>('home');
  const [explorePreset, setExplorePreset] = useState<ExplorePreset | undefined>(undefined);
  const [selectedAnimeId, setSelectedAnimeId] = useState<string | null>(null);
  const [selectedEpisode, setSelectedEpisode] = useState<number | undefined>(undefined);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [telegramOpen, setTelegramOpen] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('anilex_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('anilex_theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const showToast = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  const handleNavigate = (next: ViewRoute) => {
    setExplorePreset(undefined);
    setView(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateExplore = (
    route: 'series' | 'movies' | 'trending' | 'explore' | 'az',
    preset?: ExplorePreset
  ) => {
    setExplorePreset(preset);
    setView(route);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectAnime = (anime: Anime, episodeNumber?: number) => {
    if (view !== 'player') setPreviousView(view);
    setSelectedAnimeId(anime.id);
    setSelectedEpisode(episodeNumber);
    setView('player');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCloseTelegram = (dontShowAgain?: boolean) => {
    setTelegramOpen(false);
    if (dontShowAgain) {
      try {
        localStorage.setItem('anilex_tg_dismissed', '1');
      } catch {
        // Ignore storage errors
      }
    }
  };

  const activeAnime = selectedAnimeId
    ? store.catalog.find((a) => a.id === selectedAnimeId) || store.catalog[0]
    : store.catalog[0];

  return (
    <div className="min-h-screen bg-[#f5f6fa] text-slate-900 dark:bg-[#06070d] dark:text-[#f4f4f8] pb-20 md:pb-0 transition-colors duration-200">
      <TopNav
        currentView={view}
        onNavigate={handleNavigate}
        onSelectAnime={handleSelectAnime}
        onOpenAdmin={() => setAdminOpen(true)}
        onOpenTelegram={() => setTelegramOpen(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
        catalog={store.catalog}
        brand={store.brand}
        profile={store.profile}
        notifications={store.notifications}
        unreadCount={store.unreadCount}
        onMarkAllRead={store.markAllNotificationsRead}
        onMarkRead={store.markNotificationRead}
      />

      <main>
        {view === 'home' && (
          <HomeView
            catalog={store.catalog}
            watchlist={store.watchlist}
            continueWatching={store.continueWatching}
            onWatch={handleSelectAnime}
            onToggleList={(id) => {
              const wasIn = Boolean(store.watchlist[id]);
              store.toggleInMyList(id);
              showToast(wasIn ? 'Removed from My List' : 'Saved to My List');
            }}
            onNavigateExplore={handleNavigateExplore}
            accentHex={store.brand.accentHex}
            brandName={store.brand.brandName}
            announcement={store.brand.announcement}
            onNotify={showToast}
          />
        )}

        {(view === 'series' ||
          view === 'movies' ||
          view === 'trending' ||
          view === 'languages' ||
          view === 'az' ||
          view === 'explore' ||
          view === 'mylist') && (
          <CatalogView
            mode={view}
            preset={explorePreset}
            catalog={store.catalog}
            watchlist={store.watchlist}
            onWatch={handleSelectAnime}
            accentHex={store.brand.accentHex}
          />
        )}

        {view === 'schedule' && (
          <ScheduleView
            catalog={store.catalog}
            watchlist={store.watchlist}
            onWatch={handleSelectAnime}
            accentHex={store.brand.accentHex}
          />
        )}

        {view === 'downloads' && (
          <DownloadsView
            downloads={store.downloads}
            catalog={store.catalog}
            brand={store.brand}
            onPlay={handleSelectAnime}
            onRemove={store.removeDownloadRecord}
            onClearAll={store.clearDownloads}
            onExplore={() => handleNavigate('explore')}
            onNotify={showToast}
          />
        )}

        {view === 'profile' && (
          <ProfileView
            profile={store.profile}
            catalog={store.catalog}
            watchlist={store.watchlist}
            stats={store.stats}
            continueWatching={store.continueWatching}
            onWatch={handleSelectAnime}
            onUpdateProfile={(patch) => {
              store.updateProfile(patch);
              showToast('Profile updated');
            }}
            accentHex={store.brand.accentHex}
          />
        )}

        {view === 'player' && activeAnime && (
          <PlayerView
            anime={activeAnime}
            initialEpisode={selectedEpisode}
            entry={store.watchlist[activeAnime.id]}
            comments={store.comments}
            catalog={store.catalog}
            brand={store.brand}
            onBack={() => handleNavigate(previousView === 'player' ? 'home' : previousView)}
            onSelectAnime={handleSelectAnime}
            onSetStatus={(id, status) => {
              store.setWatchStatus(id, status);
              showToast(status ? `Marked as ${status}` : 'Removed from list');
            }}
            onToggleFavorite={(id) => {
              const wasFav = store.watchlist[id]?.favorited;
              store.toggleFavorite(id);
              showToast(wasFav ? 'Removed from favorites' : 'Added to favorites');
            }}
            onUpdateProgress={store.updatePlaybackProgress}
            onToggleEpisodeWatched={store.toggleEpisodeWatched}
            onAddComment={(animeId, text, ep, isSpoiler) => {
              store.addComment(animeId, text, ep, isSpoiler);
              showToast('Comment posted');
            }}
            onToggleCommentLike={store.toggleCommentLike}
            downloads={store.downloads}
            onRecordDownload={store.addDownloadRecord}
            onNotify={showToast}
          />
        )}
      </main>

      <MobileBottomNav
        currentView={view}
        onNavigate={handleNavigate}
        accentHex={store.brand.accentHex}
      />

      <TelegramModal
        open={telegramOpen}
        onClose={handleCloseTelegram}
        brand={store.brand}
      />

      <AdminStudioModal
        open={adminOpen}
        onClose={() => setAdminOpen(false)}
        authToken={adminToken}
        onAuthTokenChange={setAdminToken}
        catalog={store.catalog}
        brand={store.brand}
        onAddAnime={store.addAnime}
        onDeleteAnime={store.deleteAnime}
        onAddEpisode={store.addEpisodeToAnime}
        onAddEpisodesBulk={store.addEpisodesBulk}
        onDeleteEpisode={store.deleteEpisodeFromAnime}
        onToggleFeatured={store.toggleFeaturedAnime}
        onRefreshSupabase={store.refreshCatalogFromSupabase}
        onExportBackup={store.exportBackup}
        onImportBackup={store.importBackup}
        onResetAll={store.resetAllData}
        onUpdateBrand={store.updateBrand}
        onNotify={showToast}
      />

      <OfflineIndicator />

      {/* Lightweight Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-slate-200 bg-white/95 px-4 py-2.5 text-xs font-semibold text-slate-900 shadow-2xl backdrop-blur-md dark:border-white/15 dark:bg-[#0d0f1a]/95 dark:text-white md:bottom-6"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
