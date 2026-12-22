import type { Anime, AudioTrack, Episode } from '../types/anime';

export interface DownloadProgress {
  loadedBytes: number;
  totalBytes: number;
  percent: number | null;
}

export function buildSafeSlug(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'anilex'
  );
}

export function formatBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return 'Saved';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function buildProxyDownloadUrl(rawUrl: string, filename: string): string {
  const params = new URLSearchParams({
    url: rawUrl,
    filename,
  });
  return `/api/download?${params.toString()}`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
}

function triggerDirectAnchorDownload(url: string, filename: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export function isHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function downloadRemoteMedia(
  sourceUrl: string,
  desiredFilename: string,
  options?: {
    signal?: AbortSignal;
    onProgress?: (progress: DownloadProgress) => void;
  }
): Promise<{ fileName: string; sizeBytes: number; usedNativeStream: boolean }> {
  const cleanUrl = sourceUrl.trim();
  if (!isHttpUrl(cleanUrl)) {
    throw new Error('Please enter a valid http:// or https:// media URL.');
  }

  const proxyUrl = buildProxyDownloadUrl(cleanUrl, desiredFilename);
  const response = await fetch(proxyUrl, { signal: options?.signal });

  if (!response.ok) {
    let message = `Download failed (status ${response.status}).`;
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload.error) message = payload.error;
    } catch {
      // Keep default error message
    }
    throw new Error(message);
  }

  const contentLengthHeader = response.headers.get('content-length');
  const totalBytes = contentLengthHeader ? Number(contentLengthHeader) : 0;

  // Derive final filename from Content-Disposition if provided
  let fileName = desiredFilename;
  const disposition = response.headers.get('content-disposition');
  const match = disposition?.match(/filename="([^"]+)"/i);
  if (match?.[1]) {
    fileName = match[1];
  }

  // For very large files (> 150 MB), let the browser stream natively instead of buffering in RAM
  const STREAM_THRESHOLD_BYTES = 150 * 1024 * 1024;
  if (totalBytes > STREAM_THRESHOLD_BYTES || !response.body) {
    triggerDirectAnchorDownload(proxyUrl, fileName);
    return { fileName, sizeBytes: totalBytes, usedNativeStream: true };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loadedBytes += value.byteLength;
      options?.onProgress?.({
        loadedBytes,
        totalBytes,
        percent: totalBytes > 0 ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100)) : null,
      });
    }
  }

  const contentType = response.headers.get('content-type') || 'application/octet-stream';
  const blobParts: BlobPart[] = chunks.map(
    (chunk) => chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength) as ArrayBuffer
  );
  const blob = new Blob(blobParts, { type: contentType });
  triggerBlobDownload(blob, fileName);

  return {
    fileName,
    sizeBytes: blob.size,
    usedNativeStream: false,
  };
}

export function downloadEpisodePack(
  anime: Anime,
  episode: Episode | undefined,
  audioTrack: AudioTrack
): { fileName: string; sizeBytes: number } {
  const epNum = episode?.number ?? 1;
  const slug = buildSafeSlug(anime.title);
  const fileName = `${slug}-ep${epNum}-guide.json`;

  const payload = {
    source: 'AniLex',
    exportedAt: new Date().toISOString(),
    anime: {
      title: anime.title,
      romajiTitle: anime.romajiTitle,
      nativeTitle: anime.nativeTitle,
      studio: anime.studio,
      format: anime.format,
      status: anime.status,
      year: anime.year,
      season: anime.season,
      score: anime.score,
      totalEpisodes: anime.totalEpisodes,
      genres: anime.genres,
      synopsis: anime.synopsis,
      coverImage: anime.coverImage,
      bannerImage: anime.bannerImage,
    },
    episode: {
      number: epNum,
      title: episode?.title || `Episode ${epNum}`,
      durationMinutes: episode?.durationMinutes || anime.durationMinutes,
      audioTrack,
      availableAudioTracks: anime.audioTracks,
      videoUrl: episode?.videoUrl || null,
    },
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(blob, fileName);
  return { fileName, sizeBytes: blob.size };
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  const words = text.split(/\s+/);
  let line = '';
  let linesDrawn = 0;

  for (let i = 0; i < words.length; i += 1) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && line) {
      linesDrawn += 1;
      if (linesDrawn >= maxLines) {
        ctx.fillText(`${line.slice(0, Math.max(0, line.length - 1))}…`, x, y);
        return y + lineHeight;
      }
      ctx.fillText(line, x, y);
      line = words[i];
      y += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

async function loadImageViaProxy(url: string): Promise<HTMLImageElement | null> {
  if (!url || !isHttpUrl(url)) return null;
  try {
    const res = await fetch(buildProxyDownloadUrl(url, 'art.jpg'));
    if (!res.ok) return null;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    return await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve(null);
      };
      img.src = objUrl;
    });
  } catch {
    return null;
  }
}

export async function downloadEpisodeCard(
  anime: Anime,
  episode: Episode | undefined,
  audioTrack: AudioTrack,
  accentHex: string
): Promise<{ fileName: string; sizeBytes: number }> {
  const epNum = episode?.number ?? 1;
  const fileName = `${buildSafeSlug(anime.title)}-ep${epNum}-card.png`;

  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas to generate episode card.');
  }

  // Deep cinema base
  const bgGrad = ctx.createLinearGradient(0, 0, 1280, 720);
  bgGrad.addColorStop(0, '#090912');
  bgGrad.addColorStop(1, '#141427');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1280, 720);

  // Optional banner backdrop
  const bannerImg = await loadImageViaProxy(anime.bannerImage || anime.coverImage);
  if (bannerImg) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    const scale = Math.max(1280 / bannerImg.width, 720 / bannerImg.height);
    const w = bannerImg.width * scale;
    const h = bannerImg.height * scale;
    ctx.drawImage(bannerImg, (1280 - w) / 2, (720 - h) / 2, w, h);
    ctx.restore();
  }

  // Gradient scrim
  const scrim = ctx.createLinearGradient(0, 0, 1280, 0);
  scrim.addColorStop(0, 'rgba(8,8,14,0.94)');
  scrim.addColorStop(0.65, 'rgba(8,8,14,0.84)');
  scrim.addColorStop(1, 'rgba(8,8,14,0.68)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, 1280, 720);

  // Accent bar
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 1280, 6);

  // Poster
  const posterX = 72;
  const posterY = 110;
  const posterW = 300;
  const posterH = 420;
  const posterImg = await loadImageViaProxy(anime.coverImage);
  const r = 18;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(posterX + r, posterY);
  ctx.lineTo(posterX + posterW - r, posterY);
  ctx.quadraticCurveTo(posterX + posterW, posterY, posterX + posterW, posterY + r);
  ctx.lineTo(posterX + posterW, posterY + posterH - r);
  ctx.quadraticCurveTo(
    posterX + posterW,
    posterY + posterH,
    posterX + posterW - r,
    posterY + posterH
  );
  ctx.lineTo(posterX + r, posterY + posterH);
  ctx.quadraticCurveTo(posterX, posterY + posterH, posterX, posterY + posterH - r);
  ctx.lineTo(posterX, posterY + r);
  ctx.quadraticCurveTo(posterX, posterY, posterX + r, posterY);
  ctx.closePath();
  ctx.clip();
  if (posterImg) {
    const scale = Math.max(posterW / posterImg.width, posterH / posterImg.height);
    const w = posterImg.width * scale;
    const h = posterImg.height * scale;
    ctx.drawImage(posterImg, posterX + (posterW - w) / 2, posterY + (posterH - h) / 2, w, h);
  } else {
    ctx.fillStyle = anime.accentColor || accentHex;
    ctx.fillRect(posterX, posterY, posterW, posterH);
  }
  ctx.restore();

  // Text column
  const textX = 424;
  const maxW = 780;

  ctx.fillStyle = accentHex;
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`ANILEX  ·  EPISODE ${epNum}  ·  ${audioTrack.toUpperCase()}`, textX, 152);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 54px system-ui, -apple-system, sans-serif';
  const afterTitle = wrapCanvasText(ctx, anime.title, textX, 224, maxW, 62, 2);

  ctx.fillStyle = '#d4d4d8';
  ctx.font = '600 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(episode?.title || `Episode ${epNum}`, textX, afterTitle + 18);

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${anime.studio}  ·  ${anime.format}  ·  ${anime.year}  ·  ★ ${anime.score.toFixed(1)}`,
    textX,
    afterTitle + 66
  );

  ctx.fillStyle = '#c4c4d0';
  ctx.font = '400 22px system-ui, -apple-system, sans-serif';
  wrapCanvasText(ctx, anime.synopsis || '', textX, afterTitle + 124, maxW, 34, 5);

  // Genres footer
  ctx.fillStyle = '#9ca3af';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(anime.genres.slice(0, 4).join('  ·  '), textX, 622);

  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = '500 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Duration: ${episode?.durationMinutes || anime.durationMinutes} min  ·  Saved from AniLex`,
    posterX,
    622
  );

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to render PNG episode card.'))),
      'image/png'
    );
  });

  triggerBlobDownload(blob, fileName);
  return { fileName, sizeBytes: blob.size };
}
