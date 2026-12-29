import { BarChart3 } from 'lucide-react';
import { APP_CONFIG } from '../config';
import type { Match } from '../types';
import { formatPercent } from '../utils/stats';

interface MatchStatsPanelProps {
  match: Match;
}

interface ComparisonRowProps {
  label: string;
  catValue: number;
  rivalValue: number;
  catSub?: string;
  rivalSub?: string;
  suffix?: string;
}

function ComparisonRow({
  label,
  catValue,
  rivalValue,
  catSub,
  rivalSub,
  suffix = '',
}: ComparisonRowProps) {
  const total = catValue + rivalValue;
  const catPct = total > 0 ? Math.round((catValue / total) * 100) : 50;
  const rivalPct = total > 0 ? 100 - catPct : 50;
  const catLeads = catValue > rivalValue;

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <div className="flex items-baseline gap-1.5">
          <span
            className={`font-mono-tech text-sm font-bold ${
              catLeads ? 'text-[#B91C1C]' : 'text-[#1A0B0D]'
            }`}
          >
            {catValue}
            {suffix}
          </span>
          {catSub && (
            <span className="font-mono-tech text-[11px] text-[#2A1518]/60">{catSub}</span>
          )}
        </div>

        <span className="text-center text-[11px] font-semibold uppercase tracking-wider text-[#2A1518]/75">
          {label}
        </span>

        <div className="flex items-baseline gap-1.5 text-right">
          {rivalSub && (
            <span className="font-mono-tech text-[11px] text-[#2A1518]/60">{rivalSub}</span>
          )}
          <span className="font-mono-tech text-sm font-bold text-[#2A1518]/80">
            {rivalValue}
            {suffix}
          </span>
        </div>
      </div>

      {/* Split bar */}
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#1A0B0D]/8">
        <div
          className="h-full bg-[#E11D2E] transition-all duration-300"
          style={{ width: `${catPct}%` }}
        />
        <div className="h-full w-0.5 bg-white" />
        <div
          className="h-full bg-[#1A0B0D]/35 transition-all duration-300"
          style={{ width: `${rivalPct}%` }}
        />
      </div>
    </div>
  );
}

export function MatchStatsPanel({ match }: MatchStatsPanelProps) {
  const { cat, rival } = match.stats;
  const catPcPct = formatPercent(cat.penaltyCorners.converted, cat.penaltyCorners.total);
  const rivalPcPct = formatPercent(rival.penaltyCorners.converted, rival.penaltyCorners.total);

  return (
    <section className="bp-panel overflow-hidden rounded-lg">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded border border-[#1A0B0D]/15 bg-[#1A0B0D] text-[#FF7A82]">
            <BarChart3 className="h-3.5 w-3.5" />
          </span>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#1A0B0D]">
              Estadísticas del Partido
            </h2>
            <p className="font-mono-tech text-[10px] text-[#2A1518]/60">
              CORTE_STATS v{match.cortestatsVersion ?? '2.4'}
            </p>
          </div>
        </div>

        {/* Team color legend */}
        <div className="flex items-center gap-4 font-mono-tech text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1.5 text-[#1A0B0D]">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#E11D2E]" />
            {APP_CONFIG.clubShort}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#2A1518]/70">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#1A0B0D]/35" />
            {match.opponentShort ?? match.opponent}
          </span>
        </div>
      </div>

      <div className="space-y-6 p-4 sm:p-5">
        {/* Quarter-by-quarter table */}
        <div>
          <h3 className="mb-2 font-mono-tech text-[11px] font-semibold uppercase tracking-wider text-[#2A1518]/65">
            Marcador por cuartos
          </h3>
          <div className="overflow-x-auto rounded-md border border-[#1A0B0D]/12">
            <table className="w-full border-collapse text-center font-mono-tech text-xs">
              <thead>
                <tr className="border-b border-[#1A0B0D]/12 bg-[#F8FAFC] text-[11px] text-[#2A1518]/65">
                  <th className="px-3 py-2 text-left font-semibold">EQUIPO</th>
                  {match.quarters.map((q) => (
                    <th key={q.quarter} className="px-2.5 py-2 font-semibold">
                      {q.quarter}
                    </th>
                  ))}
                  <th className="border-l border-[#1A0B0D]/12 bg-[#1A0B0D]/5 px-3 py-2 font-bold text-[#1A0B0D]">
                    FINAL
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-[#1A0B0D]/10 bg-white">
                  <td className="px-3 py-2.5 text-left font-sans text-xs font-bold text-[#1A0B0D]">
                    <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#E11D2E]" />
                    {APP_CONFIG.clubShort}
                  </td>
                  {match.quarters.map((q) => (
                    <td
                      key={`cat-${q.quarter}`}
                      className={`px-2.5 py-2.5 ${
                        q.cat > 0 ? 'font-bold text-[#1A0B0D]' : 'text-[#2A1518]/45'
                      }`}
                    >
                      {q.cat}
                    </td>
                  ))}
                  <td className="border-l border-[#1A0B0D]/12 bg-[#E11D2E]/12 px-3 py-2.5 text-sm font-extrabold text-[#1A0B0D]">
                    {match.score.cat}
                  </td>
                </tr>
                <tr className="bg-[#F8FAFC]/60">
                  <td className="px-3 py-2.5 text-left font-sans text-xs font-semibold text-[#2A1518]/80">
                    <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#1A0B0D]/35" />
                    {match.opponent}
                  </td>
                  {match.quarters.map((q) => (
                    <td
                      key={`riv-${q.quarter}`}
                      className={`px-2.5 py-2.5 ${
                        q.rival > 0 ? 'font-bold text-[#2A1518]' : 'text-[#2A1518]/45'
                      }`}
                    >
                      {q.rival}
                    </td>
                  ))}
                  <td className="border-l border-[#1A0B0D]/12 bg-[#1A0B0D]/5 px-3 py-2.5 text-sm font-bold text-[#2A1518]">
                    {match.score.rival}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Highlight Penalty Corner Box */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-md border border-[#E11D2E]/35 bg-[#E11D2E]/8 p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#B91C1C]">
                Córner Corto · {APP_CONFIG.clubShort}
              </span>
              <span className="rounded bg-[#1A0B0D] px-2 py-0.5 font-mono-tech text-xs font-bold text-[#FF7A82]">
                {catPcPct}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono-tech text-2xl font-extrabold text-[#1A0B0D]">
                {cat.penaltyCorners.converted}
                <span className="text-base font-medium text-[#2A1518]/45">
                  {' '}
                  / {cat.penaltyCorners.total}
                </span>
              </span>
              <span className="text-xs text-[#2A1518]/65">convertidos</span>
            </div>
          </div>

          <div className="rounded-md border border-[#1A0B0D]/12 bg-[#F8FAFC] p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/65">
                Córner Corto · {match.opponentShort ?? 'Rival'}
              </span>
              <span className="rounded border border-[#1A0B0D]/15 bg-white px-2 py-0.5 font-mono-tech text-xs font-bold text-[#2A1518]">
                {rivalPcPct}
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono-tech text-2xl font-extrabold text-[#2A1518]/85">
                {rival.penaltyCorners.converted}
                <span className="text-base font-medium text-[#2A1518]/45">
                  {' '}
                  / {rival.penaltyCorners.total}
                </span>
              </span>
              <span className="text-xs text-[#2A1518]/65">convertidos</span>
            </div>
          </div>
        </div>

        {/* Comparison Bars */}
        <div className="space-y-4">
          <ComparisonRow
            label="Ingresos al Área"
            catValue={cat.circleEntries}
            rivalValue={rival.circleEntries}
          />
          <ComparisonRow
            label="Tiros al Arco"
            catValue={cat.shotsOnGoal}
            rivalValue={rival.shotsOnGoal}
            catSub={
              cat.circleEntries > 0
                ? `(${formatPercent(cat.shotsOnGoal, cat.circleEntries)} IA)`
                : undefined
            }
            rivalSub={
              rival.circleEntries > 0
                ? `(${formatPercent(rival.shotsOnGoal, rival.circleEntries)} IA)`
                : undefined
            }
          />
          <ComparisonRow
            label="Córner Corto Totales"
            catValue={cat.penaltyCorners.total}
            rivalValue={rival.penaltyCorners.total}
            catSub={`${cat.penaltyCorners.converted} gol`}
            rivalSub={`${rival.penaltyCorners.converted} gol`}
          />
          {typeof cat.possessionPct === 'number' && typeof rival.possessionPct === 'number' && (
            <ComparisonRow
              label="Posesión Estimada"
              catValue={cat.possessionPct}
              rivalValue={rival.possessionPct}
              suffix="%"
            />
          )}
          {typeof cat.recoveries === 'number' && typeof rival.recoveries === 'number' && (
            <ComparisonRow
              label="Recuperaciones / Quites"
              catValue={cat.recoveries}
              rivalValue={rival.recoveries}
            />
          )}
        </div>

        {/* Discipline Cards if present */}
        {(cat.cards || rival.cards) && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1A0B0D]/10 pt-3.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-mono-tech text-[11px] font-semibold text-[#2A1518]/65">
                TARJETAS {APP_CONFIG.clubShort}:
              </span>
              <span className="inline-flex items-center gap-1 font-mono-tech text-xs">
                <span className="inline-block h-2.5 w-2 rounded-[1px] bg-[#22C55E]" />
                {cat.cards?.green ?? 0}
              </span>
              <span className="inline-flex items-center gap-1 font-mono-tech text-xs">
                <span className="inline-block h-2.5 w-2 rounded-[1px] bg-amber-400" />
                {cat.cards?.yellow ?? 0}
              </span>
              <span className="inline-flex items-center gap-1 font-mono-tech text-xs">
                <span className="inline-block h-2.5 w-2 rounded-[1px] bg-[#EF4444]" />
                {cat.cards?.red ?? 0}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-mono-tech text-[11px] font-semibold text-[#2A1518]/65">
                {match.opponentShort ?? 'RIVAL'}:
              </span>
              <span className="inline-flex items-center gap-1 font-mono-tech text-xs">
                <span className="inline-block h-2.5 w-2 rounded-[1px] bg-[#22C55E]" />
                {rival.cards?.green ?? 0}
              </span>
              <span className="inline-flex items-center gap-1 font-mono-tech text-xs">
                <span className="inline-block h-2.5 w-2 rounded-[1px] bg-amber-400" />
                {rival.cards?.yellow ?? 0}
              </span>
              <span className="inline-flex items-center gap-1 font-mono-tech text-xs">
                <span className="inline-block h-2.5 w-2 rounded-[1px] bg-[#EF4444]" />
                {rival.cards?.red ?? 0}
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
