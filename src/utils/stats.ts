import type { Match, MatchResult, TeamSeasonKPIs } from '../types';

export function getMatchResult(match: Match): MatchResult {
  if (match.score.cat > match.score.rival) return 'win';
  if (match.score.cat < match.score.rival) return 'loss';
  return 'draw';
}

export function getResultLabel(result: MatchResult): string {
  switch (result) {
    case 'win':
      return 'Victoria';
    case 'draw':
      return 'Empate';
    case 'loss':
      return 'Derrota';
  }
}

export function getResultShort(result: MatchResult): string {
  switch (result) {
    case 'win':
      return 'V';
    case 'draw':
      return 'E';
    case 'loss':
      return 'D';
  }
}

export function sortMatchesByDateDesc(matches: Match[]): Match[] {
  return [...matches].sort((a, b) => b.date.localeCompare(a.date));
}

export function computeTeamKPIs(matches: Match[]): TeamSeasonKPIs {
  const matchesPlayed = matches.length;
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  let pcConverted = 0;
  let pcTotal = 0;
  let circleEntriesSum = 0;
  let rivalCircleEntriesSum = 0;
  let shotsSum = 0;
  let totalClips = 0;

  for (const m of matches) {
    const res = getMatchResult(m);
    if (res === 'win') wins++;
    else if (res === 'draw') draws++;
    else losses++;

    goalsFor += m.score.cat;
    goalsAgainst += m.score.rival;
    pcConverted += m.stats.cat.penaltyCorners.converted;
    pcTotal += m.stats.cat.penaltyCorners.total;
    circleEntriesSum += m.stats.cat.circleEntries;
    rivalCircleEntriesSum += m.stats.rival.circleEntries;
    shotsSum += m.stats.cat.shotsOnGoal;
    totalClips += m.clips.length;
  }

  return {
    matchesPlayed,
    wins,
    draws,
    losses,
    goalsFor,
    goalsAgainst,
    goalDiff: goalsFor - goalsAgainst,
    pcConverted,
    pcTotal,
    pcEfficiency: pcTotal > 0 ? Math.round((pcConverted / pcTotal) * 100) : null,
    avgCircleEntries:
      matchesPlayed > 0 ? Number((circleEntriesSum / matchesPlayed).toFixed(1)) : null,
    avgRivalCircleEntries:
      matchesPlayed > 0 ? Number((rivalCircleEntriesSum / matchesPlayed).toFixed(1)) : null,
    avgShotsOnGoal:
      matchesPlayed > 0 ? Number((shotsSum / matchesPlayed).toFixed(1)) : null,
    totalClips,
  };
}

export function formatMatchDate(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
    .format(date)
    .replace('.', '');
}

export function getMatchSeason(match: Match): string {
  if (match.season && /^20\d{2}$/.test(match.season.trim())) {
    return match.season.trim();
  }
  if (/^20\d{2}/.test(match.date)) {
    return match.date.slice(0, 4);
  }
  return String(new Date().getFullYear());
}

export function formatSeasonLabel(season: string): string {
  if (season === 'all') return 'Todas las temporadas';
  return `Temporada ${season}`;
}

export function formatPercent(part: number, total: number): string {
  if (total <= 0) return '0%';
  return `${Math.round((part / total) * 100)}%`;
}
