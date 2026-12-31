import Papa from 'papaparse';
import { CLIP_CATEGORIES, type QuarterLabel, type VideoClip } from '../types';
import { formatSeconds } from './video';

export const MAX_IMPORT_CLIPS = 1000;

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
}

const VALID_CATEGORIES = new Set<string>(CLIP_CATEGORIES);
const VALID_QUARTERS = new Set<string>(['Q1', 'Q2', 'Q3', 'Q4', 'SO']);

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
  if (s === 'corner corto' || s === 'cc' || s === 'pc' || s === 'penalty corner') {
    return 'Córner Corto';
  }
  if (s === 'ingreso' || s === 'ingresos' || s === 'ingreso al area' || s === 'circle entry') {
    return 'Ingresos';
  }
  if (s === 'salida' || s === 'salidas' || s === 'outlet') return 'Salidas';
  if (s === 'defensa' || s === 'defense') return 'Defensa';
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
  extra?: Partial<Pick<ParsedClipImport, 'sheetNames' | 'activeSheet' | 'workbookBuffer'>>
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
  prefix: string
): VideoClip[] {
  const used = new Set<string>();

  const outcomeCol =
    findColumnKey(
      headers,
      ['outcome', 'resultado', 'result', 'desenlace', 'finalizacion'],
      used
    ) ?? '';
  if (outcomeCol) used.add(outcomeCol);

  const teamCol =
    findColumnKey(
      headers,
      ['team', 'equipo', 'side', 'club', 'competitor'],
      used
    ) ?? '';
  if (teamCol) used.add(teamCol);

  const timeCol =
    findColumnKey(
      headers,
      [
        'timestampseconds',
        'start time',
        'start_time',
        'start',
        'inicio',
        'tiempo',
        'timestamp',
        'time',
        'position',
        'pos',
        'segundo',
        'seconds',
        'minuto',
        'minute',
      ],
      used
    ) ?? '';
  if (timeCol) used.add(timeCol);

  const quarterCol =
    findColumnKey(
      headers,
      ['quarter', 'cuarto', 'period', 'periodo', 'q'],
      used
    ) ?? '';
  if (quarterCol) used.add(quarterCol);

  const playersCol =
    findColumnKey(
      headers,
      ['players', 'player', 'jugadoras', 'jugadores', 'jugadora', 'jugador'],
      used
    ) ?? '';
  if (playersCol) used.add(playersCol);

  const ytCol =
    findColumnKey(headers, ['youtubeurl', 'youtube_url', 'youtube'], used) ?? '';
  if (ytCol) used.add(ytCol);

  const driveCol =
    findColumnKey(headers, ['driveurl', 'drive_url', 'drive'], used) ?? '';
  if (driveCol) used.add(driveCol);

  const titleCol =
    findColumnKey(headers, ['title', 'titulo', 'nombre', 'name', 'jugada', 'clip'], used) ?? '';
  if (titleCol) used.add(titleCol);

  const categoryCol =
    findColumnKey(
      headers,
      [
        'category',
        'categoria',
        'code',
        'codigo',
        'evento',
        'event',
        'tag',
        'etiqueta',
        'accion',
        'action',
        'tipo',
        'type',
      ],
      used
    ) ??
    titleCol ??
    headers.find((h) => !used.has(h)) ??
    '';

  const noteCols = headers.filter((h) => {
    if (
      h === categoryCol ||
      h === teamCol ||
      h === timeCol ||
      h === quarterCol ||
      h === outcomeCol ||
      h === playersCol ||
      h === titleCol ||
      h === ytCol ||
      h === driveCol
    ) {
      return false;
    }
    const n = normalizeText(h);
    return [
      'note',
      'nota',
      'notas',
      'notes',
      'comentario',
      'comment',
      'descriptor',
      'subcategor',
      'detalle',
      'detail',
      'ejecucion',
      'execution',
      'zona',
      'zone',
      'label',
      'variante',
      'bloqueo',
    ].some((token) => n.includes(token));
  });

  const clips: VideoClip[] = [];

  rows.forEach((row, idx) => {
    const rawCat = categoryCol ? (row[categoryCol] ?? '').trim() : '';
    const rawTitle = titleCol ? (row[titleCol] ?? '').trim() : '';
    const outcome = outcomeCol ? (row[outcomeCol] ?? '').trim() : '';

    if (!rawCat && !rawTitle && !outcome) return;

    let category = rawCat || rawTitle || 'Ingresos';
    let team = teamCol ? (row[teamCol] ?? '').trim() : '';

    if (!team) {
      const split = extractTeamFromCategory(category);
      if (split) {
        team = split.team;
        category = split.category;
      }
    }

    const normalizedCat = normalizeCategoryLabel(category);
    const timestampSeconds = timeCol ? parseTimeToSeconds(row[timeCol]) : idx * 10;
    const quarter = inferQuarter(quarterCol ? row[quarterCol] : undefined, timestampSeconds);

    const noteParts: string[] = [];
    for (const col of noteCols) {
      const v = (row[col] ?? '').trim();
      if (v) noteParts.push(v);
    }

    const firstDescriptor = noteParts[0];
    const generatedTitle = rawTitle
      ? rawTitle
      : outcome
        ? `${normalizedCat} · ${outcome}`
        : firstDescriptor
          ? `${normalizedCat} · ${firstDescriptor}`
          : normalizedCat;

    const note = noteParts.length > 0 ? noteParts.join(' · ').slice(0, 240) : undefined;
    const players = playersCol ? splitPlayers(row[playersCol]) : undefined;

    clips.push({
      id: makeClipId(prefix, idx, timestampSeconds),
      title: generatedTitle.slice(0, 140),
      category: normalizedCat,
      quarter,
      matchClock: formatSeconds(timestampSeconds),
      timestampSeconds,
      team: team ? team.slice(0, 60) : undefined,
      outcome: outcome ? outcome.slice(0, 80) : undefined,
      players,
      note,
      youtubeUrl: ytCol ? sanitizeOptionalUrl(row[ytCol]) : undefined,
      driveUrl: driveCol ? sanitizeOptionalUrl(row[driveCol]) : undefined,
    });
  });

  return clips;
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

function parseXmlToClips(xmlText: string): VideoClip[] {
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

      let team =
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

        if (!team && ['team', 'equipo', 'side', 'club'].some((k) => group.includes(k))) {
          team = text;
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
      if (!team) {
        const split = extractTeamFromCategory(rawCode);
        if (split) {
          team = split.team;
          category = split.category;
        }
      }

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
        team: team ? team.slice(0, 60) : undefined,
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

    let team =
      getAttrValue(node, ['team', 'equipo', 'side', 'club']) ||
      getChildText(node, ['team', 'equipo', 'side', 'club']);
    let category = rawCat;
    if (!team) {
      const split = extractTeamFromCategory(rawCat);
      if (split) {
        team = split.team;
        category = split.category;
      }
    }

    const timeRaw =
      getAttrValue(node, ['start', 'time', 'timestamp', 'tiempo', 'minute', 'minuto']) ||
      getChildText(node, ['start', 'time', 'timestamp', 'tiempo', 'minute', 'minuto']);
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

    const normalizedCat = normalizeCategoryLabel(category);
    const quarter = inferQuarter(rawQuarter || undefined, timestampSeconds);

    clips.push({
      id: makeClipId('xml', idx, timestampSeconds),
      title: (outcome ? `${normalizedCat} · ${outcome}` : normalizedCat).slice(0, 140),
      category: normalizedCat,
      quarter,
      matchClock: formatSeconds(timestampSeconds),
      timestampSeconds,
      team: team ? team.slice(0, 60) : undefined,
      outcome: outcome ? outcome.slice(0, 80) : undefined,
      note: note ? note.slice(0, 240) : undefined,
    });
  });

  return clips;
}

function parseJsonToClips(jsonText: string): VideoClip[] {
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
      obj.timestampSeconds ?? obj.timestamp ?? obj.start ?? obj.time ?? obj.segundos ?? obj.tiempo;
    const timestampSeconds =
      typeof timeInput === 'number' || typeof timeInput === 'string'
        ? parseTimeToSeconds(timeInput)
        : idx * 10;

    const normalizedCat = normalizeCategoryLabel(rawCat || rawTitle || 'Ingresos');
    const rawQ =
      typeof obj.quarter === 'string'
        ? obj.quarter
        : typeof obj.cuarto === 'string'
          ? obj.cuarto
          : undefined;
    const quarter = inferQuarter(rawQ, timestampSeconds);
    const rawClock = String(obj.matchClock ?? obj.reloj ?? '').trim();
    const matchClock = rawClock || formatSeconds(timestampSeconds);

    const team = String(obj.team ?? obj.equipo ?? '').trim();
    const outcome = String(obj.outcome ?? obj.resultado ?? '').trim();
    const note = String(obj.note ?? obj.nota ?? '').trim();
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
      matchClock: matchClock.slice(0, 16),
      timestampSeconds,
      team: team ? team.slice(0, 60) : undefined,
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
  sheetName?: string
): Promise<ParsedClipImport> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetNames = workbook.SheetNames ?? [];
  if (sheetNames.length === 0) {
    throw new Error('El archivo Excel no contiene hojas.');
  }

  let activeSheet = sheetName && sheetNames.includes(sheetName) ? sheetName : '';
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

  const clips = parseRowsToClips(rows, headers, 'xlsx');
  return finalizeImport(fileName, 'xlsx', clips, {
    sheetNames,
    activeSheet,
    workbookBuffer: buffer.slice(0),
  });
}

export async function parseClipsFile(
  file: File,
  sheetName?: string
): Promise<ParsedClipImport> {
  const name = file.name;
  const lower = name.toLowerCase();

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const buffer = await file.arrayBuffer();
    return reparseExcelSheet(buffer, name, sheetName);
  }

  const text = await file.text();

  if (lower.endsWith('.xml')) {
    const clips = parseXmlToClips(text);
    return finalizeImport(name, 'xml', clips);
  }

  if (lower.endsWith('.json')) {
    const clips = parseJsonToClips(text);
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
    const clips = parseRowsToClips(parsed.data, headers, 'csv');
    return finalizeImport(name, 'csv', clips);
  }

  throw new Error(
    'Formato no compatible. Subí un archivo .csv, .tsv, .xlsx, .xls, .xml o .json.'
  );
}

export function shiftClipsTimestamps(
  clips: VideoClip[],
  offsetSeconds: number
): VideoClip[] {
  const delta = Math.round(Number.isFinite(offsetSeconds) ? offsetSeconds : 0);
  if (delta === 0) return clips;
  return clips.map((c) => {
    const nextSec = Math.min(86400, Math.max(0, Math.floor(c.timestampSeconds + delta)));
    return {
      ...c,
      timestampSeconds: nextSec,
      matchClock: formatSeconds(nextSec),
    };
  });
}
