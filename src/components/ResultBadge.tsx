import type { MatchResult } from '../types';
import { getResultLabel, getResultShort } from '../utils/stats';

interface ResultBadgeProps {
  result: MatchResult;
  compact?: boolean;
}

const STYLES: Record<MatchResult, string> = {
  win: 'border-[#22C55E]/40 bg-[#22C55E]/12 text-[#15803D]',
  draw: 'border-amber-500/40 bg-amber-500/12 text-amber-800',
  loss: 'border-[#EF4444]/40 bg-[#EF4444]/12 text-[#B91C1C]',
};

const DOTS: Record<MatchResult, string> = {
  win: 'bg-[#22C55E]',
  draw: 'bg-amber-500',
  loss: 'bg-[#EF4444]',
};

export function ResultBadge({ result, compact = false }: ResultBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono-tech text-[11px] font-semibold uppercase tracking-wide ${STYLES[result]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${DOTS[result]}`} />
      {compact ? getResultShort(result) : getResultLabel(result)}
    </span>
  );
}
