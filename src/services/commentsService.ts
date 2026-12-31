import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { CommentKind, MatchComment, QuarterLabel, UserRole } from '../types';

const MATCHES_COLLECTION = 'matches';
const COMMENTS_SUBCOLLECTION = 'comments';
const VALID_QUARTERS = new Set<QuarterLabel>(['Q1', 'Q2', 'Q3', 'Q4', 'SO']);
const VALID_ROLES = new Set<UserRole>(['Entrenador', 'Analista', 'Jugador', 'Staff']);
const VALID_KINDS = new Set<CommentKind>(['comentario', 'conclusion', 'fortaleza', 'mejora']);

function requireDb() {
  if (!db) {
    throw new Error('Firebase todavía no está configurado.');
  }
  return db;
}

function serializeComment(c: MatchComment): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: c.id.trim().slice(0, 120),
    matchId: c.matchId.trim().slice(0, 120),
    authorUid: c.authorUid.trim().slice(0, 128),
    authorName: c.authorName.trim().slice(0, 80) || 'Usuario',
    authorRole: VALID_ROLES.has(c.authorRole) ? c.authorRole : 'Entrenador',
    kind: VALID_KINDS.has(c.kind) ? c.kind : 'comentario',
    body: c.body.trim().slice(0, 1500),
    createdAt: Math.max(1, Math.floor(c.createdAt)),
  };

  if (typeof c.authorPhotoURL === 'string' && /^https?:\/\//i.test(c.authorPhotoURL.trim())) {
    out.authorPhotoURL = c.authorPhotoURL.trim().slice(0, 500);
  }
  if (typeof c.clipId === 'string' && c.clipId.trim()) {
    out.clipId = c.clipId.trim().slice(0, 80);
  }
  if (typeof c.clipTitle === 'string' && c.clipTitle.trim()) {
    out.clipTitle = c.clipTitle.trim().slice(0, 140);
  }
  if (c.clipQuarter && VALID_QUARTERS.has(c.clipQuarter)) {
    out.clipQuarter = c.clipQuarter;
  }
  if (typeof c.clipClock === 'string' && c.clipClock.trim()) {
    out.clipClock = c.clipClock.trim().slice(0, 16);
  }
  if (typeof c.clipTimestampSeconds === 'number' && Number.isFinite(c.clipTimestampSeconds)) {
    out.clipTimestampSeconds = Math.max(0, Math.min(86400, Math.floor(c.clipTimestampSeconds)));
  }
  if (typeof c.replyToId === 'string' && c.replyToId.trim()) {
    out.replyToId = c.replyToId.trim().slice(0, 120);
  }
  if (typeof c.replyToAuthor === 'string' && c.replyToAuthor.trim()) {
    out.replyToAuthor = c.replyToAuthor.trim().slice(0, 80);
  }
  if (typeof c.replyToExcerpt === 'string' && c.replyToExcerpt.trim()) {
    out.replyToExcerpt = c.replyToExcerpt.trim().slice(0, 140);
  }
  if (typeof c.updatedAt === 'number' && Number.isFinite(c.updatedAt) && c.updatedAt >= 0) {
    out.updatedAt = Math.floor(c.updatedAt);
  }

  return out;
}

export function subscribeMatchComments(
  matchId: string,
  onData: (comments: MatchComment[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const firestore = requireDb();
  const colRef = collection(firestore, MATCHES_COLLECTION, matchId, COMMENTS_SUBCOLLECTION);

  return onSnapshot(
    colRef,
    (snapshot) => {
      const list: MatchComment[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as MatchComment;
        list.push({
          ...data,
          id: data.id || docSnap.id,
          matchId: data.matchId || matchId,
        });
      });
      list.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
      onData(list);
    },
    (err) => onError(err)
  );
}

export async function addMatchComment(
  matchId: string,
  input: Omit<MatchComment, 'id' | 'matchId' | 'createdAt' | 'updatedAt'>
): Promise<MatchComment> {
  const firestore = requireDb();
  const body = input.body.trim();
  if (!body) {
    throw new Error('Escribí un mensaje antes de publicar.');
  }

  const rand = Math.random().toString(36).slice(2, 6);
  const comment: MatchComment = {
    ...input,
    id: `cmt-${Date.now().toString(36)}-${rand}`,
    matchId,
    body: body.slice(0, 1500),
    createdAt: Date.now(),
  };

  await setDoc(
    doc(firestore, MATCHES_COLLECTION, matchId, COMMENTS_SUBCOLLECTION, comment.id),
    serializeComment(comment)
  );
  return comment;
}

export async function updateMatchComment(
  matchId: string,
  existing: MatchComment,
  nextBody: string,
  nextKind: CommentKind
): Promise<void> {
  const firestore = requireDb();
  const body = nextBody.trim();
  if (!body) {
    throw new Error('El comentario no puede estar vacío.');
  }
  const updated: MatchComment = {
    ...existing,
    body: body.slice(0, 1500),
    kind: nextKind,
    updatedAt: Date.now(),
  };
  await setDoc(
    doc(firestore, MATCHES_COLLECTION, matchId, COMMENTS_SUBCOLLECTION, existing.id),
    serializeComment(updated)
  );
}

export async function deleteMatchComment(matchId: string, commentId: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, MATCHES_COLLECTION, matchId, COMMENTS_SUBCOLLECTION, commentId));
}
