import { APP_CONFIG } from '../config';
import {
  CLIP_CATEGORIES,
  type AnalystNote,
  type ClipCategory,
  type Match,
  type QuarterLabel,
  type QuarterScore,
  type TeamId,
  type VenueType,
  type VideoClip,
} from '../types';
import { sanitizeHeatmap } from './heatmap';

const VALID_TEAM_IDS = new Set<string>(APP_CONFIG.teams.map((t) => t.id));
const VALID_CATEGORIES = new Set<string>(CLIP_CATEGORIES);
const VALID_QUARTERS = new Set<string>(['Q1', 'Q2', 'Q3', 'Q4', 'SO']);

export interface ParseImportResult {
  ok: true;
  matches: Match[];
}

export interface ParseImportError {
  ok: false;
  error: string;
}

function asNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function normalizeCategory(raw: unknown): ClipCategory {
  const clean = asString(raw);
  if (!clean) return 'Ingresos';
  if (VALID_CATEGORIES.has(clean)) return clean;
  const s = clean.toLowerCase();
  if (s.includes('gol')) return 'Goles';
  if (s.includes('corto') || s.includes('corner') || s === 'cc' || s === 'pc') {
    return 'Córner Corto';
  }
  if (s.includes('ingreso') || s.includes('area') || s.includes('área') || s.includes('circle')) {
    return 'Ingresos';
  }
  if (s.includes('salida') || s.includes('outlet')) return 'Salidas';
  if (s.includes('defen') || s.includes('bloque') || s.includes('presion')) return 'Defensa';
  return clean.slice(0, 60);
}

function normalizeQuarter(raw: unknown): QuarterLabel {
  const s = asString(raw).toUpperCase();
  if (VALID_QUARTERS.has(s)) return s as QuarterLabel;
  if (s === '1' || s === '1C') return 'Q1';
  if (s === '2' || s === '2C') return 'Q2';
  if (s === '3' || s === '3C') return 'Q3';
  if (s === '4' || s === '4C') return 'Q4';
  if (s.includes('PENAL') || s === 'SO') return 'SO';
  return 'Q1';
}

function normalizeVenueType(raw: unknown): VenueType {
  const s = asString(raw).toLowerCase();
  if (s.startsWith('vis') || s === 'away') return 'Visitante';
  if (s.startsWith('neu')) return 'Neutral';
  return 'Local';
}

function normalizeSingleMatch(
  raw: Record<string, unknown>,
  defaultTeamId?: TeamId,
  validTeamIds?: Set<string>
): Match {
  const allowed = validTeamIds ?? VALID_TEAM_IDS;
  const rawTeamId = asString(raw.teamId ?? raw.categoria ?? defaultTeamId);
  const teamId: TeamId =
    rawTeamId && allowed.has(rawTeamId)
      ? rawTeamId
      : defaultTeamId ?? 'primera-damas-blanca';

  const opponent = asString(raw.opponent ?? raw.rival);
  if (!opponent) {
    throw new Error('Falta el campo "opponent" (o "rival") en uno de los partidos.');
  }

  const date = asString(raw.date ?? raw.fecha) || new Date().toISOString().slice(0, 10);
  const tournament = asString(raw.tournament ?? raw.torneo) || 'Torneo Oficial';
  const round = asString(raw.round ?? raw.fechaNumero) || 'Fecha s/d';

  const scoreObj = (raw.score ?? raw.marcador ?? {}) as Record<string, unknown>;
  const scoreCat = asNumber(scoreObj.cat ?? scoreObj.local ?? raw.golesCat, 0);
  const scoreRival = asNumber(scoreObj.rival ?? scoreObj.visitante ?? raw.golesRival, 0);

  const rawQuarters = Array.isArray(raw.quarters ?? raw.cuartos)
    ? ((raw.quarters ?? raw.cuartos) as Record<string, unknown>[])
    : [];

  const quarters: QuarterScore[] =
    rawQuarters.length > 0
      ? rawQuarters.map((q, idx) => ({
          quarter: normalizeQuarter(q.quarter ?? q.cuarto ?? `Q${idx + 1}`),
          cat: asNumber(q.cat ?? q.local, 0),
          rival: asNumber(q.rival ?? q.visitante, 0),
        }))
      : [
          { quarter: 'Q1', cat: 0, rival: 0 },
          { quarter: 'Q2', cat: 0, rival: 0 },
          { quarter: 'Q3', cat: 0, rival: 0 },
          { quarter: 'Q4', cat: scoreCat, rival: scoreRival },
        ];

  const statsRaw = (raw.stats ?? raw.estadisticas ?? {}) as Record<string, unknown>;
  const catStatsRaw = (statsRaw.cat ?? statsRaw.local ?? {}) as Record<string, unknown>;
  const rivalStatsRaw = (statsRaw.rival ?? statsRaw.visitante ?? {}) as Record<string, unknown>;

  const parsePC = (node: Record<string, unknown>) => {
    const pc = (node.penaltyCorners ?? node.cornerCorto ?? {}) as Record<string, unknown>;
    return {
      converted: asNumber(pc.converted ?? pc.convertidos, 0),
      total: asNumber(pc.total ?? pc.totales, 0),
    };
  };

  const videoRaw = (raw.video ?? {}) as Record<string, unknown>;
  const rawClips = Array.isArray(raw.clips ?? raw.etiquetas)
    ? ((raw.clips ?? raw.etiquetas) as Record<string, unknown>[])
    : [];

  const id =
    asString(raw.id) ||
    `cat-imp-${teamId.slice(0, 6)}-${date}-${Math.random().toString(36).slice(2, 6)}`;

  const clips: VideoClip[] = rawClips.map((c, idx) => ({
    id: asString(c.id) || `${id}-clip-${idx + 1}`,
    title: asString(c.title ?? c.titulo) || `Clip ${idx + 1}`,
    category: normalizeCategory(c.category ?? c.categoria),
    quarter: normalizeQuarter(c.quarter ?? c.cuarto),
    matchClock: asString(c.matchClock ?? c.reloj) || '00:00',
    timestampSeconds: asNumber(c.timestampSeconds ?? c.timestamp ?? c.segundos, 0),
    youtubeUrl: asString(c.youtubeUrl) || undefined,
    driveUrl: asString(c.driveUrl) || undefined,
    team: asString(c.team ?? c.equipo) || undefined,
    outcome: asString(c.outcome ?? c.resultado) || undefined,
    players: Array.isArray(c.players)
      ? c.players.map((p) => String(p)).filter(Boolean)
      : undefined,
    note: asString(c.note ?? c.nota) || undefined,
  }));

  const rawNotes = Array.isArray(raw.analystNotes ?? raw.notas)
    ? ((raw.analystNotes ?? raw.notas) as unknown[])
    : [];

  const analystNotes: AnalystNote[] = rawNotes
    .map((n, idx): AnalystNote | null => {
      if (typeof n === 'string' && n.trim()) {
        return {
          type: idx === 0 ? 'fortaleza' : idx === 1 ? 'clave' : 'mejora',
          title: `Conclusión ${idx + 1}`,
          body: n.trim(),
        };
      }
      if (n && typeof n === 'object') {
        const obj = n as Record<string, unknown>;
        const rawType = asString(obj.type ?? obj.tipo).toLowerCase();
        const type: AnalystNote['type'] =
          rawType === 'fortaleza' || rawType === 'mejora' || rawType === 'clave'
            ? rawType
            : 'clave';
        const body = asString(obj.body ?? obj.texto);
        if (!body) return null;
        return {
          type,
          title: asString(obj.title ?? obj.titulo) || `Conclusión ${idx + 1}`,
          body,
        };
      }
      return null;
    })
    .filter((n): n is AnalystNote => n !== null);

  return {
    id,
    teamId,
    date,
    tournament,
    round,
    opponent,
    opponentShort: asString(raw.opponentShort) || opponent.slice(0, 3).toUpperCase(),
    venueType: normalizeVenueType(raw.venueType ?? raw.condicion),
    venue: asString(raw.venue ?? raw.cancha) || undefined,
    score: {
      cat: scoreCat,
      rival: scoreRival,
    },
    quarters,
    stats: {
      cat: {
        circleEntries: asNumber(catStatsRaw.circleEntries ?? catStatsRaw.ingresosArea, 0),
        shotsOnGoal: asNumber(catStatsRaw.shotsOnGoal ?? catStatsRaw.tirosArco, 0),
        penaltyCorners: parsePC(catStatsRaw),
        possessionPct:
          catStatsRaw.possessionPct !== undefined
            ? asNumber(catStatsRaw.possessionPct)
            : undefined,
        recoveries:
          catStatsRaw.recoveries !== undefined ? asNumber(catStatsRaw.recoveries) : undefined,
      },
      rival: {
        circleEntries: asNumber(rivalStatsRaw.circleEntries ?? rivalStatsRaw.ingresosArea, 0),
        shotsOnGoal: asNumber(rivalStatsRaw.shotsOnGoal ?? rivalStatsRaw.tirosArco, 0),
        penaltyCorners: parsePC(rivalStatsRaw),
        possessionPct:
          rivalStatsRaw.possessionPct !== undefined
            ? asNumber(rivalStatsRaw.possessionPct)
            : undefined,
        recoveries:
          rivalStatsRaw.recoveries !== undefined
            ? asNumber(rivalStatsRaw.recoveries)
            : undefined,
      },
    },
    video: {
      youtubeUrl: asString(videoRaw.youtubeUrl ?? raw.youtubeUrl) || undefined,
      youtubePlaylistUrl:
        asString(videoRaw.youtubePlaylistUrl ?? raw.youtubePlaylistUrl) || undefined,
      driveFolderUrl: asString(videoRaw.driveFolderUrl ?? raw.driveFolderUrl) || undefined,
      label: asString(videoRaw.label) || undefined,
    },
    clips,
    analystNotes,
    analyst: asString(raw.analyst ?? raw.analista) || 'Importado vía JSON',
    season: (() => {
      const s = asString(raw.season ?? raw.temporada);
      if (/^20\d{2}$/.test(s)) return s;
      if (/^20\d{2}/.test(date)) return date.slice(0, 4);
      return undefined;
    })(),
    cortestatsVersion: asString(raw.cortestatsVersion) || '2.4',
    heatmap: sanitizeHeatmap(raw.heatmap),
    source: 'local',
  };
}

export function parseCorteStatsJson(
  jsonText: string,
  defaultTeamId?: TeamId,
  validTeamIds?: string[]
): ParseImportResult | ParseImportError {
  try {
    const parsed = JSON.parse(jsonText) as unknown;

    let items: unknown[] = [];
    if (Array.isArray(parsed)) {
      items = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.matches)) {
        items = obj.matches;
      } else if (Array.isArray(obj.partidos)) {
        items = obj.partidos;
      } else {
        items = [obj];
      }
    } else {
      return { ok: false, error: 'El JSON debe contener un objeto de partido o una lista de partidos.' };
    }

    if (items.length === 0) {
      return { ok: false, error: 'No se encontraron partidos dentro del archivo JSON.' };
    }

    const allowedSet = validTeamIds && validTeamIds.length > 0 ? new Set(validTeamIds) : VALID_TEAM_IDS;

    const matches = items.map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new Error('Cada elemento del JSON debe ser un objeto de partido válido.');
      }
      return normalizeSingleMatch(item as Record<string, unknown>, defaultTeamId, allowedSet);
    });

    return { ok: true, matches };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error de formato JSON.';
    return { ok: false, error: `No se pudo leer el archivo JSON: ${message}` };
  }
}

export function createCorteStatsTemplate(
  teamId: TeamId = 'primera-damas-blanca',
  season?: string
): Match {
  const today = new Date().toISOString().slice(0, 10);
  const resolvedSeason = season && /^20\d{2}$/.test(season) ? season : today.slice(0, 4);
  const date = today.startsWith(resolvedSeason) ? today : `${resolvedSeason}-03-15`;
  return {
    id: `cat-${teamId.slice(0, 6)}-${date}-01`,
    teamId,
    season: resolvedSeason,
    date,
    tournament: 'Torneo Oficial Damas A',
    round: 'Fecha 5',
    opponent: 'Barrio Parque',
    opponentShort: 'BPR',
    venueType: 'Local',
    venue: 'Cancha Sintética CAT',
    score: { cat: 2, rival: 1 },
    quarters: [
      { quarter: 'Q1', cat: 1, rival: 0 },
      { quarter: 'Q2', cat: 0, rival: 1 },
      { quarter: 'Q3', cat: 1, rival: 0 },
      { quarter: 'Q4', cat: 0, rival: 0 },
    ],
    stats: {
      cat: {
        circleEntries: 20,
        shotsOnGoal: 9,
        penaltyCorners: { converted: 1, total: 5 },
        possessionPct: 54,
        recoveries: 18,
      },
      rival: {
        circleEntries: 13,
        shotsOnGoal: 5,
        penaltyCorners: { converted: 0, total: 3 },
        possessionPct: 46,
        recoveries: 14,
      },
    },
    video: {
      youtubeUrl: 'https://www.youtube.com/watch?v=REEMPLAZAR_ID_YOUTUBE',
      youtubePlaylistUrl: 'https://www.youtube.com/playlist?list=REEMPLAZAR_ID_PLAYLIST',
      driveFolderUrl: 'https://drive.google.com/drive/folders/REEMPLAZAR_ID_DRIVE',
      label: 'Cámara Táctica Alta',
    },
    clips: [
      {
        id: 'clip-01',
        title: 'Gol 1-0: Desborde y centro al segundo palo',
        category: 'Goles',
        quarter: 'Q1',
        matchClock: '07:30',
        timestampSeconds: 450,
        outcome: 'Gol jugada',
        players: ['#9 Delantera'],
        note: 'Ejemplo de jugada cargada desde JSON.',
      },
      {
        id: 'clip-02',
        title: 'Córner corto convertido (batería 1)',
        category: 'Córner Corto',
        quarter: 'Q3',
        matchClock: '05:15',
        timestampSeconds: 2115,
        outcome: 'Gol CC (1/3)',
      },
    ],
    analystNotes: [
      {
        type: 'fortaleza',
        title: 'Superioridad en ingresos al área',
        body: 'El equipo dominó territorialmente y generó 20 ingresos al área rival.',
      },
      {
        type: 'mejora',
        title: 'Ajustar definición en el segundo cuarto',
        body: 'Mayor calma en la última decisión frente a la arquera.',
      },
    ],
    analyst: 'Área Videoanálisis CAT',
    cortestatsVersion: '2.4',
  };
}
