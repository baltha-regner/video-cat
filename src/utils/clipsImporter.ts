import Papa from 'papaparse';
import { CLIP_CATEGORIES, type QuarterLabel, type QuarterScore, type VideoClip } from '../types';
import { formatSeconds } from './video';

export const MAX_IMPORT_CLIPS = 1000;

export interface ClipColumnMapping {
  category: string;
  parentCategory: string;
  team: string;
  videoTime: string;
  matchClock: string;
  quarter: string;
  title: string;
  outcome: string;
  players: string;
  youtubeUrl: string;
  driveUrl: string;
}

export interface ClipImportOptions {
  ownTeamLabel?: string;
  rivalTeamLabel?: string;
  sheetName?: string;
  columnMapping?: Partial<ClipColumnMapping>;
}

export interface ParsedClipImport {
  fileName: string;
  format: 'csv' | 'xlsx' | 'xml' | 'json';
  clips: VideoClip[];
  teams: string[];
  categories: string[];
  sheetNames?: string[];
  activeSheet?: string;
  truncatedCount: number;
  workbookBuffer?: ArrayBuffer;
  columns?: string[];
  columnMapping?: ClipColumnMapping;
  rawRows?: Record<string, string>[];
  options?: { ownTeamLabel?: string; rivalTeamLabel?: string };
}

const VALID_CATEGORIES = new Set<string>(CLIP_CATEGORIES);
const VALID_QUARTERS = new Set<string>(['Q1', 'Q2', 'Q3', 'Q4', 'SO']);

const IGNORED_DESCRIPTOR_COLS = new Set([
  'id',
  'partido',
  'match',
  'fecha',
  'date',
  'fin_video',
  'fin video',
  'end_video',
  'end video',
  'end',
  'end_time',
  'end time',
  'fin',
  'duracion',
  'duracion_s',
  'duration',
  'duration_s',
]);

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizeCategoryLabel(raw: string): string {
  const clean = raw.trim();
  if (!clean) return 'Ingresos';
  if (VALID_CATEGORIES.has(clean)) return clean;
  const s = normalizeText(clean);
  if (s === 'gol' || s === 'goles' || s === 'goal' || s === 'goals') return 'Goles';
  if (
    s === 'corto' ||
    s === 'cortos' ||
    s === 'corner corto' ||
    s === 'cc' ||
    s === 'pc' ||
    s === 'penalty corner'
  ) {
    return 'Córner Corto';
  }
  if (
    s === 'ingreso' ||
    s === 'ingresos' ||
    s === 'ingreso al area' ||
    s === 'ingresos al area' ||
    s === 'circle entry'
  ) {
    return 'Ingresos';
  }
  if (s === 'salida' || s === 'salidas' || s === 'outlet') return 'Salidas';
  if (s === 'defensa' || s === 'defense') return 'Defensa';
  return clean.slice(0, 60);
}

function resolveTeamLabel(
  rawTeam: string,
  options?: { ownTeamLabel?: string; rivalTeamLabel?: string }
): string | undefined {
  const clean = rawTeam.trim();
  if (!clean) return undefined;
  const norm = normalizeText(clean);
  if (['propio', 'propia', 'local', 'own', 'home', 'cat', 'talleres'].includes(norm)) {
    return (options?.ownTeamLabel?.trim() || 'CAT').slice(0, 60);
  }
  if (['rival', 'visitante', 'opponent', 'away'].includes(norm)) {
    return (options?.rivalTeamLabel?.trim() || 'Rival').slice(0, 60);
  }
  return clean.slice(0, 60);
}

export function parseTimeToSeconds(value: string | number | undefined): number {
  if (value === undefined || value === null) return 0;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return 0;
    const secs = value > 10000 ? value / 1000 : value;
    return Math.min(86400, Math.floor(secs));
  }

  const raw = value.trim();
  if (!raw) return 0;

  // Handle HH:MM:SS(.ms) or MM:SS(.ms)
  if (raw.includes(':')) {
    const parts = raw.split(':').map((p) => Number(p.replace(',', '.')));
    if (parts.every((n) => Number.isFinite(n) && n >= 0)) {
      let total = 0;
      if (parts.length === 2) {
        total = parts[0] * 60 + parts[1];
      } else if (parts.length === 3) {
        total = parts[0] * 3600 + parts[1] * 60 + parts[2];
      }
      return Math.min(86400, Math.max(0, Math.floor(total)));
    }
  }

  // Handle minute format like "12'" or "45m"
  const minuteMatch = raw.match(/^(\d+(?:[.,]\d+)?)\s*['m]$/i);
  if (minuteMatch) {
    const mins = Number(minuteMatch[1].replace(',', '.'));
    return Number.isFinite(mins) ? Math.min(86400, Math.max(0, Math.floor(mins * 60))) : 0;
  }

  const numeric = Number(raw.replace(',', '.'));
  if (!Number.isFinite(numeric) || numeric < 0) return 0;

  // Milliseconds normalization (e.g. LongoMatch millisecond exports > 10000)
  const secs = numeric > 10000 ? numeric / 1000 : numeric;
  return Math.min(86400, Math.max(0, Math.floor(secs)));
}

function normalizeMatchClock(rawClock: string | undefined, fallbackSeconds: number): string {
  const clean = (rawClock ?? '').trim();
  if (!clean) return formatSeconds(fallbackSeconds);

  // Normalize "0:07" -> "00:07", "4:37" -> "04:37", keep "14:41" or "1:02:03"
  if (/^\d{1,2}:\d{2}(?:[.,]\d+)?$/.test(clean)) {
    const [mm, ss] = clean.split(':');
    const secInt = Math.floor(Number(ss.replace(',', '.')));
    return `${mm.padStart(2, '0')}:${String(secInt).padStart(2, '0')}`.slice(0, 16);
  }
  if (/^\d{1,2}:\d{2}:\d{2}(?:[.,]\d+)?$/.test(clean)) {
    const [hh, mm, ss] = clean.split(':');
    const secInt = Math.floor(Number(ss.replace(',', '.')));
    return `${hh}:${mm.padStart(2, '0')}:${String(secInt).padStart(2, '0')}`.slice(0, 16);
  }
  return formatSeconds(parseTimeToSeconds(clean));
}

function inferQuarter(rawQuarter: string | undefined, timeSeconds: number): QuarterLabel {
  if (rawQuarter && rawQuarter.trim()) {
    const upper = rawQuarter.trim().toUpperCase();
    if (VALID_QUARTERS.has(upper)) return upper as QuarterLabel;
    const norm = normalizeText(rawQuarter);
    if (norm.includes('so') || norm.includes('shoot') || norm.includes('penal')) return 'SO';
    if (
      norm === '1' ||
      norm === '1c' ||
      norm === 'c1' ||
      norm.includes('1er') ||
      norm.includes('primer') ||
      norm.includes('1st') ||
      norm.includes('quarter 1') ||
      norm.includes('cuarto 1')
    ) {
      return 'Q1';
    }
    if (
      norm === '2' ||
      norm === '2c' ||
      norm === 'c2' ||
      norm.includes('2do') ||
      norm.includes('segun') ||
      norm.includes('2nd') ||
      norm.includes('quarter 2') ||
      norm.includes('cuarto 2')
    ) {
      return 'Q2';
    }
    if (
      norm === '3' ||
      norm === '3c' ||
      norm === 'c3' ||
      norm.includes('3er') ||
      norm.includes('tercer') ||
      norm.includes('3rd') ||
      norm.includes('quarter 3') ||
      norm.includes('cuarto 3')
    ) {
      return 'Q3';
    }
    if (
      norm === '4' ||
      norm === '4c' ||
      norm === 'c4' ||
      norm.includes('4to') ||
      norm.includes('4th') ||
      norm.includes('quarter 4') ||
      norm.includes('cuarto 4')
    ) {
      return 'Q4';
    }
    const digit = norm.match(/\b([1-4])\b/);
    if (digit) return `Q${digit[1]}` as QuarterLabel;
  }

  if (timeSeconds < 900) return 'Q1';
  if (timeSeconds < 1800) return 'Q2';
  if (timeSeconds < 2700) return 'Q3';
  return 'Q4';
}

function extractTeamFromCategory(
  category: string
): { team: string; category: string } | null {
  const separators = [' - ', ' | ', ': ', ' :: '];
  for (const sep of separators) {
    const idx = category.indexOf(sep);
    if (idx > 1 && idx < category.length - sep.length - 1) {
      const left = category.slice(0, idx).trim();
      const right = category.slice(idx + sep.length).trim();
      if (left && right) {
        return { team: left, category: right };
      }
    }
  }
  return null;
}

function findColumnKey(
  headers: string[],
  candidates: string[],
  exclude: Set<string> = new Set()
): string | undefined {
  const normalizedHeaders = headers
    .filter((h) => !exclude.has(h))
    .map((h) => ({ raw: h, norm: normalizeText(h) }));

  for (const candidate of candidates) {
    const exact = normalizedHeaders.find((h) => h.norm === candidate);
    if (exact) return exact.raw;
  }
  for (const candidate of candidates) {
    const partial = normalizedHeaders.find((h) => h.norm.includes(candidate));
    if (partial) return partial.raw;
  }
  return undefined;
}

function findExactColumnKey(
  headers: string[],
  candidates: string[],
  exclude: Set<string> = new Set()
): string | undefined {
  const normalizedHeaders = headers
    .filter((h) => !exclude.has(h))
    .map((h) => ({ raw: h, norm: normalizeText(h) }));

  for (const candidate of candidates) {
    const exact = normalizedHeaders.find((h) => h.norm === candidate);
    if (exact) return exact.raw;
  }
  return undefined;
}

export function autoDetectClipColumns(headers: string[]): ClipColumnMapping {
  const used = new Set<string>();

  // 1. Video timestamp MUST have strict priority over quarter clock (`minuto`)
  const videoTime =
    findColumnKey(
      headers,
      [
        'inicio_video',
        'inicio video',
        'video_start',
        'video start',
        'start_video',
        'tiempo_video',
        'tiempo video',
        'timestampseconds',
        'timestamp_seconds',
        'start_time',
        'start time',
        'start',
        'inicio',
      ],
      used
    ) ??
    findColumnKey(
      headers,
      ['timestamp', 'tiempo', 'time', 'position', 'pos', 'segundo', 'seconds', 'minuto', 'minute'],
      used
    ) ??
    '';
  if (videoTime) used.add(videoTime);

  // 2. Separate quarter clock (`minuto` / `reloj`) when distinct from videoTime
  const matchClock =
    findColumnKey(
      headers,
      ['minuto', 'minute', 'reloj', 'match_clock', 'matchclock', 'clock', 'minuto_partido'],
      used
    ) ?? '';
  if (matchClock) used.add(matchClock);

  // 3. Exact `categoria` before `categoria_padre`
  const category =
    findExactColumnKey(
      headers,
      ['categoria', 'category', 'code', 'codigo', 'evento', 'event', 'tag', 'etiqueta', 'accion', 'action'],
      used
    ) ??
    findColumnKey(
      headers,
      ['categoria', 'category', 'code', 'codigo', 'evento', 'event', 'tag', 'etiqueta', 'accion', 'action', 'tipo', 'type'],
      used
    ) ??
    '';
  if (category) used.add(category);

  const parentCategory =
    findColumnKey(headers, ['categoria_padre', 'parent_category', 'grupo', 'group'], used) ?? '';
  if (parentCategory) used.add(parentCategory);

  const team =
    findColumnKey(headers, ['equipo', 'team', 'side', 'club', 'competitor'], used) ?? '';
  if (team) used.add(team);

  const quarter =
    findColumnKey(headers, ['periodo', 'period', 'cuarto', 'quarter', 'q'], used) ?? '';
  if (quarter) used.add(quarter);

  // Exact match first so `Resultado` beats `Resultado de la recuperación`
  const outcome =
    findExactColumnKey(headers, ['resultado', 'outcome', 'result'], used) ??
    findColumnKey(headers, ['desenlace', 'finalizacion'], used) ??
    '';
  if (outcome) used.add(outcome);

  const players =
    findColumnKey(
      headers,
      ['jugadores', 'jugadoras', 'jugador', 'jugadora', 'players', 'player'],
      used
    ) ?? '';
  if (players) used.add(players);

  const youtubeUrl =
    findColumnKey(headers, ['youtubeurl', 'youtube_url', 'youtube'], used) ?? '';
  if (youtubeUrl) used.add(youtubeUrl);

  const driveUrl =
    findColumnKey(headers, ['driveurl', 'drive_url', 'drive'], used) ?? '';
  if (driveUrl) used.add(driveUrl);

  const title =
    findColumnKey(headers, ['titulo', 'title', 'jugada', 'clip', 'nombre', 'name'], used) ?? '';
  if (title) used.add(title);

  return {
    category,
    parentCategory,
    team,
    videoTime,
    matchClock,
    quarter,
    title,
    outcome,
    players,
    youtubeUrl,
    driveUrl,
  };
}

function makeClipId(prefix: string, idx: number, timestampSeconds: number): string {
  const rand = Math.random().toString(36).slice(2, 5);
  return `${prefix}-${timestampSeconds}-${idx + 1}-${rand}`.slice(0, 80);
}

function splitPlayers(raw: string | undefined): string[] | undefined {
  if (!raw) return undefined;
  const list = raw
    .split(/[;|,/]+/)
    .map((s) => s.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 8);
  return list.length > 0 ? list : undefined;
}

function sanitizeOptionalUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 500);
  if (/^(www\.|youtu\.be\/|youtube\.com\/|m\.youtube\.com\/|drive\.google\.com\/)/i.test(trimmed)) {
    return `https://${trimmed}`.slice(0, 500);
  }
  return undefined;
}

function finalizeImport(
  fileName: string,
  format: ParsedClipImport['format'],
  rawClips: VideoClip[],
  extra?: Partial<
    Pick<
      ParsedClipImport,
      'sheetNames' | 'activeSheet' | 'workbookBuffer' | 'columns' | 'columnMapping' | 'rawRows' | 'options'
    >
  >
): ParsedClipImport {
  if (rawClips.length === 0) {
    throw new Error('No se encontraron clips válidos en el archivo.');
  }

  const sorted = [...rawClips].sort((a, b) => a.timestampSeconds - b.timestampSeconds);
  const truncatedCount = Math.max(0, sorted.length - MAX_IMPORT_CLIPS);
  const clips = sorted.slice(0, MAX_IMPORT_CLIPS);

  const teamSet = new Set<string>();
  const categoryCounts = new Map<string, number>();

  for (const c of clips) {
    if (c.team) teamSet.add(c.team);
    categoryCounts.set(c.category, (categoryCounts.get(c.category) ?? 0) + 1);
  }

  const categories = Array.from(categoryCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
    .map(([name]) => name);

  const teams = Array.from(teamSet).sort((a, b) => a.localeCompare(b, 'es'));

  return {
    fileName,
    format,
    clips,
    teams,
    categories,
    truncatedCount,
    ...extra,
  };
}

function parseRowsToClips(
  rows: Record<string, string>[],
  headers: string[],
  prefix: string,
  columnMapping: ClipColumnMapping,
  options?: { ownTeamLabel?: string; rivalTeamLabel?: string }
): VideoClip[] {
  const assignedCols = new Set(Object.values(columnMapping).filter(Boolean));
  const descriptorCols = headers.filter((h) => {
    if (assignedCols.has(h)) return false;
    const norm = normalizeText(h);
    if (!norm || IGNORED_DESCRIPTOR_COLS.has(norm)) return false;
    if (h.startsWith('__EMPTY')) return false;
    return true;
  });

  const clips: VideoClip[] = [];

  rows.forEach((row, idx) => {
    const rawCat = columnMapping.category ? (row[columnMapping.category] ?? '').trim() : '';
    const rawParentCat = columnMapping.parentCategory
      ? (row[columnMapping.parentCategory] ?? '').trim()
      : '';
    const rawTitle = columnMapping.title ? (row[columnMapping.title] ?? '').trim() : '';
    const outcome = columnMapping.outcome ? (row[columnMapping.outcome] ?? '').trim() : '';

    if (!rawCat && !rawParentCat && !rawTitle && !outcome) return;

    let category = rawCat || rawParentCat || rawTitle || 'Ingresos';
    let rawTeam = columnMapping.team ? (row[columnMapping.team] ?? '').trim() : '';

    if (!rawTeam) {
      const split = extractTeamFromCategory(category);
      if (split) {
        rawTeam = split.team;
        category = split.category;
      }
    }

    const team = resolveTeamLabel(rawTeam, options);
    const normalizedCat = normalizeCategoryLabel(category);
    const timestampSeconds = columnMapping.videoTime
      ? parseTimeToSeconds(row[columnMapping.videoTime])
      : idx * 10;

    const rawClockVal = columnMapping.matchClock
      ? (row[columnMapping.matchClock] ?? '').trim()
      : '';
    const matchClock = normalizeMatchClock(rawClockVal, timestampSeconds);

    const quarter = inferQuarter(
      columnMapping.quarter ? row[columnMapping.quarter] : undefined,
      timestampSeconds
    );

    const descriptorValues: string[] = [];
    if (rawParentCat && rawCat && normalizeText(rawParentCat) !== normalizeText(rawCat)) {
      descriptorValues.push(rawParentCat);
    }
    for (const col of descriptorCols) {
      const val = (row[col] ?? '').trim();
      if (val) descriptorValues.push(val);
    }

    const titleDetail = outcome || descriptorValues[0];
    const generatedTitle = rawTitle
      ? rawTitle
      : titleDetail
        ? `${normalizedCat} · ${titleDetail}`
        : normalizedCat;

    const note =
      descriptorValues.length > 0 ? descriptorValues.join(' · ').slice(0, 240) : undefined;
    const players = columnMapping.players
      ? splitPlayers(row[columnMapping.players])
      : undefined;

    clips.push({
      id: makeClipId(prefix, idx, timestampSeconds),
      title: generatedTitle.slice(0, 140),
      category: normalizedCat,
      quarter,
      matchClock,
      timestampSeconds,
      team,
      outcome: outcome ? outcome.slice(0, 80) : undefined,
      players,
      note,
      youtubeUrl: columnMapping.youtubeUrl
        ? sanitizeOptionalUrl(row[columnMapping.youtubeUrl])
        : undefined,
      driveUrl: columnMapping.driveUrl
        ? sanitizeOptionalUrl(row[columnMapping.driveUrl])
        : undefined,
    });
  });

  return clips;
}

function buildTabularImport(
  fileName: string,
  format: 'csv' | 'xlsx',
  rows: Record<string, string>[],
  headers: string[],
  options?: ClipImportOptions,
  extra?: Partial<Pick<ParsedClipImport, 'sheetNames' | 'activeSheet' | 'workbookBuffer'>>
): ParsedClipImport {
  const detected = autoDetectClipColumns(headers);
  const columnMapping: ClipColumnMapping = {
    category: options?.columnMapping?.category ?? detected.category,
    parentCategory: options?.columnMapping?.parentCategory ?? detected.parentCategory,
    team: options?.columnMapping?.team ?? detected.team,
    videoTime: options?.columnMapping?.videoTime ?? detected.videoTime,
    matchClock: options?.columnMapping?.matchClock ?? detected.matchClock,
    quarter: options?.columnMapping?.quarter ?? detected.quarter,
    title: options?.columnMapping?.title ?? detected.title,
    outcome: options?.columnMapping?.outcome ?? detected.outcome,
    players: options?.columnMapping?.players ?? detected.players,
    youtubeUrl: options?.columnMapping?.youtubeUrl ?? detected.youtubeUrl,
    driveUrl: options?.columnMapping?.driveUrl ?? detected.driveUrl,
  };

  const teamOptions = {
    ownTeamLabel: options?.ownTeamLabel,
    rivalTeamLabel: options?.rivalTeamLabel,
  };
  const clips = parseRowsToClips(rows, headers, format, columnMapping, teamOptions);

  return finalizeImport(fileName, format, clips, {
    ...extra,
    columns: headers,
    columnMapping,
    rawRows: rows,
    options: teamOptions,
  });
}

export function reparseTabularClips(
  staged: ParsedClipImport,
  nextMapping: ClipColumnMapping
): ParsedClipImport {
  if (!staged.rawRows || !staged.columns || (staged.format !== 'csv' && staged.format !== 'xlsx')) {
    return staged;
  }
  const clips = parseRowsToClips(
    staged.rawRows,
    staged.columns,
    staged.format,
    nextMapping,
    staged.options
  );
  return finalizeImport(staged.fileName, staged.format, clips, {
    sheetNames: staged.sheetNames,
    activeSheet: staged.activeSheet,
    workbookBuffer: staged.workbookBuffer,
    columns: staged.columns,
    columnMapping: nextMapping,
    rawRows: staged.rawRows,
    options: staged.options,
  });
}

function getChildText(el: Element, tagNames: string[]): string {
  for (const tag of tagNames) {
    const byTag = Array.from(el.children).find(
      (child) => normalizeText(child.tagName) === tag
    );
    if (byTag?.textContent?.trim()) return byTag.textContent.trim();
  }
  return '';
}

function getAttrValue(el: Element, attrNames: string[]): string {
  for (const attr of Array.from(el.attributes)) {
    if (attrNames.includes(normalizeText(attr.name)) && attr.value.trim()) {
      return attr.value.trim();
    }
  }
  return '';
}

function parseXmlToClips(
  xmlText: string,
  options?: { ownTeamLabel?: string; rivalTeamLabel?: string }
): VideoClip[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText.replace(/^\uFEFF/, ''), 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error(
      'El archivo XML no tiene un formato válido. Verificá que no esté truncado o corrupto.'
    );
  }

  const clips: VideoClip[] = [];
  const instances = Array.from(doc.getElementsByTagName('instance'));

  if (instances.length > 0) {
    instances.forEach((inst, idx) => {
      const rawCode =
        getChildText(inst, ['code', 'category', 'name', 'event']) ||
        getAttrValue(inst, ['code', 'category', 'name']);
      if (!rawCode) return;

      const startRaw =
        getChildText(inst, ['start', 'time', 'inicio']) ||
        getAttrValue(inst, ['start', 'time']);
      const timestampSeconds = parseTimeToSeconds(startRaw);

      let rawTeam =
        getChildText(inst, ['team', 'equipo']) ||
        getAttrValue(inst, ['team', 'equipo']);
      let rawQuarter =
        getChildText(inst, ['quarter', 'cuarto', 'period', 'periodo']) ||
        getAttrValue(inst, ['quarter', 'cuarto', 'period', 'periodo']);
      let outcome = '';
      const freeNote = getChildText(inst, ['free_text', 'note', 'notes', 'nota', 'comment']);
      const players: string[] = [];
      const descriptors: string[] = [];

      const labels = Array.from(inst.getElementsByTagName('label'));
      for (const label of labels) {
        const group = normalizeText(getChildText(label, ['group', 'grupo', 'key']));
        const text = getChildText(label, ['text', 'value', 'valor']);
        if (!text) continue;

        if (!rawTeam && ['team', 'equipo', 'side', 'club'].some((k) => group.includes(k))) {
          rawTeam = text;
        } else if (
          !rawQuarter &&
          ['quarter', 'cuarto', 'period', 'periodo', 'tiempo'].some((k) => group.includes(k))
        ) {
          rawQuarter = text;
        } else if (
          !outcome &&
          ['resultado', 'outcome', 'result', 'desenlace'].some((k) => group.includes(k))
        ) {
          outcome = text;
        } else if (
          ['player', 'jugador', 'jugadora'].some((k) => group.includes(k)) &&
          players.length < 8
        ) {
          players.push(text.slice(0, 40));
        } else {
          descriptors.push(text);
        }
      }

      let category = rawCode;
      if (!rawTeam) {
        const split = extractTeamFromCategory(rawCode);
        if (split) {
          rawTeam = split.team;
          category = split.category;
        }
      }

      const team = resolveTeamLabel(rawTeam, options);
      const normalizedCat = normalizeCategoryLabel(category);
      const quarter = inferQuarter(rawQuarter || undefined, timestampSeconds);

      const noteList = freeNote ? [freeNote, ...descriptors] : descriptors;
      const title = outcome
        ? `${normalizedCat} · ${outcome}`
        : descriptors[0]
          ? `${normalizedCat} · ${descriptors[0]}`
          : normalizedCat;

      clips.push({
        id: makeClipId('xml', idx, timestampSeconds),
        title: title.slice(0, 140),
        category: normalizedCat,
        quarter,
        matchClock: formatSeconds(timestampSeconds),
        timestampSeconds,
        team,
        outcome: outcome ? outcome.slice(0, 80) : undefined,
        players: players.length > 0 ? players : undefined,
        note: noteList.length > 0 ? noteList.join(' · ').slice(0, 240) : undefined,
      });
    });

    return clips;
  }

  // Fallback for generic XML exports (<event>, <action>, <accion>, <row>)
  const genericNodes = Array.from(doc.querySelectorAll('event, action, accion, row'));
  genericNodes.forEach((node, idx) => {
    const rawCat =
      getAttrValue(node, ['category', 'event', 'evento', 'code', 'tag', 'name', 'type']) ||
      getChildText(node, ['category', 'categoria', 'event', 'evento', 'code', 'tag', 'name', 'type']);
    if (!rawCat) return;

    let rawTeam =
      getAttrValue(node, ['team', 'equipo', 'side', 'club']) ||
      getChildText(node, ['team', 'equipo', 'side', 'club']);
    let category = rawCat;
    if (!rawTeam) {
      const split = extractTeamFromCategory(rawCat);
      if (split) {
        rawTeam = split.team;
        category = split.category;
      }
    }

    const timeRaw =
      getAttrValue(node, ['inicio_video', 'start', 'time', 'timestamp', 'tiempo', 'minute', 'minuto']) ||
      getChildText(node, ['inicio_video', 'start', 'time', 'timestamp', 'tiempo', 'minute', 'minuto']);
    const timestampSeconds = parseTimeToSeconds(timeRaw);

    const rawQuarter =
      getAttrValue(node, ['quarter', 'cuarto', 'period', 'periodo']) ||
      getChildText(node, ['quarter', 'cuarto', 'period', 'periodo']);
    const outcome =
      getAttrValue(node, ['outcome', 'result', 'resultado']) ||
      getChildText(node, ['outcome', 'result', 'resultado']);
    const note =
      getAttrValue(node, ['note', 'nota', 'comment', 'comentario']) ||
      getChildText(node, ['note', 'nota', 'comment', 'comentario']);

    const team = resolveTeamLabel(rawTeam, options);
    const normalizedCat = normalizeCategoryLabel(category);
    const quarter = inferQuarter(rawQuarter || undefined, timestampSeconds);

    clips.push({
      id: makeClipId('xml', idx, timestampSeconds),
      title: (outcome ? `${normalizedCat} · ${outcome}` : normalizedCat).slice(0, 140),
      category: normalizedCat,
      quarter,
      matchClock: formatSeconds(timestampSeconds),
      timestampSeconds,
      team,
      outcome: outcome ? outcome.slice(0, 80) : undefined,
      note: note ? note.slice(0, 240) : undefined,
    });
  });

  return clips;
}

function parseJsonToClips(
  jsonText: string,
  options?: { ownTeamLabel?: string; rivalTeamLabel?: string }
): VideoClip[] {
  const parsed = JSON.parse(jsonText) as unknown;
  let items: unknown[] = [];
  if (Array.isArray(parsed)) {
    items = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.clips)) {
      items = obj.clips;
    } else if (Array.isArray(obj.etiquetas)) {
      items = obj.etiquetas;
    } else if (Array.isArray(obj.events)) {
      items = obj.events;
    }
  }

  if (items.length === 0) {
    throw new Error('El JSON no contiene una lista de clips (array o campo "clips").');
  }

  const clips: VideoClip[] = [];
  items.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
    const obj = raw as Record<string, unknown>;
    const rawCat = String(obj.category ?? obj.categoria ?? obj.code ?? obj.event ?? '').trim();
    const rawTitle = String(obj.title ?? obj.titulo ?? obj.name ?? '').trim();
    if (!rawCat && !rawTitle) return;

    const timeInput =
      obj.inicio_video ??
      obj.timestampSeconds ??
      obj.timestamp ??
      obj.start ??
      obj.time ??
      obj.segundos ??
      obj.tiempo;
    const timestampSeconds =
      typeof timeInput === 'number' || typeof timeInput === 'string'
        ? parseTimeToSeconds(timeInput)
        : idx * 10;

    const normalizedCat = normalizeCategoryLabel(rawCat || rawTitle || 'Ingresos');
    const rawQ =
      typeof obj.quarter === 'string'
        ? obj.quarter
        : typeof obj.periodo === 'string'
          ? obj.periodo
          : typeof obj.cuarto === 'string'
            ? obj.cuarto
            : undefined;
    const quarter = inferQuarter(rawQ, timestampSeconds);
    const rawClock = String(obj.matchClock ?? obj.minuto ?? obj.reloj ?? '').trim();
    const matchClock = normalizeMatchClock(rawClock, timestampSeconds);

    const team = resolveTeamLabel(String(obj.team ?? obj.equipo ?? ''), options);
    const outcome = String(obj.outcome ?? obj.resultado ?? '').trim();
    const note = String(obj.note ?? obj.nota ?? obj.notas ?? '').trim();
    const players = Array.isArray(obj.players)
      ? obj.players
          .map((p) => String(p).trim().slice(0, 40))
          .filter(Boolean)
          .slice(0, 8)
      : typeof obj.players === 'string'
        ? splitPlayers(obj.players)
        : undefined;

    clips.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 80)
          : makeClipId('json', idx, timestampSeconds),
      title: (rawTitle || (outcome ? `${normalizedCat} · ${outcome}` : normalizedCat)).slice(
        0,
        140
      ),
      category: normalizedCat,
      quarter,
      matchClock,
      timestampSeconds,
      team,
      outcome: outcome ? outcome.slice(0, 80) : undefined,
      players: players && players.length > 0 ? players : undefined,
      note: note ? note.slice(0, 240) : undefined,
      youtubeUrl:
        typeof obj.youtubeUrl === 'string' ? sanitizeOptionalUrl(obj.youtubeUrl) : undefined,
      driveUrl: typeof obj.driveUrl === 'string' ? sanitizeOptionalUrl(obj.driveUrl) : undefined,
    });
  });

  return clips;
}

export async function reparseExcelSheet(
  buffer: ArrayBuffer,
  fileName: string,
  options?: ClipImportOptions
): Promise<ParsedClipImport> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetNames = workbook.SheetNames ?? [];
  if (sheetNames.length === 0) {
    throw new Error('El archivo Excel no contiene hojas.');
  }

  let activeSheet =
    options?.sheetName && sheetNames.includes(options.sheetName) ? options.sheetName : '';
  let headers: string[] = [];
  let rows: Record<string, string>[] = [];

  const extractSheet = (name: string) => {
    const sheet = workbook.Sheets[name];
    const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
      raw: false,
    });
    const headerSet = new Set<string>();
    const cleanRows: Record<string, string>[] = [];
    for (const rawRow of rawObjects) {
      const clean: Record<string, string> = {};
      let hasValue = false;
      for (const [k, v] of Object.entries(rawRow)) {
        const key = k.trim();
        if (!key) continue;
        const val = String(v ?? '').trim();
        if (key.startsWith('__EMPTY') && !val) continue;
        headerSet.add(key);
        clean[key] = val;
        if (val) hasValue = true;
      }
      if (hasValue) cleanRows.push(clean);
    }
    return { headers: Array.from(headerSet), rows: cleanRows };
  };

  if (activeSheet) {
    const res = extractSheet(activeSheet);
    headers = res.headers;
    rows = res.rows;
  } else {
    for (const name of sheetNames) {
      const res = extractSheet(name);
      if (res.rows.length > 0 && res.headers.length > 0) {
        activeSheet = name;
        headers = res.headers;
        rows = res.rows;
        break;
      }
    }
  }

  if (!activeSheet || rows.length === 0) {
    throw new Error('No se encontraron filas con datos en el archivo Excel.');
  }

  return buildTabularImport(fileName, 'xlsx', rows, headers, options, {
    sheetNames,
    activeSheet,
    workbookBuffer: buffer.slice(0),
  });
}

export async function parseClipsFile(
  file: File,
  options?: ClipImportOptions
): Promise<ParsedClipImport> {
  const name = file.name;
  const lower = name.toLowerCase();

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const buffer = await file.arrayBuffer();
    return reparseExcelSheet(buffer, name, options);
  }

  const text = await file.text();

  if (lower.endsWith('.xml')) {
    const clips = parseXmlToClips(text, options);
    return finalizeImport(name, 'xml', clips);
  }

  if (lower.endsWith('.json')) {
    const clips = parseJsonToClips(text, options);
    return finalizeImport(name, 'json', clips);
  }

  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
    const cleaned = text.replace(/^\uFEFF/, '');
    const parsed = Papa.parse<Record<string, string>>(cleaned, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
    });
    if (parsed.errors.length > 0 && parsed.data.length === 0) {
      throw new Error(`No se pudo leer el archivo CSV: ${parsed.errors[0].message}`);
    }
    const headers = parsed.meta.fields ?? [];
    if (headers.length === 0 || parsed.data.length === 0) {
      throw new Error('El archivo CSV está vacío o no contiene encabezados válidos.');
    }
    return buildTabularImport(name, 'csv', parsed.data, headers, options);
  }

  throw new Error(
    'Formato no compatible. Subí un archivo .csv, .tsv, .xlsx, .xls, .xml o .json.'
  );
}

/**
 * Shifts video timestamps (?t=...) by offsetSeconds.
 * Preserves matchClock when it came from a separate quarter-clock column (e.g. `minuto` = "00:07").
 */
export function shiftClipsTimestamps(
  clips: VideoClip[],
  offsetSeconds: number
): VideoClip[] {
  const delta = Math.round(Number.isFinite(offsetSeconds) ? offsetSeconds : 0);
  if (delta === 0) return clips;
  return clips.map((c) => {
    const prevSec = c.timestampSeconds;
    const nextSec = Math.min(86400, Math.max(0, Math.floor(prevSec + delta)));
    const clockWasDerivedFromVideo = c.matchClock === formatSeconds(prevSec);
    return {
      ...c,
      timestampSeconds: nextSec,
      matchClock: clockWasDerivedFromVideo ? formatSeconds(nextSec) : c.matchClock,
    };
  });
}

export function isGoalOutcomeText(text?: string): boolean {
  if (!text) return false;
  const norm = normalizeText(text);
  return /\bgol(es)?\b|\bgoal(s)?\b|convertido|scored/.test(norm);
}

export interface DerivedMatchStats {
  score: { cat: number; rival: number };
  quarters: QuarterScore[];
  stats: {
    cat: {
      circleEntries: number;
      shotsOnGoal: number;
      penaltyCorners: { converted: number; total: number };
      recoveries?: number;
    };
    rival: {
      circleEntries: number;
      shotsOnGoal: number;
      penaltyCorners: { converted: number; total: number };
      recoveries?: number;
    };
  };
  goalCount: number;
  hasAnyStats: boolean;
}

function resolveClipSide(
  rawTeam: string | undefined,
  ownNormSet: Set<string>,
  rivalNormSet: Set<string>
): 'cat' | 'rival' | null {
  if (!rawTeam) return null;
  const norm = normalizeText(rawTeam);
  if (!norm) return null;
  if (ownNormSet.has(norm)) return 'cat';
  if (rivalNormSet.has(norm)) return 'rival';
  return null;
}

function isGoalCategory(normCat: string): boolean {
  return /\bgol(es)?\b|\bgoal(s)?\b/.test(normCat);
}

function isPcCategory(normCat: string): boolean {
  return /corto|corner|\bcc\b|\bpc\b/.test(normCat);
}

function mentionsPc(text: string): boolean {
  const norm = normalizeText(text);
  return /corto|corner|\bcc\b|\bpc\b/.test(norm);
}

export function computeMatchStatsFromClips(
  clips: VideoClip[],
  options?: { ownTeamLabel?: string; rivalTeamLabel?: string }
): DerivedMatchStats {
  const ownNormSet = new Set(['cat', 'talleres', 'propio', 'propia', 'local', 'own', 'home']);
  if (options?.ownTeamLabel) ownNormSet.add(normalizeText(options.ownTeamLabel));

  const rivalNormSet = new Set(['rival', 'visitante', 'opponent', 'away']);
  if (options?.rivalTeamLabel) rivalNormSet.add(normalizeText(options.rivalTeamLabel));

  const hasSO = clips.some((c) => c.quarter === 'SO');
  const quarterOrder: QuarterLabel[] = hasSO ? ['Q1', 'Q2', 'Q3', 'Q4', 'SO'] : ['Q1', 'Q2', 'Q3', 'Q4'];
  const quarterMap = new Map<QuarterLabel, { cat: number; rival: number }>();
  for (const q of quarterOrder) {
    quarterMap.set(q, { cat: 0, rival: 0 });
  }

  const computeSide = (side: 'cat' | 'rival') => {
    const sideClips = clips.filter(
      (c) => resolveClipSide(c.team, ownNormSet, rivalNormSet) === side
    );

    const explicitGoals: VideoClip[] = [];
    const pcClips: VideoClip[] = [];
    let circleEntries = 0;
    let shotsOnGoal = 0;
    let recoveries = 0;

    for (const c of sideClips) {
      const normCat = normalizeText(c.category);
      if (isGoalCategory(normCat)) {
        explicitGoals.push(c);
      }
      if (isPcCategory(normCat)) {
        pcClips.push(c);
      }
      if (/ingreso|area|circle/.test(normCat)) {
        circleEntries += 1;
      }
      if (/tiro|remate|disparo|shot|\bsog\b/.test(normCat)) {
        shotsOnGoal += 1;
      }
      if (/recuperac|\brecup\b|recover|robo|intercepc|quite|steal/.test(normCat)) {
        recoveries += 1;
      }
    }

    // Outcome-only goals (for sheets without separate Gol rows, e.g. Cortos with Resultado = Gol)
    const allGoals: VideoClip[] = [...explicitGoals];
    for (const c of sideClips) {
      const normCat = normalizeText(c.category);
      if (isGoalCategory(normCat)) continue;
      if (!isGoalOutcomeText(c.outcome)) continue;
      const dupNear = explicitGoals.some(
        (g) => Math.abs(g.timestampSeconds - c.timestampSeconds) <= 20
      );
      if (!dupNear) {
        allGoals.push(c);
      }
    }

    for (const g of allGoals) {
      const qBucket = quarterMap.get(g.quarter);
      if (qBucket) qBucket[side] += 1;
    }

    // Match PC goals: descriptor mentions corto/PC OR same-team PC clip within [-15s, +25s]
    const usedPcIndices = new Set<number>();
    let pcGoals = 0;
    for (const g of allGoals) {
      const ownText = [g.category, g.outcome ?? '', g.note ?? ''].join(' ');
      if (mentionsPc(ownText)) {
        pcGoals += 1;
        continue;
      }
      let bestIdx = -1;
      let bestDist = Infinity;
      pcClips.forEach((pc, idx) => {
        if (usedPcIndices.has(idx)) return;
        const diff = g.timestampSeconds - pc.timestampSeconds;
        if (diff >= -15 && diff <= 25) {
          const dist = Math.abs(diff);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = idx;
          }
        }
      });
      if (bestIdx >= 0) {
        usedPcIndices.add(bestIdx);
        pcGoals += 1;
      }
    }

    const totalPc = pcClips.length;
    const convertedPc = Math.min(pcGoals, totalPc);

    return {
      goals: allGoals.length,
      circleEntries,
      shotsOnGoal,
      penaltyCorners: { converted: convertedPc, total: totalPc },
      ...(recoveries > 0 ? { recoveries } : {}),
    };
  };

  const cat = computeSide('cat');
  const rival = computeSide('rival');

  const quarters: QuarterScore[] = quarterOrder.map((q) => {
    const b = quarterMap.get(q) ?? { cat: 0, rival: 0 };
    return { quarter: q, cat: b.cat, rival: b.rival };
  });

  const goalCount = cat.goals + rival.goals;
  const hasAnyStats =
    goalCount > 0 ||
    cat.circleEntries > 0 ||
    rival.circleEntries > 0 ||
    cat.penaltyCorners.total > 0 ||
    rival.penaltyCorners.total > 0 ||
    cat.shotsOnGoal > 0 ||
    rival.shotsOnGoal > 0 ||
    (cat.recoveries ?? 0) > 0 ||
    (rival.recoveries ?? 0) > 0;

  return {
    score: { cat: cat.goals, rival: rival.goals },
    quarters,
    stats: {
      cat: {
        circleEntries: cat.circleEntries,
        shotsOnGoal: cat.shotsOnGoal,
        penaltyCorners: cat.penaltyCorners,
        ...(cat.recoveries !== undefined ? { recoveries: cat.recoveries } : {}),
      },
      rival: {
        circleEntries: rival.circleEntries,
        shotsOnGoal: rival.shotsOnGoal,
        penaltyCorners: rival.penaltyCorners,
        ...(rival.recoveries !== undefined ? { recoveries: rival.recoveries } : {}),
      },
    },
    goalCount,
    hasAnyStats,
  };
}
