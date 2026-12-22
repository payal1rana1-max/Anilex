import { BellRing, ExternalLink, Send, X } from 'lucide-react';
import type { BrandSettings } from '../types/anime';

interface TelegramModalProps {
  open: boolean;
  onClose: (dontShowAgain?: boolean) => void;
  brand: BrandSettings;
}

export function TelegramModal({ open, onClose, brand }: TelegramModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-md dark:bg-black/80"
      onClick={() => onClose(false)}
    >
      <div
        className="relative w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.09] dark:bg-[#0d0f1a]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="telegram-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="h-1.5 w-full"
          style={{
            background: `linear-gradient(90deg, ${brand.accentHex} 0%, #8b5cf6 50%, #0ea5e9 100%)`,
          }}
        />

        <button
          type="button"
          onClick={() => onClose(false)}
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
          aria-label="Close Telegram dialog"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-sky-500/30 bg-sky-500/12 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400">
            <Send className="h-6 w-6" />
          </div>

          <h2
            id="telegram-modal-title"
            className="mt-4 font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-white"
          >
            Join Our Telegram Channel for Instant Episode Alerts
          </h2>

          <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-zinc-400 sm:text-sm">
            Get notified the moment new Hindi Dub, Eng Sub, and Fan Dub episodes drop on{' '}
            <span className="font-semibold text-slate-900 dark:text-white">{brand.brandName}</span>.
          </p>

          <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 dark:border-white/[0.08] dark:bg-[#06070d] dark:text-zinc-300">
            <BellRing className="h-3.5 w-3.5 text-sky-500" />
            <span>{brand.telegramHandle}</span>
          </div>

          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <a
              href={brand.telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onClose(false)}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 text-xs font-semibold text-white shadow-lg shadow-sky-500/20 transition-colors hover:bg-sky-400"
            >
              <Send className="h-4 w-4" />
              Join Telegram
              <ExternalLink className="h-3.5 w-3.5 opacity-80" />
            </a>
            <button
              type="button"
              onClick={() => onClose(true)}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:bg-white/[0.08]"
            >
              Maybe Later
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
