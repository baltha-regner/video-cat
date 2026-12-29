import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
  Eye,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { APP_CONFIG, getTeamById } from '../config';
import { useMatches } from '../context/MatchContext';
import { ResultBadge } from '../components/ResultBadge';
import type { Match, TeamId } from '../types';
import {
  clearGitHubToken,
  fetchLatestMatchesFromGitHub,
  getSavedGitHubToken,
  publishMatchesToGitHub,
  saveGitHubToken,
  verifyGitHubToken,
  type PublishResult,
} from '../utils/githubPublish';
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

  const {
    matches,
    hasUnsavedChanges,
    isPublishedPendingBuild,
    localMatchCount,
    openImportModal,
    exportAllMatchesJson,
    deleteMatch,
    duplicateMatch,
    replaceAllMatches,
    markPublished,
    discardDraft,
  } = useMatches();

  const [teamFilter, setTeamFilter] = useState<'all' | TeamId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // GitHub token & publishing state
  const [savedToken, setSavedToken] = useState<string>(() => getSavedGitHubToken());
  const [tokenDraft, setTokenDraft] = useState<string>(() => getSavedGitHubToken());
  const [tokenPanelOpen, setTokenPanelOpen] = useState<boolean>(() => !getSavedGitHubToken());
  const [verifying, setVerifying] = useState(false);
  const [tokenMsg, setTokenMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [publishing, setPublishing] = useState(false);
  const [publishResult, setPublishResult] = useState<PublishResult | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [syncSuccess, setSyncSuccess] = useState<string | null>(null);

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

  const handleSaveAndVerifyToken = async () => {
    const trimmed = tokenDraft.trim();
    if (!trimmed) {
      setTokenMsg({ type: 'err', text: 'Pegá el token de GitHub antes de guardar.' });
      return;
    }
    setVerifying(true);
    setTokenMsg(null);
    const res = await verifyGitHubToken(trimmed, APP_CONFIG.github);
    setVerifying(false);
    if (!res.ok) {
      setTokenMsg({ type: 'err', text: res.error });
      return;
    }
    saveGitHubToken(trimmed);
    setSavedToken(trimmed);
    setTokenMsg({
      type: 'ok',
      text: `Conectado correctamente a ${res.repoFullName}. Ya podés publicar cambios en 1 clic.`,
    });
  };

  const handleTestSavedToken = async () => {
    if (!savedToken) return;
    setVerifying(true);
    setTokenMsg(null);
    const res = await verifyGitHubToken(savedToken, APP_CONFIG.github);
    setVerifying(false);
    if (!res.ok) {
      setTokenMsg({ type: 'err', text: res.error });
      return;
    }
    setTokenMsg({
      type: 'ok',
      text: `Conexión activa con ${res.repoFullName}.`,
    });
  };

  const handleDisconnectToken = () => {
    clearGitHubToken();
    setSavedToken('');
    setTokenDraft('');
    setTokenMsg({ type: 'ok', text: 'Token eliminado de este navegador.' });
  };

  const handlePublish = async () => {
    setActionError(null);
    setPublishResult(null);
    setSyncSuccess(null);

    if (!savedToken) {
      setTokenPanelOpen(true);
      setActionError(
        'Configurá tu token de GitHub abajo para publicar los cambios directo en la web.'
      );
      return;
    }

    setPublishing(true);
    try {
      const res = await publishMatchesToGitHub(
        matches,
        savedToken,
        APP_CONFIG.github,
        `data: actualizar partidos desde Video CAT (${matches.length} partidos)`
      );
      markPublished(matches);
      setPublishResult(res);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudieron publicar los cambios en GitHub.'
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleSyncFromGitHub = async () => {
    setActionError(null);
    setSyncSuccess(null);
    setPublishResult(null);
    setSyncing(true);
    try {
      const { matches: latest } = await fetchLatestMatchesFromGitHub(
        APP_CONFIG.github,
        savedToken || undefined
      );
      replaceAllMatches(latest, 'published');
      setSyncSuccess(`Sincronizado desde GitHub (${latest.length} partidos cargados).`);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo sincronizar desde GitHub.'
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleDuplicate = (matchId: string) => {
    const cloned = duplicateMatch(matchId);
    if (cloned) {
      navigate(`/admin/editar/${cloned.id}`);
    }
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

        <span className="font-mono-tech text-[11px] text-[#2A1518]/60">
          {APP_CONFIG.github.owner}/{APP_CONFIG.github.repo} ({APP_CONFIG.github.branch})
        </span>
      </div>

      {/* Header Panel */}
      <section className="bp-panel relative overflow-hidden rounded-xl p-5 sm:p-6">
        <div className="absolute inset-x-0 top-0 h-1 bg-[#E11D2E]" />
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="font-mono-tech text-[11px] font-semibold uppercase tracking-widest text-[#B91C1C]">
              PANEL SIN CÓDIGO
            </p>
            <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-[#1A0B0D] sm:text-3xl">
              Gestión de Partidos
            </h1>
            <p className="mt-1 text-xs text-[#2A1518]/70 sm:text-sm">
              Agregá, editá, duplicá o eliminá partidos desde el navegador y publicalos en 1 clic
              en la web del club.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/admin/nuevo"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#E11D2E] px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#B91C1C]"
            >
              <Plus className="h-4 w-4" />
              Nuevo partido
            </Link>
            <button
              type="button"
              onClick={() => openImportModal(teamFilter === 'all' ? undefined : teamFilter)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D] bg-[#1A0B0D] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#3A1519] cursor-pointer"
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
              Exportar JSON
            </button>
          </div>
        </div>
      </section>

      {/* Flash message from editor */}
      {flashMessage && (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#E11D2E]/35 bg-[#E11D2E]/8 px-4 py-3 text-xs font-semibold text-[#1A0B0D]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#B91C1C]" />
          <span>{flashMessage}</span>
        </div>
      )}

      {/* Publishing & GitHub Sync Panel */}
      <section className="mt-5 space-y-3">
        {/* Status Banner */}
        {hasUnsavedChanges ? (
          <div className="flex flex-col gap-3 rounded-xl border-2 border-[#E11D2E]/50 bg-[#E11D2E]/8 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" />
              <div>
                <p className="text-sm font-extrabold text-[#1A0B0D]">
                  Hay cambios locales sin publicar en la web
                  {localMatchCount > 0 ? ` (${localMatchCount})` : ''}.
                </p>
                <p className="text-xs text-[#2A1518]/75">
                  Tus cambios se ven en este navegador. Publicalos para que todos los entrenadores
                  y jugadores vean la versión actualizada.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {confirmDiscard ? (
                <div className="inline-flex items-center gap-1.5 rounded-md border border-[#EF4444]/40 bg-white px-2.5 py-1.5 text-xs">
                  <span className="font-semibold text-[#B91C1C]">¿Descartar todo?</span>
                  <button
                    type="button"
                    onClick={() => {
                      discardDraft();
                      setConfirmDiscard(false);
                    }}
                    className="rounded bg-[#EF4444] px-2 py-0.5 font-bold text-white cursor-pointer"
                  >
                    Sí
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(false)}
                    className="rounded border border-[#1A0B0D]/20 px-2 py-0.5 font-semibold text-[#1A0B0D] cursor-pointer"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDiscard(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/20 bg-white px-3 py-2 text-xs font-semibold text-[#1A0B0D] hover:border-[#EF4444] hover:text-[#B91C1C] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Descartar borrador
                </button>
              )}

              <button
                type="button"
                onClick={handlePublish}
                disabled={publishing}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#E11D2E] px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
              >
                {publishing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Rocket className="h-3.5 w-3.5" />
                )}
                Publicar cambios en la web
              </button>
            </div>
          </div>
        ) : isPublishedPendingBuild ? (
          <div className="flex flex-col gap-3 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-[#15803D]">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="text-sm font-bold">
                  Cambios publicados en GitHub.
                </p>
                <p className="text-xs text-[#15803D]/90">
                  La web pública se actualiza automáticamente en ~30 segundos.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSyncFromGitHub}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#22C55E]/40 bg-white px-3 py-1.5 text-xs font-semibold text-[#15803D] hover:bg-[#22C55E]/10 cursor-pointer"
            >
              {syncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Sincronizar desde GitHub
            </button>
          </div>
        ) : (
          <div className="bp-surface flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-[#2A1518]/80">
              <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
              <span>
                Sincronizado con la versión publicada ({matches.length} partidos).
              </span>
            </div>
            <button
              type="button"
              onClick={handleSyncFromGitHub}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/20 bg-white px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] hover:border-[#1A0B0D] cursor-pointer"
            >
              {syncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Sincronizar desde GitHub
            </button>
          </div>
        )}

        {/* Action Feedback */}
        {actionError && (
          <div className="flex items-start gap-2 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3.5 text-xs font-medium text-[#B91C1C]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {syncSuccess && (
          <div className="flex items-center gap-2 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 p-3.5 text-xs font-semibold text-[#15803D]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{syncSuccess}</span>
          </div>
        )}

        {publishResult && (
          <div className="rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/12 p-4 text-xs text-[#15803D]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold">
                Publicación enviada (commit {publishResult.commitSha.slice(0, 7)})
              </span>
              <div className="flex flex-wrap items-center gap-3 font-semibold">
                <a
                  href={publishResult.commitUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 underline"
                >
                  Ver commit
                  <ExternalLink className="h-3 w-3" />
                </a>
                <a
                  href={publishResult.actionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 underline"
                >
                  Ver GitHub Actions
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          </div>
        )}

        {/* Collapsible GitHub Token Card */}
        <div className="bp-panel overflow-hidden rounded-xl">
          <button
            type="button"
            onClick={() => setTokenPanelOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-2 bg-[#F8FAFC] px-4 py-3 text-left hover:bg-[#F4F6F8] cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded border border-[#1A0B0D]/15 bg-[#1A0B0D] text-[#FF7A82]">
                <KeyRound className="h-3.5 w-3.5" />
              </span>
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#1A0B0D]">
                  Configuración de publicación (GitHub Token)
                </h2>
                <p className="font-mono-tech text-[11px] text-[#2A1518]/65">
                  {savedToken
                    ? `Conectado a ${APP_CONFIG.github.owner}/${APP_CONFIG.github.repo}`
                    : 'Sin configurar · Necesario solo para publicar directo en la web'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`hidden rounded border px-2 py-0.5 font-mono-tech text-[10px] font-semibold uppercase sm:inline-block ${
                  savedToken
                    ? 'border-[#22C55E]/40 bg-[#22C55E]/12 text-[#15803D]'
                    : 'border-amber-500/40 bg-amber-500/12 text-amber-800'
                }`}
              >
                {savedToken ? 'Conectado' : 'Pendiente'}
              </span>
              {tokenPanelOpen ? (
                <ChevronUp className="h-4 w-4 text-[#1A0B0D]/60" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#1A0B0D]/60" />
              )}
            </div>
          </button>

          {tokenPanelOpen && (
            <div className="space-y-4 border-t border-[#1A0B0D]/12 p-4 sm:p-5">
              <div className="rounded-lg border border-[#1A0B0D]/12 bg-[#F8FAFC] p-3.5 text-xs leading-relaxed text-[#2A1518]/85">
                <p className="font-bold text-[#1A0B0D]">
                  Configuración única (toma 1 minuto) en{' '}
                  <a
                    href="https://github.com/settings/personal-access-tokens/new"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#B91C1C] underline"
                  >
                    GitHub Fine-grained tokens
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  :
                </p>
                <ol className="mt-2 list-decimal space-y-1 pl-5">
                  <li>
                    Elegí <strong>Only select repositories</strong> →{' '}
                    <code className="font-mono-tech font-semibold">{APP_CONFIG.github.repo}</code>.
                  </li>
                  <li>
                    En <strong>Repository permissions</strong>, poné{' '}
                    <strong>Contents → Read and write</strong>.
                  </li>
                  <li>
                    Generá el token, pegalo abajo y tocá <strong>Guardar y probar</strong>. (Se
                    guarda solo en este navegador.)
                  </li>
                </ol>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="password"
                  value={tokenDraft}
                  onChange={(e) => setTokenDraft(e.target.value)}
                  placeholder="github_pat_..."
                  autoComplete="off"
                  className="flex-1 rounded-md border border-[#1A0B0D]/20 bg-white px-3 py-2 font-mono-tech text-xs text-[#1A0B0D] placeholder:text-[#2A1518]/35 focus:border-[#B91C1C] focus:outline-none"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleSaveAndVerifyToken}
                    disabled={verifying}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#1A0B0D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#3A1519] disabled:opacity-60 cursor-pointer"
                  >
                    {verifying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Guardar y probar
                  </button>
                  {savedToken && (
                    <>
                      <button
                        type="button"
                        onClick={handleTestSavedToken}
                        disabled={verifying}
                        className="rounded-md border border-[#1A0B0D]/20 bg-white px-3 py-2 text-xs font-semibold text-[#1A0B0D] hover:border-[#1A0B0D] cursor-pointer"
                      >
                        Probar conexión
                      </button>
                      <button
                        type="button"
                        onClick={handleDisconnectToken}
                        className="rounded-md border border-[#EF4444]/35 bg-white px-3 py-2 text-xs font-semibold text-[#B91C1C] hover:bg-[#EF4444]/10 cursor-pointer"
                      >
                        Desconectar
                      </button>
                    </>
                  )}
                </div>
              </div>

              {tokenMsg && (
                <div
                  className={`flex items-start gap-2 rounded-md border p-2.5 text-xs ${
                    tokenMsg.type === 'ok'
                      ? 'border-[#22C55E]/40 bg-[#22C55E]/10 text-[#15803D]'
                      : 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#B91C1C]'
                  }`}
                >
                  {tokenMsg.type === 'ok' ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{tokenMsg.text}</span>
                </div>
              )}
            </div>
          )}
        </div>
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

        {filteredMatches.length === 0 ? (
          <div className="bp-panel rounded-xl border-dashed p-10 text-center">
            <p className="text-sm font-semibold text-[#1A0B0D]">
              No hay partidos para mostrar con ese filtro.
            </p>
            <Link
              to={teamFilter === 'all' ? '/admin/nuevo' : `/admin/nuevo/${teamFilter}`}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#E11D2E] px-4 py-2 text-xs font-bold text-white hover:bg-[#B91C1C]"
            >
              <Plus className="h-3.5 w-3.5" />
              Cargar partido
            </Link>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredMatches.map((match) => {
              const team = getTeamById(match.teamId);
              const result = getMatchResult(match);
              const videoBadge = getVideoBadge(match);
              const isConfirmingDelete = confirmDeleteId === match.id;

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
                        {match.source === 'local' && (
                          <span className="rounded border border-[#E11D2E]/40 bg-[#E11D2E]/12 px-1.5 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                            BORRADOR
                          </span>
                        )}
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
                        className="inline-flex items-center gap-1 rounded-md bg-[#1A0B0D] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#3A1519]"
                      >
                        <Pencil className="h-3.5 w-3.5 text-[#FF7A82]" />
                        Editar
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(match.id)}
                        title="Duplicar partido"
                        className="inline-flex items-center gap-1 rounded-md border border-[#1A0B0D]/18 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1A0B0D] hover:border-[#1A0B0D] cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Duplicar</span>
                      </button>

                      {isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-1 rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-2 py-1">
                          <button
                            type="button"
                            onClick={() => {
                              deleteMatch(match.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded bg-[#EF4444] px-2 py-0.5 text-[11px] font-bold text-white cursor-pointer"
                          >
                            ¿Confirmar?
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1A0B0D] border border-[#1A0B0D]/15 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(match.id)}
                          title="Eliminar partido"
                          className="inline-flex items-center gap-1 rounded-md border border-[#EF4444]/35 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#EF4444]/10 cursor-pointer"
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
