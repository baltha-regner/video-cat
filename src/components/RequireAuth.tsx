import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ArrowLeft, Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading, isAdmin, adminCheckPending, isFirebaseConfigured, profile } = useAuth();
  const location = useLocation();

  if (loading || adminCheckPending) {
    return (
      <main className="mx-auto flex max-w-md flex-col items-center justify-center px-4 py-20 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#E11D2E]" />
        <p className="mt-3 font-mono-tech text-xs uppercase tracking-wider text-[#2A1518]/70">
          Verificando sesión...
        </p>
      </main>
    );
  }

  if (!isFirebaseConfigured) {
    return (
      <main className="mx-auto max-w-lg px-4 py-12">
        <div className="bp-panel relative overflow-hidden rounded-xl p-6 text-center sm:p-8">
          <div className="absolute inset-x-0 top-0 h-1 bg-[#E11D2E]" />
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-amber-500/40 bg-amber-500/12 text-amber-800">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-[#1A0B0D]">
            Backend Firebase pendiente de conexión
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#2A1518]/75 sm:text-sm">
            Para proteger el panel de administración y guardar partidos en tiempo real, configurá las
            variables <code className="font-mono-tech font-semibold">VITE_FIREBASE_*</code> en tu
            entorno local o en GitHub Actions Variables.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link
              to="/login"
              className="rounded-md bg-[#E11D2E] px-4 py-2 text-xs font-bold text-white hover:bg-[#B91C1C]"
            >
              Ver pasos de conexión
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/20 bg-white px-4 py-2 text-xs font-semibold text-[#1A0B0D] hover:border-[#1A0B0D]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver al portal
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!isAdmin) {
    return (
      <main className="mx-auto max-w-lg px-4 py-12">
        <div className="bp-panel relative overflow-hidden rounded-xl p-6 text-center sm:p-8">
          <div className="absolute inset-x-0 top-0 h-1 bg-[#E11D2E]" />
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-amber-500/40 bg-amber-500/12 text-amber-800">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-[#1A0B0D]">
            Acceso exclusivo para administradores
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#2A1518]/75 sm:text-sm">
            Ingresaste como{' '}
            <strong className="text-[#1A0B0D]">
              {profile?.displayName || user.displayName || user.email}
            </strong>{' '}
            ({profile?.role || 'Entrenador'}). Podés dejar comentarios y conclusiones dentro de cada
            partido y clip, pero la gestión de equipos y partidos es solo para administradores.
          </p>
          <div className="mt-5 flex justify-center">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1A0B0D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3A1519]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver a los partidos
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
