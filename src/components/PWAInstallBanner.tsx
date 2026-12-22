import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallBannerProps {
  accentHex: string;
  brandName: string;
  onNotify?: (msg: string) => void;
}

const DISMISS_KEY = 'anilex_pwa_dismissed_v1';

export function PWAInstallBanner({ accentHex, brandName, onNotify }: PWAInstallBannerProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  };

  const handleInstallClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) onNotify?.(`${brandName} installed to your device`);
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <div className="mx-auto max-w-[1440px] px-4 pt-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white/90 p-3.5 shadow-sm backdrop-blur-md dark:border-white/[0.09] dark:bg-[#0d0f1a]/90 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
              style={{
                background: `linear-gradient(135deg, ${accentHex} 0%, #8b5cf6 100%)`,
              }}
            >
              <Smartphone className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white sm:text-sm">
                Install {brandName} App (PWA)
              </div>
              <p className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
                Launch fullscreen from your home screen with offline shell caching
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleInstallClick}
              className="inline-flex h-9 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white shadow-sm transition-transform active:scale-[0.98]"
              style={{ backgroundColor: accentHex }}
            >
              <Download className="h-3.5 w-3.5" />
              {isInstallable ? 'Install App' : isIOS ? 'Add to Home Screen' : 'Install Guide'}
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss install banner"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-white/[0.09] dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-md dark:bg-black/75"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/[0.09] dark:bg-[#0d0f1a]"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-guide-title"
          >
            <div className="flex items-center justify-between">
              <h3
                id="pwa-guide-title"
                className="font-display text-lg font-bold text-slate-900 dark:text-white"
              >
                Install {brandName}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-white/[0.06]"
                aria-label="Close install guide"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-900 dark:bg-white/10 dark:text-white">
                    1
                  </span>
                  <span>
                    Tap the <strong className="inline-flex items-center gap-1 text-slate-900 dark:text-white"><Share className="h-3 w-3" /> Share</strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-900 dark:bg-white/10 dark:text-white">
                    2
                  </span>
                  <span>
                    Scroll down and tap <strong className="text-slate-900 dark:text-white">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-900 dark:bg-white/10 dark:text-white">
                    3
                  </span>
                  <span>
                    Tap <strong className="text-slate-900 dark:text-white">Add</strong> to launch {brandName} like a native app.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-900 dark:bg-white/10 dark:text-white">
                    1
                  </span>
                  <span>
                    Open your browser menu (<strong className="text-slate-900 dark:text-white">⋮</strong> or address bar icon).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-900 dark:bg-white/10 dark:text-white">
                    2
                  </span>
                  <span>
                    Select <strong className="text-slate-900 dark:text-white">Install {brandName}</strong> or <strong className="text-slate-900 dark:text-white">Add to Home screen</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 h-10 w-full rounded-xl text-xs font-semibold text-white"
              style={{ backgroundColor: accentHex }}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
