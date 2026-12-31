import type {
  HeatmapPoint,
  HeatmapPointCategory,
  HeatmapTeamSide,
  MatchHeatmap,
} from '../types';

export const MAX_HEATMAP_POINTS = 500;
export const MAX_HEATMAP_DATA_URL_LENGTH = 300_000;
export const TARGET_COMPRESSED_DATA_URL_LENGTH = 260_000;
export const MAX_HEATMAP_IMAGE_URL_LENGTH = 500;
export const MAX_HEATMAP_TITLE_LENGTH = 120;
export const MAX_HEATMAP_NOTE_LENGTH = 240;

const VALID_CATEGORIES = new Set<HeatmapPointCategory>([
  'general',
  'entry',
  'shot',
  'goal',
  'recovery',
  'turnover',
]);

const VALID_TEAMS = new Set<HeatmapTeamSide>(['cat', 'rival']);

export interface HeatmapCategoryMeta {
  key: HeatmapPointCategory;
  label: string;
  shortLabel: string;
  color: string;
}

export const HEATMAP_CATEGORY_META: HeatmapCategoryMeta[] = [
  { key: 'general', label: 'General', shortLabel: 'Gral.', color: '#E11D2E' },
  { key: 'entry', label: 'Ingreso al área', shortLabel: 'Ingreso', color: '#0EA5E9' },
  { key: 'shot', label: 'Tiro al arco', shortLabel: 'Tiro', color: '#F97316' },
  { key: 'goal', label: 'Gol', shortLabel: 'Gol', color: '#22C55E' },
  { key: 'recovery', label: 'Recuperación', shortLabel: 'Recup.', color: '#10B981' },
  { key: 'turnover', label: 'Pérdida', shortLabel: 'Pérdida', color: '#EF4444' },
];

export const HEATMAP_CATEGORY_MAP: Record<HeatmapPointCategory, HeatmapCategoryMeta> =
  HEATMAP_CATEGORY_META.reduce(
    (acc, item) => {
      acc[item.key] = item;
      return acc;
    },
    {} as Record<HeatmapPointCategory, HeatmapCategoryMeta>
  );

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function isValidImageDataUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  if (val.length === 0 || val.length > MAX_HEATMAP_DATA_URL_LENGTH) return false;
  return (
    val.startsWith('data:image/png;base64,') ||
    val.startsWith('data:image/jpeg;base64,') ||
    val.startsWith('data:image/webp;base64,')
  );
}

export function isValidHttpImageUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > MAX_HEATMAP_IMAGE_URL_LENGTH) return false;
  return /^https?:\/\/.+/i.test(trimmed);
}

export function sanitizeHeatmapPoint(raw: unknown): HeatmapPoint | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rx = typeof obj.x === 'number' ? obj.x : Number(obj.x);
  const ry = typeof obj.y === 'number' ? obj.y : Number(obj.y);
  if (!Number.isFinite(rx) || !Number.isFinite(ry)) return null;

  const point: HeatmapPoint = {
    x: round1(clamp(rx, 0, 100)),
    y: round1(clamp(ry, 0, 100)),
  };

  if (typeof obj.team === 'string' && VALID_TEAMS.has(obj.team as HeatmapTeamSide)) {
    point.team = obj.team as HeatmapTeamSide;
  }

  if (
    typeof obj.category === 'string' &&
    VALID_CATEGORIES.has(obj.category as HeatmapPointCategory)
  ) {
    point.category = obj.category as HeatmapPointCategory;
  }

  if (obj.weight !== undefined && obj.weight !== null) {
    const rw = typeof obj.weight === 'number' ? obj.weight : Number(obj.weight);
    if (Number.isFinite(rw)) {
      point.weight = Math.round(clamp(rw, 0.25, 5) * 100) / 100;
    }
  }

  return point;
}

export function hasHeatmapData(heatmap?: MatchHeatmap | null): boolean {
  if (!heatmap) return false;
  if (heatmap.imageDataUrl && isValidImageDataUrl(heatmap.imageDataUrl)) return true;
  if (heatmap.imageUrl && isValidHttpImageUrl(heatmap.imageUrl)) return true;
  if (Array.isArray(heatmap.points) && heatmap.points.length > 0) return true;
  return false;
}

export function sanitizeHeatmap(raw: unknown): MatchHeatmap | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;

  const points = Array.isArray(obj.points)
    ? obj.points
        .slice(0, MAX_HEATMAP_POINTS)
        .map((p) => sanitizeHeatmapPoint(p))
        .filter((p): p is HeatmapPoint => p !== null)
    : [];

  const imageDataUrl = isValidImageDataUrl(obj.imageDataUrl)
    ? obj.imageDataUrl
    : undefined;
  const rawImageUrl =
    typeof obj.imageUrl === 'string' ? obj.imageUrl.trim() : '';
  const imageUrl = isValidHttpImageUrl(rawImageUrl) ? rawImageUrl : undefined;

  if (points.length === 0 && !imageDataUrl && !imageUrl) {
    return undefined;
  }

  const out: MatchHeatmap = {};

  if (typeof obj.title === 'string' && obj.title.trim()) {
    out.title = obj.title.trim().slice(0, MAX_HEATMAP_TITLE_LENGTH);
  }
  if (imageDataUrl) {
    out.imageDataUrl = imageDataUrl;
  }
  if (imageUrl) {
    out.imageUrl = imageUrl;
  }
  if (points.length > 0) {
    out.points = points;
  }
  if (obj.attackDirection === 'left' || obj.attackDirection === 'right') {
    out.attackDirection = obj.attackDirection;
  }
  if (typeof obj.note === 'string' && obj.note.trim()) {
    out.note = obj.note.trim().slice(0, MAX_HEATMAP_NOTE_LENGTH);
  }

  return out;
}

export function filterHeatmapPoints(
  points: HeatmapPoint[] | undefined,
  teamFilter: 'all' | HeatmapTeamSide = 'all',
  categoryFilter: 'all' | HeatmapPointCategory = 'all'
): HeatmapPoint[] {
  if (!points || points.length === 0) return [];
  return points.filter((p) => {
    if (teamFilter !== 'all' && (p.team ?? 'cat') !== teamFilter) return false;
    if (categoryFilter !== 'all' && (p.category ?? 'general') !== categoryFilter) {
      return false;
    }
    return true;
  });
}

export interface HeatmapZoneSummary {
  defensiveCount: number;
  midfieldCount: number;
  attackingCount: number;
  defensivePct: number;
  midfieldPct: number;
  attackingPct: number;
  total: number;
}

export function computeHeatmapZones(
  points: HeatmapPoint[] | undefined,
  attackDirection: 'right' | 'left' = 'right'
): HeatmapZoneSummary {
  if (!points || points.length === 0) {
    return {
      defensiveCount: 0,
      midfieldCount: 0,
      attackingCount: 0,
      defensivePct: 0,
      midfieldPct: 0,
      attackingPct: 0,
      total: 0,
    };
  }

  let def = 0;
  let mid = 0;
  let att = 0;

  for (const p of points) {
    const x = attackDirection === 'left' ? 100 - clamp(p.x, 0, 100) : clamp(p.x, 0, 100);
    if (x < 33.34) def += 1;
    else if (x < 66.67) mid += 1;
    else att += 1;
  }

  const total = points.length;
  const defPct = Math.round((def / total) * 100);
  const attPct = Math.round((att / total) * 100);
  const midPct = Math.max(0, 100 - defPct - attPct);

  return {
    defensiveCount: def,
    midfieldCount: mid,
    attackingCount: att,
    defensivePct: defPct,
    midfieldPct: midPct,
    attackingPct: attPct,
    total,
  };
}

export function computeDensityGrid(
  points: HeatmapPoint[],
  cols = 56,
  rows = 30,
  sigma = 7.5
): Float32Array {
  const grid = new Float32Array(cols * rows);
  if (points.length === 0) return grid;

  const twoSigmaSq = 2 * sigma * sigma;
  const radius = sigma * 3.1;

  for (const pt of points) {
    const px = clamp(pt.x, 0, 100);
    const py = clamp(pt.y, 0, 100);
    const w =
      pt.weight !== undefined && Number.isFinite(pt.weight)
        ? clamp(pt.weight, 0.25, 5)
        : 1;

    const minCol = Math.max(0, Math.floor(((px - radius) / 100) * cols));
    const maxCol = Math.min(cols - 1, Math.ceil(((px + radius) / 100) * cols));
    const minRow = Math.max(0, Math.floor(((py - radius) / 100) * rows));
    const maxRow = Math.min(rows - 1, Math.ceil(((py + radius) / 100) * rows));

    for (let r = minRow; r <= maxRow; r++) {
      const gy = ((r + 0.5) / rows) * 100;
      const dy = gy - py;
      const dySq = dy * dy;
      const rowOffset = r * cols;

      for (let c = minCol; c <= maxCol; c++) {
        const gx = ((c + 0.5) / cols) * 100;
        const dx = gx - px;
        const distSq = dx * dx + dySq;
        if (distSq <= radius * radius) {
          grid[rowOffset + c] += w * Math.exp(-distSq / twoSigmaSq);
        }
      }
    }
  }

  let maxVal = 0;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] > maxVal) maxVal = grid[i];
  }

  if (maxVal > 0) {
    for (let i = 0; i < grid.length; i++) {
      grid[i] = grid[i] / maxVal;
    }
  }

  return grid;
}

interface ColorStop {
  t: number;
  r: number;
  g: number;
  b: number;
  a: number;
}

const THERMAL_STOPS: ColorStop[] = [
  { t: 0.0, r: 14, g: 165, b: 233, a: 0 },
  { t: 0.14, r: 14, g: 165, b: 233, a: 72 },
  { t: 0.34, r: 34, g: 197, b: 94, a: 138 },
  { t: 0.56, r: 250, g: 204, b: 21, a: 185 },
  { t: 0.76, r: 249, g: 115, b: 22, a: 214 },
  { t: 0.91, r: 225, g: 29, b: 46, a: 234 },
  { t: 1.0, r: 255, g: 241, b: 242, a: 246 },
];

function sampleThermalColor(val: number): [number, number, number, number] {
  const t = clamp(val, 0, 1);
  if (t <= 0.04) return [0, 0, 0, 0];

  for (let i = 1; i < THERMAL_STOPS.length; i++) {
    const prev = THERMAL_STOPS[i - 1];
    const curr = THERMAL_STOPS[i];
    if (t <= curr.t) {
      const local = (t - prev.t) / (curr.t - prev.t);
      return [
        Math.round(prev.r + (curr.r - prev.r) * local),
        Math.round(prev.g + (curr.g - prev.g) * local),
        Math.round(prev.b + (curr.b - prev.b) * local),
        Math.round(prev.a + (curr.a - prev.a) * local),
      ];
    }
  }
  const last = THERMAL_STOPS[THERMAL_STOPS.length - 1];
  return [last.r, last.g, last.b, last.a];
}

export function renderHeatmapOverlayDataUrl(
  points: HeatmapPoint[],
  cols = 140,
  rows = 74
): string | null {
  if (typeof document === 'undefined' || points.length === 0) return null;

  const sigma = points.length <= 4 ? 10 : points.length <= 15 ? 8.5 : 7.5;
  const grid = computeDensityGrid(points, cols, rows, sigma);

  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imgData = ctx.createImageData(cols, rows);
  const data = imgData.data;

  for (let i = 0; i < grid.length; i++) {
    const [r, g, b, a] = sampleThermalColor(grid[i]);
    const idx = i * 4;
    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = b;
    data[idx + 3] = a;
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

function loadImageFromBlob(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('La imagen no es válida o está dañada.'));
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function compressHeatmapImageFile(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
    throw new Error('Formato no soportado. Subí una imagen PNG, JPG o WebP.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('La imagen supera los 15 MB. Exportala en un tamaño menor.');
  }

  const img = await loadImageFromBlob(file);
  const attempts: Array<{ maxWidth: number; mime: string; quality: number }> = [
    { maxWidth: 960, mime: 'image/webp', quality: 0.82 },
    { maxWidth: 960, mime: 'image/webp', quality: 0.72 },
    { maxWidth: 840, mime: 'image/webp', quality: 0.6 },
    { maxWidth: 840, mime: 'image/jpeg', quality: 0.78 },
    { maxWidth: 720, mime: 'image/jpeg', quality: 0.65 },
    { maxWidth: 640, mime: 'image/jpeg', quality: 0.52 },
  ];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tu navegador no pudo procesar la imagen.');
  }

  for (const attempt of attempts) {
    const scale = Math.min(1, attempt.maxWidth / (img.naturalWidth || 960));
    const width = Math.max(1, Math.round((img.naturalWidth || 960) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 500) * scale));
    canvas.width = width;
    canvas.height = height;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL(attempt.mime, attempt.quality);
    if (isValidImageDataUrl(dataUrl) && dataUrl.length <= TARGET_COMPRESSED_DATA_URL_LENGTH) {
      return dataUrl;
    }
  }

  throw new Error(
    'La imagen sigue siendo muy pesada después de comprimirla. Probá recortar los bordes o bajar la resolución.'
  );
}

export function estimateDataUrlKb(dataUrl?: string): number {
  if (!dataUrl) return 0;
  return Math.round((dataUrl.length * 0.75) / 1024);
}

export function createSampleHeatmapPoints(): HeatmapPoint[] {
  return [
    { x: 54, y: 18, team: 'cat', category: 'entry' },
    { x: 66, y: 22, team: 'cat', category: 'entry' },
    { x: 74, y: 28, team: 'cat', category: 'entry' },
    { x: 78, y: 36, team: 'cat', category: 'entry' },
    { x: 81, y: 42, team: 'cat', category: 'entry' },
    { x: 84, y: 48, team: 'cat', category: 'shot' },
    { x: 87, y: 52, team: 'cat', category: 'goal' },
    { x: 82, y: 58, team: 'cat', category: 'shot' },
    { x: 76, y: 66, team: 'cat', category: 'entry' },
    { x: 79, y: 74, team: 'cat', category: 'entry' },
    { x: 86, y: 46, team: 'cat', category: 'goal' },
    { x: 89, y: 50, team: 'cat', category: 'shot' },
    { x: 72, y: 32, team: 'cat', category: 'general' },
    { x: 70, y: 48, team: 'cat', category: 'general' },
    { x: 64, y: 62, team: 'cat', category: 'general' },
    { x: 58, y: 28, team: 'cat', category: 'recovery' },
    { x: 52, y: 44, team: 'cat', category: 'recovery' },
    { x: 46, y: 56, team: 'cat', category: 'recovery' },
    { x: 61, y: 71, team: 'cat', category: 'recovery' },
    { x: 41, y: 24, team: 'cat', category: 'turnover' },
    { x: 35, y: 64, team: 'cat', category: 'turnover' },
    { x: 69, y: 14, team: 'cat', category: 'entry' },
    { x: 77, y: 19, team: 'cat', category: 'entry' },
    { x: 83, y: 39, team: 'cat', category: 'shot' },
    { x: 26, y: 30, team: 'rival', category: 'entry' },
    { x: 18, y: 44, team: 'rival', category: 'shot' },
    { x: 14, y: 52, team: 'rival', category: 'goal' },
    { x: 22, y: 68, team: 'rival', category: 'entry' },
    { x: 19, y: 58, team: 'rival', category: 'shot' },
    { x: 34, y: 38, team: 'rival', category: 'general' },
    { x: 44, y: 76, team: 'rival', category: 'recovery' },
    { x: 29, y: 20, team: 'rival', category: 'turnover' },
  ];
}
