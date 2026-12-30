import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clapperboard,
  Copy,
  Database,
  Download,
  Eye,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { APP_CONFIG, getTeamById } from '../config';
import { useAuth } from '../context/AuthContext';
import { useMatches } from '../context/MatchContext';
import { ResultBadge } from '../components/ResultBadge';
import { firebaseProjectId } from '../lib/firebase';
import type { Match, TeamId } from '../types';
import { formatMatchDate, getMatchResult } from '../utils/stats';
import { isPlaceholderUrl, parseYouTubeUrl } from '../utils/video';

function getVideoBadge(match: Match): { label: string; cls: string } {
  const url = match.video.youtubeUrl || match.video.youtubePlaylistUrl || '';
  if (!url.trim()) {
    return {
      label: 'Sin video',
      cls: 'border-[#1A0B0D]/15 bg-[#1A0B0D]/6 text-[#2A1518]/60',
    };
  }
  if (isPlaceholderUrl(url)) {
    return {
      label: 'Placeholder',
      cls: 'border-amber-500/35 bg-amber-500/12 text-amber-800',
    };
  }
  const parsed = parseYouTubeUrl(url);
  if (parsed.kind !== 'none') {
    return {
      label: 'YT listo',
      cls: 'border-[#22C55E]/35 bg-[#22C55E]/12 text-[#15803D]',
    };
  }
  return {
    label: 'Revisar URL',
    cls: 'border-[#EF4444]/35 bg-[#EF4444]/10 text-[#B91C1C]',
  };
}

export function AdminPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const flashMessage = (location.state as { flash?: string } | null)?.flash;

  const { user, isAdmin, adminCheckPending, refreshAdminStatus, signOut } = useAuth();
  const {
    matches,
    loadingMatches,
    syncError,
    openImportModal,
    exportAllMatchesJson,
    deleteMatch,
    duplicateMatch,
    seedSampleMatches,
  } = useMatches();

  const [teamFilter, setTeamFilter] = useState<'all' | TeamId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [checkingAdmin, setCheckingAdmin] = useState(false);
  const [uidCopied, setUidCopied] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return matches.filter((m) => {
      if (teamFilter !== 'all' && m.teamId !== teamFilter) return false;
      if (
        q &&
        !m.opponent.toLowerCase().includes(q) &&
        !m.tournament.toLowerCase().includes(q) &&
        !m.round.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [matches, teamFilter, searchQuery]);

  const handleCopyUid = async () => {
    if (!user?.uid) return;
    try {
      await navigator.clipboard.writeText(user.uid);
      setUidCopied(true);
      setTimeout(() => setUidCopied(false), 2000);
    } catch {
      // ignore clipboard errors silently
    }
  };

  const handleVerifyAdmin = async () => {
    setCheckingAdmin(true);
    setActionError(null);
    setActionSuccess(null);
    const ok = await refreshAdminStatus();
    setCheckingAdmin(false);
    if (ok) {
      setActionSuccess('Permisos de administrador confirmados.');
    } else {
      setActionError(
        'Todavía no aparece tu documento en la colección admins/{UID} de Firestore.'
      );
    }
  };

  const handleSeedSamples = async () => {
    if (!isAdmin) return;
    setActionError(null);
    setActionSuccess(null);
    setSeeding(true);
    try {
      const count = await seedSampleMatches();
      setActionSuccess(
        `Se cargaron ${count} partidos de ejemplo en Firestore. Ya están visibles en todo el portal.`
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? `Error al cargar ejemplos: ${err.message}`
          : 'No se pudieron cargar los partidos de ejemplo.'
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleDuplicate = async (matchId: string) => {
    if (!isAdmin) {
      setActionError('Necesitás permisos de administrador para duplicar partidos.');
      return;
    }
    setActionError(null);
    setBusyId(matchId);
    try {
      const cloned = await duplicateMatch(matchId);
      if (cloned) {
        navigate(`/admin/editar/${cloned.id}`);
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo duplicar el partido.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (matchId: string) => {
    if (!isAdmin) {
      setActionError('Necesitás permisos de administrador para eliminar partidos.');
      return;
    }
    setActionError(null);
    setActionSuccess(null);
    setBusyId(matchId);
    try {
      await deleteMatch(matchId);
      setConfirmDeleteId(null);
      setActionSuccess('Partido eliminado de Firebase en tiempo real.');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo eliminar el partido.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Top Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] transition-colors hover:border-[#1A0B0D]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver al portal
        </Link>

        <div className="flex items-center gap-2">
          {firebaseProjectId && (
            <span className="hidden rounded border border-[#1A0B0D]/12 bg-white px-2 py-1 font-mono-tech text-[11px] text-[#2A1518]/65 sm:inline-block">
              Proyecto: {firebaseProjectId}
            </span>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] hover:border-[#B91C1C] hover:text-[#B91C1C] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Cerrar sesión
          </button>
        </div>
      </div>

      {/* Header Panel */}
      <section className="bp-panel relative overflow-hidden rounded-xl p-5 sm:p-6">
        <div className="absolute inset-x-0 top-0 h-1 bg-[#E11D2E]" />
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="font-mono-tech text-[11px] font-semibold uppercase tracking-widest text-[#B91C1C]">
              MODO ANALISTA · TIEMPO REAL
            </p>
            <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-[#1A0B0D] sm:text-3xl">
              Gestión de Partidos
            </h1>
            <p className="mt-1 text-xs text-[#2A1518]/70 sm:text-sm">
              Todo lo que guardes acá se actualiza al instante en el celular de entrenadores y
              jugadores, sin publicar ni sincronizar nada.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/admin/nuevo"
              className={`inline-flex items-center gap-1.5 rounded-md bg-[#E11D2E] px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#B91C1C] ${
                !isAdmin ? 'pointer-events-none opacity-50' : ''
              }`}
            >
              <Plus className="h-4 w-4" />
              Nuevo partido
            </Link>
            <button
              type="button"
              disabled={!isAdmin}
              onClick={() => openImportModal(teamFilter === 'all' ? undefined : teamFilter)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D] bg-[#1A0B0D] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#3A1519] disabled:opacity-50 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 text-[#FF7A82]" />
              Importar JSON
            </button>
            <button
              type="button"
              onClick={exportAllMatchesJson}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/20 bg-white px-3.5 py-2 text-xs font-semibold text-[#1A0B0D] transition-colors hover:border-[#1A0B0D] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar respaldo
            </button>
          </div>
        </div>
      </section>

      {/* Backend Connection Status Bar */}
      <section className="mt-5 space-y-3">
        <div className="bp-surface flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#22C55E]/40 bg-[#22C55E]/12 px-2.5 py-0.5 font-mono-tech text-[11px] font-semibold text-[#15803D]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
              Conectado a Firebase en tiempo real
            </span>
            <span className="text-[#2A1518]/70">
              Sesión: <strong className="text-[#1A0B0D]">{user?.email}</strong>
            </span>
          </div>

          <span className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] text-[#2A1518]/65">
            <Database className="h-3.5 w-3.5 text-[#B91C1C]" />
            {matches.length} {matches.length === 1 ? 'partido' : 'partidos'}
          </span>
        </div>

        {/* Non-admin UID warning banner */}
        {!adminCheckPending && !isAdmin && user && (
          <div className="rounded-xl border-2 border-amber-500/50 bg-amber-500/10 p-4 text-xs text-[#1A0B0D]">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" />
              <div className="min-w-0 flex-1 space-y-2">
                <p className="text-sm font-extrabold text-amber-950">
                  Falta autorizar tu cuenta como administrador en Firestore
                </p>
                <p className="leading-relaxed text-[#2A1518]/85">
                  Por seguridad, solo los UIDs registrados en la colección{' '}
                  <code className="font-mono-tech font-semibold">admins</code> pueden crear, editar
                  o borrar partidos. En Firebase Console → Firestore Database, creá un documento
                  en la colección <code className="font-mono-tech font-semibold">admins</code> con
                  este ID exacto:
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="break-all rounded border border-amber-500/40 bg-white px-2.5 py-1.5 font-mono-tech text-xs font-bold text-[#1A0B0D]">
                    {user.uid}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyUid}
                    className="inline-flex items-center gap-1 rounded-md border border-[#1A0B0D]/20 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1A0B0D] hover:border-[#1A0B0D] cursor-pointer"
                  >
                    {uidCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#15803D]" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copiar UID
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleVerifyAdmin}
                    disabled={checkingAdmin}
                    className="inline-flex items-center gap-1 rounded-md bg-[#1A0B0D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3A1519] disabled:opacity-60 cursor-pointer"
                  >
                    {checkingAdmin ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Verificar permisos
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Seed sample matches banner when DB is empty */}
        {isAdmin && !loadingMatches && matches.length === 0 && (
          <div className="flex flex-col gap-3 rounded-xl border border-[#E11D2E]/35 bg-[#E11D2E]/8 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" />
              <div>
                <p className="text-sm font-extrabold text-[#1A0B0D]">
                  Tu base de datos Firestore está vacía
                </p>
                <p className="text-xs text-[#2A1518]/75">
                  Podés empezar cargando un partido nuevo o importar los 4 partidos de ejemplo
                  incluidos en Video CAT.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSeedSamples}
              disabled={seeding}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#E11D2E] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
            >
              {seeding ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Cargar los 4 partidos de ejemplo
            </button>
          </div>
        )}

        {/* Flash & Action Feedback */}
        {flashMessage && (
          <div className="flex items-center gap-2 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 px-4 py-3 text-xs font-semibold text-[#15803D]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{flashMessage}</span>
          </div>
        )}

        {actionSuccess && (
          <div className="flex items-center gap-2 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 px-4 py-3 text-xs font-semibold text-[#15803D]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{actionSuccess}</span>
          </div>
        )}

        {(syncError || actionError) && (
          <div className="flex items-start gap-2 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3.5 text-xs font-medium text-[#B91C1C]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{actionError ?? syncError}</span>
          </div>
        )}
      </section>

      {/* Matches List Manager */}
      <section className="mt-7">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono-tech text-[11px] font-semibold uppercase tracking-widest text-[#B91C1C]">
              BASE DE DATOS
            </p>
            <h2 className="text-lg font-extrabold tracking-tight text-[#1A0B0D]">
              Todos los partidos ({filteredMatches.length})
            </h2>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <select
              aria-label="Filtrar por equipo"
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value as 'all' | TeamId)}
              className="rounded-md border border-[#1A0B0D]/18 bg-white px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] focus:border-[#B91C1C] focus:outline-none"
            >
              <option value="all">Todos los equipos</option>
              {APP_CONFIG.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} · {t.name}
                </option>
              ))}
            </select>

            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#2A1518]/45" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar rival o torneo..."
                className="w-full rounded-md border border-[#1A0B0D]/18 bg-white py-1.5 pr-3 pl-8 text-xs text-[#1A0B0D] placeholder:text-[#2A1518]/40 focus:border-[#B91C1C] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {loadingMatches ? (
          <div className="bp-panel flex flex-col items-center justify-center rounded-xl p-10 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#E11D2E]" />
            <p className="mt-2 font-mono-tech text-xs text-[#2A1518]/65">
              Cargando partidos desde Firebase...
            </p>
          </div>
        ) : filteredMatches.length === 0 ? (
          <div className="bp-panel rounded-xl border-dashed p-10 text-center">
            <p className="text-sm font-semibold text-[#1A0B0D]">
              No hay partidos para mostrar con ese filtro.
            </p>
            {isAdmin && (
              <Link
                to={teamFilter === 'all' ? '/admin/nuevo' : `/admin/nuevo/${teamFilter}`}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#E11D2E] px-4 py-2 text-xs font-bold text-white hover:bg-[#B91C1C]"
              >
                <Plus className="h-3.5 w-3.5" />
                Cargar partido
              </Link>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredMatches.map((match) => {
              const team = getTeamById(match.teamId);
              const result = getMatchResult(match);
              const videoBadge = getVideoBadge(match);
              const isConfirmingDelete = confirmDeleteId === match.id;
              const isBusy = busyId === match.id;

              return (
                <article
                  key={match.id}
                  className="bp-panel rounded-xl p-4 transition-colors hover:border-[#1A0B0D]/30"
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    {/* Info */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 font-mono-tech text-[11px]">
                        <span className="rounded bg-[#1A0B0D] px-1.5 py-0.5 text-[10px] font-bold text-[#FF7A82]">
                          {team?.shortName ?? match.teamId}
                        </span>
                        <span className="font-semibold text-[#1A0B0D]">
                          {formatMatchDate(match.date)}
                        </span>
                        <span className="text-[#2A1518]/45">·</span>
                        <span className="text-[#2A1518]/70">{match.tournament}</span>
                        <span className="rounded border border-[#1A0B0D]/12 bg-[#F8FAFC] px-1.5 py-0.5 text-[#1A0B0D]">
                          {match.round}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-2.5">
                        <h3 className="text-base font-extrabold text-[#1A0B0D]">
                          {APP_CONFIG.clubShort}{' '}
                          <span className="mx-1 font-mono-tech">
                            {match.score.cat} - {match.score.rival}
                          </span>{' '}
                          {match.opponent}
                        </h3>
                        <ResultBadge result={result} compact />
                        <span
                          className={`rounded border px-2 py-0.5 font-mono-tech text-[10px] font-semibold ${videoBadge.cls}`}
                        >
                          {videoBadge.label}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded border border-[#1A0B0D]/12 bg-[#F8FAFC] px-2 py-0.5 font-mono-tech text-[10px] font-semibold text-[#1A0B0D]">
                          <Clapperboard className="h-3 w-3 text-[#B91C1C]" />
                          {match.clips.length} clips
                        </span>
                      </div>
                    </div>

                    {/* Row Actions */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <Link
                        to={`/equipo/${match.teamId}/partido/${match.id}`}
                        className="inline-flex items-center gap-1 rounded-md border border-[#1A0B0D]/18 bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-[#1A0B0D] hover:border-[#1A0B0D]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Ver
                      </Link>
                      <Link
                        to={`/admin/editar/${match.id}`}
                        className={`inline-flex items-center gap-1 rounded-md bg-[#1A0B0D] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#3A1519] ${
                          !isAdmin ? 'pointer-events-none opacity-50' : ''
                        }`}
                      >
                        <Pencil className="h-3.5 w-3.5 text-[#FF7A82]" />
                        Editar
                      </Link>
                      <button
                        type="button"
                        disabled={!isAdmin || isBusy}
                        onClick={() => handleDuplicate(match.id)}
                        title="Duplicar partido"
                        className="inline-flex items-center gap-1 rounded-md border border-[#1A0B0D]/18 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1A0B0D] hover:border-[#1A0B0D] disabled:opacity-50 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span className="hidden sm:inline">Duplicar</span>
                      </button>

                      {isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-1 rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-2 py-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(match.id)}
                            className="inline-flex items-center gap-1 rounded bg-[#EF4444] px-2 py-0.5 text-[11px] font-bold text-white disabled:opacity-60 cursor-pointer"
                          >
                            {isBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                            ¿Confirmar?
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded border border-[#1A0B0D]/15 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1A0B0D] cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!isAdmin || isBusy}
                          onClick={() => setConfirmDeleteId(match.id)}
                          title="Eliminar partido"
                          className="inline-flex items-center gap-1 rounded-md border border-[#EF4444]/35 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#EF4444]/10 disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Eliminar</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
