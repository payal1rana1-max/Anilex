import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white shadow-xl md:bottom-5"
    >
      <WifiOff className="h-3.5 w-3.5" />
      Offline Mode — Cached app &amp; watchlist active
    </div>
  );
}
