import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { APP_CONFIG } from '../config';
import { useAuth } from '../context/AuthContext';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function LoginPage() {
  const {
    user,
    isAdmin,
    loading,
    adminCheckPending,
    isFirebaseConfigured,
    signIn,
    signInWithGoogle,
    sendResetPassword,
  } = useAuth();
  const location = useLocation();
  const explicitFrom = (location.state as { from?: string } | null)?.from;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState<string | null>(null);

  if (loading || adminCheckPending) {
    return (
      <main className="mx-auto flex max-w-md flex-col items-center justify-center px-4 py-20 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#E11D2E]" />
      </main>
    );
  }

  if (user) {
    const redirectTo = explicitFrom || (isAdmin ? '/admin' : '/');
    return <Navigate to={redirectTo} replace />;
  }

  const handleGoogleSignIn = async () => {
    setError(null);
    setResetSent(null);
    setGoogleSubmitting(true);
    const res = await signInWithGoogle();
    setGoogleSubmitting(false);
    if (!res.ok) {
      setError(res.error);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetSent(null);

    if (resetMode) {
      setSubmitting(true);
      const res = await sendResetPassword(email);
      setSubmitting(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setResetSent(
        `Si ${email.trim()} tiene una cuenta registrada, te enviamos un correo para restablecer la contraseña.`
      );
      return;
    }

    if (!email.trim() || !password) {
      setError('Completá tu correo electrónico y contraseña.');
      return;
    }

    setSubmitting(true);
    const res = await signIn(email, password);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error);
    }
  };

  return (
    <main className="mx-auto max-w-md px-4 py-10 sm:py-16">
      {!isFirebaseConfigured && (
        <div className="mb-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] transition-colors hover:border-[#1A0B0D]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver al portal
          </Link>
        </div>
      )}

      <section className="bp-panel relative overflow-hidden rounded-xl p-6 sm:p-8">
        <div className="absolute inset-x-0 top-0 h-1 bg-[#E11D2E]" />

        <div className="flex flex-col items-center text-center">
          <img
            src={`${import.meta.env.BASE_URL}escudo.png`}
            alt={`Escudo ${APP_CONFIG.clubName}`}
            className="h-16 w-auto object-contain drop-shadow-xs"
          />
          <span className="mt-3 inline-flex items-center gap-1.5 rounded border border-[#E11D2E]/40 bg-[#E11D2E]/10 px-2.5 py-0.5 font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#B91C1C]">
            <Lock className="h-3 w-3" />
            Acceso Club
          </span>
          <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-[#1A0B0D]">
            {resetMode ? 'Recuperar contraseña' : `Ingresar a ${APP_CONFIG.appName}`}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[#2A1518]/65">
            {resetMode
              ? 'Ingresá el correo de tu cuenta para recibir el enlace de recuperación.'
              : 'Portal privado del club. Entrá con tu usuario y clave asignados, o solicitá acceso con Google (requiere aprobación del administrador).'}
          </p>
        </div>

        {!isFirebaseConfigured ? (
          <div className="mt-6 space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-[#1A0B0D]">
            <p className="font-bold text-amber-900">
              Firebase todavía no está conectado en este entorno.
            </p>
            <p className="leading-relaxed text-[#2A1518]/85">
              Definí las variables <code className="font-mono-tech font-semibold">VITE_FIREBASE_*</code>{' '}
              en <code className="font-mono-tech font-semibold">.env.local</code> o en GitHub
              Actions Variables.
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {!resetMode && (
              <>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={googleSubmitting || submitting}
                  className="flex w-full items-center justify-center gap-2.5 rounded-md border border-[#1A0B0D]/20 bg-white px-4 py-2.5 text-sm font-bold text-[#1A0B0D] shadow-xs transition-colors hover:border-[#1A0B0D] hover:bg-[#F8FAFC] disabled:opacity-60 cursor-pointer"
                >
                  {googleSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#E11D2E]" />
                  ) : (
                    <GoogleIcon />
                  )}
                  Continuar con Google
                </button>

                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t border-[#1A0B0D]/12" />
                  <span className="mx-3 font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/45">
                    o con correo y contraseña
                  </span>
                  <div className="flex-grow border-t border-[#1A0B0D]/12" />
                </div>
              </>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1 block font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/70"
                >
                  Correo electrónico
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#2A1518]/40" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="entrenador@club.com"
                    className="w-full rounded-md border border-[#1A0B0D]/20 bg-white py-2.5 pr-3 pl-9 text-sm text-[#1A0B0D] placeholder:text-[#2A1518]/35 focus:border-[#B91C1C] focus:outline-none"
                  />
                </div>
              </div>

              {!resetMode && (
                <div>
                  <label
                    htmlFor="login-password"
                    className="mb-1 block font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/70"
                  >
                    Contraseña
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#2A1518]/40" />
                    <input
                      id="login-password"
                      type="password"
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-md border border-[#1A0B0D]/20 bg-white py-2.5 pr-3 pl-9 text-sm text-[#1A0B0D] placeholder:text-[#2A1518]/35 focus:border-[#B91C1C] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-[#B91C1C]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {resetSent && (
                <div className="flex items-start gap-2 rounded-md border border-[#22C55E]/40 bg-[#22C55E]/12 p-3 text-xs text-[#15803D]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{resetSent}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || googleSubmitting}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#E11D2E] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                {resetMode ? 'Enviar enlace de recuperación' : 'Ingresar con correo'}
              </button>

              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setResetMode((v) => !v);
                    setError(null);
                    setResetSent(null);
                  }}
                  className="text-xs font-semibold text-[#B91C1C] hover:underline cursor-pointer"
                >
                  {resetMode ? 'Volver a iniciar sesión' : '¿Olvidaste tu contraseña?'}
                </button>
              </div>
            </form>
          </div>
        )}
      </section>

      <p className="mt-4 text-center text-[11px] text-[#2A1518]/55">
        ¿Todavía no tenés acceso? Pedile tu usuario al analista del club o ingresá con Google para
        quedar pendiente de aprobación.
      </p>
    </main>
  );
}
