import { doc, onSnapshot, setDoc, type Unsubscribe } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { PortalSettings } from '../types';

const SETTINGS_COLLECTION = 'settings';
const PORTAL_DOC_ID = 'portal';

function requireDb() {
  if (!db) {
    throw new Error(
      'Firebase todavía no está configurado. Revisá las variables VITE_FIREBASE_*.'
    );
  }
  return db;
}

export function isValidSeasonYear(value: string): boolean {
  return /^20\d{2}$/.test(value.trim());
}

export function sortSeasonsDesc(seasons: Iterable<string>): string[] {
  const unique = new Set<string>();
  for (const s of seasons) {
    const trimmed = s.trim();
    if (isValidSeasonYear(trimmed)) {
      unique.add(trimmed);
    }
  }
  return Array.from(unique).sort((a, b) => b.localeCompare(a));
}

export function subscribePortalSettings(
  onData: (settings: PortalSettings | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const firestore = requireDb();
  const ref = doc(firestore, SETTINGS_COLLECTION, PORTAL_DOC_ID);

  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Partial<PortalSettings>;
      const seasons = Array.isArray(data.seasons)
        ? sortSeasonsDesc(data.seasons.map(String))
        : [];
      if (seasons.length === 0) {
        onData(null);
        return;
      }
      const defaultSeason =
        typeof data.defaultSeason === 'string' && seasons.includes(data.defaultSeason)
          ? data.defaultSeason
          : seasons[0];
      onData({ seasons, defaultSeason });
    },
    (err) => {
      onError(err);
    }
  );
}

export async function savePortalSettings(settings: PortalSettings): Promise<void> {
  const firestore = requireDb();
  const seasons = sortSeasonsDesc(settings.seasons).slice(0, 20);
  if (seasons.length === 0) {
    throw new Error('Debe haber al menos una temporada configurada.');
  }
  const defaultSeason = seasons.includes(settings.defaultSeason)
    ? settings.defaultSeason
    : seasons[0];

  await setDoc(doc(firestore, SETTINGS_COLLECTION, PORTAL_DOC_ID), {
    seasons,
    defaultSeason,
  });
}
