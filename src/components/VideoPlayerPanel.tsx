import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ExternalLink,
  FolderOpen,
  ListVideo,
  Pencil,
  Play,
  RotateCcw,
  Video,
  AlertTriangle,
} from 'lucide-react';
import { useMatches } from '../context/MatchContext';
import type { Match, VideoClip } from '../types';
import {
  buildYouTubeEmbedUrl,
  buildYouTubeWatchUrl,
  formatSeconds,
  isPlaceholderUrl,
  parseYouTubeUrl,
} from '../utils/video';

interface VideoPlayerPanelProps {
  match: Match;
  activeClip: VideoClip | null;
  onClearActiveClip: () => void;
}

type PlayerMode = 'video' | 'playlist';

export function VideoPlayerPanel({
  match,
  activeClip,
  onClearActiveClip,
}: VideoPlayerPanelProps) {
  const { analystMode } = useMatches();
  const hasVideo = Boolean(match.video.youtubeUrl);
  const hasPlaylist = Boolean(match.video.youtubePlaylistUrl);
  const [mode, setMode] = useState<PlayerMode>(hasVideo ? 'video' : 'playlist');

  useEffect(() => {
    if (activeClip && !activeClip.youtubeUrl && hasVideo) {
      setMode('video');
    }
  }, [activeClip, hasVideo]);

  const activeSourceUrl = useMemo(() => {
    if (activeClip?.youtubeUrl) return activeClip.youtubeUrl;
    if (activeClip && match.video.youtubeUrl) return match.video.youtubeUrl;
    if (mode === 'playlist' && match.video.youtubePlaylistUrl) {
      return match.video.youtubePlaylistUrl;
    }
    return match.video.youtubeUrl ?? match.video.youtubePlaylistUrl;
  }, [activeClip, mode, match.video]);

  const parsedSource = useMemo(() => parseYouTubeUrl(activeSourceUrl), [activeSourceUrl]);

  const jumpSeconds = activeClip ? activeClip.timestampSeconds : undefined;

  const embedUrl = useMemo(
    () =>
      buildYouTubeEmbedUrl(parsedSource, {
        startSeconds: jumpSeconds,
        autoplay: Boolean(activeClip),
      }),
    [parsedSource, jumpSeconds, activeClip]
  );

  const watchUrl = useMemo(
    () => buildYouTubeWatchUrl(activeSourceUrl, jumpSeconds),
    [activeSourceUrl, jumpSeconds]
  );

  const driveIsPlaceholder = isPlaceholderUrl(match.video.driveFolderUrl);

  return (
    <section className="bp-panel overflow-hidden rounded-lg">
      {/* Top Technical Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded border border-[#1A0B0D]/15 bg-[#1A0B0D] text-[#FF7A82]">
            <Video className="h-3.5 w-3.5" />
          </span>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#1A0B0D]">
              Reproductor Táctico
            </h2>
            {match.video.label && (
              <p className="text-[11px] text-[#2A1518]/60">{match.video.label}</p>
            )}
          </div>
        </div>

        {/* Mode Switcher + Drive CTA */}
        <div className="flex flex-wrap items-center gap-2">
          {hasVideo && hasPlaylist && (
            <div className="inline-flex rounded-md border border-[#1A0B0D]/15 bg-white p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setMode('video');
                }}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                  mode === 'video' && !activeClip?.youtubeUrl
                    ? 'bg-[#1A0B0D] text-white'
                    : 'text-[#2A1518]/70 hover:text-[#1A0B0D]'
                }`}
              >
                <Play className="h-3 w-3" />
                Partido
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearActiveClip();
                  setMode('playlist');
                }}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                  mode === 'playlist' && !activeClip?.youtubeUrl
                    ? 'bg-[#1A0B0D] text-white'
                    : 'text-[#2A1518]/70 hover:text-[#1A0B0D]'
                }`}
              >
                <ListVideo className="h-3 w-3" />
                Playlist
              </button>
            </div>
          )}

          {match.video.driveFolderUrl && (
            <a
              href={match.video.driveFolderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#B91C1C]/40 bg-[#E11D2E]/14 px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] transition-colors hover:border-[#B91C1C] hover:bg-[#E11D2E]/25"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[#B91C1C]" />
              <span>Carpeta Drive</span>
              <ExternalLink className="h-3 w-3 opacity-70" />
            </a>
          )}
        </div>
      </div>

      {/* Active Clip Timestamp Banner */}
      {activeClip && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E11D2E]/35 bg-[#E11D2E]/12 px-4 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 rounded bg-[#1A0B0D] px-1.5 py-0.5 font-mono-tech text-[11px] font-semibold text-[#FF7A82]">
              {activeClip.quarter} · {activeClip.matchClock}
            </span>
            <span className="truncate font-semibold text-[#1A0B0D]">{activeClip.title}</span>
            <span className="hidden shrink-0 font-mono-tech text-[11px] text-[#2A1518]/60 sm:inline">
              (?t={activeClip.timestampSeconds}s)
            </span>
          </div>
          <div className="flex items-center gap-2">
            {watchUrl && !parsedSource.isPlaceholder && (
              <a
                href={watchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#B91C1C] hover:underline"
              >
                Abrir en YouTube
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <button
              type="button"
              onClick={onClearActiveClip}
              className="inline-flex items-center gap-1 rounded border border-[#1A0B0D]/20 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1A0B0D] hover:bg-[#F4F6F8] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Inicio
            </button>
          </div>
        </div>
      )}

      {/* 16:9 Video Frame */}
      <div className="relative aspect-video w-full bg-[#1A0B0D]">
        {embedUrl && !parsedSource.isPlaceholder ? (
          <iframe
            key={embedUrl}
            src={embedUrl}
            title={`Video del partido CAT vs ${match.opponent}`}
            className="h-full w-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : !activeSourceUrl ? (
          <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#1A0B0D] p-5 text-center text-white">
            <div
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(225,29,46,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(225,29,46,0.28) 1px, transparent 1px)',
                backgroundSize: '28px 28px',
              }}
            />
            <div className="relative z-10 flex max-w-md flex-col items-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-white/10 text-[#FF7A82]">
                <Video className="h-5 w-5" />
              </div>

              <span className="mb-1.5 inline-flex items-center gap-1.5 rounded border border-white/20 bg-white/10 px-2.5 py-0.5 font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-slate-200">
                Video pendiente
              </span>

              <h3 className="text-sm font-bold tracking-tight text-white sm:text-base">
                Todavía no hay video vinculado a este partido
              </h3>

              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                Las estadísticas ya están disponibles abajo.
              </p>

              {analystMode && (
                <Link
                  to={`/admin/editar/${match.id}#sec-video`}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#E11D2E] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#B91C1C]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Agregar link de YouTube / Drive
                </Link>
              )}
            </div>
          </div>
        ) : (
          /* Blueprint Technical Placeholder Slate when URL is marked REEMPLAZAR_... */
          <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#1A0B0D] p-5 text-center text-white">
            {/* Subtle blueprint grid on dark slate */}
            <div
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(225,29,46,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(225,29,46,0.28) 1px, transparent 1px)',
                backgroundSize: '28px 28px',
              }}
            />

            <div className="relative z-10 flex max-w-md flex-col items-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[#E11D2E]/50 bg-[#E11D2E]/15 text-[#FF7A82]">
                <Play className="ml-0.5 h-5 w-5" />
              </div>

              <span className="mb-1.5 inline-flex items-center gap-1.5 rounded border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-amber-200">
                <AlertTriangle className="h-3 w-3" />
                URL Placeholder de Ejemplo
              </span>

              <h3 className="text-sm font-bold tracking-tight text-white sm:text-base">
                {activeClip
                  ? `Clip seleccionado: ${activeClip.quarter} · ${activeClip.matchClock} (${formatSeconds(activeClip.timestampSeconds)})`
                  : mode === 'playlist'
                    ? 'Playlist de YouTube no listada lista para vincular'
                    : 'Reproductor YouTube listo para vincular'}
              </h3>

              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                Reemplazá el enlace de ejemplo desde el editor de partidos para reproducir el
                partido y saltar a cada clip con{' '}
                <code className="font-mono-tech text-[#FF7A82]">?t=...</code>.
              </p>

              {analystMode && (
                <Link
                  to={`/admin/editar/${match.id}#sec-video`}
                  className="mt-3.5 inline-flex items-center gap-1.5 rounded-md bg-[#E11D2E] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#B91C1C]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar video
                </Link>
              )}

              {activeSourceUrl && (
                <div className="mt-3 max-w-full truncate rounded border border-white/15 bg-black/30 px-3 py-1.5 font-mono-tech text-[11px] text-slate-300">
                  {activeSourceUrl}
                  {typeof jumpSeconds === 'number' && jumpSeconds > 0
                    ? `&t=${jumpSeconds}s`
                    : ''}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Meta Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-2 text-[11px] text-[#2A1518]/65">
        <div className="flex items-center gap-3 font-mono-tech">
          <span>
            FUENTE:{' '}
            <strong className="text-[#1A0B0D]">
              {!activeSourceUrl
                ? 'SIN VIDEO'
                : mode === 'playlist'
                  ? 'YT PLAYLIST'
                  : 'YT VIDEO'}
            </strong>
          </span>
          {activeClip && (
            <span>
              SALTO: <strong className="text-[#B91C1C]">?t={activeClip.timestampSeconds}s</strong>
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {watchUrl && !parsedSource.isPlaceholder && (
            <a
              href={watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#1A0B0D] hover:text-[#B91C1C]"
            >
              Ver en YouTube
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {driveIsPlaceholder && (
            <span className="font-mono-tech text-[10px] text-amber-700">
              Drive: enlace placeholder
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
