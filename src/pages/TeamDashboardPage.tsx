import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronRight,
  Clapperboard,
  CornerDownRight,
  Crosshair,
  Download,
  Filter,
  FolderOpen,
  LayoutList,
  Pencil,
  Plus,
  Search,
  Target,
  Trophy,
  Upload,
  Youtube,
} from 'lucide-react';
import { APP_CONFIG } from '../config';
import { useMatches } from '../context/MatchContext';
import { ResultBadge } from '../components/ResultBadge';
import { SeasonSelector } from '../components/SeasonSelector';
import type { MatchResult, TeamId } from '../types';
import {
  computeTeamKPIs,
  formatMatchDate,
  formatPercent,
  formatSeasonLabel,
  getMatchResult,
  getMatchSeason,
} from '../utils/stats';

type ResultFilter = 'all' | MatchResult;

export function TeamDashboardPage() {
  const { teamId } = useParams<{ teamId: string }>();
  const navigate = useNavigate();

  const {
    teams,
    selectedSeason,
    setSelectedSeason,
    getTeamById,
    getTeamMatches,
    analystMode,
    openImportModal,
    exportAllMatchesJson,
  } = useMatches();
  const team = getTeamById(teamId);

  const [tournamentFilter, setTournamentFilter] = useState<string>('all');
  const [resultFilter, setResultFilter] = useState<ResultFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const allTeamMatches = useMemo(
    () => (team ? getTeamMatches(team.id, 'all') : []),
    [team, getTeamMatches]
  );

  const teamMatches = useMemo(
    () => (team ? getTeamMatches(team.id) : []),
    [team, getTeamMatches]
  );

  const otherSeasonCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of allTeamMatches) {
      const y = getMatchSeason(m);
      if (y !== selectedSeason) {
        map.set(y, (map.get(y) ?? 0) + 1);
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [allTeamMatches, selectedSeason]);

  const kpis = useMemo(() => computeTeamKPIs(teamMatches), [teamMatches]);

  const tournaments = useMemo(() => {
    const set = new Set<string>();
    for (const m of teamMatches) set.add(m.tournament);
    return Array.from(set);
  }, [teamMatches]);

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teamMatches.filter((m) => {
      if (tournamentFilter !== 'all' && m.tournament !== tournamentFilter) return false;
      if (resultFilter !== 'all' && getMatchResult(m) !== resultFilter) return false;
      if (
        q &&
        !m.opponent.toLowerCase().includes(q) &&
        !m.round.toLowerCase().includes(q) &&
        !m.tournament.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [teamMatches, tournamentFilter, resultFilter, searchQuery]);

  if (!team) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 text-center">
        <div className="bp-panel rounded-xl p-8">
          <p className="font-mono-tech text-xs uppercase text-[#EF4444]">Error 404</p>
          <h1 className="mt-2 text-xl font-bold text-[#1A0B0D]">Equipo no encontrado</h1>
          <p className="mt-2 text-sm text-[#2A1518]/65">
            La categoría solicitada no existe en la configuración de Video CAT.
          </p>
          <Link
            to="/"
            className="mt-5 inline-flex items-center gap-1.5 rounded-md bg-[#1A0B0D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3A1519]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver al selector de equipos
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Top Bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] transition-colors hover:border-[#1A0B0D]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Todos los equipos
        </Link>

        {/* Quick team switcher */}
        <div className="flex items-center gap-2">
          <label
            htmlFor="team-switcher"
            className="hidden font-mono-tech text-[11px] font-semibold uppercase text-[#2A1518]/55 sm:inline"
          >
            Cambiar:
          </label>
          <select
            id="team-switcher"
            value={team.id}
            onChange={(e) => {
              setTournamentFilter('all');
              setResultFilter('all');
              setSearchQuery('');
              navigate(`/equipo/${e.target.value}`);
            }}
            className="rounded-md border border-[#1A0B0D]/18 bg-white px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] focus:border-[#B91C1C] focus:outline-none"
          >
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.code} · {t.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Team Header Banner */}
      <section className="bp-panel relative overflow-hidden rounded-xl p-5 sm:p-6">
        <div className="absolute inset-x-0 top-0 h-1 bg-[#E11D2E]" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#1A0B0D] px-2 py-0.5 font-mono-tech text-[11px] font-bold text-[#FF7A82]">
                {team.code}
              </span>
              <span className="font-mono-tech text-xs font-medium text-[#2A1518]/65">
                {team.division}
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[#1A0B0D] sm:text-3xl">
              {team.name}
            </h1>
            <p className="mt-1 text-xs text-[#2A1518]/65 sm:text-sm">
              Base de datos de partidos y videoanálisis · {formatSeasonLabel(selectedSeason)}
            </p>
            <div className="mt-3">
              <SeasonSelector
                variant="pills"
                showCounts
                countSourceMatches={allTeamMatches}
              />
            </div>
          </div>

          {analystMode && (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/admin/nuevo/${team.id}`}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#E11D2E] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#B91C1C]"
              >
                <Plus className="h-3.5 w-3.5" />
                Nuevo partido
              </Link>
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D] bg-white px-3.5 py-2 text-xs font-semibold text-[#1A0B0D] transition-colors hover:bg-[#F4F6F8]"
              >
                <LayoutList className="h-3.5 w-3.5 text-[#B91C1C]" />
                Gestionar / Publicar
              </Link>
              <button
                type="button"
                onClick={() => openImportModal(team.id as TeamId)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1A0B0D] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#3A1519] cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5 text-[#FF7A82]" />
                Importar partido (JSON)
              </button>
              <button
                type="button"
                onClick={exportAllMatchesJson}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/20 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#1A0B0D] transition-colors hover:border-[#1A0B0D] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Exportar JSON
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Season KPIs Grid */}
      <section className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {/* KPI 1: Partidos Jugados */}
        <div className="bp-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-[#2A1518]/60">
            <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider">
              Partidos Jugados
            </span>
            <Trophy className="h-4 w-4 text-[#B91C1C]" />
          </div>
          <p className="mt-2 font-mono-tech text-2xl font-extrabold text-[#1A0B0D] sm:text-3xl">
            {kpis.matchesPlayed}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono-tech text-[11px] font-semibold">
            <span className="rounded bg-[#22C55E]/14 px-1.5 py-0.5 text-[#15803D]">
              {kpis.wins}V
            </span>
            <span className="rounded bg-amber-500/14 px-1.5 py-0.5 text-amber-800">
              {kpis.draws}E
            </span>
            <span className="rounded bg-[#EF4444]/14 px-1.5 py-0.5 text-[#B91C1C]">
              {kpis.losses}D
            </span>
          </div>
        </div>

        {/* KPI 2: Goles a favor / en contra */}
        <div className="bp-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-[#2A1518]/60">
            <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider">
              Goles (GF / GC)
            </span>
            <Target className="h-4 w-4 text-[#B91C1C]" />
          </div>
          <p className="mt-2 font-mono-tech text-2xl font-extrabold text-[#1A0B0D] sm:text-3xl">
            {kpis.goalsFor}
            <span className="mx-1 text-lg font-medium text-[#2A1518]/35">/</span>
            <span className="text-[#2A1518]/75">{kpis.goalsAgainst}</span>
          </p>
          <div className="mt-2 flex items-center gap-1.5 font-mono-tech text-[11px]">
            <span className="text-[#2A1518]/55">Dif:</span>
            <span
              className={`font-bold ${
                kpis.goalDiff > 0
                  ? 'text-[#15803D]'
                  : kpis.goalDiff < 0
                    ? 'text-[#B91C1C]'
                    : 'text-[#2A1518]/70'
              }`}
            >
              {kpis.goalDiff > 0 ? `+${kpis.goalDiff}` : kpis.goalDiff}
            </span>
          </div>
        </div>

        {/* KPI 3: Efectividad Córner Corto */}
        <div className="bp-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-[#2A1518]/60">
            <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider">
              Efectividad C. Corto
            </span>
            <CornerDownRight className="h-4 w-4 text-[#B91C1C]" />
          </div>
          <p className="mt-2 font-mono-tech text-2xl font-extrabold text-[#1A0B0D] sm:text-3xl">
            {kpis.pcEfficiency !== null ? `${kpis.pcEfficiency}%` : '—'}
          </p>
          <div className="mt-2 space-y-1.5">
            <div className="flex items-center justify-between font-mono-tech text-[11px] text-[#2A1518]/65">
              <span>
                {kpis.pcConverted} / {kpis.pcTotal} conv.
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1A0B0D]/10">
              <div
                className="h-full rounded-full bg-[#E11D2E]"
                style={{ width: `${kpis.pcEfficiency ?? 0}%` }}
              />
            </div>
          </div>
        </div>

        {/* KPI 4: Ingresos al Área Promedio */}
        <div className="bp-panel rounded-xl p-4">
          <div className="flex items-center justify-between text-[#2A1518]/60">
            <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider">
              Ingresos Área / PJ
            </span>
            <Crosshair className="h-4 w-4 text-[#B91C1C]" />
          </div>
          <p className="mt-2 font-mono-tech text-2xl font-extrabold text-[#1A0B0D] sm:text-3xl">
            {kpis.avgCircleEntries !== null ? kpis.avgCircleEntries.toFixed(1) : '—'}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 font-mono-tech text-[11px] text-[#2A1518]/65">
            <span>
              Rival:{' '}
              <strong className="text-[#1A0B0D]">
                {kpis.avgRivalCircleEntries !== null
                  ? kpis.avgRivalCircleEntries.toFixed(1)
                  : '—'}
              </strong>
            </span>
            {kpis.avgShotsOnGoal !== null && (
              <span>· Tiros: {kpis.avgShotsOnGoal.toFixed(1)}</span>
            )}
          </div>
        </div>
      </section>

      {/* Matches Database Section */}
      <section className="mt-7">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-mono-tech text-[11px] font-semibold uppercase tracking-widest text-[#B91C1C]">
              REGISTRO DE PARTIDOS
            </p>
            <h2 className="text-lg font-extrabold tracking-tight text-[#1A0B0D]">
              Partidos Analizados ({filteredMatches.length})
            </h2>
          </div>
        </div>

        {/* Filters Bar */}
        {teamMatches.length > 0 && (
          <div className="bp-surface mb-4 flex flex-col gap-3 rounded-xl p-3.5 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 font-mono-tech text-[11px] font-semibold uppercase text-[#2A1518]/60">
                <Filter className="h-3.5 w-3.5" />
                Filtros:
              </span>

              {/* Tournament select */}
              <select
                aria-label="Filtrar por torneo"
                value={tournamentFilter}
                onChange={(e) => setTournamentFilter(e.target.value)}
                className="rounded-md border border-[#1A0B0D]/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1A0B0D] focus:border-[#B91C1C] focus:outline-none"
              >
                <option value="all">Todos los torneos</option>
                {tournaments.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              {/* Result Pills */}
              <div className="inline-flex rounded-md border border-[#1A0B0D]/15 bg-white p-0.5 text-xs">
                {(
                  [
                    ['all', 'Todos'],
                    ['win', 'Victorias'],
                    ['draw', 'Empates'],
                    ['loss', 'Derrotas'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setResultFilter(value)}
                    className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                      resultFilter === value
                        ? 'bg-[#1A0B0D] text-white'
                        : 'text-[#2A1518]/70 hover:text-[#1A0B0D]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Search Rival */}
            <div className="relative w-full md:w-60">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#2A1518]/45" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar rival o fecha..."
                className="w-full rounded-md border border-[#1A0B0D]/15 bg-white py-1.5 pr-3 pl-8 text-xs text-[#1A0B0D] placeholder:text-[#2A1518]/40 focus:border-[#B91C1C] focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Matches List */}
        {teamMatches.length === 0 ? (
          <div className="bp-panel rounded-xl border-dashed p-8 text-center sm:p-12">
            <p className="font-mono-tech text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
              {team.code} · {formatSeasonLabel(selectedSeason)}
            </p>
            <h3 className="mt-2 text-lg font-bold text-[#1A0B0D]">
              Todavía no hay partidos cargados en {formatSeasonLabel(selectedSeason)} para {team.name}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#2A1518]/65 sm:text-sm">
              {otherSeasonCounts.length > 0
                ? 'Este equipo tiene partidos cargados en otras temporadas. Podés cambiar de año con un clic:'
                : 'Cargá un partido desde el panel de gestión o importá un archivo JSON con los datos del encuentro.'}
            </p>
            {otherSeasonCounts.length > 0 && (
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {otherSeasonCounts.map(([year, count]) => (
                  <button
                    key={year}
                    type="button"
                    onClick={() => setSelectedSeason(year)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/20 bg-[#F8FAFC] px-3.5 py-2 text-xs font-bold text-[#1A0B0D] hover:border-[#E11D2E] hover:text-[#B91C1C] cursor-pointer"
                  >
                    Ver Temporada {year} ({count})
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSelectedSeason('all')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E11D2E]/35 bg-[#E11D2E]/10 px-3.5 py-2 text-xs font-bold text-[#B91C1C] hover:bg-[#E11D2E]/18 cursor-pointer"
                >
                  Ver todas ({allTeamMatches.length})
                </button>
              </div>
            )}
            {analystMode && (
              <button
                type="button"
                onClick={() => openImportModal(team.id as TeamId)}
                className="mt-5 inline-flex items-center gap-1.5 rounded-md bg-[#1A0B0D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3A1519] cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5 text-[#FF7A82]" />
                Importar primer partido (JSON)
              </button>
            )}
          </div>
        ) : filteredMatches.length === 0 ? (
          <div className="bp-panel rounded-xl p-8 text-center">
            <p className="text-sm font-semibold text-[#1A0B0D]">
              No hay partidos que coincidan con los filtros seleccionados.
            </p>
            <button
              type="button"
              onClick={() => {
                setTournamentFilter('all');
                setResultFilter('all');
                setSearchQuery('');
              }}
              className="mt-3 rounded-md border border-[#1A0B0D]/20 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] hover:border-[#1A0B0D] cursor-pointer"
            >
              Limpiar filtros
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredMatches.map((match) => {
              const result = getMatchResult(match);
              const pcPct = formatPercent(
                match.stats.cat.penaltyCorners.converted,
                match.stats.cat.penaltyCorners.total
              );

              return (
                <div
                  key={match.id}
                  className="bp-panel-interactive group relative overflow-hidden rounded-xl"
                >
                  <Link
                    to={`/equipo/${team.id}/partido/${match.id}`}
                    className="block p-4 sm:p-5 focus:outline-none"
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                      {/* Left: Date + Opponent + Tournament */}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 font-mono-tech text-[11px] text-[#2A1518]/60">
                          {selectedSeason === 'all' && (
                            <span className="rounded bg-[#1A0B0D] px-1.5 py-0.5 text-[10px] font-bold text-[#FF7A82]">
                              {getMatchSeason(match)}
                            </span>
                          )}
                          <span className="font-semibold text-[#1A0B0D]">
                            {formatMatchDate(match.date)}
                          </span>
                          <span>·</span>
                          <span>{match.tournament}</span>
                          <span>·</span>
                          <span className="rounded bg-[#F8FAFC] px-1.5 py-0.5 border border-[#1A0B0D]/12 text-[#1A0B0D]">
                            {match.round}
                          </span>
                          <span className="rounded bg-[#E11D2E]/12 px-1.5 py-0.5 text-[#B91C1C] font-semibold">
                            {match.venueType}
                          </span>
                          {match.source === 'local' && (
                            <span className="rounded border border-[#E11D2E]/40 bg-[#1A0B0D] px-1.5 py-0.5 text-[10px] font-semibold text-[#FF7A82]">
                              LOCAL JSON
                            </span>
                          )}
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-3">
                          <h3 className="text-base font-extrabold tracking-tight text-[#1A0B0D] group-hover:text-[#B91C1C] transition-colors sm:text-lg">
                            {APP_CONFIG.clubShort}{' '}
                            <span className="mx-1 font-mono-tech text-lg font-extrabold text-[#1A0B0D] sm:text-xl">
                              {match.score.cat} - {match.score.rival}
                            </span>{' '}
                            {match.opponent}
                          </h3>
                          <ResultBadge result={result} />
                        </div>
                      </div>

                      {/* Middle: Compact Match Metrics */}
                      <div className="grid grid-cols-3 gap-2 border-t border-[#1A0B0D]/10 pt-3 font-mono-tech sm:w-auto lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
                        <div className="rounded-md bg-[#F8FAFC] px-2.5 py-1.5 text-center border border-[#1A0B0D]/8">
                          <span className="block text-[9px] uppercase text-[#2A1518]/55">
                            Ing. Área
                          </span>
                          <span className="text-xs font-bold text-[#1A0B0D]">
                            {match.stats.cat.circleEntries}
                            <span className="text-[#2A1518]/40">
                              /{match.stats.rival.circleEntries}
                            </span>
                          </span>
                        </div>
                        <div className="rounded-md bg-[#F8FAFC] px-2.5 py-1.5 text-center border border-[#1A0B0D]/8">
                          <span className="block text-[9px] uppercase text-[#2A1518]/55">
                            C. Corto
                          </span>
                          <span className="text-xs font-bold text-[#1A0B0D]">
                            {match.stats.cat.penaltyCorners.converted}/
                            {match.stats.cat.penaltyCorners.total}{' '}
                            <span className="text-[#B91C1C]">({pcPct})</span>
                          </span>
                        </div>
                        <div className="rounded-md bg-[#F8FAFC] px-2.5 py-1.5 text-center border border-[#1A0B0D]/8">
                          <span className="block text-[9px] uppercase text-[#2A1518]/55">
                            Clips
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1A0B0D]">
                            <Clapperboard className="h-3 w-3 text-[#B91C1C]" />
                            {match.clips.length}
                          </span>
                        </div>
                      </div>

                      {/* Right: Video Badges & CTA */}
                      <div className="flex items-center justify-between gap-3 lg:justify-end">
                        <div className="flex items-center gap-1.5 text-[#2A1518]/55">
                          {(match.video.youtubeUrl || match.video.youtubePlaylistUrl) && (
                            <span
                              title="Video YouTube disponible"
                              className="inline-flex items-center gap-1 rounded border border-[#1A0B0D]/12 bg-[#F8FAFC] px-2 py-1 font-mono-tech text-[10px] font-semibold text-[#1A0B0D]"
                            >
                              <Youtube className="h-3.5 w-3.5 text-[#EF4444]" />
                              YT
                            </span>
                          )}
                          {match.video.driveFolderUrl && (
                            <span
                              title="Carpeta Google Drive disponible"
                              className="inline-flex items-center gap-1 rounded border border-[#1A0B0D]/12 bg-[#F8FAFC] px-2 py-1 font-mono-tech text-[10px] font-semibold text-[#1A0B0D]"
                            >
                              <FolderOpen className="h-3.5 w-3.5 text-[#B91C1C]" />
                              Drive
                            </span>
                          )}
                        </div>

                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#B91C1C] group-hover:translate-x-0.5 transition-transform">
                          Analizar
                          <ChevronRight className="h-4 w-4" />
                        </span>
                      </div>
                    </div>
                  </Link>

                  {/* Analyst edit button for all matches */}
                  {analystMode && (
                    <Link
                      to={`/admin/editar/${match.id}`}
                      title="Editar partido"
                      className="absolute top-3 right-3 inline-flex items-center gap-1 rounded border border-[#1A0B0D]/25 bg-white px-2 py-1 text-[11px] font-semibold text-[#1A0B0D] shadow-xs transition-colors hover:border-[#E11D2E] hover:text-[#B91C1C]"
                    >
                      <Pencil className="h-3 w-3" />
                      Editar
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
