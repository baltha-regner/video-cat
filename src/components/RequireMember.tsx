import { useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Clock, Loader2, LogOut, RefreshCw } from 'lucide-react';
import { APP_CONFIG } from '../config';
import { useAuth } from '../context/AuthContext';

export function RequireMember({ children }: { children: ReactNode }) {
  const {
    user,
    profile,
    loading,
    isApproved,
    adminCheckPending,
    isFirebaseConfigured,
    refreshAdminStatus,
    signOut,
  } = useAuth();
  const location = useLocation();
  const [checking, setChecking] = useState(false);

  if (!isFirebaseConfigured) {
    return <>{children}</>;
  }

  if (loading || adminCheckPending) {
    return (
      <main className="mx-auto flex max-w-md flex-col items-center justify-center px-4 py-20 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#E11D2E]" />
        <p className="mt-3 font-mono-tech text-xs uppercase tracking-wider text-[#2A1518]/70">
          Verificando acceso...
        </p>
      </main>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!isApproved) {
    const displayName =
      profile?.displayName || user.displayName || user.email?.split('@')[0] || 'Usuario';
    const avatarPhoto = profile?.photoURL || user.photoURL || '';
    const initial = displayName.trim().slice(0, 1).toUpperCase() || 'U';

    const handleCheckStatus = async () => {
      setChecking(true);
      try {
        await refreshAdminStatus();
      } finally {
        setChecking(false);
      }
    };

    return (
      <main className="mx-auto max-w-md px-4 py-12 sm:py-16">
        <section className="bp-panel relative overflow-hidden rounded-xl p-6 text-center sm:p-8">
          <div className="absolute inset-x-0 top-0 h-1 bg-[#E11D2E]" />

          <img
            src={`${import.meta.env.BASE_URL}escudo.png`}
            alt={`Escudo ${APP_CONFIG.clubName}`}
            className="mx-auto h-14 w-auto object-contain drop-shadow-xs"
          />

          <div className="mt-3 inline-flex items-center gap-1.5 rounded border border-amber-500/40 bg-amber-500/12 px-2.5 py-0.5 font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-amber-900">
            <Clock className="h-3 w-3" />
            Acceso restringido
          </div>

          <h1 className="mt-3 text-xl font-extrabold tracking-tight text-[#1A0B0D] sm:text-2xl">
            Acceso pendiente de aprobación
          </h1>

          <div className="mx-auto mt-4 flex max-w-xs items-center gap-3 rounded-lg border border-[#1A0B0D]/12 bg-[#F8FAFC] p-3 text-left">
            {avatarPhoto ? (
              <img
                src={avatarPhoto}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-[#1A0B0D]/10"
              />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1A0B0D] font-mono-tech text-xs font-bold text-[#FF7A82]">
                {initial}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[#1A0B0D]">{displayName}</p>
              <p className="truncate font-mono-tech text-[11px] text-[#2A1518]/65">
                {profile?.email || user.email}
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-[#2A1518]/75 sm:text-sm">
            Tu cuenta ya quedó registrada, pero el administrador del club debe aprobar tu acceso
            en <strong className="text-[#1A0B0D]">Admin → Usuarios</strong> antes de que puedas ver
            los partidos, videos y comentarios.
          </p>

          <p className="mt-2 text-[11px] text-[#2A1518]/55">
            Apenas te aprueben, esta pantalla se desbloquea automáticamente.
          </p>

          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => void handleCheckStatus()}
              disabled={checking}
              className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#E11D2E] px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
            >
              {checking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Verificar estado
            </button>

            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#1A0B0D]/20 bg-white px-4 py-2 text-xs font-semibold text-[#1A0B0D] transition-colors hover:border-[#1A0B0D] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5 text-[#B91C1C]" />
              Cerrar sesión
            </button>
          </div>
        </section>
      </main>
    );
  }

  return <>{children}</>;
}
