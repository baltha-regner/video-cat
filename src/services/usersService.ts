import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  inMemoryPersistence,
  setPersistence,
  signOut as secondarySignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, firebaseConfig } from '../lib/firebase';
import type { UserProfile, UserRole } from '../types';

const USERS_COLLECTION = 'users';

function requireDb() {
  if (!db) {
    throw new Error('Firebase todavía no está configurado.');
  }
  return db;
}

function sanitizePhotoUrl(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 500);
  return undefined;
}

function serializeUserProfile(profile: UserProfile): Record<string, unknown> {
  const out: Record<string, unknown> = {
    uid: profile.uid,
    displayName: profile.displayName.trim().slice(0, 80) || 'Usuario',
    email: profile.email.trim().slice(0, 160),
    role: profile.role,
    approved: Boolean(profile.approved),
    canComment: Boolean(profile.canComment),
    createdAt: Math.max(1, Math.floor(profile.createdAt || Date.now())),
  };

  const photo = sanitizePhotoUrl(profile.photoURL);
  if (photo) out.photoURL = photo;
  if (profile.provider === 'google' || profile.provider === 'password') {
    out.provider = profile.provider;
  }

  return out;
}

export async function ensureUserProfile(user: User, isAdmin: boolean): Promise<UserProfile> {
  if (!db) {
    return {
      uid: user.uid,
      displayName: user.displayName?.trim() || user.email?.split('@')[0] || 'Usuario',
      email: user.email || '',
      role: isAdmin ? 'Analista' : 'Entrenador',
      photoURL: sanitizePhotoUrl(user.photoURL),
      provider: user.providerData.some((p) => p.providerId === 'google.com')
        ? 'google'
        : 'password',
      approved: isAdmin,
      canComment: true,
      createdAt: Date.now(),
    };
  }

  const ref = doc(db, USERS_COLLECTION, user.uid);
  const snap = await getDoc(ref);

  const isGoogle = user.providerData.some((p) => p.providerId === 'google.com');
  const provider: UserProfile['provider'] = isGoogle ? 'google' : 'password';
  const authPhoto = sanitizePhotoUrl(user.photoURL);

  if (snap.exists()) {
    const existing = snap.data() as Partial<UserProfile>;
    const existingApprovedIsBool = typeof existing.approved === 'boolean';
    const approved = isAdmin ? true : existing.approved === true;
    const merged: UserProfile = {
      uid: user.uid,
      displayName:
        existing.displayName || user.displayName?.trim() || user.email?.split('@')[0] || 'Usuario',
      email: existing.email || user.email || '',
      role: existing.role || (isAdmin ? 'Analista' : 'Entrenador'),
      photoURL: existing.photoURL || authPhoto,
      provider: existing.provider || provider,
      approved,
      canComment: existing.canComment !== false,
      createdAt:
        typeof existing.createdAt === 'number' && existing.createdAt > 0
          ? existing.createdAt
          : Date.now(),
    };

    const needsAdminBackfill = isAdmin && existing.approved !== true;
    const needsPhotoUpdate = !existing.photoURL && Boolean(authPhoto);
    if (needsAdminBackfill || (needsPhotoUpdate && (isAdmin || existingApprovedIsBool))) {
      await setDoc(ref, serializeUserProfile(merged));
    }
    return merged;
  }

  const created: UserProfile = {
    uid: user.uid,
    displayName: user.displayName?.trim() || user.email?.split('@')[0] || 'Usuario',
    email: user.email || '',
    role: isAdmin ? 'Analista' : 'Entrenador',
    ...(authPhoto ? { photoURL: authPhoto } : {}),
    provider,
    approved: isAdmin,
    canComment: true,
    createdAt: Date.now(),
  };

  await setDoc(ref, serializeUserProfile(created));
  return created;
}

export function subscribeOwnUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const firestore = requireDb();
  return onSnapshot(
    doc(firestore, USERS_COLLECTION, uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Partial<UserProfile>;
      onData({
        uid: data.uid || snap.id,
        displayName: data.displayName || 'Usuario',
        email: data.email || '',
        role: data.role || 'Entrenador',
        photoURL: data.photoURL,
        provider: data.provider,
        approved: data.approved === true,
        canComment: data.canComment !== false,
        createdAt: typeof data.createdAt === 'number' && data.createdAt > 0 ? data.createdAt : Date.now(),
      });
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function updateOwnUserDisplayName(
  profile: UserProfile,
  nextName: string
): Promise<UserProfile> {
  const cleanName = nextName.trim().slice(0, 80);
  if (!cleanName) {
    throw new Error('Ingresá un nombre válido.');
  }
  const firestore = requireDb();
  const updated: UserProfile = {
    ...profile,
    displayName: cleanName,
  };
  await setDoc(doc(firestore, USERS_COLLECTION, profile.uid), serializeUserProfile(updated));
  if (auth?.currentUser && auth.currentUser.uid === profile.uid) {
    await updateProfile(auth.currentUser, { displayName: cleanName }).catch(() => {});
  }
  return updated;
}

export function subscribeAllUsers(
  onData: (users: UserProfile[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const firestore = requireDb();
  return onSnapshot(
    collection(firestore, USERS_COLLECTION),
    (snapshot) => {
      const list: UserProfile[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as UserProfile;
        list.push({
          ...data,
          uid: data.uid || docSnap.id,
        });
      });
      list.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      onData(list);
    },
    (err) => onError(err)
  );
}

function translateCreateUserError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Ya existe una cuenta registrada con ese correo electrónico.';
    case 'auth/invalid-email':
      return 'El correo electrónico no tiene un formato válido.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/operation-not-allowed':
      return 'El registro con correo y contraseña no está habilitado en Firebase Auth.';
    case 'permission-denied':
      return 'No tenés permisos de administrador para guardar el perfil del usuario.';
    default:
      return err instanceof Error ? err.message : 'No se pudo crear la cuenta.';
  }
}

/**
 * Creates a Firebase Auth Email/Password user using a temporary secondary app instance
 * so the administrator's current session is never signed out.
 */
export async function adminCreateUserAccount(input: {
  displayName: string;
  email: string;
  password: string;
  role: UserRole;
}): Promise<UserProfile> {
  const firestore = requireDb();
  const displayName = input.displayName.trim().slice(0, 80);
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!displayName) throw new Error('Completá el nombre de la persona.');
  if (!email) throw new Error('Completá el correo electrónico.');
  if (password.length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres.');

  const secondaryName = `admin-user-creator-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const secondaryApp = initializeApp(firebaseConfig, secondaryName);
  const secondaryAuth = getAuth(secondaryApp);

  try {
    await setPersistence(secondaryAuth, inMemoryPersistence);
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    await updateProfile(cred.user, { displayName }).catch(() => {});

    const profile: UserProfile = {
      uid: cred.user.uid,
      displayName,
      email: cred.user.email || email,
      role: input.role,
      provider: 'password',
      approved: true,
      canComment: true,
      createdAt: Date.now(),
    };

    await setDoc(doc(firestore, USERS_COLLECTION, profile.uid), serializeUserProfile(profile));
    return profile;
  } catch (err) {
    throw new Error(translateCreateUserError(err));
  } finally {
    await secondarySignOut(secondaryAuth).catch(() => {});
    await deleteApp(secondaryApp).catch(() => {});
  }
}

export async function adminUpdateUserProfile(profile: UserProfile): Promise<void> {
  const firestore = requireDb();
  await setDoc(doc(firestore, USERS_COLLECTION, profile.uid), serializeUserProfile(profile));
}

export async function adminDeleteUserProfile(uid: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, USERS_COLLECTION, uid));
}
