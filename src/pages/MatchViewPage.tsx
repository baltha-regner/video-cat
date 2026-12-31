import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Clapperboard,
  ExternalLink,
  Flame,
  MapPin,
  MessageSquare,
  Pencil,
  Play,
  Search,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../config';
import { useMatches } from '../context/MatchContext';
import { isFirebaseConfigured } from '../lib/firebase';
import { MatchCommentsPanel } from '../components/MatchCommentsPanel';
import { MatchStatsPanel } from '../components/MatchStatsPanel';
import { PitchHeatmap } from '../components/PitchHeatmap';
import { ResultBadge } from '../components/ResultBadge';
import { VideoPlayerPanel } from '../components/VideoPlayerPanel';
import { subscribeMatchComments } from '../services/commentsService';
import {
  CLIP_CATEGORIES,
  type ClipCategory,
  type HeatmapPointCategory,
  type HeatmapTeamSide,
  type MatchComment,
  type VideoClip,
} from '../types';
import { isGoalOutcomeText } from '../utils/clipsImporter';
import { hasHeatmapData, HEATMAP_CATEGORY_META } from '../utils/heatmap';
import { formatMatchDate, getMatchResult, getMatchSeason } from '../utils/stats';
import { buildYouTubeWatchUrl, formatSeconds, isPlaceholderUrl } from '../utils/video';

type ClipFilter = 'Todos' | ClipCategory;

const CATEGORY_BADGE_STYLES: Record<string, string> = {
  Goles: 'border-[#22C55E]/40 bg-[#22C55E]/12 text-[#15803D]',
  'Córner Corto': 'border-[#B91C1C]/40 bg-[#E11D2E]/15 text-[#991B1B]',
  Ingresos: 'border-[#1A0B0D]/20 bg-[#1A0B0D]/8 text-[#1A0B0D]',
  Salidas: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-800',
  Defensa: 'border-[#EF4444]/35 bg-[#EF4444]/10 text-[#B91C1C]',
  Recuperación: 'border-emerald-600/35 bg-emerald-500/12 text-emerald-800',
  Pérdida: 'border-amber-600/35 bg-amber-500/12 text-amber-900',
  'Falta en 25': 'border-sky-600/35 bg-sky-500/12 text-sky-900',
  Tarjeta: 'border-yellow-600/45 bg-yellow-400/20 text-yellow-950',
};

const DEFAULT_CATEGORY_BADGE =
  'border-[#1A0B0D]/18 bg-[#1A0B0D]/6 text-[#1A0B0D]';

const CLIP_PAGE_SIZE = 60;

export function MatchViewPage() {
  const { teamId, matchId } = useParams<{ teamId: string; matchId: string }>();
  const { getMatchById, getTeamById, analystMode } = useMatches();
  const team = getTeamById(teamId);
  const match = matchId ? getMatchById(matchId) : undefined;

  const [selectedCategory, setSelectedCategory] = useState<ClipFilter>('Todos');
  const [selectedQuarter, setSelectedQuarter] = useState<string>('Todos');
  const [selectedTeam, setSelectedTeam] = useState<string>('Todos');
  const [clipSearch, setClipSearch] = useState<string>('');
  const [displayLimit, setDisplayLimit] = useState<number>(CLIP_PAGE_SIZE);
  const [activeClip, setActiveClip] = useState<VideoClip | null>(null);
  const [comments, setComments] = useState<MatchComment[]>([]);
  const [loadingComments, setLoadingComments] = useState<boolean>(isFirebaseConfigured);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [composerTarget, setComposerTarget] = useState<'global' | 'clip'>('global');
  const [composerFocusTick, setComposerFocusTick] = useState<number>(0);
  const [hmTeamFilter, setHmTeamFilter] = useState<'all' | HeatmapTeamSide>('all');
  const [hmCategoryFilter, setHmCategoryFilter] = useState<'all' | HeatmapPointCategory>('all');
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const commentsPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedCategory('Todos');
    setSelectedQuarter('Todos');
    setSelectedTeam('Todos');
    setClipSearch('');
    setDisplayLimit(CLIP_PAGE_SIZE);
    setActiveClip(null);
    setComposerTarget('global');
    setHmTeamFilter('all');
    setHmCategoryFilter('all');
  }, [matchId]);

  useEffect(() => {
    if (!matchId || !isFirebaseConfigured) {
      setComments([]);
      setLoadingComments(false);
      setCommentsError(null);
      return;
    }
    setLoadingComments(true);
    setCommentsError(null);
    const unsub = subscribeMatchComments(
      matchId,
      (next) => {
        setComments(next);
        setLoadingComments(false);
        setCommentsError(null);
      },
      (err) => {
        setCommentsError(err.message || 'No se pudieron cargar los comentarios.');
        setLoadingComments(false);
      }
    );
    return () => unsub();
  }, [matchId]);

  const commentCountsByClip = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of comments) {
      if (c.clipId) map.set(c.clipId, (map.get(c.clipId) ?? 0) + 1);
    }
    return map;
  }, [comments]);

  useEffect(() => {
    setDisplayLimit(CLIP_PAGE_SIZE);
  }, [selectedCategory, selectedQuarter, selectedTeam, clipSearch]);

  const { orderedCategories, categoryCounts, availableQuarters, availableTeams } = useMemo(() => {
    const counts: Record<string, number> = { Todos: match?.clips.length ?? 0 };
    const quarterSet = new Set<string>();
    const teamSet = new Set<string>();
    if (match) {
      for (const clip of match.clips) {
        counts[clip.category] = (counts[clip.category] ?? 0) + 1;
        if (clip.category !== 'Goles' && isGoalOutcomeText(clip.outcome)) {
          counts['Goles'] = (counts['Goles'] ?? 0) + 1;
        }
        quarterSet.add(clip.quarter);
        if (clip.team) teamSet.add(clip.team);
      }
    }
    const standardOrder = new Map<string, number>(
      CLIP_CATEGORIES.map((c, idx) => [c, idx])
    );
    const dynamicCats = Object.keys(counts)
      .filter((k) => k !== 'Todos')
      .sort((a, b) => {
        const aStd = standardOrder.has(a);
        const bStd = standardOrder.has(b);
        if (aStd && bStd) return (standardOrder.get(a) ?? 0) - (standardOrder.get(b) ?? 0);
        if (aStd) return -1;
        if (bStd) return 1;
        return (counts[b] ?? 0) - (counts[a] ?? 0) || a.localeCompare(b, 'es');
      });

    const qOrder = ['Q1', 'Q2', 'Q3', 'Q4', 'SO'];
    const quarters = Array.from(quarterSet).sort(
      (a, b) => qOrder.indexOf(a) - qOrder.indexOf(b)
    );
    const teams = Array.from(teamSet).sort((a, b) => a.localeCompare(b, 'es'));

    return {
      orderedCategories: ['Todos', ...dynamicCats],
      categoryCounts: counts,
      availableQuarters: quarters,
      availableTeams: teams,
    };
  }, [match]);

  const visibleClips = useMemo(() => {
    if (!match) return [];
    const q = clipSearch.trim().toLowerCase();
    return match.clips.filter((c) => {
      if (selectedCategory !== 'Todos') {
        const matchesCat =
          c.category === selectedCategory ||
          (selectedCategory === 'Goles' && isGoalOutcomeText(c.outcome));
        if (!matchesCat) return false;
      }
      if (selectedQuarter !== 'Todos' && c.quarter !== selectedQuarter) return false;
      if (selectedTeam !== 'Todos' && c.team !== selectedTeam) return false;
      if (q) {
        const hay = [
          c.title,
          c.category,
          c.team ?? '',
          c.outcome ?? '',
          c.note ?? '',
          ...(c.players ?? []),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [match, selectedCategory, selectedQuarter, selectedTeam, clipSearch]);

  const displayedClips = useMemo(
    () => visibleClips.slice(0, displayLimit),
    [visibleClips, displayLimit]
  );

  if (!team || !match) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 text-center">
        <div className="bp-panel rounded-xl p-8">
          <p className="font-mono-tech text-xs uppercase text-[#EF4444]">Error 404</p>
          <h1 className="mt-2 text-xl font-bold text-[#1A0B0D]">Partido no encontrado</h1>
          <p className="mt-2 text-sm text-[#2A1518]/65">
            Verificá el enlace o regresá al tablero del equipo.
          </p>
          <Link
            to={team ? `/equipo/${team.id}` : '/'}
            className="mt-5 inline-flex items-center gap-1.5 rounded-md bg-[#1A0B0D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3A1519]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver
          </Link>
        </div>
      </main>
    );
  }

  const result = getMatchResult(match);

  const handleSelectClip = (clip: VideoClip) => {
    setActiveClip(clip);
    setComposerTarget('clip');
    // On mobile, scroll smoothly up to the embedded video player
    if (window.innerWidth < 1024 && playerContainerRef.current) {
      playerContainerRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleCommentOnClip = (clip: VideoClip) => {
    setActiveClip(clip);
    setComposerTarget('clip');
    setComposerFocusTick((n) => n + 1);
    commentsPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleJumpToClipFromComment = (comment: MatchComment) => {
    if (!comment.clipId) return;
    const found = match.clips.find((c) => c.id === comment.clipId);
    if (found) {
      handleSelectClip(found);
      playerContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (typeof comment.clipTimestampSeconds === 'number') {
      const fallbackClip: VideoClip = {
        id: comment.clipId,
        title: comment.clipTitle || 'Clip comentado',
        category: 'Ingresos',
        quarter: comment.clipQuarter || 'Q1',
        matchClock: comment.clipClock || '00:00',
        timestampSeconds: comment.clipTimestampSeconds,
      };
      setActiveClip(fallbackClip);
      playerContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-7">
      {/* Back navigation */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          to={`/equipo/${team.id}`}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] transition-colors hover:border-[#1A0B0D]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a {team.shortName}
        </Link>

        <div className="flex items-center gap-2">
          {analystMode && (
            <Link
              to={`/admin/editar/${match.id}`}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1A0B0D] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#3A1519]"
            >
              <Pencil className="h-3.5 w-3.5 text-[#FF7A82]" />
              Editar partido
            </Link>
          )}
          <span className="font-mono-tech text-[11px] text-[#2A1518]/55">ID: {match.id}</span>
        </div>
      </div>

      {/* Match Header / Scoreboard Banner */}
      <section className="bp-panel relative overflow-hidden rounded-xl p-4 sm:p-6">
        <div className="absolute inset-x-0 top-0 h-1 bg-[#1A0B0D]" />
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 font-mono-tech text-[11px] text-[#2A1518]/65">
              <span className="rounded bg-[#1A0B0D] px-2 py-0.5 font-bold text-[#FF7A82]">
                {team.name}
              </span>
              <span className="rounded border border-[#E11D2E]/35 bg-white px-2 py-0.5 font-semibold text-[#B91C1C]">
                Temp. {getMatchSeason(match)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {formatMatchDate(match.date)}
              </span>
              <span>·</span>
              <span>
                {match.tournament} ({match.round})
              </span>
              {match.venue && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3" />
                    {match.venue} ({match.venueType})
                  </span>
                </>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-extrabold tracking-tight text-[#1A0B0D] sm:text-2xl lg:text-3xl">
                {APP_CONFIG.clubShort}{' '}
                <span className="mx-1.5 rounded-md border border-[#1A0B0D]/15 bg-[#F8FAFC] px-2.5 py-0.5 font-mono-tech text-2xl font-extrabold text-[#1A0B0D] sm:text-3xl">
                  {match.score.cat} - {match.score.rival}
                </span>{' '}
                {match.opponent}
              </h1>
              <ResultBadge result={result} />
            </div>
          </div>

          {/* Quick Quarter Summary Chips */}
          <div className="flex flex-wrap items-center gap-1.5 font-mono-tech">
            {match.quarters.map((q) => (
              <div
                key={q.quarter}
                className="rounded-md border border-[#1A0B0D]/12 bg-[#F8FAFC] px-2.5 py-1.5 text-center"
              >
                <span className="block text-[9px] font-semibold uppercase text-[#2A1518]/50">
                  {q.quarter}
                </span>
                <span className="text-xs font-bold text-[#1A0B0D]">
                  {q.cat}-{q.rival}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Main Content */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Video + Stats + Analyst Notes */}
        <div
          className={`space-y-5 ${
            match.clips.length > 0 ? 'lg:col-span-7 xl:col-span-8' : 'lg:col-span-12'
          }`}
        >
          <div ref={playerContainerRef} className="scroll-mt-20">
            <VideoPlayerPanel
              match={match}
              activeClip={activeClip}
              onClearActiveClip={() => setActiveClip(null)}
            />
          </div>

          <MatchStatsPanel match={match} />

          {/* Optional Heatmap Panel */}
          {hasHeatmapData(match.heatmap) && (
            <section className="bp-panel overflow-hidden rounded-lg">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded border border-[#1A0B0D]/15 bg-[#1A0B0D] text-[#FF7A82]">
                    <Flame className="h-3.5 w-3.5" />
                  </span>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[#1A0B0D]">
                    {match.heatmap?.title || 'Mapa de Calor'}
                  </h2>
                </div>

                {match.heatmap?.points && match.heatmap.points.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="inline-flex overflow-hidden rounded border border-[#1A0B0D]/15 bg-white">
                      {([
                        ['all', 'Todos'],
                        ['cat', APP_CONFIG.clubShort],
                        ['rival', match.opponentShort || match.opponent],
                      ] as const).map(([val, label], idx) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setHmTeamFilter(val)}
                          className={`cursor-pointer px-2 py-0.5 font-mono-tech text-[10px] font-semibold transition-colors ${
                            idx > 0 ? 'border-l border-[#1A0B0D]/12' : ''
                          } ${
                            hmTeamFilter === val
                              ? 'bg-[#E11D2E] text-white'
                              : 'text-[#2A1518]/70 hover:bg-[#F8FAFC]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <select
                      value={hmCategoryFilter}
                      onChange={(e) =>
                        setHmCategoryFilter(e.target.value as 'all' | HeatmapPointCategory)
                      }
                      className="cursor-pointer rounded border border-[#1A0B0D]/15 bg-white px-2 py-0.5 font-mono-tech text-[10px] font-semibold text-[#1A0B0D] focus:border-[#E11D2E] focus:outline-none"
                    >
                      <option value="all">Todos los eventos</option>
                      {HEATMAP_CATEGORY_META.map((cat) => (
                        <option key={cat.key} value={cat.key}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="p-4 sm:p-5">
                <PitchHeatmap
                  heatmap={match.heatmap}
                  catName={APP_CONFIG.clubShort}
                  opponentName={match.opponent}
                  teamFilter={hmTeamFilter}
                  categoryFilter={hmCategoryFilter}
                  showZones
                />
              </div>
            </section>
          )}

          {/* Coach Comments & Conclusions */}
          <div ref={commentsPanelRef} className="scroll-mt-20">
            <MatchCommentsPanel
              match={match}
              comments={comments}
              loadingComments={loadingComments}
              commentsError={commentsError}
              activeClip={activeClip}
              composerTarget={composerTarget}
              onChangeComposerTarget={setComposerTarget}
              onJumpToClip={handleJumpToClipFromComment}
              composerFocusTick={composerFocusTick}
            />
          </div>
        </div>

        {/* Right Column: Filterable Clips / Tags Index (hidden when match has 0 clips) */}
        {match.clips.length > 0 && (
          <aside className="lg:sticky lg:top-20 lg:col-span-5 xl:col-span-4">
            <section className="bp-panel overflow-hidden rounded-lg">
              <div className="border-b border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded border border-[#1A0B0D]/15 bg-[#1A0B0D] text-[#FF7A82]">
                      <Clapperboard className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <h2 className="text-xs font-bold uppercase tracking-wider text-[#1A0B0D]">
                        Índice de Clips y Etiquetas
                      </h2>
                      <p className="text-[11px] text-[#2A1518]/60">
                        Tocá una jugada para saltar al timestamp
                      </p>
                    </div>
                  </div>
                  <span className="rounded bg-[#1A0B0D] px-2 py-0.5 font-mono-tech text-xs font-bold text-[#FF7A82]">
                    {visibleClips.length}
                  </span>
                </div>

                {/* Search input for larger clip lists */}
                {match.clips.length > 12 && (
                  <div className="relative mt-3">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#2A1518]/45" />
                    <input
                      type="text"
                      value={clipSearch}
                      onChange={(e) => setClipSearch(e.target.value)}
                      placeholder="Buscar jugada, categoría, equipo..."
                      className="w-full rounded-md border border-[#1A0B0D]/18 bg-white py-1.5 pl-8 pr-7 text-xs text-[#1A0B0D] placeholder:text-[#2A1518]/40 focus:border-[#B91C1C] focus:outline-none"
                    />
                    {clipSearch && (
                      <button
                        type="button"
                        onClick={() => setClipSearch('')}
                        aria-label="Limpiar búsqueda"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[#2A1518]/45 hover:text-[#1A0B0D] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {/* Team Filter Pills */}
                {availableTeams.length > 1 && (
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {(['Todos', ...availableTeams] as const).map((tm) => {
                      const active = selectedTeam === tm;
                      return (
                        <button
                          key={tm}
                          type="button"
                          onClick={() => setSelectedTeam(tm)}
                          className={`rounded border px-2 py-0.5 font-mono-tech text-[10px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'border-[#E11D2E] bg-[#E11D2E] text-white'
                              : 'border-[#1A0B0D]/15 bg-white text-[#2A1518]/70 hover:border-[#E11D2E]/50'
                          }`}
                        >
                          {tm === 'Todos' ? 'Todos los equipos' : tm}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Quarter Filter Pills */}
                {availableQuarters.length > 1 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {(['Todos', ...availableQuarters] as const).map((qt) => {
                      const active = selectedQuarter === qt;
                      return (
                        <button
                          key={qt}
                          type="button"
                          onClick={() => setSelectedQuarter(qt)}
                          className={`rounded border px-2 py-0.5 font-mono-tech text-[10px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'border-[#1A0B0D] bg-[#1A0B0D] text-[#FF7A82]'
                              : 'border-[#1A0B0D]/15 bg-white text-[#2A1518]/70 hover:border-[#1A0B0D]/45'
                          }`}
                        >
                          {qt === 'Todos' ? 'Todos los cuartos' : qt}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Category Filter Pills (dynamic) */}
                <div className="mt-2.5 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                  {orderedCategories.map((cat) => {
                    const active = selectedCategory === cat;
                    const count = categoryCounts[cat] ?? 0;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'border-[#1A0B0D] bg-[#1A0B0D] text-white'
                            : 'border-[#1A0B0D]/15 bg-white text-[#2A1518]/75 hover:border-[#1A0B0D]/45 hover:text-[#1A0B0D]'
                        }`}
                      >
                        <span className="max-w-[140px] truncate">{cat}</span>
                        <span
                          className={`font-mono-tech text-[10px] ${
                            active ? 'text-[#FF7A82]' : 'text-[#2A1518]/45'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Clip List */}
              <div className="divide-y divide-[#1A0B0D]/10 lg:max-h-[calc(100vh-14rem)] lg:overflow-y-auto">
                {visibleClips.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#2A1518]/60">
                    No hay clips que coincidan con los filtros seleccionados.
                  </div>
                ) : (
                  <>
                    {displayedClips.map((clip) => {
                      const isActive = activeClip?.id === clip.id;
                      const clipExternalUrl =
                        clip.driveUrl ||
                        buildYouTubeWatchUrl(
                          clip.youtubeUrl ?? match.video.youtubeUrl,
                          clip.timestampSeconds
                        );
                      const clipIsPlaceholder = isPlaceholderUrl(clipExternalUrl ?? undefined);
                      const badgeCls =
                        CATEGORY_BADGE_STYLES[clip.category] ?? DEFAULT_CATEGORY_BADGE;

                      return (
                        <div
                          key={clip.id}
                          className={`transition-colors ${
                            isActive ? 'bg-[#E11D2E]/12' : 'bg-white hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectClip(clip)}
                            className="w-full p-3.5 text-left focus:outline-none cursor-pointer"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono-tech text-[11px] font-bold ${
                                    isActive
                                      ? 'bg-[#1A0B0D] text-[#FF7A82]'
                                      : 'bg-[#1A0B0D]/8 text-[#1A0B0D]'
                                  }`}
                                >
                                  <Play className="h-2.5 w-2.5 fill-current" />
                                  {clip.quarter} · {clip.matchClock}
                                </span>

                                <span
                                  className={`rounded border px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold ${badgeCls}`}
                                >
                                  {clip.category}
                                </span>

                                {clip.team && (
                                  <span className="rounded border border-[#1A0B0D]/12 bg-[#F8FAFC] px-1.5 py-0.5 font-mono-tech text-[10px] font-medium text-[#2A1518]/75">
                                    {clip.team}
                                  </span>
                                )}
                              </div>

                              <span className="shrink-0 font-mono-tech text-[10px] text-[#2A1518]/50">
                                ?t={formatSeconds(clip.timestampSeconds)}
                              </span>
                            </div>

                            <h3 className="mt-2 text-xs font-bold leading-snug text-[#1A0B0D] sm:text-sm">
                              {clip.title}
                            </h3>

                            {clip.note && (
                              <p className="mt-1 text-xs leading-relaxed text-[#2A1518]/70">
                                {clip.note}
                              </p>
                            )}

                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {clip.outcome && (
                                <span className="rounded border border-[#1A0B0D]/12 bg-[#F8FAFC] px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold text-[#1A0B0D]">
                                  {clip.outcome}
                                </span>
                              )}
                              {clip.players?.map((player) => (
                                <span
                                  key={player}
                                  className="font-mono-tech text-[10px] text-[#2A1518]/60"
                                >
                                  {player}
                                </span>
                              ))}
                            </div>
                          </button>

                          {/* Clip footer actions: Comment + External quick link */}
                          <div className="flex items-center justify-between gap-2 px-3.5 pb-2.5">
                            <button
                              type="button"
                              onClick={() => handleCommentOnClip(clip)}
                              className="inline-flex items-center gap-1 rounded border border-[#1A0B0D]/15 bg-[#F8FAFC] px-2 py-0.5 font-mono-tech text-[10px] font-semibold text-[#1A0B0D] transition-colors hover:border-[#E11D2E] hover:text-[#B91C1C] cursor-pointer"
                            >
                              <MessageSquare className="h-2.5 w-2.5" />
                              {(commentCountsByClip.get(clip.id) ?? 0) > 0
                                ? `Comentarios (${commentCountsByClip.get(clip.id)})`
                                : 'Comentar'}
                            </button>

                            {clipExternalUrl && !clipIsPlaceholder && (
                              <a
                                href={clipExternalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-mono-tech text-[10px] font-semibold text-[#B91C1C] hover:underline"
                              >
                                Abrir jugada (?t={clip.timestampSeconds}s)
                                <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {visibleClips.length > displayLimit && (
                      <div className="flex flex-wrap items-center justify-center gap-2 bg-[#F8FAFC] p-3">
                        <button
                          type="button"
                          onClick={() => setDisplayLimit((prev) => prev + CLIP_PAGE_SIZE)}
                          className="rounded-md border border-[#1A0B0D]/20 bg-white px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] hover:border-[#1A0B0D] cursor-pointer"
                        >
                          Mostrar {Math.min(CLIP_PAGE_SIZE, visibleClips.length - displayLimit)} más
                          (quedan {visibleClips.length - displayLimit})
                        </button>
                        <button
                          type="button"
                          onClick={() => setDisplayLimit(visibleClips.length)}
                          className="rounded-md bg-[#1A0B0D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3A1519] cursor-pointer"
                        >
                          Ver todos ({visibleClips.length})
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          </aside>
        )}
      </div>
    </main>
  );
}
