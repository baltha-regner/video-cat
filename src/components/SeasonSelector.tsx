import { Calendar } from 'lucide-react';
import { useMatches } from '../context/MatchContext';
import type { SeasonFilter } from '../types';
import { getMatchSeason } from '../utils/stats';

interface SeasonSelectorProps {
  variant?: 'pills' | 'compact';
  showCounts?: boolean;
  /** Optional override list of matches used for per-season counts (defaults to allMatches). */
  countSourceMatches?: { season?: string; date: string }[];
  className?: string;
}

export function SeasonSelector({
  variant = 'pills',
  showCounts = false,
  countSourceMatches,
  className = '',
}: SeasonSelectorProps) {
  const { allMatches, availableSeasons, selectedSeason, setSelectedSeason } = useMatches();

  const source = countSourceMatches ?? allMatches;

  const countsBySeason = new Map<string, number>();
  for (const m of source) {
    const year = getMatchSeason(m as Parameters<typeof getMatchSeason>[0]);
    countsBySeason.set(year, (countsBySeason.get(year) ?? 0) + 1);
  }

  if (variant === 'compact') {
    return (
      <div
        className={`relative inline-flex items-center rounded-md border border-[#1A0B0D]/18 bg-white px-2 py-1 text-[11px] font-semibold text-[#1A0B0D] transition-colors hover:border-[#1A0B0D]/40 ${className}`}
      >
        <Calendar className="mr-1.5 h-3 w-3 shrink-0 text-[#B91C1C]" aria-hidden="true" />
        <select
          aria-label="Seleccionar temporada o año"
          value={selectedSeason}
          onChange={(e) => setSelectedSeason(e.target.value as SeasonFilter)}
          className="bg-transparent pr-1 font-mono-tech text-[11px] font-semibold text-[#1A0B0D] focus:outline-none cursor-pointer"
        >
          {availableSeasons.map((year) => (
            <option key={year} value={year}>
              Temp. {year}
            </option>
          ))}
          <option value="all">Todas</option>
        </select>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label="Filtrar por temporada"
      className={`inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#1A0B0D]/15 bg-[#F8FAFC] p-1 ${className}`}
    >
      <span className="inline-flex items-center gap-1 px-2 font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/60">
        <Calendar className="h-3 w-3 text-[#B91C1C]" aria-hidden="true" />
        <span className="hidden sm:inline">Año</span>
      </span>

      {availableSeasons.map((year) => {
        const active = selectedSeason === year;
        const count = countsBySeason.get(year) ?? 0;
        return (
          <button
            key={year}
            type="button"
            onClick={() => setSelectedSeason(year)}
            aria-pressed={active}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-mono-tech text-xs font-bold transition-colors cursor-pointer ${
              active
                ? 'bg-[#1A0B0D] text-white shadow-xs'
                : 'text-[#2A1518]/75 hover:bg-white hover:text-[#1A0B0D]'
            }`}
          >
            <span>{year}</span>
            {showCounts && (
              <span
                className={`rounded px-1 py-0.2 text-[10px] font-semibold ${
                  active ? 'bg-white/15 text-[#FF7A82]' : 'bg-[#1A0B0D]/8 text-[#2A1518]/65'
                }`}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}

      <button
        type="button"
        onClick={() => setSelectedSeason('all')}
        aria-pressed={selectedSeason === 'all'}
        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-mono-tech text-xs font-bold transition-colors cursor-pointer ${
          selectedSeason === 'all'
            ? 'bg-[#E11D2E] text-white shadow-xs'
            : 'text-[#2A1518]/75 hover:bg-white hover:text-[#1A0B0D]'
        }`}
      >
        <span>Todas</span>
        {showCounts && (
          <span
            className={`rounded px-1 py-0.2 text-[10px] font-semibold ${
              selectedSeason === 'all'
                ? 'bg-white/20 text-white'
                : 'bg-[#1A0B0D]/8 text-[#2A1518]/65'
            }`}
          >
            {source.length}
          </span>
        )}
      </button>
    </div>
  );
}
