import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../lib/firebase';
import { checkIsAdminUser } from '../services/matchesService';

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
    default:
      return err instanceof Error && err.message
        ? err.message
        : 'No se pudo iniciar sesión. Intentá nuevamente.';
  }
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  isAdmin: boolean;
  adminCheckPending: boolean;
  isFirebaseConfigured: boolean;
  signIn: (email: string, password: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  signOut: () => Promise<void>;
  sendResetPassword: (email: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  refreshAdminStatus: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [adminCheckPending, setAdminCheckPending] = useState<boolean>(false);

  const verifyAdmin = useCallback(async (uid: string | null) => {
    if (!uid) {
      setIsAdmin(false);
      setAdminCheckPending(false);
      return false;
    }
    setAdminCheckPending(true);
    try {
      const ok = await checkIsAdminUser(uid);
      setIsAdmin(ok);
      return ok;
    } finally {
      setAdminCheckPending(false);
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      setUser(null);
      setIsAdmin(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        void verifyAdmin(nextUser.uid).finally(() => setLoading(false));
      } else {
        setIsAdmin(false);
        setAdminCheckPending(false);
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [verifyAdmin]);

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
        await verifyAdmin(cred.user.uid);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: translateAuthError(err) };
      }
    },
    [verifyAdmin]
  );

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
    return verifyAdmin(user?.uid ?? null);
  }, [user, verifyAdmin]);

  const value: AuthContextValue = {
    user,
    loading,
    isAdmin,
    adminCheckPending,
    isFirebaseConfigured,
    signIn,
    signOut,
    sendResetPassword,
    refreshAdminStatus,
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
