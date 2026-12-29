export interface ParsedYouTubeSource {
  kind: 'video' | 'playlist' | 'none';
  videoId?: string;
  playlistId?: string;
  startSeconds?: number;
  isPlaceholder: boolean;
  rawUrl?: string;
}

const PLACEHOLDER_RE = /(REEMPLAZAR|PLACEHOLDER|EJEMPLO|DEMO_ID|YOUR_)/i;

export function isPlaceholderUrl(url?: string): boolean {
  if (!url) return false;
  return PLACEHOLDER_RE.test(url);
}

/**
 * Parse seconds from strings like "522", "522s", "8m42s", "1h2m3s"
 */
export function parseYouTubeTimeParam(value: string | null): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+s?$/i.test(trimmed)) {
    return parseInt(trimmed, 10);
  }
  const match = trimmed.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
  if (!match) return undefined;
  const hours = match[1] ? parseInt(match[1], 10) : 0;
  const minutes = match[2] ? parseInt(match[2], 10) : 0;
  const seconds = match[3] ? parseInt(match[3], 10) : 0;
  const total = hours * 3600 + minutes * 60 + seconds;
  return total > 0 ? total : undefined;
}

export function parseYouTubeUrl(raw?: string): ParsedYouTubeSource {
  if (!raw || !raw.trim()) {
    return { kind: 'none', isPlaceholder: false };
  }

  const input = raw.trim();
  const isPlaceholder = isPlaceholderUrl(input);

  // Allow bare YouTube video IDs (11 chars) or playlist IDs (PL...)
  if (!input.includes('://') && !input.includes('.')) {
    if (input.startsWith('PL') || input.startsWith('REEMPLAZAR_PLAYLIST')) {
      return { kind: 'playlist', playlistId: input, isPlaceholder, rawUrl: input };
    }
    return { kind: 'video', videoId: input, isPlaceholder, rawUrl: input };
  }

  try {
    const url = new URL(input);
    const host = url.hostname.replace(/^www\./, '');
    const listParam = url.searchParams.get('list') ?? undefined;
    const tParam = parseYouTubeTimeParam(url.searchParams.get('t') ?? url.searchParams.get('start'));

    let videoId: string | undefined;

    if (host === 'youtu.be') {
      videoId = url.pathname.replace(/^\//, '').split('/')[0] || undefined;
    } else if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      if (url.pathname.startsWith('/watch')) {
        videoId = url.searchParams.get('v') ?? undefined;
      } else if (url.pathname.startsWith('/embed/')) {
        const seg = url.pathname.replace('/embed/', '').split('/')[0];
        if (seg && seg !== 'videoseries') videoId = seg;
      } else if (url.pathname.startsWith('/shorts/')) {
        videoId = url.pathname.replace('/shorts/', '').split('/')[0] || undefined;
      }
    }

    if (videoId) {
      return {
        kind: 'video',
        videoId,
        playlistId: listParam,
        startSeconds: tParam,
        isPlaceholder,
        rawUrl: input,
      };
    }

    if (listParam) {
      return {
        kind: 'playlist',
        playlistId: listParam,
        isPlaceholder,
        rawUrl: input,
      };
    }

    return { kind: 'none', isPlaceholder, rawUrl: input };
  } catch {
    return { kind: 'none', isPlaceholder, rawUrl: input };
  }
}

export function buildYouTubeEmbedUrl(
  source: ParsedYouTubeSource,
  options?: { startSeconds?: number; autoplay?: boolean }
): string | null {
  const params = new URLSearchParams();
  params.set('rel', '0');
  params.set('modestbranding', '1');

  const start = options?.startSeconds ?? source.startSeconds;
  if (typeof start === 'number' && start > 0) {
    params.set('start', String(Math.floor(start)));
  }
  if (options?.autoplay) {
    params.set('autoplay', '1');
  }

  if (source.kind === 'video' && source.videoId) {
    if (source.playlistId) {
      params.set('list', source.playlistId);
    }
    return `https://www.youtube.com/embed/${encodeURIComponent(source.videoId)}?${params.toString()}`;
  }

  if (source.kind === 'playlist' && source.playlistId) {
    params.set('list', source.playlistId);
    return `https://www.youtube.com/embed/videoseries?${params.toString()}`;
  }

  return null;
}

export function buildYouTubeWatchUrl(
  rawUrl: string | undefined,
  timestampSeconds?: number
): string | null {
  const parsed = parseYouTubeUrl(rawUrl);
  if (parsed.kind === 'video' && parsed.videoId) {
    const base = `https://www.youtube.com/watch?v=${encodeURIComponent(parsed.videoId)}`;
    if (typeof timestampSeconds === 'number' && timestampSeconds > 0) {
      return `${base}&t=${Math.floor(timestampSeconds)}s`;
    }
    return base;
  }
  if (parsed.kind === 'playlist' && parsed.playlistId) {
    return `https://www.youtube.com/playlist?list=${encodeURIComponent(parsed.playlistId)}`;
  }
  return rawUrl || null;
}

export function formatSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}
