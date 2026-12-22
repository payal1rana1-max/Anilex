import { useState } from 'react';
import { Film } from 'lucide-react';

interface MediaImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  accentColor?: string;
  loading?: 'lazy' | 'eager';
}

export function MediaImage({
  src,
  alt,
  className = '',
  fallbackTitle,
  accentColor = '#ff2e63',
  loading = 'lazy',
}: MediaImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center p-4 text-center ${className}`}
        style={{
          background: `radial-gradient(circle at 25% 20%, ${accentColor}33, transparent 60%), linear-gradient(145deg, #171726 0%, #0d0d16 100%)`,
        }}
        role="img"
        aria-label={alt}
      >
        <Film className="h-7 w-7 text-white/35 mb-2" />
        {fallbackTitle && (
          <span className="text-xs font-medium text-white/60 line-clamp-2 max-w-[14ch]">
            {fallbackTitle}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
