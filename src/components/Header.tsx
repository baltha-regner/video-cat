import { Link, useLocation, useParams } from 'react-router-dom';
import { ChevronRight, SlidersHorizontal, Upload, Download, LayoutList } from 'lucide-react';
import { APP_CONFIG, getTeamById } from '../config';
import { useMatches } from '../context/MatchContext';
import type { TeamId } from '../types';

export function Header() {
  const location = useLocation();
  const { teamId } = useParams<{ teamId?: string }>();
  const currentTeam = getTeamById(teamId);
  const {
    analystMode,
    toggleAnalystMode,
    openImportModal,
    exportAllMatchesJson,
    localMatchCount,
    hasUnsavedChanges,
  } = useMatches();

  const isHome = location.pathname === '/';

  return (
    <header className="sticky top-0 z-40 border-b-2 border-b-[#E11D2E] bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand Lockup */}
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to="/"
            className="group flex items-center gap-2.5 focus:outline-none"
            aria-label="Ir al inicio de Video CAT"
          >
            <img src={`${import.meta.env.BASE_URL}escudo.png`} alt="Escudo Club Atlético Talleres" className="h-11 w-auto shrink-0 object-contain drop-shadow-xs transition-transform group-hover:scale-105" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-[#1A0B0D] sm:text-lg">
                  {APP_CONFIG.appName}
                </span>
                <span className="hidden rounded border border-[#1A0B0D]/15 bg-white px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#1A0B0D]/75 sm:inline-block">
                  {APP_CONFIG.season}
                </span>
              </div>
              <p className="truncate text-[11px] font-medium text-[#2A1518]/65 sm:text-xs">
                {APP_CONFIG.clubName} <span className="text-[#1A0B0D]/30">|</span>{' '}
                {APP_CONFIG.department}
              </p>
            </div>
          </Link>

          {/* Desktop breadcrumb */}
          {!isHome && currentTeam && (
            <nav
              aria-label="Navegación"
              className="hidden items-center gap-1.5 border-l border-[#1A0B0D]/15 pl-3 text-xs text-[#2A1518]/65 md:flex"
            >
              <Link to="/" className="hover:text-[#1A0B0D] transition-colors">
                Equipos
              </Link>
              <ChevronRight className="h-3.5 w-3.5 text-[#1A0B0D]/35" />
              <Link
                to={`/equipo/${currentTeam.id}`}
                className="font-semibold text-[#1A0B0D] hover:text-[#B91C1C] transition-colors"
              >
                {currentTeam.shortName}
              </Link>
            </nav>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex shrink-0 items-center gap-2">
          {analystMode && (
            <>
              <Link
                to="/admin"
                className="relative inline-flex items-center gap-1.5 rounded-md border border-[#E11D2E] bg-[#E11D2E] px-2.5 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#B91C1C]"
              >
                <LayoutList className="h-3.5 w-3.5" />
                <span>Gestionar</span>
                {hasUnsavedChanges && (
                  <span
                    title="Cambios sin publicar"
                    className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-amber-400"
                  />
                )}
              </Link>
              <button
                type="button"
                onClick={() => openImportModal(currentTeam?.id as TeamId | undefined)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#B91C1C] bg-[#1A0B0D] px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#3A1519] cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5 text-[#FF7A82]" />
                <span className="hidden sm:inline">Importar partido (JSON)</span>
                <span className="sm:hidden">JSON</span>
              </button>
              <button
                type="button"
                onClick={exportAllMatchesJson}
                title="Descargar matches.json actualizado"
                className="hidden items-center gap-1.5 rounded-md border border-[#1A0B0D]/20 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1A0B0D] transition-colors hover:border-[#1A0B0D] sm:inline-flex cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Exportar</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={toggleAnalystMode}
            title="Activar/desactivar Modo Analista (gestionar partidos y publicar)"
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              analystMode
                ? 'border-[#E11D2E] bg-[#E11D2E]/15 text-[#1A0B0D] font-semibold'
                : 'border-[#1A0B0D]/15 bg-white text-[#2A1518]/70 hover:border-[#1A0B0D]/40 hover:text-[#1A0B0D]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Modo Analista</span>
            {hasUnsavedChanges && (
              <span className="rounded bg-[#E11D2E] px-1.5 py-0.5 font-mono-tech text-[10px] font-bold text-white">
                {localMatchCount > 0 ? `${localMatchCount} borrador` : 'Borrador'}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
