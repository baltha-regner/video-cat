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
import type { Match } from '../types';
import { sortMatchesByDateDesc } from '../utils/stats';

const MATCHES_COLLECTION = 'matches';
const ADMINS_COLLECTION = 'admins';

function requireDb() {
  if (!db) {
    throw new Error(
      'Firebase todavía no está configurado. Revisá las variables VITE_FIREBASE_*.'
    );
  }
  return db;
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

function serializeMatchForFirestore(match: Match): Record<string, unknown> {
  const { source: _source, ...rest } = match;
  return stripUndefined(rest) as unknown as Record<string, unknown>;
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
