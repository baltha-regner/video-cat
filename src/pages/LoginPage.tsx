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

export function LoginPage() {
  const { user, loading, isFirebaseConfigured, signIn, sendResetPassword } = useAuth();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/admin';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState<string | null>(null);

  if (loading) {
    return (
      <main className="mx-auto flex max-w-md flex-col items-center justify-center px-4 py-20 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#E11D2E]" />
      </main>
    );
  }

  if (user) {
    return <Navigate to={redirectTo} replace />;
  }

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
      <div className="mb-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] transition-colors hover:border-[#1A0B0D]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver al portal
        </Link>
      </div>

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
            Acceso privado
          </span>
          <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-[#1A0B0D]">
            {resetMode ? 'Recuperar contraseña' : 'Modo Analista'}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[#2A1518]/65">
            {resetMode
              ? 'Ingresá el correo de tu cuenta autorizada para recibir el enlace de recuperación.'
              : 'Ingresá con tu cuenta autorizada para cargar, editar o eliminar partidos en tiempo real.'}
          </p>
        </div>

        {!isFirebaseConfigured ? (
          <div className="mt-6 space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-[#1A0B0D]">
            <p className="font-bold text-amber-900">
              Firebase todavía no está conectado en este entorno.
            </p>
            <ol className="list-decimal space-y-1.5 pl-4 leading-relaxed text-[#2A1518]/85">
              <li>Creá un proyecto gratis en Firebase Console con Firestore y Auth (Email/Password).</li>
              <li>
                Definí las variables <code className="font-mono-tech font-semibold">VITE_FIREBASE_*</code>{' '}
                en <code className="font-mono-tech font-semibold">.env.local</code> o en GitHub
                Actions Variables (<code className="font-mono-tech">Settings → Secrets and variables → Actions → Variables</code>).
              </li>
              <li>Creá tu usuario en Authentication y su documento en <code className="font-mono-tech font-semibold">admins/&lt;UID&gt;</code>.</li>
              <li>Desplegá las reglas de <code className="font-mono-tech font-semibold">firestore.rules</code>.</li>
            </ol>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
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
                  placeholder="analista@club.com"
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
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-[#E11D2E] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              {resetMode ? 'Enviar enlace de recuperación' : 'Ingresar al Modo Analista'}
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
        )}
      </section>

      <p className="mt-4 text-center text-[11px] text-[#2A1518]/55">
        Sin registro público. Las cuentas de analista se administran desde Firebase Console.
      </p>
    </main>
  );
}
