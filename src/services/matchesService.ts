import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Match, QuarterLabel, TeamMatchStats, VideoClip } from '../types';
import { sanitizeHeatmap } from '../utils/heatmap';
import { sortMatchesByDateDesc } from '../utils/stats';

const MATCHES_COLLECTION = 'matches';
const ADMINS_COLLECTION = 'admins';
const VALID_QUARTERS = new Set<QuarterLabel>(['Q1', 'Q2', 'Q3', 'Q4', 'SO']);
const VALID_VENUES = new Set(['Local', 'Visitante', 'Neutral']);
const ISO_DATE_RE = /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;
const SEASON_RE = /^20[0-9]{2}$/;

function requireDb() {
  if (!db) {
    throw new Error(
      'Firebase todavía no está configurado. Revisá las variables VITE_FIREBASE_*.'
    );
  }
  return db;
}

export function normalizeExternalUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 500);
  if (/^(www\.|youtu\.be\/|youtube\.com\/|m\.youtube\.com\/|drive\.google\.com\/)/i.test(trimmed)) {
    return `https://${trimmed}`.slice(0, 500);
  }
  return trimmed.slice(0, 500);
}

export function translateFirestoreError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
  const msg = err instanceof Error ? err.message : '';

  switch (code) {
    case 'permission-denied':
      return 'Firestore rechazó el guardado por permisos o validación de datos (permission-denied). Revisá el detalle técnico abajo para ver el motivo exacto.';
    case 'unauthenticated':
      return 'Tu sesión expiró. Cerrá sesión y volvé a ingresar desde /login.';
    case 'unavailable':
      return 'No se pudo contactar a Firestore en este momento. Verificá tu conexión a internet e intentá de nuevo.';
    case 'deadline-exceeded':
      return 'La conexión con Firestore tardó demasiado (timeout). Intentá guardar nuevamente.';
    case 'invalid-argument':
      return 'Alguno de los datos enviados no tiene un formato válido para Firestore.';
    default:
      return msg || 'No se pudo completar la operación en Firestore.';
  }
}

function clampInt(val: unknown, minVal: number, maxVal: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  const safe = Number.isFinite(n) ? Math.round(n) : 0;
  return Math.max(minVal, Math.min(maxVal, safe));
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : fallback;
  return s.slice(0, maxLen);
}

/**
 * Recursively strips undefined keys from plain objects (and drops undefined array elements)
 * because Cloud Firestore rejects undefined property values.
 */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        out[key] = stripUndefined(val);
      }
    }
    return out as T;
  }
  return value;
}

function serializeTeamStats(s: TeamMatchStats): Record<string, unknown> {
  const totalPc = clampInt(s.penaltyCorners?.total ?? 0, 0, 99);
  const convertedPc = clampInt(s.penaltyCorners?.converted ?? 0, 0, totalPc);

  const out: Record<string, unknown> = {
    circleEntries: clampInt(s.circleEntries, 0, 300),
    shotsOnGoal: clampInt(s.shotsOnGoal, 0, 200),
    penaltyCorners: {
      converted: convertedPc,
      total: totalPc,
    },
  };

  if (typeof s.possessionPct === 'number' && Number.isFinite(s.possessionPct)) {
    out.possessionPct = Math.max(0, Math.min(100, s.possessionPct));
  }
  if (typeof s.recoveries === 'number' && Number.isFinite(s.recoveries)) {
    out.recoveries = clampInt(s.recoveries, 0, 500);
  }
  if (s.cards) {
    out.cards = {
      green: clampInt(s.cards.green, 0, 20),
      yellow: clampInt(s.cards.yellow, 0, 20),
      red: clampInt(s.cards.red, 0, 20),
    };
  }

  return out;
}

function serializeClip(c: VideoClip, idx: number): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: clampStr(c.id || `clip-${idx + 1}`, 80, `clip-${idx + 1}`),
    title: clampStr(c.title || c.category || `Clip ${idx + 1}`, 140, `Clip ${idx + 1}`),
    category: clampStr(c.category || 'Ingresos', 60, 'Ingresos'),
    quarter: VALID_QUARTERS.has(c.quarter) ? c.quarter : ('Q1' as QuarterLabel),
    matchClock: clampStr(c.matchClock || '00:00', 16, '00:00'),
    timestampSeconds: clampInt(c.timestampSeconds ?? 0, 0, 86400),
  };

  if (typeof c.team === 'string' && c.team.trim()) {
    out.team = clampStr(c.team, 60);
  }
  if (typeof c.outcome === 'string' && c.outcome.trim()) {
    out.outcome = clampStr(c.outcome, 80);
  }
  if (typeof c.note === 'string' && c.note.trim()) {
    out.note = clampStr(c.note, 240);
  }
  const ytUrl = normalizeExternalUrl(c.youtubeUrl);
  if (ytUrl) {
    out.youtubeUrl = ytUrl;
  }
  const driveUrl = normalizeExternalUrl(c.driveUrl);
  if (driveUrl) {
    out.driveUrl = driveUrl;
  }
  if (Array.isArray(c.players)) {
    const cleanPlayers = c.players
      .map((p) => (typeof p === 'string' ? p.trim().slice(0, 40) : ''))
      .filter(Boolean)
      .slice(0, 8);
    if (cleanPlayers.length > 0) {
      out.players = cleanPlayers;
    }
  }

  return out;
}

/**
 * Strictly constructs only the fields allowed by firestore.rules (/matches/{matchId})
 * and clamps numbers/strings to rule bounds.
 */
export function serializeMatchForFirestore(match: Match): Record<string, unknown> {
  const safeDate = ISO_DATE_RE.test(match.date?.trim() ?? '')
    ? match.date.trim()
    : new Date().toISOString().slice(0, 10);

  const safeVenueType = VALID_VENUES.has(match.venueType) ? match.venueType : 'Local';

  const quarters = (Array.isArray(match.quarters) ? match.quarters : [])
    .slice(0, 6)
    .map((q) => ({
      quarter: VALID_QUARTERS.has(q.quarter) ? q.quarter : ('Q1' as QuarterLabel),
      cat: clampInt(q.cat, 0, 99),
      rival: clampInt(q.rival, 0, 99),
    }));

  const video: Record<string, unknown> = {};
  const ytUrl = normalizeExternalUrl(match.video?.youtubeUrl);
  const ytPlaylistUrl = normalizeExternalUrl(match.video?.youtubePlaylistUrl);
  const driveUrl = normalizeExternalUrl(match.video?.driveFolderUrl);
  const videoLabel = clampStr(match.video?.label, 160);

  if (ytUrl) video.youtubeUrl = ytUrl;
  if (ytPlaylistUrl) video.youtubePlaylistUrl = ytPlaylistUrl;
  if (driveUrl) video.driveFolderUrl = driveUrl;
  if (videoLabel) video.label = videoLabel;

  const payload: Record<string, unknown> = {
    id: clampStr(match.id, 120),
    teamId: clampStr(match.teamId, 64),
    date: safeDate,
    tournament: clampStr(match.tournament, 120, 'Torneo Oficial') || 'Torneo Oficial',
    round: clampStr(match.round, 120, 'Fecha s/d') || 'Fecha s/d',
    opponent: clampStr(match.opponent, 120, 'Rival') || 'Rival',
    venueType: safeVenueType,
    score: {
      cat: clampInt(match.score?.cat ?? 0, 0, 99),
      rival: clampInt(match.score?.rival ?? 0, 0, 99),
    },
    quarters,
    stats: {
      cat: serializeTeamStats(match.stats.cat),
      rival: serializeTeamStats(match.stats.rival),
    },
    video,
    clips: (Array.isArray(match.clips) ? match.clips : [])
      .slice(0, 1000)
      .map((c, idx) => serializeClip(c, idx)),
    analystNotes: stripUndefined(
      (Array.isArray(match.analystNotes) ? match.analystNotes : []).slice(0, 30)
    ),
  };

  if (typeof match.opponentShort === 'string' && match.opponentShort.trim()) {
    payload.opponentShort = clampStr(match.opponentShort, 12);
  }
  if (typeof match.venue === 'string' && match.venue.trim()) {
    payload.venue = clampStr(match.venue, 120);
  }
  if (typeof match.analyst === 'string' && match.analyst.trim()) {
    payload.analyst = clampStr(match.analyst, 120);
  }
  if (typeof match.season === 'string' && SEASON_RE.test(match.season.trim())) {
    payload.season = match.season.trim();
  }
  if (typeof match.cortestatsVersion === 'string' && match.cortestatsVersion.trim()) {
    payload.cortestatsVersion = clampStr(match.cortestatsVersion, 20);
  }
  const heatmap = sanitizeHeatmap(match.heatmap);
  if (heatmap) {
    payload.heatmap = heatmap;
  }

  return stripUndefined(payload);
}

export function subscribeMatches(
  onData: (matches: Match[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const firestore = requireDb();
  const colRef = collection(firestore, MATCHES_COLLECTION);

  return onSnapshot(
    colRef,
    (snapshot) => {
      const list: Match[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Match;
        list.push({
          ...data,
          id: data.id || docSnap.id,
          source: 'bundled',
        });
      });
      onData(sortMatchesByDateDesc(list));
    },
    (err) => {
      onError(err);
    }
  );
}

export async function upsertMatchInFirestore(match: Match): Promise<void> {
  const firestore = requireDb();
  const payload = serializeMatchForFirestore(match);
  await setDoc(doc(firestore, MATCHES_COLLECTION, match.id), payload);
}

export async function upsertMatchesBatchInFirestore(matches: Match[]): Promise<void> {
  const firestore = requireDb();
  const chunkSize = 400; // Firestore batch limit is 500 writes
  for (let i = 0; i < matches.length; i += chunkSize) {
    const batch = writeBatch(firestore);
    const slice = matches.slice(i, i + chunkSize);
    for (const match of slice) {
      const payload = serializeMatchForFirestore(match);
      batch.set(doc(firestore, MATCHES_COLLECTION, match.id), payload);
    }
    await batch.commit();
  }
}

export async function deleteMatchInFirestore(matchId: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, MATCHES_COLLECTION, matchId));
}

export async function checkIsAdminUser(uid: string): Promise<boolean> {
  if (!db || !uid) return false;
  try {
    const snap = await getDoc(doc(db, ADMINS_COLLECTION, uid));
    return snap.exists();
  } catch {
    return false;
  }
}
