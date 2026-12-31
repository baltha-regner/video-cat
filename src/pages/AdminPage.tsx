import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Calendar,
  Check,
  CheckCircle2,
  Clapperboard,
  Clock,
  Copy,
  Database,
  Download,
  Eye,
  KeyRound,
  Layers,
  LayoutList,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Star,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../config';
import { useAuth } from '../context/AuthContext';
import { useMatches } from '../context/MatchContext';
import { ResultBadge } from '../components/ResultBadge';
import { firebaseProjectId } from '../lib/firebase';
import { isValidSeasonYear, sortSeasonsDesc } from '../services/settingsService';
import { slugifyTeamId } from '../services/teamsService';
import {
  adminCreateUserAccount,
  adminDeleteUserProfile,
  adminUpdateUserProfile,
  subscribeAllUsers,
} from '../services/usersService';
import {
  USER_ROLES,
  type Match,
  type SeasonFilter,
  type TeamConfig,
  type TeamId,
  type UserProfile,
  type UserRole,
} from '../types';
import { formatMatchDate, getMatchResult, getMatchSeason } from '../utils/stats';
import { isPlaceholderUrl, parseYouTubeUrl } from '../utils/video';

type AdminTab = 'partidos' | 'equipos' | 'temporadas' | 'usuarios';
type TeamBranch = TeamConfig['branch'];

const BRANCHES: readonly TeamBranch[] = ['Damas', 'Caballeros', 'Formativas', 'Mixto'] as const;

const INPUT_CLS =
  'w-full rounded-md border border-[#1A0B0D]/20 bg-white px-3 py-2 text-sm text-[#1A0B0D] placeholder:text-[#2A1518]/35 focus:border-[#B91C1C] focus:outline-none';
const INPUT_MONO_CLS = `${INPUT_CLS} font-mono-tech`;
const LABEL_CLS =
  'mb-1 block font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/70';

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

interface TeamFormState {
  isNew: boolean;
  id: string;
  code: string;
  name: string;
  shortName: string;
  division: string;
  branch: TeamBranch;
  tournamentDefault: string;
  coach: string;
  order: number;
}

function createEmptyTeamForm(nextOrder: number): TeamFormState {
  return {
    isNew: true,
    id: '',
    code: `CAT-${String(nextOrder + 1).padStart(2, '0')}`,
    name: '',
    shortName: '',
    division: '',
    branch: 'Damas',
    tournamentDefault: 'Torneo Oficial',
    coach: '',
    order: nextOrder,
  };
}

export function AdminPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const activeTab: AdminTab =
    tabParam === 'equipos'
      ? 'equipos'
      : tabParam === 'temporadas'
        ? 'temporadas'
        : tabParam === 'usuarios'
          ? 'usuarios'
          : 'partidos';

  const flashMessage = (location.state as { flash?: string } | null)?.flash;

  const { user, isAdmin, adminCheckPending, refreshAdminStatus, signOut } = useAuth();
  const {
    allMatches,
    teams,
    teamsInFirestore,
    availableSeasons,
    configuredSeasons,
    defaultSeason,
    saveSeasonSettings,
    getTeamById,
    loadingMatches,
    syncError,
    openImportModal,
    exportAllMatchesJson,
    deleteMatch,
    duplicateMatch,
    saveTeam,
    deleteTeam,
    reorderTeams,
    seedSampleMatches,
  } = useMatches();

  const [seasonFilter, setSeasonFilter] = useState<SeasonFilter>('all');
  const [teamFilter, setTeamFilter] = useState<'all' | TeamId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [checkingAdmin, setCheckingAdmin] = useState(false);
  const [uidCopied, setUidCopied] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Team management state
  const [teamForm, setTeamForm] = useState<TeamFormState | null>(null);
  const [savingTeam, setSavingTeam] = useState(false);
  const [confirmDeleteTeamId, setConfirmDeleteTeamId] = useState<string | null>(null);
  const [busyTeamId, setBusyTeamId] = useState<string | null>(null);

  // Season management state
  const [newSeasonYear, setNewSeasonYear] = useState<string>(() => {
    const maxYear = availableSeasons.length > 0 ? Number(availableSeasons[0]) : 2026;
    return String(maxYear + 1);
  });
  const [savingSeason, setSavingSeason] = useState(false);

  // User management state
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState<boolean>(false);
  const [newUserDisplayName, setNewUserDisplayName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('Entrenador');
  const [creatingUser, setCreatingUser] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<{
    displayName: string;
    email: string;
    password: string;
    role: UserRole;
  } | null>(null);
  const [credsCopied, setCredsCopied] = useState(false);
  const [busyUserUid, setBusyUserUid] = useState<string | null>(null);
  const [confirmDeleteUserUid, setConfirmDeleteUserUid] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) {
      setUsers([]);
      return;
    }
    setLoadingUsers(true);
    const unsub = subscribeAllUsers(
      (list) => {
        setUsers(list);
        setLoadingUsers(false);
      },
      () => {
        setLoadingUsers(false);
      }
    );
    return () => unsub();
  }, [isAdmin]);

  const handleGeneratePassword = () => {
    const num = Math.floor(1000 + Math.random() * 9000);
    setNewUserPassword(`CAT-${num}`);
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setActionError(null);
    setActionSuccess(null);
    setCreatedCredentials(null);
    setCreatingUser(true);
    try {
      const created = await adminCreateUserAccount({
        displayName: newUserDisplayName,
        email: newUserEmail,
        password: newUserPassword,
        role: newUserRole,
      });
      setCreatedCredentials({
        displayName: created.displayName,
        email: created.email,
        password: newUserPassword,
        role: created.role,
      });
      setCredsCopied(false);
      setNewUserDisplayName('');
      setNewUserEmail('');
      setNewUserPassword('');
      setActionSuccess(`Usuario "${created.displayName}" creado correctamente.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo crear el usuario.');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleCopyCredentials = async () => {
    if (!createdCredentials) return;
    const text = [
      `Video CAT — Acceso para ${createdCredentials.displayName} (${createdCredentials.role})`,
      `Portal: https://baltha-regner.github.io/video-cat/`,
      `Usuario: ${createdCredentials.email}`,
      `Clave: ${createdCredentials.password}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCredsCopied(true);
      window.setTimeout(() => setCredsCopied(false), 3000);
    } catch {
      setCredsCopied(false);
    }
  };

  const handleUpdateUserRole = async (u: UserProfile, role: UserRole) => {
    if (!isAdmin) return;
    setBusyUserUid(u.uid);
    setActionError(null);
    try {
      await adminUpdateUserProfile({ ...u, role });
      setActionSuccess(`Rol de ${u.displayName} actualizado a ${role}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo actualizar el rol.');
    } finally {
      setBusyUserUid(null);
    }
  };

  const handleToggleUserCanComment = async (u: UserProfile) => {
    if (!isAdmin) return;
    setBusyUserUid(u.uid);
    setActionError(null);
    const nextAllowed = !(u.canComment !== false);
    try {
      await adminUpdateUserProfile({ ...u, canComment: nextAllowed });
      setActionSuccess(
        nextAllowed
          ? `Comentarios habilitados para ${u.displayName}.`
          : `Comentarios bloqueados para ${u.displayName}.`
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo actualizar el estado del usuario.'
      );
    } finally {
      setBusyUserUid(null);
    }
  };

  const handleToggleUserApproved = async (u: UserProfile, nextApproved?: boolean) => {
    if (!isAdmin) return;
    if (u.uid === user?.uid && isAdmin) return;
    setBusyUserUid(u.uid);
    setActionError(null);
    const target = typeof nextApproved === 'boolean' ? nextApproved : u.approved !== true;
    try {
      await adminUpdateUserProfile({ ...u, approved: target });
      setActionSuccess(
        target
          ? `Acceso aprobado para ${u.displayName}. Ya puede ingresar y ver los partidos.`
          : `Acceso bloqueado para ${u.displayName}.`
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo actualizar el acceso del usuario.'
      );
    } finally {
      setBusyUserUid(null);
    }
  };

  const handleDeleteUser = async (u: UserProfile) => {
    if (!isAdmin) return;
    if (u.uid === user?.uid && isAdmin) return;
    setBusyUserUid(u.uid);
    setActionError(null);
    try {
      await adminDeleteUserProfile(u.uid);
      setConfirmDeleteUserUid(null);
      setActionSuccess(`Perfil de "${u.displayName}" eliminado.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo eliminar el usuario.');
    } finally {
      setBusyUserUid(null);
    }
  };

  const pendingUsers = useMemo(
    () => users.filter((u) => u.approved !== true && !(u.uid === user?.uid && isAdmin)),
    [users, user?.uid, isAdmin]
  );

  const sortedUsers = useMemo(() => {
    return [...users].sort((a, b) => {
      const aPending = a.approved !== true && !(a.uid === user?.uid && isAdmin) ? 1 : 0;
      const bPending = b.approved !== true && !(b.uid === user?.uid && isAdmin) ? 1 : 0;
      if (aPending !== bPending) return bPending - aPending;
      return (b.createdAt ?? 0) - (a.createdAt ?? 0);
    });
  }, [users, user?.uid, isAdmin]);

  const matchCountsByTeam = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of allMatches) {
      map.set(m.teamId, (map.get(m.teamId) ?? 0) + 1);
    }
    return map;
  }, [allMatches]);

  const matchCountsBySeason = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of allMatches) {
      const y = getMatchSeason(m);
      map.set(y, (map.get(y) ?? 0) + 1);
    }
    return map;
  }, [allMatches]);

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allMatches.filter((m) => {
      if (seasonFilter !== 'all' && getMatchSeason(m) !== seasonFilter) return false;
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
  }, [allMatches, seasonFilter, teamFilter, searchQuery]);

  const switchTab = (tab: AdminTab) => {
    setActionError(null);
    setActionSuccess(null);
    if (tab === 'equipos') {
      setSearchParams({ tab: 'equipos' });
    } else if (tab === 'temporadas') {
      setSearchParams({ tab: 'temporadas' });
    } else if (tab === 'usuarios') {
      setSearchParams({ tab: 'usuarios' });
    } else {
      setSearchParams({});
    }
  };

  const handleAddSeason = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      setActionError('Necesitás permisos de administrador para gestionar temporadas.');
      return;
    }
    const year = newSeasonYear.trim();
    if (!isValidSeasonYear(year)) {
      setActionError('Ingresá un año válido de 4 dígitos (ej. 2027 o 2028).');
      return;
    }
    if (configuredSeasons.includes(year)) {
      setActionError(`La temporada ${year} ya existe.`);
      return;
    }
    setSavingSeason(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const nextSeasons = sortSeasonsDesc([...configuredSeasons, year]);
      await saveSeasonSettings({ seasons: nextSeasons, defaultSeason });
      setNewSeasonYear(String(Number(nextSeasons[0]) + 1));
      setActionSuccess(`Temporada ${year} agregada en Firebase.`);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo agregar la temporada.'
      );
    } finally {
      setSavingSeason(false);
    }
  };

  const handleSetDefaultSeason = async (year: string) => {
    if (!isAdmin) return;
    setSavingSeason(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const nextSeasons = sortSeasonsDesc([...configuredSeasons, year]);
      await saveSeasonSettings({ seasons: nextSeasons, defaultSeason: year });
      setActionSuccess(
        `Temporada ${year} establecida como predeterminada para entrenadores y jugadores.`
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo actualizar la temporada predeterminada.'
      );
    } finally {
      setSavingSeason(false);
    }
  };

  const handleRemoveSeason = async (year: string) => {
    if (!isAdmin) return;
    const count = matchCountsBySeason.get(year) ?? 0;
    if (count > 0) {
      setActionError(`No podés eliminar la temporada ${year} porque tiene ${count} partidos.`);
      return;
    }
    if (configuredSeasons.length <= 1) {
      setActionError('Debe quedar al menos una temporada configurada.');
      return;
    }
    setSavingSeason(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const nextSeasons = configuredSeasons.filter((s) => s !== year);
      const nextDefault = nextSeasons.includes(defaultSeason)
        ? defaultSeason
        : nextSeasons[0];
      await saveSeasonSettings({ seasons: nextSeasons, defaultSeason: nextDefault });
      setActionSuccess(`Temporada ${year} eliminada.`);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo eliminar la temporada.'
      );
    } finally {
      setSavingSeason(false);
    }
  };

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
      setActionError(err instanceof Error ? err.message : 'No se pudo duplicar el partido.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteMatch = async (matchId: string) => {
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
      setActionError(err instanceof Error ? err.message : 'No se pudo eliminar el partido.');
    } finally {
      setBusyId(null);
    }
  };

  const startCreateTeam = () => {
    setActionError(null);
    setActionSuccess(null);
    setConfirmDeleteTeamId(null);
    setTeamForm(createEmptyTeamForm(teams.length));
  };

  const startEditTeam = (team: TeamConfig, idx: number) => {
    setActionError(null);
    setActionSuccess(null);
    setConfirmDeleteTeamId(null);
    setTeamForm({
      isNew: false,
      id: team.id,
      code: team.code,
      name: team.name,
      shortName: team.shortName,
      division: team.division,
      branch: team.branch,
      tournamentDefault: team.tournamentDefault,
      coach: team.coach ?? '',
      order: typeof team.order === 'number' ? team.order : idx,
    });
  };

  const handleSaveTeam = async (e: FormEvent) => {
    e.preventDefault();
    if (!teamForm) return;
    if (!isAdmin) {
      setActionError('Necesitás permisos de administrador para guardar equipos.');
      return;
    }

    const name = teamForm.name.trim();
    const code = teamForm.code.trim();
    if (!name) {
      setActionError('Completá el nombre del equipo.');
      return;
    }
    if (!code) {
      setActionError('Completá el código del equipo (ej. CAT-01).');
      return;
    }

    let teamId = teamForm.id;
    if (teamForm.isNew) {
      const baseSlug = slugifyTeamId(name);
      const existingIds = new Set(teams.map((t) => t.id));
      let candidate = baseSlug;
      let suffix = 2;
      while (existingIds.has(candidate)) {
        candidate = `${baseSlug}-${suffix}`;
        suffix++;
      }
      teamId = candidate;
    }

    const payload: TeamConfig = {
      id: teamId,
      code,
      name,
      shortName: teamForm.shortName.trim() || name,
      division: teamForm.division.trim(),
      branch: teamForm.branch,
      tournamentDefault: teamForm.tournamentDefault.trim() || 'Torneo Oficial',
      coach: teamForm.coach.trim() || undefined,
      order: teamForm.order,
    };

    setSavingTeam(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      await saveTeam(payload);
      setTeamForm(null);
      setActionSuccess(
        teamForm.isNew
          ? `Equipo "${payload.name}" creado en Firebase.`
          : `Equipo "${payload.name}" actualizado en Firebase.`
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? `No se pudo guardar el equipo: ${err.message}`
          : 'No se pudo guardar el equipo en Firebase.'
      );
    } finally {
      setSavingTeam(false);
    }
  };

  const handleDeleteTeam = async (team: TeamConfig) => {
    if (!isAdmin) {
      setActionError('Necesitás permisos de administrador para eliminar equipos.');
      return;
    }
    setActionError(null);
    setActionSuccess(null);
    setBusyTeamId(team.id);
    try {
      await deleteTeam(team.id);
      setConfirmDeleteTeamId(null);
      if (teamForm?.id === team.id) setTeamForm(null);
      setActionSuccess(`Equipo "${team.name}" eliminado de Firebase.`);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo eliminar el equipo.'
      );
    } finally {
      setBusyTeamId(null);
    }
  };

  const handleMoveTeam = async (index: number, direction: -1 | 1) => {
    if (!isAdmin) return;
    const target = index + direction;
    if (target < 0 || target >= teams.length) return;
    const next = [...teams];
    [next[index], next[target]] = [next[target], next[index]];
    setActionError(null);
    setBusyTeamId(teams[index].id);
    try {
      await reorderTeams(next);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No se pudo cambiar el orden de los equipos.'
      );
    } finally {
      setBusyTeamId(null);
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
              Panel de Gestión
            </h1>
            <p className="mt-1 text-xs text-[#2A1518]/70 sm:text-sm">
              Todo lo que guardes acá se actualiza al instante en el celular de entrenadores y
              jugadores.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'partidos' ? (
              <>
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
              </>
            ) : activeTab === 'equipos' ? (
              <button
                type="button"
                disabled={!isAdmin}
                onClick={startCreateTeam}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#E11D2E] px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Nuevo equipo
              </button>
            ) : null}
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-[#1A0B0D]/10 pt-4">
          <button
            type="button"
            onClick={() => switchTab('partidos')}
            className={`inline-flex items-center gap-2 rounded-md border px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'partidos'
                ? 'border-[#1A0B0D] bg-[#1A0B0D] text-white'
                : 'border-[#1A0B0D]/15 bg-[#F8FAFC] text-[#2A1518]/75 hover:border-[#1A0B0D]/40 hover:text-[#1A0B0D]'
            }`}
          >
            <LayoutList className="h-3.5 w-3.5" />
            Partidos
            <span
              className={`rounded px-1.5 py-0.5 font-mono-tech text-[10px] ${
                activeTab === 'partidos' ? 'bg-white/15 text-[#FF7A82]' : 'bg-[#1A0B0D]/8 text-[#1A0B0D]'
              }`}
            >
              {allMatches.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('equipos')}
            className={`inline-flex items-center gap-2 rounded-md border px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'equipos'
                ? 'border-[#1A0B0D] bg-[#1A0B0D] text-white'
                : 'border-[#1A0B0D]/15 bg-[#F8FAFC] text-[#2A1518]/75 hover:border-[#1A0B0D]/40 hover:text-[#1A0B0D]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Equipos
            <span
              className={`rounded px-1.5 py-0.5 font-mono-tech text-[10px] ${
                activeTab === 'equipos' ? 'bg-white/15 text-[#FF7A82]' : 'bg-[#1A0B0D]/8 text-[#1A0B0D]'
              }`}
            >
              {teams.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('temporadas')}
            className={`inline-flex items-center gap-2 rounded-md border px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'temporadas'
                ? 'border-[#1A0B0D] bg-[#1A0B0D] text-white'
                : 'border-[#1A0B0D]/15 bg-[#F8FAFC] text-[#2A1518]/75 hover:border-[#1A0B0D]/40 hover:text-[#1A0B0D]'
            }`}
          >
            <Calendar className="h-3.5 w-3.5" />
            Temporadas
            <span
              className={`rounded px-1.5 py-0.5 font-mono-tech text-[10px] ${
                activeTab === 'temporadas' ? 'bg-white/15 text-[#FF7A82]' : 'bg-[#1A0B0D]/8 text-[#1A0B0D]'
              }`}
            >
              {configuredSeasons.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => switchTab('usuarios')}
            className={`inline-flex items-center gap-2 rounded-md border px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'usuarios'
                ? 'border-[#1A0B0D] bg-[#1A0B0D] text-white'
                : 'border-[#1A0B0D]/15 bg-[#F8FAFC] text-[#2A1518]/75 hover:border-[#1A0B0D]/40 hover:text-[#1A0B0D]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Usuarios
            <span
              className={`rounded px-1.5 py-0.5 font-mono-tech text-[10px] ${
                activeTab === 'usuarios' ? 'bg-white/15 text-[#FF7A82]' : 'bg-[#1A0B0D]/8 text-[#1A0B0D]'
              }`}
            >
              {users.length}
            </span>
            {pendingUsers.length > 0 && (
              <span className="rounded bg-amber-500 px-1.5 py-0.5 font-mono-tech text-[10px] font-bold text-white">
                {pendingUsers.length} pend.
              </span>
            )}
          </button>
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
            {teams.length} equipos · {allMatches.length} partidos · Predet. {defaultSeason}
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
                  o borrar equipos y partidos. En Firebase Console → Firestore Database, creá un
                  documento en la colección <code className="font-mono-tech font-semibold">admins</code>{' '}
                  con este ID exacto:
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
        {activeTab === 'partidos' && isAdmin && !loadingMatches && allMatches.length === 0 && (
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
        {flashMessage && activeTab === 'partidos' && (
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

      {/* TAB: PARTIDOS */}
      {activeTab === 'partidos' && (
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
                aria-label="Filtrar por temporada"
                value={seasonFilter}
                onChange={(e) => setSeasonFilter(e.target.value as SeasonFilter)}
                className="rounded-md border border-[#1A0B0D]/18 bg-white px-3 py-1.5 font-mono-tech text-xs font-semibold text-[#1A0B0D] focus:border-[#B91C1C] focus:outline-none"
              >
                <option value="all">Todas las temporadas</option>
                {availableSeasons.map((year) => (
                  <option key={year} value={year}>
                    Temporada {year}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por equipo"
                value={teamFilter}
                onChange={(e) => setTeamFilter(e.target.value as 'all' | TeamId)}
                className="rounded-md border border-[#1A0B0D]/18 bg-white px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] focus:border-[#B91C1C] focus:outline-none"
              >
                <option value="all">Todos los equipos</option>
                {teams.map((t) => (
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
                          <span className="rounded border border-[#E11D2E]/35 bg-[#E11D2E]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                            {getMatchSeason(match)}
                          </span>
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
                              onClick={() => handleDeleteMatch(match.id)}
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
      )}

      {/* TAB: EQUIPOS */}
      {activeTab === 'equipos' && (
        <section className="mt-7 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono-tech text-[11px] font-semibold uppercase tracking-widest text-[#B91C1C]">
                CATEGORÍAS DEL CLUB
              </p>
              <h2 className="text-lg font-extrabold tracking-tight text-[#1A0B0D]">
                Equipos ({teams.length})
              </h2>
              {!teamsInFirestore && (
                <p className="mt-0.5 text-xs text-[#2A1518]/65">
                  Mostrando equipos iniciales. Al guardar el primer cambio o crear uno nuevo, la
                  lista pasa a guardarse en Firebase.
                </p>
              )}
            </div>

            {!teamForm && (
              <button
                type="button"
                disabled={!isAdmin}
                onClick={startCreateTeam}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#E11D2E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Nuevo equipo
              </button>
            )}
          </div>

          {/* Inline Create / Edit Team Form */}
          {teamForm && (
            <form
              onSubmit={handleSaveTeam}
              className="bp-panel overflow-hidden rounded-xl border-2 border-[#E11D2E]/40"
            >
              <div className="flex items-center justify-between border-b border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#1A0B0D]">
                  {teamForm.isNew ? 'Crear nuevo equipo' : `Editar equipo · ${teamForm.name}`}
                </h3>
                <button
                  type="button"
                  onClick={() => setTeamForm(null)}
                  className="rounded p-1 text-[#2A1518]/60 hover:bg-[#1A0B0D]/8 hover:text-[#1A0B0D] cursor-pointer"
                  aria-label="Cancelar edición"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
                <div>
                  <label htmlFor="team-name" className={LABEL_CLS}>
                    Nombre del equipo *
                  </label>
                  <input
                    id="team-name"
                    type="text"
                    required
                    maxLength={80}
                    value={teamForm.name}
                    onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })}
                    placeholder="Primera Damas Blanca"
                    className={INPUT_CLS}
                  />
                </div>

                <div>
                  <label htmlFor="team-short" className={LABEL_CLS}>
                    Nombre corto
                  </label>
                  <input
                    id="team-short"
                    type="text"
                    maxLength={40}
                    value={teamForm.shortName}
                    onChange={(e) => setTeamForm({ ...teamForm, shortName: e.target.value })}
                    placeholder="1ª Damas Blanca"
                    className={INPUT_CLS}
                  />
                </div>

                <div>
                  <label htmlFor="team-code" className={LABEL_CLS}>
                    Código *
                  </label>
                  <input
                    id="team-code"
                    type="text"
                    required
                    maxLength={16}
                    value={teamForm.code}
                    onChange={(e) =>
                      setTeamForm({ ...teamForm, code: e.target.value.toUpperCase() })
                    }
                    placeholder="CAT-01"
                    className={INPUT_MONO_CLS}
                  />
                </div>

                <div>
                  <label htmlFor="team-branch" className={LABEL_CLS}>
                    Rama *
                  </label>
                  <select
                    id="team-branch"
                    value={teamForm.branch}
                    onChange={(e) =>
                      setTeamForm({ ...teamForm, branch: e.target.value as TeamBranch })
                    }
                    className={INPUT_CLS}
                  >
                    {BRANCHES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="team-division" className={LABEL_CLS}>
                    División / Categoría
                  </label>
                  <input
                    id="team-division"
                    type="text"
                    maxLength={100}
                    value={teamForm.division}
                    onChange={(e) => setTeamForm({ ...teamForm, division: e.target.value })}
                    placeholder="Plantel Superior · Damas A"
                    className={INPUT_CLS}
                  />
                </div>

                <div>
                  <label htmlFor="team-tournament" className={LABEL_CLS}>
                    Torneo por defecto
                  </label>
                  <input
                    id="team-tournament"
                    type="text"
                    maxLength={120}
                    value={teamForm.tournamentDefault}
                    onChange={(e) =>
                      setTeamForm({ ...teamForm, tournamentDefault: e.target.value })
                    }
                    placeholder="Torneo Oficial Damas A"
                    className={INPUT_CLS}
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-3">
                  <label htmlFor="team-coach" className={LABEL_CLS}>
                    Cuerpo técnico (opcional)
                  </label>
                  <input
                    id="team-coach"
                    type="text"
                    maxLength={100}
                    value={teamForm.coach}
                    onChange={(e) => setTeamForm({ ...teamForm, coach: e.target.value })}
                    placeholder="DT / PF / Ayudante"
                    className={INPUT_CLS}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-3 sm:px-5">
                <span className="font-mono-tech text-[11px] text-[#2A1518]/55">
                  ID:{' '}
                  {teamForm.isNew
                    ? teamForm.name.trim()
                      ? slugifyTeamId(teamForm.name)
                      : '(auto)'
                    : teamForm.id}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTeamForm(null)}
                    className="rounded-md border border-[#1A0B0D]/20 bg-white px-3.5 py-2 text-xs font-semibold text-[#1A0B0D] hover:bg-[#F4F6F8] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingTeam}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#E11D2E] px-4 py-2 text-xs font-bold text-white hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
                  >
                    {savingTeam ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Guardar equipo
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Teams List */}
          <div className="space-y-2.5">
            {teams.map((team, idx) => {
              const linkedMatches = matchCountsByTeam.get(team.id) ?? 0;
              const isConfirming = confirmDeleteTeamId === team.id;
              const isBusy = busyTeamId === team.id;

              return (
                <article
                  key={team.id}
                  className="bp-panel rounded-xl p-4 transition-colors hover:border-[#1A0B0D]/30"
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {/* Order Controls */}
                      <div className="flex shrink-0 flex-col gap-1">
                        <button
                          type="button"
                          disabled={!isAdmin || idx === 0 || isBusy}
                          onClick={() => handleMoveTeam(idx, -1)}
                          title="Subir"
                          className="rounded border border-[#1A0B0D]/15 bg-[#F8FAFC] p-1 text-[#1A0B0D] hover:border-[#1A0B0D] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={!isAdmin || idx === teams.length - 1 || isBusy}
                          onClick={() => handleMoveTeam(idx, 1)}
                          title="Bajar"
                          className="rounded border border-[#1A0B0D]/15 bg-[#F8FAFC] p-1 text-[#1A0B0D] hover:border-[#1A0B0D] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 font-mono-tech text-[11px]">
                          <span className="rounded bg-[#1A0B0D] px-1.5 py-0.5 text-[10px] font-bold text-[#FF7A82]">
                            {team.code}
                          </span>
                          <span className="rounded border border-[#1A0B0D]/12 bg-[#F8FAFC] px-1.5 py-0.5 text-[#1A0B0D]">
                            {team.branch}
                          </span>
                          <span className="text-[#2A1518]/65">
                            {linkedMatches}{' '}
                            {linkedMatches === 1 ? 'partido' : 'partidos'}
                          </span>
                        </div>

                        <h3 className="mt-1.5 text-base font-extrabold text-[#1A0B0D]">
                          {team.name}
                          {team.shortName && team.shortName !== team.name && (
                            <span className="ml-2 text-xs font-medium text-[#2A1518]/55">
                              ({team.shortName})
                            </span>
                          )}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#2A1518]/70">
                          {team.division || 'Sin división'} · Torneo:{' '}
                          <strong className="text-[#1A0B0D]">{team.tournamentDefault}</strong>
                          {team.coach ? ` · ${team.coach}` : ''}
                        </p>
                      </div>
                    </div>

                    {/* Row Actions */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <Link
                        to={`/equipo/${team.id}`}
                        className="inline-flex items-center gap-1 rounded-md border border-[#1A0B0D]/18 bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-[#1A0B0D] hover:border-[#1A0B0D]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Ver
                      </Link>
                      <button
                        type="button"
                        disabled={!isAdmin || isBusy}
                        onClick={() => startEditTeam(team, idx)}
                        className="inline-flex items-center gap-1 rounded-md bg-[#1A0B0D] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#3A1519] disabled:opacity-50 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5 text-[#FF7A82]" />
                        Editar
                      </button>

                      {isConfirming ? (
                        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-2 py-1">
                          {linkedMatches > 0 && (
                            <span className="text-[10px] font-semibold text-[#B91C1C]">
                              Tiene {linkedMatches} partidos (conservan sus datos)
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteTeam(team)}
                            className="inline-flex items-center gap-1 rounded bg-[#EF4444] px-2 py-0.5 text-[11px] font-bold text-white disabled:opacity-60 cursor-pointer"
                          >
                            {isBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                            ¿Confirmar?
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteTeamId(null)}
                            className="rounded border border-[#1A0B0D]/15 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1A0B0D] cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!isAdmin || isBusy}
                          onClick={() => setConfirmDeleteTeamId(team.id)}
                          title="Eliminar equipo"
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
        </section>
      )}

      {/* TAB: TEMPORADAS */}
      {activeTab === 'temporadas' && (
        <section className="mt-7 space-y-5">
          <div>
            <p className="font-mono-tech text-[11px] font-semibold uppercase tracking-widest text-[#B91C1C]">
              AÑOS Y TEMPORADAS
            </p>
            <h2 className="text-lg font-extrabold tracking-tight text-[#1A0B0D]">
              Temporadas ({configuredSeasons.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#2A1518]/65">
              Agregá el próximo año (ej. 2027, 2028) y elegí qué temporada ven los entrenadores por
              defecto al abrir Video CAT.
            </p>
          </div>

          {/* Add Season Mini Form */}
          <form
            onSubmit={handleAddSeason}
            className="bp-panel flex flex-col gap-3 rounded-xl p-4 sm:flex-row sm:items-end sm:p-5"
          >
            <div className="flex-1 sm:max-w-xs">
              <label htmlFor="new-season-year" className={LABEL_CLS}>
                Nuevo año / temporada
              </label>
              <input
                id="new-season-year"
                type="text"
                inputMode="numeric"
                maxLength={4}
                pattern="20[0-9]{2}"
                value={newSeasonYear}
                onChange={(e) => setNewSeasonYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="2027"
                className={INPUT_MONO_CLS}
              />
            </div>

            <button
              type="submit"
              disabled={!isAdmin || savingSeason}
              className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#E11D2E] px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
            >
              {savingSeason ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              Agregar temporada
            </button>
          </form>

          {/* Seasons List */}
          <div className="space-y-2.5">
            {availableSeasons.map((year) => {
              const count = matchCountsBySeason.get(year) ?? 0;
              const isDefault = year === defaultSeason;
              const isConfigured = configuredSeasons.includes(year);
              const canDelete = isConfigured && configuredSeasons.length > 1 && count === 0;

              return (
                <article
                  key={year}
                  className="bp-panel flex flex-col gap-3 rounded-xl p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tech text-lg font-extrabold text-[#1A0B0D]">
                        Temporada {year}
                      </span>
                      {isDefault && (
                        <span className="inline-flex items-center gap-1 rounded border border-[#22C55E]/40 bg-[#22C55E]/12 px-2 py-0.5 font-mono-tech text-[10px] font-bold uppercase text-[#15803D]">
                          <Star className="h-3 w-3 fill-current" />
                          Predeterminada
                        </span>
                      )}
                      {!isConfigured && (
                        <span className="rounded border border-amber-500/40 bg-amber-500/12 px-2 py-0.5 font-mono-tech text-[10px] font-semibold text-amber-800">
                          Detectada en partidos
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 font-mono-tech text-xs text-[#2A1518]/65">
                      {count} {count === 1 ? 'partido cargado' : 'partidos cargados'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!isDefault && (
                      <button
                        type="button"
                        disabled={!isAdmin || savingSeason}
                        onClick={() => handleSetDefaultSeason(year)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/20 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] transition-colors hover:border-[#E11D2E] hover:text-[#B91C1C] disabled:opacity-50 cursor-pointer"
                      >
                        <Star className="h-3.5 w-3.5" />
                        Definir como predeterminada
                      </button>
                    )}

                    {canDelete && (
                      <button
                        type="button"
                        disabled={!isAdmin || savingSeason}
                        onClick={() => handleRemoveSeason(year)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#EF4444]/35 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#EF4444]/10 disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Eliminar
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* ==================== TAB: USUARIOS ==================== */}
      {activeTab === 'usuarios' && (
        <section className="mt-5 space-y-5">
          {/* Pending Approvals Highlight */}
          {pendingUsers.length > 0 && (
            <div className="overflow-hidden rounded-xl border-2 border-amber-500/50 bg-amber-500/10">
              <div className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/15 px-4 py-3">
                <Clock className="h-4 w-4 text-amber-900" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-amber-950">
                  Solicitudes pendientes de aprobación ({pendingUsers.length})
                </h2>
              </div>
              <div className="divide-y divide-amber-500/20">
                {pendingUsers.map((u) => {
                  const busy = busyUserUid === u.uid;
                  const initial = u.displayName.trim().slice(0, 1).toUpperCase() || 'U';
                  return (
                    <article
                      key={`pending-${u.uid}`}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {u.photoURL ? (
                          <img
                            src={u.photoURL}
                            alt={u.displayName}
                            referrerPolicy="no-referrer"
                            className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-amber-700/20"
                          />
                        ) : (
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-900 font-mono-tech text-xs font-bold text-white">
                            {initial}
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-[#1A0B0D]">
                              {u.displayName}
                            </span>
                            <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono-tech text-[9px] font-semibold uppercase text-amber-950">
                              {u.provider === 'google' ? 'Google' : 'Correo'}
                            </span>
                          </div>
                          <p className="truncate font-mono-tech text-[11px] text-[#2A1518]/75">
                            {u.email}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy || !isAdmin}
                          onClick={() => void handleToggleUserApproved(u, true)}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#15803D] px-3 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#166534] disabled:opacity-50 cursor-pointer"
                        >
                          {busy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Aprobar acceso
                        </button>
                        <button
                          type="button"
                          disabled={busy || !isAdmin}
                          onClick={() => void handleDeleteUser(u)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#EF4444]/40 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] transition-colors hover:bg-[#EF4444]/10 disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Rechazar
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {/* Create User Card */}
          <div className="bp-panel overflow-hidden rounded-xl">
            <div className="flex items-center gap-2 border-b border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-3">
              <span className="flex h-6 w-6 items-center justify-center rounded border border-[#1A0B0D]/15 bg-[#1A0B0D] text-[#FF7A82]">
                <UserPlus className="h-3.5 w-3.5" />
              </span>
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#1A0B0D]">
                  Generar usuario para entrenador / jugador
                </h2>
                <p className="text-[11px] text-[#2A1518]/60">
                  Las cuentas que creás acá entran directo. Tu sesión de administrador no se cierra.
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleCreateUser(e)} className="space-y-4 p-4 sm:p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label htmlFor="usr-name" className={LABEL_CLS}>
                    Nombre y apellido *
                  </label>
                  <input
                    id="usr-name"
                    type="text"
                    required
                    value={newUserDisplayName}
                    onChange={(e) => setNewUserDisplayName(e.target.value)}
                    placeholder="DT Juan Pérez"
                    className={INPUT_CLS}
                  />
                </div>

                <div>
                  <label htmlFor="usr-email" className={LABEL_CLS}>
                    Correo electrónico *
                  </label>
                  <input
                    id="usr-email"
                    type="email"
                    required
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    placeholder="juan.perez@club.com"
                    className={INPUT_CLS}
                  />
                </div>

                <div>
                  <label htmlFor="usr-pass" className={LABEL_CLS}>
                    Contraseña (mín. 6) *
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="usr-pass"
                      type="text"
                      required
                      minLength={6}
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      placeholder="CAT-4829"
                      className={INPUT_MONO_CLS}
                    />
                    <button
                      type="button"
                      onClick={handleGeneratePassword}
                      title="Generar contraseña aleatoria"
                      className="shrink-0 rounded-md border border-[#1A0B0D]/20 bg-[#F8FAFC] px-2.5 text-xs font-semibold text-[#1A0B0D] hover:border-[#1A0B0D] cursor-pointer"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="usr-role" className={LABEL_CLS}>
                    Rol
                  </label>
                  <select
                    id="usr-role"
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                    className={INPUT_CLS}
                  >
                    {USER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-[#2A1518]/60">
                  Quienes ingresen con <strong>Google</strong> quedan en estado{' '}
                  <strong>pendiente</strong> hasta que los apruebes desde arriba o desde la lista.
                </p>
                <button
                  type="submit"
                  disabled={!isAdmin || creatingUser}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#E11D2E] px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
                >
                  {creatingUser ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <UserPlus className="h-3.5 w-3.5" />
                  )}
                  Crear usuario
                </button>
              </div>
            </form>

            {createdCredentials && (
              <div className="mx-4 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 p-3.5 text-xs sm:mx-5 sm:mb-5">
                <div className="space-y-0.5">
                  <p className="font-bold text-[#15803D]">
                    Acceso listo para {createdCredentials.displayName} ({createdCredentials.role})
                  </p>
                  <p className="font-mono-tech text-[11px] text-[#1A0B0D]">
                    {createdCredentials.email} · Clave:{' '}
                    <strong>{createdCredentials.password}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyCredentials()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#15803D] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#166534] cursor-pointer"
                >
                  {credsCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar acceso para WhatsApp
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Registered Users List */}
          <div className="bp-panel overflow-hidden rounded-xl">
            <div className="flex items-center justify-between border-b border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#1A0B0D]">
                Usuarios registrados ({users.length})
              </h2>
            </div>

            {loadingUsers ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-[#2A1518]/60">
                <Loader2 className="h-4 w-4 animate-spin text-[#E11D2E]" />
                Cargando usuarios...
              </div>
            ) : users.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#2A1518]/60">
                Todavía no hay usuarios registrados. Creá uno arriba o ingresá con Google.
              </div>
            ) : (
              <div className="divide-y divide-[#1A0B0D]/10">
                {sortedUsers.map((u) => {
                  const busy = busyUserUid === u.uid;
                  const isOwnAdmin = u.uid === user?.uid && isAdmin;
                  const isApprovedUser = isOwnAdmin || u.approved === true;
                  const canComment = u.canComment !== false;
                  const isConfirmingDelete = confirmDeleteUserUid === u.uid;
                  const initial = u.displayName.trim().slice(0, 1).toUpperCase() || 'U';
                  return (
                    <article
                      key={u.uid}
                      className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {u.photoURL ? (
                          <img
                            src={u.photoURL}
                            alt={u.displayName}
                            referrerPolicy="no-referrer"
                            className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-[#1A0B0D]/10"
                          />
                        ) : (
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1A0B0D] font-mono-tech text-xs font-bold text-[#FF7A82]">
                            {initial}
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-[#1A0B0D]">
                              {u.displayName}
                            </span>
                            <span className="rounded border border-[#1A0B0D]/12 bg-[#F8FAFC] px-1.5 py-0.5 font-mono-tech text-[9px] font-semibold uppercase text-[#2A1518]/65">
                              {u.provider === 'google' ? 'Google' : 'Correo'}
                            </span>
                            {isOwnAdmin ? (
                              <span className="rounded border border-[#1A0B0D]/20 bg-[#1A0B0D] px-1.5 py-0.5 font-mono-tech text-[9px] font-bold uppercase text-[#FF7A82]">
                                Admin
                              </span>
                            ) : isApprovedUser ? (
                              <span className="rounded border border-[#22C55E]/40 bg-[#22C55E]/12 px-1.5 py-0.5 font-mono-tech text-[9px] font-bold uppercase text-[#15803D]">
                                Acceso activo
                              </span>
                            ) : (
                              <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono-tech text-[9px] font-bold uppercase text-amber-900">
                                Pendiente
                              </span>
                            )}
                          </div>
                          <p className="truncate font-mono-tech text-[11px] text-[#2A1518]/60">
                            {u.email}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Rol de ${u.displayName}`}
                          value={u.role}
                          disabled={busy || !isAdmin}
                          onChange={(e) =>
                            void handleUpdateUserRole(u, e.target.value as UserRole)
                          }
                          className="rounded-md border border-[#1A0B0D]/20 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1A0B0D] focus:border-[#B91C1C] focus:outline-none disabled:opacity-50"
                        >
                          {USER_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={busy || !isAdmin || isOwnAdmin}
                          onClick={() => void handleToggleUserApproved(u)}
                          title={
                            isOwnAdmin
                              ? 'Tu cuenta de administrador siempre tiene acceso'
                              : undefined
                          }
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                            isApprovedUser
                              ? 'border-[#22C55E]/40 bg-[#22C55E]/12 text-[#15803D] hover:bg-[#22C55E]/20'
                              : 'border-amber-500/50 bg-amber-500/15 text-amber-950 hover:bg-[#15803D] hover:border-[#15803D] hover:text-white'
                          }`}
                        >
                          {isApprovedUser ? (
                            <>
                              <ShieldCheck className="h-3.5 w-3.5" />
                              Acceso: Habilitado
                            </>
                          ) : (
                            <>
                              <ShieldOff className="h-3.5 w-3.5" />
                              Aprobar acceso
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={busy || !isAdmin}
                          onClick={() => void handleToggleUserCanComment(u)}
                          className={`rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                            canComment
                              ? 'border-[#22C55E]/40 bg-[#22C55E]/12 text-[#15803D] hover:bg-[#22C55E]/20'
                              : 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#B91C1C] hover:bg-[#EF4444]/20'
                          }`}
                        >
                          {canComment ? 'Comentarios: Habilitado' : 'Comentarios: Bloqueado'}
                        </button>

                        {!isOwnAdmin &&
                          (isConfirmingDelete ? (
                            <div className="inline-flex items-center gap-1 rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-2 py-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDeleteUser(u)}
                                className="inline-flex items-center gap-1 rounded bg-[#EF4444] px-2 py-0.5 text-[11px] font-bold text-white disabled:opacity-60 cursor-pointer"
                              >
                                {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                                ¿Confirmar?
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmDeleteUserUid(null)}
                                className="rounded border border-[#1A0B0D]/15 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1A0B0D] cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={busy || !isAdmin}
                              onClick={() => setConfirmDeleteUserUid(u.uid)}
                              title={`Eliminar perfil de ${u.displayName}`}
                              className="inline-flex items-center gap-1 rounded-md border border-[#EF4444]/35 bg-white px-2 py-1.5 text-[11px] font-semibold text-[#B91C1C] hover:bg-[#EF4444]/10 disabled:opacity-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ))}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
