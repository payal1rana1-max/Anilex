import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CheckCheck, Moon, Search, Send, Settings, Star, Sun, X } from 'lucide-react';
import { MediaImage } from './MediaImage';
import { matchesMultiTokenSearch } from '../utils/search';
import type {
  Anime,
  BrandSettings,
  NotificationItem,
  UserProfile,
  ViewRoute,
} from '../types/anime';

interface TopNavProps {
  currentView: ViewRoute;
  onNavigate: (view: ViewRoute) => void;
  onSelectAnime: (anime: Anime, episodeNumber?: number) => void;
  onOpenAdmin: () => void;
  onOpenTelegram: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  catalog: Anime[];
  brand: BrandSettings;
  profile: UserProfile;
  notifications: NotificationItem[];
  unreadCount: number;
  onMarkAllRead: () => void;
  onMarkRead: (id: string) => void;
}

const DESKTOP_LINKS: { id: ViewRoute; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'series', label: 'Series' },
  { id: 'movies', label: 'Movies' },
  { id: 'trending', label: 'Trending' },
  { id: 'languages', label: 'Languages' },
  { id: 'az', label: 'A–Z' },
];

export function TopNav({
  currentView,
  onNavigate,
  onSelectAnime,
  onOpenAdmin,
  onOpenTelegram,
  theme,
  onToggleTheme,
  catalog,
  brand,
  profile,
  notifications,
  unreadCount,
  onMarkAllRead,
  onMarkRead,
}: TopNavProps) {
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const logoTapsRef = useRef<{ count: number; timer: number | null }>({
    count: 0,
    timer: null,
  });

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      if (logoTapsRef.current.timer) {
        window.clearTimeout(logoTapsRef.current.timer);
      }
    };
  }, []);

  const searchResults = useMemo(() => {
    if (!query.trim()) return [];
    return catalog.filter((a) => matchesMultiTokenSearch(a, query)).slice(0, 6);
  }, [catalog, query]);

  const handlePickResult = (anime: Anime) => {
    setQuery('');
    setSearchFocused(false);
    setMobileSearchOpen(false);
    onSelectAnime(anime);
  };

  // Hidden 5-tap gesture on brand logo opens PIN-locked Admin Studio
  const handleLogoTap = () => {
    const tracker = logoTapsRef.current;
    tracker.count += 1;
    if (tracker.timer) window.clearTimeout(tracker.timer);

    if (tracker.count >= 5) {
      tracker.count = 0;
      tracker.timer = null;
      onOpenAdmin();
      return;
    }

    tracker.timer = window.setTimeout(() => {
      tracker.count = 0;
      tracker.timer = null;
    }, 2000);

    onNavigate('home');
  };

  const brandInitial = brand.brandName.trim().charAt(0).toUpperCase() || 'A';

  return (
    <header className="sticky top-0 z-40 h-16 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl transition-colors dark:border-white/[0.09] dark:bg-[#06070d]/85">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 px-4 lg:gap-8 lg:px-8">
        {/* Brand (5 taps within 2s opens Admin Studio) */}
        <button
          type="button"
          onClick={handleLogoTap}
          className="group flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff2e63]"
          aria-label={`${brand.brandName} Home`}
        >
          <span className="relative flex h-10 w-10 items-center justify-center">
            {/* Soft circular glowing halo */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -inset-1.5 rounded-full opacity-75 blur-md transition-opacity duration-300 group-hover:opacity-100"
              style={{
                background: `radial-gradient(circle, ${brand.accentHex}99 0%, rgba(139, 92, 246, 0.48) 45%, transparent 72%)`,
              }}
            />
            {/* Dark radial gradient circular backing for crisp contrast on light & dark headers */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full shadow-md ring-1 ring-slate-900/20 dark:ring-white/20"
              style={{
                background:
                  'radial-gradient(circle at 35% 30%, #271b3d 0%, #100e1b 68%, #06070d 100%)',
              }}
            />
            {/* Brand initial badge */}
            <span
              className="relative flex h-7 w-7 items-center justify-center rounded-lg text-xs font-extrabold text-white shadow-sm ring-1 ring-white/25 transition-transform duration-200 group-hover:scale-105"
              style={{
                background: `linear-gradient(135deg, ${brand.accentHex} 0%, #8b5cf6 100%)`,
                boxShadow: `0 0 12px ${brand.accentHex}66`,
              }}
            >
              {brandInitial}
            </span>
          </span>
          <span className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
            {brand.brandName}
          </span>
        </button>

        {/* Desktop Nav Links */}
        <nav className="hidden md:flex items-center gap-5 lg:gap-6" aria-label="Primary navigation">
          {DESKTOP_LINKS.map((link) => {
            const active = currentView === link.id;
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => onNavigate(link.id)}
                className={`relative whitespace-nowrap shrink-0 py-1 text-sm font-medium transition-colors ${
                  active
                    ? 'font-semibold text-slate-950 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                {link.label}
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
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Desktop Search Pill */}
          <div ref={searchRef} className="relative hidden lg:block">
            <div
              className={`flex h-9 w-56 items-center gap-2 rounded-full border px-3.5 transition-colors xl:w-64 ${
                searchFocused
                  ? 'border-slate-300 bg-white dark:border-white/25 dark:bg-[#0d0f1a]'
                  : 'border-slate-200 bg-slate-100/90 hover:border-slate-300 dark:border-white/[0.09] dark:bg-[#0d0f1a] dark:hover:border-white/20'
              }`}
            >
              <Search className="h-4 w-4 shrink-0 text-slate-400 dark:text-zinc-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                placeholder="Search anime, studio, year..."
                aria-label="Search anime or studio"
                className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-zinc-500"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-slate-400 hover:text-slate-700 dark:text-zinc-500 dark:hover:text-white"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {searchFocused && query.trim().length > 0 && (
              <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.09] dark:bg-[#0d0f1a]">
                {searchResults.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500 dark:text-zinc-400">
                    No anime matching &ldquo;{query}&rdquo;
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {searchResults.map((anime) => (
                      <button
                        key={anime.id}
                        type="button"
                        onClick={() => handlePickResult(anime)}
                        className="flex w-full items-center gap-3 p-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                      >
                        <MediaImage
                          src={anime.coverImage}
                          alt={anime.title}
                          fallbackTitle={anime.title}
                          accentColor={anime.accentColor}
                          className="h-12 w-9 shrink-0 rounded-md object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-slate-900 dark:text-white">
                            {anime.title}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                            <span>{anime.format}</span>
                            <span aria-hidden="true">·</span>
                            <span>{anime.year}</span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5 text-amber-500 tabular-nums dark:text-amber-400">
                              <Star className="h-3 w-3 fill-amber-400" />
                              {anime.score.toFixed(1)}
                            </span>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Mobile Search Icon */}
          <button
            type="button"
            onClick={() => setMobileSearchOpen((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white lg:hidden"
            aria-label="Toggle search"
          >
            <Search className="h-4 w-4" />
          </button>

          {/* Telegram Community Modal Trigger */}
          <button
            type="button"
            onClick={onOpenTelegram}
            className="flex h-9 w-9 items-center justify-center rounded-full text-sky-600 transition-colors hover:bg-sky-500/10 hover:text-sky-500 dark:text-sky-400 dark:hover:bg-sky-500/15"
            aria-label="Join Telegram channel"
            title="Telegram Community"
          >
            <Send className="h-4 w-4" />
          </button>

          {/* Dark / Light Theme Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>

          {/* Notifications */}
          <div ref={notifRef} className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              className="relative flex h-9 w-9 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span
                  className="absolute right-2 top-2 h-2 w-2 rounded-full ring-2 ring-white dark:ring-[#06070d]"
                  style={{ backgroundColor: brand.accentHex }}
                />
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.09] dark:bg-[#0d0f1a]">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-white/[0.08]">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    Notifications
                  </span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={onMarkAllRead}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      Mark read
                    </button>
                  )}
                </div>
                <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-white/[0.06]">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500 dark:text-zinc-400">
                      All caught up.
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          onMarkRead(n.id);
                          if (n.animeId) {
                            const found = catalog.find((a) => a.id === n.animeId);
                            if (found) {
                              onSelectAnime(found, n.episodeNumber);
                              setNotifOpen(false);
                            }
                          }
                        }}
                        className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.04] ${
                          n.read ? 'opacity-65' : ''
                        }`}
                      >
                        <span
                          className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: n.read ? 'transparent' : brand.accentHex,
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white">
                            {n.title}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                            {n.subtitle}
                          </div>
                          <div className="mt-1 text-[11px] text-slate-400 dark:text-zinc-500">
                            {n.timeAgo}
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Admin Studio Gear */}
          <button
            type="button"
            onClick={onOpenAdmin}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
            aria-label="Open Admin Studio"
            title="Admin Studio"
          >
            <Settings className="h-4 w-4" />
          </button>

          {/* Profile Avatar (Desktop) */}
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className={`hidden md:flex h-9 w-9 shrink-0 overflow-hidden rounded-full ring-2 transition-all ${
              currentView === 'profile'
                ? 'ring-[#ff2e63]'
                : 'ring-slate-300 hover:ring-slate-500 dark:ring-white/15 dark:hover:ring-white/40'
            }`}
            aria-label="Open profile"
          >
            <MediaImage
              src={profile.avatar}
              alt={profile.name}
              fallbackTitle={profile.name}
              className="h-full w-full object-cover"
            />
          </button>
        </div>
      </div>

      {/* Expandable Mobile Search Bar */}
      {mobileSearchOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 dark:border-white/[0.09] dark:bg-[#06070d] lg:hidden">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 dark:border-white/[0.12] dark:bg-[#0d0f1a]">
            <Search className="h-4 w-4 shrink-0 text-slate-400 dark:text-zinc-400" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search anime, romaji, studio, year..."
              className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-zinc-500"
            />
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setMobileSearchOpen(false);
              }}
              className="text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white"
              aria-label="Close search"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {query.trim().length > 0 && (
            <div className="mt-2 max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white dark:divide-white/[0.06] dark:border-white/[0.09] dark:bg-[#0d0f1a]">
              {searchResults.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500 dark:text-zinc-400">
                  No results found for &ldquo;{query}&rdquo;
                </div>
              ) : (
                searchResults.map((anime) => (
                  <button
                    key={anime.id}
                    type="button"
                    onClick={() => handlePickResult(anime)}
                    className="flex w-full items-center gap-3 p-2.5 text-left hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                  >
                    <MediaImage
                      src={anime.coverImage}
                      alt={anime.title}
                      className="h-12 w-9 shrink-0 rounded-md object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-900 dark:text-white">
                        {anime.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-zinc-400">
                        {anime.format} · {anime.year} · ★ {anime.score.toFixed(1)}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </header>
  );
}
