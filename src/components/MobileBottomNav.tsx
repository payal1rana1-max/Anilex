import { Calendar, Compass, Home, ListVideo, User } from 'lucide-react';
import type { ViewRoute } from '../types/anime';

interface MobileBottomNavProps {
  currentView: ViewRoute;
  onNavigate: (view: ViewRoute) => void;
  accentHex: string;
}

const ITEMS: { id: ViewRoute; label: string; Icon: typeof Home }[] = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'explore', label: 'Explore', Icon: Compass },
  { id: 'schedule', label: 'Schedule', Icon: Calendar },
  { id: 'mylist', label: 'My List', Icon: ListVideo },
  { id: 'profile', label: 'Profile', Icon: User },
];

export function MobileBottomNav({ currentView, onNavigate, accentHex }: MobileBottomNavProps) {
  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-xl pb-safe dark:border-white/[0.09] dark:bg-[#06070d]/95 md:hidden"
      aria-label="Mobile navigation"
    >
      <div className="grid h-16 grid-cols-5 items-center">
        {ITEMS.map(({ id, label, Icon }) => {
          const isActive =
            currentView === id ||
            (id === 'explore' &&
              (currentView === 'series' ||
                currentView === 'movies' ||
                currentView === 'trending' ||
                currentView === 'languages' ||
                currentView === 'az'));
          return (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className="flex min-h-[44px] flex-col items-center justify-center gap-1 transition-colors"
            >
              <span
                className={`flex h-7 w-12 items-center justify-center rounded-full transition-all ${
                  isActive ? '' : 'text-slate-500 dark:text-zinc-400'
                }`}
                style={
                  isActive
                    ? {
                        backgroundColor: `${accentHex}24`,
                        color: accentHex,
                        boxShadow: `0 0 14px ${accentHex}44`,
                      }
                    : undefined
                }
              >
                <Icon className="h-[19px] w-[19px]" />
              </span>
              <span
                className={`text-[10px] font-semibold leading-none tracking-tight ${
                  isActive ? '' : 'text-slate-500 dark:text-zinc-400'
                }`}
                style={isActive ? { color: accentHex } : undefined}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
