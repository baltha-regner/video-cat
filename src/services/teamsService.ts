import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { TeamConfig } from '../types';

const TEAMS_COLLECTION = 'teams';

function requireDb() {
  if (!db) {
    throw new Error(
      'Firebase todavía no está configurado. Revisá las variables VITE_FIREBASE_*.'
    );
  }
  return db;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}

export function slugifyTeamId(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);

  if (base.length >= 2) return base;
  return `eq-${base || 'cat'}`;
}

export function sortTeams(list: TeamConfig[]): TeamConfig[] {
  return [...list].sort((a, b) => {
    const orderDiff = (a.order ?? 999) - (b.order ?? 999);
    if (orderDiff !== 0) return orderDiff;
    return a.name.localeCompare(b.name, 'es');
  });
}

function serializeTeam(team: TeamConfig): Record<string, unknown> {
  return stripUndefined({
    id: team.id,
    code: team.code.trim(),
    name: team.name.trim(),
    shortName: team.shortName.trim() || team.name.trim(),
    division: team.division.trim(),
    branch: team.branch,
    tournamentDefault: team.tournamentDefault.trim(),
    coach: team.coach?.trim() || undefined,
    order: typeof team.order === 'number' ? Math.max(0, Math.min(999, Math.floor(team.order))) : undefined,
  });
}

export function subscribeTeams(
  onData: (teams: TeamConfig[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const firestore = requireDb();
  const colRef = collection(firestore, TEAMS_COLLECTION);

  return onSnapshot(
    colRef,
    (snapshot) => {
      const list: TeamConfig[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as TeamConfig;
        list.push({
          ...data,
          id: data.id || docSnap.id,
        });
      });
      onData(sortTeams(list));
    },
    (err) => {
      onError(err);
    }
  );
}

export async function upsertTeamInFirestore(team: TeamConfig): Promise<void> {
  const firestore = requireDb();
  await setDoc(doc(firestore, TEAMS_COLLECTION, team.id), serializeTeam(team));
}

export async function upsertTeamsBatchInFirestore(teams: TeamConfig[]): Promise<void> {
  const firestore = requireDb();
  const batch = writeBatch(firestore);
  for (const team of teams) {
    batch.set(doc(firestore, TEAMS_COLLECTION, team.id), serializeTeam(team));
  }
  await batch.commit();
}

export async function deleteTeamInFirestore(teamId: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, TEAMS_COLLECTION, teamId));
}
