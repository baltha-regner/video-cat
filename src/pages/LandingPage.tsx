import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Calendar,
  Clapperboard,
  Database,
  Film,
  Layers,
  LayoutList,
  Upload,
} from 'lucide-react';
import { APP_CONFIG } from '../config';
import { useMatches } from '../context/MatchContext';
import { FieldSchematic } from '../components/FieldSchematic';
import { ResultBadge } from '../components/ResultBadge';
import { SeasonSelector } from '../components/SeasonSelector';
import { computeTeamKPIs, formatMatchDate, formatSeasonLabel, getMatchResult } from '../utils/stats';

export function LandingPage() {
  const { matches, teams, selectedSeason, getTeamMatches, analystMode, openImportModal } = useMatches();

  const totalClips = matches.reduce((sum, m) => sum + m.clips.length, 0);
  const activeTeamsCount = teams.filter(
    (team) => getTeamMatches(team.id).length > 0
  ).length;

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Blueprint Technical Hero */}
      <section className="bp-panel relative overflow-hidden rounded-xl">
        {/* Corner blueprint registration marks */}
        <span className="pointer-events-none absolute top-2.5 left-2.5 h-3 w-3 border-t-2 border-l-2 border-[#1A0B0D]/30" />
        <span className="pointer-events-none absolute top-2.5 right-2.5 h-3 w-3 border-t-2 border-r-2 border-[#1A0B0D]/30" />
        <span className="pointer-events-none absolute bottom-2.5 left-2.5 h-3 w-3 border-b-2 border-l-2 border-[#1A0B0D]/30" />
        <span className="pointer-events-none absolute right-2.5 bottom-2.5 h-3 w-3 border-r-2 border-b-2 border-[#1A0B0D]/30" />

        {/* Decorative Hockey Pitch Blueprint */}
        <FieldSchematic className="pointer-events-none absolute -right-10 -bottom-6 hidden h-64 w-auto text-[#1A0B0D]/[0.07] lg:block" />

        <img
          src={`${import.meta.env.BASE_URL}escudo.png`}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-8 hidden h-56 w-auto -translate-y-1/2 object-contain drop-shadow-sm lg:block xl:right-14"
        />
        <div className="relative z-10 p-6 sm:p-8 lg:p-10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded border border-[#E11D2E]/50 bg-[#E11D2E]/12 px-2.5 py-0.5 font-mono-tech text-[11px] font-semibold uppercase tracking-wider text-[#B91C1C]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#E11D2E]" />
              {APP_CONFIG.clubName}
            </span>
            <span className="rounded border border-[#1A0B0D]/15 bg-[#F8FAFC] px-2.5 py-0.5 font-mono-tech text-[11px] font-medium text-[#2A1518]/75">
              {APP_CONFIG.department}
            </span>
            <span className="rounded border border-[#E11D2E]/35 bg-white px-2.5 py-0.5 font-mono-tech text-[11px] font-semibold text-[#B91C1C]">
              {formatSeasonLabel(selectedSeason)}
            </span>
          </div>

          <div className="mt-4 max-w-2xl">
            <h1 className="text-3xl font-extrabold tracking-tight text-[#1A0B0D] sm:text-4xl">
              {APP_CONFIG.appName}{' '}
              <span className="font-mono-tech text-lg font-semibold text-[#B91C1C] sm:text-xl">
                / Hockey sobre Césped
              </span>
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[#2A1518]/75 sm:text-base">
              Portal centralizado de videoanálisis y base de datos estadística para entrenadores y
              planteles. Elegí tu categoría para consultar acumulados de temporada, estadísticas
              clave y recortes de partido.
            </p>
          </div>

          {/* Telemetry Bar */}
          <div className="mt-6 grid max-w-2xl grid-cols-3 gap-2.5 sm:gap-4">
            <div className="rounded-lg border border-[#1A0B0D]/12 bg-[#F8FAFC] px-3.5 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#2A1518]/60">
                <Database className="h-3.5 w-3.5 text-[#B91C1C]" />
                <span>Partidos</span>
              </div>
              <p className="mt-1 font-mono-tech text-xl font-bold text-[#1A0B0D] sm:text-2xl">
                {matches.length}
              </p>
            </div>
            <div className="rounded-lg border border-[#1A0B0D]/12 bg-[#F8FAFC] px-3.5 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#2A1518]/60">
                <Clapperboard className="h-3.5 w-3.5 text-[#B91C1C]" />
                <span>Clips indexados</span>
              </div>
              <p className="mt-1 font-mono-tech text-xl font-bold text-[#1A0B0D] sm:text-2xl">
                {totalClips}
              </p>
            </div>
            <div className="rounded-lg border border-[#1A0B0D]/12 bg-[#F8FAFC] px-3.5 py-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#2A1518]/60">
                <Layers className="h-3.5 w-3.5 text-[#B91C1C]" />
                <span>Equipos con carga</span>
              </div>
              <p className="mt-1 font-mono-tech text-xl font-bold text-[#1A0B0D] sm:text-2xl">
                {activeTeamsCount}
                <span className="text-sm font-medium text-[#2A1518]/45">
                  /{teams.length}
                </span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Team Selector Section */}
      <section className="mt-8">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="font-mono-tech text-[11px] font-semibold uppercase tracking-widest text-[#B91C1C]">
              SELECCIÓN DE CATEGORÍA
            </p>
            <h2 className="mt-0.5 text-xl font-extrabold tracking-tight text-[#1A0B0D]">
              Equipos del Club
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <SeasonSelector variant="pills" showCounts />

            {analystMode && (
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/admin"
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#E11D2E] px-3 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#B91C1C]"
                >
                  <LayoutList className="h-3.5 w-3.5" />
                  Gestionar partidos
                </Link>
                <Link
                  to="/admin?tab=equipos"
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D] bg-white px-3 py-2 text-xs font-semibold text-[#1A0B0D] transition-colors hover:bg-[#F4F6F8]"
                >
                  <Layers className="h-3.5 w-3.5 text-[#B91C1C]" />
                  Gestionar equipos
                </Link>
                <button
                  type="button"
                  onClick={() => openImportModal()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#B91C1C] bg-[#1A0B0D] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#3A1519] cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5 text-[#FF7A82]" />
                  Importar partido (JSON)
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {teams.map((team) => {
            const teamMatches = getTeamMatches(team.id);
            const kpis = computeTeamKPIs(teamMatches);
            const lastMatch = teamMatches[0];
            const lastResult = lastMatch ? getMatchResult(lastMatch) : null;

            return (
              <Link
                key={team.id}
                to={`/equipo/${team.id}`}
                className="bp-panel-interactive group relative flex flex-col justify-between overflow-hidden rounded-xl p-5 focus:outline-none focus:ring-2 focus:ring-[#E11D2E]"
              >
                {/* Top Accent Strip */}
                <div
                  className={`absolute inset-x-0 top-0 h-1 transition-colors ${
                    teamMatches.length > 0
                      ? 'bg-[#E11D2E]'
                      : 'bg-[#1A0B0D]/12 group-hover:bg-[#E11D2E]/60'
                  }`}
                />

                <div>
                  {/* Card Meta Row */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded border border-[#1A0B0D]/15 bg-[#F8FAFC] px-2 py-0.5 font-mono-tech text-[11px] font-bold text-[#1A0B0D]">
                        {team.code}
                      </span>
                      <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/55">
                        {team.branch}
                      </span>
                    </div>

                    <span className="flex h-7 w-7 items-center justify-center rounded-md border border-[#1A0B0D]/12 bg-[#F8FAFC] text-[#1A0B0D]/60 transition-colors group-hover:border-[#1A0B0D] group-hover:bg-[#1A0B0D] group-hover:text-[#FF7A82]">
                      <ArrowUpRight className="h-4 w-4" />
                    </span>
                  </div>

                  {/* Team Name */}
                  <h3 className="mt-3.5 text-lg font-extrabold tracking-tight text-[#1A0B0D] group-hover:text-[#B91C1C] transition-colors">
                    {team.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#2A1518]/65">{team.division}</p>

                  {/* Mini Telemetry Row */}
                  <div className="mt-4 grid grid-cols-3 gap-2 border-y border-[#1A0B0D]/10 py-3 font-mono-tech">
                    <div>
                      <span className="block text-[10px] uppercase text-[#2A1518]/50">
                        Partidos
                      </span>
                      <span className="text-sm font-bold text-[#1A0B0D]">
                        {kpis.matchesPlayed}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase text-[#2A1518]/50">Clips</span>
                      <span className="text-sm font-bold text-[#1A0B0D]">{kpis.totalClips}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase text-[#2A1518]/50">
                        G-E-P
                      </span>
                      <span className="text-sm font-bold text-[#1A0B0D]">
                        {kpis.matchesPlayed > 0
                          ? `${kpis.wins}-${kpis.draws}-${kpis.losses}`
                          : '—'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Last Match Preview */}
                <div className="mt-4">
                  {lastMatch && lastResult ? (
                    <div className="rounded-lg border border-[#1A0B0D]/10 bg-[#F8FAFC] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/60">
                          <Calendar className="h-3 w-3" />
                          Último · {formatMatchDate(lastMatch.date)}
                        </span>
                        <ResultBadge result={lastResult} compact />
                      </div>
                      <div className="mt-1.5 flex items-baseline justify-between gap-2">
                        <span className="truncate text-xs font-bold text-[#1A0B0D]">
                          vs {lastMatch.opponent}
                        </span>
                        <span className="shrink-0 font-mono-tech text-sm font-extrabold text-[#1A0B0D]">
                          {lastMatch.score.cat} - {lastMatch.score.rival}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between rounded-lg border border-dashed border-[#1A0B0D]/18 bg-[#F8FAFC]/70 px-3 py-3 text-xs text-[#2A1518]/55">
                      <span className="inline-flex items-center gap-1.5">
                        <Film className="h-3.5 w-3.5 text-[#1A0B0D]/40" />
                        Sin partidos cargados aún
                      </span>
                      <span className="font-mono-tech text-[10px] uppercase text-[#B91C1C]">
                        Abrir →
                      </span>
                    </div>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </main>
  );
}
