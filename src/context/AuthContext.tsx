import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../lib/firebase';
import { checkIsAdminUser } from '../services/matchesService';
import {
  ensureUserProfile,
  subscribeOwnUserProfile,
  updateOwnUserDisplayName,
} from '../services/usersService';
import type { UserProfile } from '../types';

function translateAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Correo o contraseña incorrectos.';
    case 'auth/invalid-email':
      return 'Ingresá un correo electrónico válido.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos fallidos. Esperá unos minutos e intentá de nuevo.';
    case 'auth/network-request-failed':
      return 'Sin conexión a internet. Verificá tu red e intentá de nuevo.';
    case 'auth/user-disabled':
      return 'Esta cuenta fue deshabilitada.';
    case 'auth/popup-closed-by-user':
      return 'Se cerró la ventana de Google antes de completar el ingreso.';
    case 'auth/popup-blocked':
      return 'El navegador bloqueó la ventana de Google. Permití pop-ups para este sitio e intentá de nuevo.';
    case 'auth/unauthorized-domain':
      return 'Este dominio todavía no está autorizado en Firebase Console (Authentication → Settings → Authorized domains).';
    case 'auth/operation-not-allowed':
      return 'El acceso con Google todavía no está habilitado en Firebase Authentication.';
    default:
      return err instanceof Error && err.message
        ? err.message
        : 'No se pudo iniciar sesión. Intentá nuevamente.';
  }
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  isAdmin: boolean;
  isApproved: boolean;
  adminCheckPending: boolean;
  isFirebaseConfigured: boolean;
  signIn: (email: string, password: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  signInWithGoogle: () => Promise<{ ok: true } | { ok: false; error: string }>;
  signOut: () => Promise<void>;
  sendResetPassword: (email: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  refreshAdminStatus: () => Promise<boolean>;
  updateDisplayName: (name: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [adminCheckPending, setAdminCheckPending] = useState<boolean>(false);

  const hydrateUser = useCallback(async (nextUser: User | null) => {
    if (!nextUser) {
      setIsAdmin(false);
      setProfile(null);
      setAdminCheckPending(false);
      return false;
    }
    setAdminCheckPending(true);
    try {
      const ok = await checkIsAdminUser(nextUser.uid);
      setIsAdmin(ok);
      try {
        const userProf = await ensureUserProfile(nextUser, ok);
        setProfile(userProf);
      } catch {
        // Fallback profile in memory if Firestore rules/network delay occurs
        setProfile({
          uid: nextUser.uid,
          displayName: nextUser.displayName?.trim() || nextUser.email?.split('@')[0] || 'Usuario',
          email: nextUser.email || '',
          role: ok ? 'Analista' : 'Entrenador',
          photoURL: nextUser.photoURL ?? undefined,
          provider: nextUser.providerData.some((p) => p.providerId === 'google.com')
            ? 'google'
            : 'password',
          approved: ok,
          canComment: true,
          createdAt: Date.now(),
        });
      }
      return ok;
    } finally {
      setAdminCheckPending(false);
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      setUser(null);
      setProfile(null);
      setIsAdmin(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        void hydrateUser(nextUser).finally(() => setLoading(false));
      } else {
        setIsAdmin(false);
        setProfile(null);
        setAdminCheckPending(false);
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [hydrateUser]);

  useEffect(() => {
    if (!isFirebaseConfigured || !user || adminCheckPending) return;
    const unsubscribe = subscribeOwnUserProfile(user.uid, (nextProfile) => {
      setProfile(nextProfile);
    });
    return () => unsubscribe();
  }, [user, adminCheckPending]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!auth) {
        return {
          ok: false,
          error: 'Firebase no está configurado todavía en esta aplicación.',
        };
      }
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        await hydrateUser(cred.user);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: translateAuthError(err) };
      }
    },
    [hydrateUser]
  );

  const signInWithGoogle = useCallback(async (): Promise<
    { ok: true } | { ok: false; error: string }
  > => {
    if (!auth) {
      return {
        ok: false,
        error: 'Firebase no está configurado todavía en esta aplicación.',
      };
    }
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      await hydrateUser(cred.user);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: translateAuthError(err) };
    }
  }, [hydrateUser]);

  const signOut = useCallback(async () => {
    if (!auth) return;
    await firebaseSignOut(auth);
  }, []);

  const sendResetPassword = useCallback(
    async (email: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!auth) {
        return {
          ok: false,
          error: 'Firebase no está configurado todavía en esta aplicación.',
        };
      }
      const trimmed = email.trim();
      if (!trimmed) {
        return { ok: false, error: 'Ingresá tu correo electrónico para recuperar la contraseña.' };
      }
      try {
        await sendPasswordResetEmail(auth, trimmed);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: translateAuthError(err) };
      }
    },
    []
  );

  const refreshAdminStatus = useCallback(async () => {
    return hydrateUser(user);
  }, [user, hydrateUser]);

  const updateDisplayName = useCallback(
    async (name: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!profile) {
        return { ok: false, error: 'No hay una sesión activa.' };
      }
      try {
        const updated = await updateOwnUserDisplayName(profile, name);
        setProfile(updated);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'No se pudo actualizar tu nombre.',
        };
      }
    },
    [profile]
  );

  const isApproved =
    !isFirebaseConfigured ||
    Boolean(user && !adminCheckPending && (isAdmin || profile?.approved === true));

  const value: AuthContextValue = {
    user,
    profile,
    loading,
    isAdmin,
    isApproved,
    adminCheckPending,
    isFirebaseConfigured,
    signIn,
    signInWithGoogle,
    signOut,
    sendResetPassword,
    refreshAdminStatus,
    updateDisplayName,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe usarse dentro de AuthProvider');
  }
  return ctx;
}
