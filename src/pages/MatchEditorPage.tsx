import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Clapperboard,
  Clock,
  Compass,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Flame,
  Info,
  Loader2,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../config';
import { HeatmapEditor } from '../components/HeatmapEditor';
import { useAuth } from '../context/AuthContext';
import { useMatches } from '../context/MatchContext';
import { sanitizeHeatmap } from '../utils/heatmap';
import {
  type AnalystNote,
  type Match,
  type TeamId,
  type VenueType,
  type VideoClip,
} from '../types';
import {
  normalizeExternalUrl,
  serializeMatchForFirestore,
  translateFirestoreError,
} from '../services/matchesService';
import {
  computeMatchStatsFromClips,
  MAX_IMPORT_CLIPS,
  parseClipsFile,
  reparseExcelSheet,
  reparseTabularClips,
  shiftClipsTimestamps,
  type ClipColumnMapping,
  type DerivedMatchStats,
  type ParsedClipImport,
} from '../utils/clipsImporter';
import { formatPercent, getMatchSeason } from '../utils/stats';
import { formatSeconds, isPlaceholderUrl, parseYouTubeUrl } from '../utils/video';

function createEmptyMatch(
  defaultTeamId: TeamId | undefined,
  availableTeams: { id: TeamId; tournamentDefault: string }[],
  targetSeason: string
): Match {
  const team =
    availableTeams.find((t) => t.id === defaultTeamId) ??
    availableTeams[0] ??
    APP_CONFIG.teams[0];
  const todayIso = new Date().toISOString().slice(0, 10);
  const season = /^20\d{2}$/.test(targetSeason) ? targetSeason : todayIso.slice(0, 4);
  const date = todayIso.startsWith(season) ? todayIso : `${season}-01-01`;
  const rand = Math.random().toString(36).slice(2, 6);
  return {
    id: `cat-${team.id.slice(0, 6)}-${date}-${rand}`,
    teamId: team.id,
    season,
    date,
    tournament: team.tournamentDefault,
    round: 'Fecha 1',
    opponent: '',
    opponentShort: '',
    venueType: 'Local',
    venue: 'Cancha Sintética CAT',
    score: { cat: 0, rival: 0 },
    quarters: [
      { quarter: 'Q1', cat: 0, rival: 0 },
      { quarter: 'Q2', cat: 0, rival: 0 },
      { quarter: 'Q3', cat: 0, rival: 0 },
      { quarter: 'Q4', cat: 0, rival: 0 },
    ],
    stats: {
      cat: {
        circleEntries: 0,
        shotsOnGoal: 0,
        penaltyCorners: { converted: 0, total: 0 },
        possessionPct: 50,
        recoveries: 0,
        cards: { green: 0, yellow: 0, red: 0 },
      },
      rival: {
        circleEntries: 0,
        shotsOnGoal: 0,
        penaltyCorners: { converted: 0, total: 0 },
        possessionPct: 50,
        recoveries: 0,
        cards: { green: 0, yellow: 0, red: 0 },
      },
    },
    video: {
      youtubeUrl: '',
      youtubePlaylistUrl: '',
      driveFolderUrl: '',
      label: 'Cámara Táctica Alta',
    },
    clips: [],
    analystNotes: [],
    analyst: 'Área Videoanálisis CAT',
    cortestatsVersion: '2.4',
    source: 'local',
  };
}

function toNum(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

const INPUT_CLS =
  'w-full rounded-md border border-[#1A0B0D]/20 bg-white px-3 py-2 text-sm text-[#1A0B0D] placeholder:text-[#2A1518]/35 focus:border-[#B91C1C] focus:outline-none';
const INPUT_MONO_CLS = `${INPUT_CLS} font-mono-tech`;
const LABEL_CLS =
  'mb-1 block font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/70';

export function MatchEditorPage() {
  const navigate = useNavigate();
  const { teamId: routeTeamId, matchId: routeMatchId } = useParams<{
    teamId?: string;
    matchId?: string;
  }>();
  const {
    teams,
    availableSeasons,
    defaultSeason,
    selectedSeason,
    loadingMatches,
    getTeamById,
    getMatchById,
    saveMatch,
  } = useMatches();
  const { isAdmin } = useAuth();

  const isEditing = Boolean(routeMatchId);
  const existingMatch = routeMatchId ? getMatchById(routeMatchId) : undefined;
  const initialNewSeason = selectedSeason !== 'all' ? selectedSeason : defaultSeason;
  const hydratedMatchIdRef = useRef<string | null>(existingMatch?.id ?? null);

  const [draft, setDraft] = useState<Match>(() => {
    if (existingMatch) {
      const cloned = JSON.parse(JSON.stringify(existingMatch)) as Match;
      cloned.season = getMatchSeason(cloned);
      return cloned;
    }
    return createEmptyMatch(routeTeamId as TeamId | undefined, teams, initialNewSeason);
  });

  const seasonOptions = useMemo(() => {
    const set = new Set<string>(availableSeasons);
    if (draft.season && /^20\d{2}$/.test(draft.season)) set.add(draft.season);
    if (/^20\d{2}/.test(draft.date)) set.add(draft.date.slice(0, 4));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [availableSeasons, draft.season, draft.date]);

  // Automatic clip importer states
  const clipFileInputRef = useRef<HTMLInputElement>(null);
  const [stagedImport, setStagedImport] = useState<ParsedClipImport | null>(null);
  const [selectedImportTeams, setSelectedImportTeams] = useState<Set<string>>(new Set());
  const [selectedImportCategories, setSelectedImportCategories] = useState<Set<string>>(
    new Set()
  );
  const [importOffsetSeconds, setImportOffsetSeconds] = useState<number>(0);
  const [importingClips, setImportingClips] = useState<boolean>(false);
  const [clipImportError, setClipImportError] = useState<string | null>(null);
  const [clipFeedback, setClipFeedback] = useState<string | null>(null);
  const [isDraggingClips, setIsDraggingClips] = useState<boolean>(false);
  const [bulkShiftSeconds, setBulkShiftSeconds] = useState<number>(0);
  const [confirmClearClips, setConfirmClearClips] = useState<boolean>(false);
  const [showColumnMapper, setShowColumnMapper] = useState<boolean>(false);
  const [syncStatsOnImport, setSyncStatsOnImport] = useState<boolean>(true);

  const [error, setError] = useState<string | null>(null);
  const [debugInfo, setDebugInfo] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const hasSO = draft.quarters.some((q) => q.quarter === 'SO');

  const ytVideoStatus = useMemo(() => {
    const url = draft.video.youtubeUrl?.trim() ?? '';
    if (!url) return { label: 'Sin configurar', cls: 'bg-[#1A0B0D]/8 text-[#2A1518]/60' };
    if (isPlaceholderUrl(url))
      return { label: 'Placeholder', cls: 'bg-amber-500/15 text-amber-800 border-amber-500/35' };
    const parsed = parseYouTubeUrl(url);
    if (parsed.kind === 'video' || parsed.kind === 'playlist') {
      return {
        label: 'Enlace YouTube válido',
        cls: 'bg-[#22C55E]/14 text-[#15803D] border-[#22C55E]/35',
      };
    }
    return {
      label: 'URL no reconocida',
      cls: 'bg-[#EF4444]/12 text-[#B91C1C] border-[#EF4444]/35',
    };
  }, [draft.video.youtubeUrl]);

  const ytPlaylistStatus = useMemo(() => {
    const url = draft.video.youtubePlaylistUrl?.trim() ?? '';
    if (!url) return { label: 'Sin configurar', cls: 'bg-[#1A0B0D]/8 text-[#2A1518]/60' };
    if (isPlaceholderUrl(url))
      return { label: 'Placeholder', cls: 'bg-amber-500/15 text-amber-800 border-amber-500/35' };
    const parsed = parseYouTubeUrl(url);
    if (parsed.kind === 'playlist' || parsed.playlistId) {
      return {
        label: 'Playlist válida',
        cls: 'bg-[#22C55E]/14 text-[#15803D] border-[#22C55E]/35',
      };
    }
    return {
      label: 'URL no reconocida',
      cls: 'bg-[#EF4444]/12 text-[#B91C1C] border-[#EF4444]/35',
    };
  }, [draft.video.youtubePlaylistUrl]);

  // Hydrate editor form when navigating directly to /admin/editar/:matchId while Firestore loads
  useEffect(() => {
    if (!isEditing || !existingMatch) return;
    if (hydratedMatchIdRef.current === existingMatch.id) return;
    hydratedMatchIdRef.current = existingMatch.id;
    const cloned = JSON.parse(JSON.stringify(existingMatch)) as Match;
    cloned.season = getMatchSeason(cloned);
    setDraft(cloned);
  }, [isEditing, existingMatch]);

  if (isEditing && loadingMatches && !existingMatch) {
    return (
      <main className="mx-auto flex max-w-md flex-col items-center justify-center px-4 py-20 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#E11D2E]" />
        <p className="mt-3 font-mono-tech text-xs uppercase tracking-wider text-[#2A1518]/70">
          Cargando partido...
        </p>
      </main>
    );
  }

  if (isEditing && !existingMatch) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 text-center">
        <div className="bp-panel rounded-xl p-8">
          <p className="font-mono-tech text-xs uppercase text-[#EF4444]">Error 404</p>
          <h1 className="mt-2 text-xl font-bold text-[#1A0B0D]">Partido no encontrado</h1>
          <p className="mt-2 text-sm text-[#2A1518]/65">
            No encontramos el partido que querés editar.
          </p>
          <Link
            to="/admin"
            className="mt-5 inline-flex items-center gap-1.5 rounded-md bg-[#1A0B0D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#3A1519]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver al panel
          </Link>
        </div>
      </main>
    );
  }

  const updateQuarter = (index: number, side: 'cat' | 'rival', value: number) => {
    setDraft((prev) => ({
      ...prev,
      quarters: prev.quarters.map((q, i) => (i === index ? { ...q, [side]: value } : q)),
    }));
  };

  const toggleShootout = () => {
    setDraft((prev) => {
      if (prev.quarters.some((q) => q.quarter === 'SO')) {
        return { ...prev, quarters: prev.quarters.filter((q) => q.quarter !== 'SO') };
      }
      return { ...prev, quarters: [...prev.quarters, { quarter: 'SO', cat: 0, rival: 0 }] };
    });
  };

  const calculateScoreFromQuarters = () => {
    const catTotal = draft.quarters.reduce((sum, q) => sum + q.cat, 0);
    const rivalTotal = draft.quarters.reduce((sum, q) => sum + q.rival, 0);
    setDraft((prev) => ({
      ...prev,
      score: { cat: catTotal, rival: rivalTotal },
    }));
  };

  const updateTeamStats = (
    side: 'cat' | 'rival',
    patch: Partial<Match['stats']['cat']>
  ) => {
    setDraft((prev) => ({
      ...prev,
      stats: {
        ...prev.stats,
        [side]: { ...prev.stats[side], ...patch },
      },
    }));
  };

  const updateCards = (side: 'cat' | 'rival', card: 'green' | 'yellow' | 'red', value: number) => {
    setDraft((prev) => {
      const currentCards = prev.stats[side].cards ?? { green: 0, yellow: 0, red: 0 };
      return {
        ...prev,
        stats: {
          ...prev.stats,
          [side]: {
            ...prev.stats[side],
            cards: { ...currentCards, [card]: value },
          },
        },
      };
    });
  };

  const initStagedImport = (parsed: ParsedClipImport) => {
    setStagedImport(parsed);
    setSelectedImportTeams(new Set(parsed.teams));
    setSelectedImportCategories(new Set(parsed.categories));
    setImportOffsetSeconds(0);
    setClipImportError(null);
    setClipFeedback(null);
    setConfirmClearClips(false);
  };

  const processClipFile = async (file: File) => {
    setImportingClips(true);
    setClipImportError(null);
    setClipFeedback(null);
    try {
      const parsed = await parseClipsFile(file, {
        ownTeamLabel: APP_CONFIG.clubShort,
        rivalTeamLabel: draft.opponent.trim() || 'Rival',
      });
      initStagedImport(parsed);
      setShowColumnMapper(false);
    } catch (err) {
      setClipImportError(
        err instanceof Error ? err.message : 'No se pudo leer el archivo de clips.'
      );
      setStagedImport(null);
    } finally {
      setImportingClips(false);
      if (clipFileInputRef.current) clipFileInputRef.current.value = '';
    }
  };

  const handleClipFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void processClipFile(file);
  };

  const handleClipDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingClips(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    void processClipFile(file);
  };

  const handleChangeExcelSheet = async (sheetName: string) => {
    if (!stagedImport?.workbookBuffer) return;
    setImportingClips(true);
    setClipImportError(null);
    try {
      const reparsed = await reparseExcelSheet(stagedImport.workbookBuffer, stagedImport.fileName, {
        sheetName,
        ownTeamLabel: APP_CONFIG.clubShort,
        rivalTeamLabel: draft.opponent.trim() || 'Rival',
      });
      initStagedImport(reparsed);
      setShowColumnMapper(false);
    } catch (err) {
      setClipImportError(
        err instanceof Error ? err.message : 'No se pudo leer la hoja seleccionada.'
      );
    } finally {
      setImportingClips(false);
    }
  };

  const handleChangeColumnMapping = (key: keyof ClipColumnMapping, value: string) => {
    if (!stagedImport?.columnMapping) return;
    try {
      const nextMapping: ClipColumnMapping = {
        ...stagedImport.columnMapping,
        [key]: value,
      };
      const reparsed = reparseTabularClips(stagedImport, nextMapping);
      initStagedImport(reparsed);
      setShowColumnMapper(true);
    } catch (err) {
      setClipImportError(
        err instanceof Error ? err.message : 'No se pudo reinterpretar el archivo con esa columna.'
      );
    }
  };

  const toggleImportTeam = (teamName: string) => {
    setSelectedImportTeams((prev) => {
      const next = new Set(prev);
      if (next.has(teamName)) next.delete(teamName);
      else next.add(teamName);
      return next;
    });
  };

  const toggleImportCategory = (catName: string) => {
    setSelectedImportCategories((prev) => {
      const next = new Set(prev);
      if (next.has(catName)) next.delete(catName);
      else next.add(catName);
      return next;
    });
  };

  const stagedCounts = useMemo(() => {
    const teamCounts: Record<string, number> = {};
    const catCounts: Record<string, number> = {};
    if (stagedImport) {
      for (const c of stagedImport.clips) {
        if (c.team) teamCounts[c.team] = (teamCounts[c.team] ?? 0) + 1;
        catCounts[c.category] = (catCounts[c.category] ?? 0) + 1;
      }
    }
    return { teamCounts, catCounts };
  }, [stagedImport]);

  const filteredStagedClips = useMemo(() => {
    if (!stagedImport) return [];
    const base = stagedImport.clips.filter((c) => {
      if (stagedImport.teams.length > 0 && c.team && !selectedImportTeams.has(c.team)) {
        return false;
      }
      if (!selectedImportCategories.has(c.category)) return false;
      return true;
    });
    return shiftClipsTimestamps(base, importOffsetSeconds);
  }, [stagedImport, selectedImportTeams, selectedImportCategories, importOffsetSeconds]);

  const loadedCategoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of draft.clips) {
      map.set(c.category, (map.get(c.category) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')
    );
  }, [draft.clips]);

  const teamLabelOptions = useMemo(
    () => ({
      ownTeamLabel: APP_CONFIG.clubShort,
      rivalTeamLabel: draft.opponent.trim() || 'Rival',
    }),
    [draft.opponent]
  );

  const stagedDerivedStats = useMemo(
    () => computeMatchStatsFromClips(filteredStagedClips, teamLabelOptions),
    [filteredStagedClips, teamLabelOptions]
  );

  const loadedDerivedStats = useMemo(
    () => computeMatchStatsFromClips(draft.clips, teamLabelOptions),
    [draft.clips, teamLabelOptions]
  );

  const formatDerivedSummary = (derived: DerivedMatchStats): string => {
    const qStr = derived.quarters.map((q) => `${q.quarter} ${q.cat}-${q.rival}`).join(' · ');
    const parts: string[] = [];
    if (derived.goalCount > 0) {
      parts.push(
        `Marcador: ${APP_CONFIG.clubShort} ${derived.score.cat} - ${derived.score.rival} ${teamLabelOptions.rivalTeamLabel} (${qStr})`
      );
    }
    if (derived.stats.cat.penaltyCorners.total > 0 || derived.stats.rival.penaltyCorners.total > 0) {
      parts.push(
        `CC: ${derived.stats.cat.penaltyCorners.converted}/${derived.stats.cat.penaltyCorners.total} vs ${derived.stats.rival.penaltyCorners.converted}/${derived.stats.rival.penaltyCorners.total}`
      );
    }
    if (derived.stats.cat.circleEntries > 0 || derived.stats.rival.circleEntries > 0) {
      parts.push(
        `Ingresos: ${derived.stats.cat.circleEntries} vs ${derived.stats.rival.circleEntries}`
      );
    }
    if ((derived.stats.cat.recoveries ?? 0) > 0 || (derived.stats.rival.recoveries ?? 0) > 0) {
      parts.push(
        `Recup.: ${derived.stats.cat.recoveries ?? 0} vs ${derived.stats.rival.recoveries ?? 0}`
      );
    }
    return parts.join(' · ');
  };

  const mergeDerivedIntoMatch = (prev: Match, derived: DerivedMatchStats): Partial<Match> => {
    const nextPatch: Partial<Match> = {};
    if (derived.goalCount > 0) {
      nextPatch.score = derived.score;
      nextPatch.quarters = derived.quarters;
    }
    nextPatch.stats = {
      cat: {
        ...prev.stats.cat,
        circleEntries: derived.stats.cat.circleEntries,
        penaltyCorners: derived.stats.cat.penaltyCorners,
        shotsOnGoal:
          derived.stats.cat.shotsOnGoal > 0
            ? derived.stats.cat.shotsOnGoal
            : prev.stats.cat.shotsOnGoal,
        ...(derived.stats.cat.recoveries !== undefined
          ? { recoveries: derived.stats.cat.recoveries }
          : {}),
      },
      rival: {
        ...prev.stats.rival,
        circleEntries: derived.stats.rival.circleEntries,
        penaltyCorners: derived.stats.rival.penaltyCorners,
        shotsOnGoal:
          derived.stats.rival.shotsOnGoal > 0
            ? derived.stats.rival.shotsOnGoal
            : prev.stats.rival.shotsOnGoal,
        ...(derived.stats.rival.recoveries !== undefined
          ? { recoveries: derived.stats.rival.recoveries }
          : {}),
      },
    };
    return nextPatch;
  };

  const handleSyncStatsFromLoadedClips = () => {
    if (!loadedDerivedStats.hasAnyStats) return;
    setDraft((prev) => ({
      ...prev,
      ...mergeDerivedIntoMatch(prev, loadedDerivedStats),
    }));
    setClipFeedback(
      'Marcador, cuartos y estadísticas actualizados desde los clips. Guardá el partido para confirmar en Firebase.'
    );
  };

  const applyStagedClips = (mode: 'replace' | 'append') => {
    if (filteredStagedClips.length === 0) return;
    if (mode === 'replace') {
      const next = filteredStagedClips.slice(0, MAX_IMPORT_CLIPS);
      const shouldSyncStats = syncStatsOnImport && stagedDerivedStats.hasAnyStats;
      setDraft((prev) => ({
        ...prev,
        clips: next,
        ...(shouldSyncStats ? mergeDerivedIntoMatch(prev, stagedDerivedStats) : {}),
      }));
      setClipFeedback(
        shouldSyncStats
          ? `Se cargaron ${next.length} clips y se actualizaron marcador, cuartos y estadísticas. Guardá el partido para subirlos a Firebase.`
          : `Se cargaron ${next.length} clips desde ${stagedImport?.fileName ?? 'archivo'}. Guardá el partido para subirlos a Firebase.`
      );
    } else {
      const combined = [...draft.clips, ...filteredStagedClips].sort(
        (a, b) => a.timestampSeconds - b.timestampSeconds
      );
      const next = combined.slice(0, MAX_IMPORT_CLIPS);
      const addedCount = next.length - draft.clips.length;
      setDraft((prev) => ({ ...prev, clips: next }));
      setClipFeedback(
        addedCount < filteredStagedClips.length
          ? `Se sumaron ${addedCount} clips (límite máximo ${MAX_IMPORT_CLIPS}). Guardá el partido para subirlos a Firebase.`
          : `Se sumaron ${filteredStagedClips.length} clips (total: ${next.length}). Guardá el partido para subirlos a Firebase.`
      );
    }
    setStagedImport(null);
    setConfirmClearClips(false);
  };

  const removeCategoryClips = (category: string) => {
    setDraft((prev) => ({
      ...prev,
      clips: prev.clips.filter((c) => c.category !== category),
    }));
    setClipFeedback(`Se quitó la categoría "${category}".`);
  };

  const handleBulkShiftClips = () => {
    const delta = Math.round(Number.isFinite(bulkShiftSeconds) ? bulkShiftSeconds : 0);
    if (delta === 0) return;
    setDraft((prev) => ({
      ...prev,
      clips: shiftClipsTimestamps(prev.clips, delta).sort(
        (a, b) => a.timestampSeconds - b.timestampSeconds
      ),
    }));
    setClipFeedback(`Timestamps desplazados ${delta > 0 ? `+${delta}` : delta}s.`);
    setBulkShiftSeconds(0);
  };

  const handleClearAllClips = () => {
    setDraft((prev) => ({ ...prev, clips: [] }));
    setConfirmClearClips(false);
    setClipFeedback('Se vació la lista de clips. Guardá el partido para confirmar.');
  };

  const addNote = () => {
    const newNote: AnalystNote = {
      type: 'clave',
      title: '',
      body: '',
    };
    setDraft((prev) => ({ ...prev, analystNotes: [...prev.analystNotes, newNote] }));
  };

  const updateNote = (index: number, patch: Partial<AnalystNote>) => {
    setDraft((prev) => ({
      ...prev,
      analystNotes: prev.analystNotes.map((n, i) => (i === index ? { ...n, ...patch } : n)),
    }));
  };

  const removeNote = (index: number) => {
    setDraft((prev) => ({
      ...prev,
      analystNotes: prev.analystNotes.filter((_, i) => i !== index),
    }));
  };

  const buildSanitizedMatch = (): Match | null => {
    setError(null);
    setDebugInfo(null);
    const opponent = draft.opponent.trim();
    if (!opponent) {
      setError('Completá el nombre del rival antes de guardar.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return null;
    }
    if (!/^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/.test(draft.date.trim())) {
      setError('Seleccioná una fecha válida (formato AAAA-MM-DD) antes de guardar.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return null;
    }
    if (
      draft.stats.cat.possessionPct !== undefined &&
      (draft.stats.cat.possessionPct < 0 || draft.stats.cat.possessionPct > 100)
    ) {
      setError(`La posesión de ${APP_CONFIG.clubShort} debe estar entre 0 y 100%.`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return null;
    }
    if (
      draft.stats.rival.possessionPct !== undefined &&
      (draft.stats.rival.possessionPct < 0 || draft.stats.rival.possessionPct > 100)
    ) {
      setError('La posesión del rival debe estar entre 0 y 100%.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return null;
    }
    const ytUrl = normalizeExternalUrl(draft.video.youtubeUrl);
    if (
      ytUrl &&
      !/^https?:\/\//i.test(ytUrl) &&
      !/^[a-zA-Z0-9_-]{6,80}$/.test(ytUrl)
    ) {
      setError(
        'La URL de YouTube no es válida. Pegá un enlace completo (https://...) o el ID del video.'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return null;
    }
    const ytPlaylistUrl = normalizeExternalUrl(draft.video.youtubePlaylistUrl);
    if (
      ytPlaylistUrl &&
      !/^https?:\/\//i.test(ytPlaylistUrl) &&
      !/^[a-zA-Z0-9_-]{6,80}$/.test(ytPlaylistUrl)
    ) {
      setError(
        'La URL de la playlist de YouTube no es válida. Pegá un enlace completo (https://...) o el ID de la playlist.'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return null;
    }
    const driveUrl = normalizeExternalUrl(draft.video.driveFolderUrl);
    if (driveUrl && !/^https?:\/\//i.test(driveUrl)) {
      setError(
        'La URL de Google Drive debe empezar con https:// (ej. https://drive.google.com/drive/folders/...).'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return null;
    }
    if (draft.stats.cat.penaltyCorners.converted > draft.stats.cat.penaltyCorners.total) {
      setError(
        `Los córner cortos convertidos de ${APP_CONFIG.clubShort} no pueden superar a los totales.`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return null;
    }
    if (draft.stats.rival.penaltyCorners.converted > draft.stats.rival.penaltyCorners.total) {
      setError(
        `Los córner cortos convertidos del rival no pueden superar a los totales.`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return null;
    }

    const sanitizedClips: VideoClip[] = draft.clips.slice(0, MAX_IMPORT_CLIPS).map((c, idx) => ({
      ...c,
      id: c.id.trim() || `clip-${idx + 1}`,
      title: c.title.trim() || c.category || `Clip ${idx + 1}`,
      category: c.category.trim() || 'Ingresos',
      matchClock: c.matchClock.trim() || formatSeconds(c.timestampSeconds),
      timestampSeconds: Math.max(0, Math.floor(c.timestampSeconds)),
      team: c.team?.trim() || undefined,
      outcome: c.outcome?.trim() || undefined,
      note: c.note?.trim() || undefined,
      youtubeUrl: c.youtubeUrl?.trim() || undefined,
      driveUrl: c.driveUrl?.trim() || undefined,
      players: Array.isArray(c.players)
        ? c.players.map((p) => p.trim()).filter(Boolean).slice(0, 8)
        : undefined,
    }));

    const sanitizedNotes: AnalystNote[] = draft.analystNotes
      .filter((n) => n.title.trim() || n.body.trim())
      .map((n) => ({
        ...n,
        title: n.title.trim() || 'Conclusión',
        body: n.body.trim(),
      }));

    return {
      ...draft,
      opponent,
      opponentShort: draft.opponentShort?.trim() || opponent.slice(0, 3).toUpperCase(),
      tournament: draft.tournament.trim() || 'Torneo Oficial',
      round: draft.round.trim() || 'Fecha s/d',
      venue: draft.venue?.trim() || undefined,
      analyst: draft.analyst?.trim() || 'Área Videoanálisis CAT',
      season:
        draft.season && /^20\d{2}$/.test(draft.season)
          ? draft.season
          : draft.date.slice(0, 4),
      video: {
        youtubeUrl: ytUrl,
        youtubePlaylistUrl: ytPlaylistUrl,
        driveFolderUrl: driveUrl,
        label: draft.video.label?.trim() || undefined,
      },
      clips: sanitizedClips,
      analystNotes: sanitizedNotes,
      heatmap: sanitizeHeatmap(draft.heatmap),
    };
  };

  const handleSave = async () => {
    if (!isAdmin) {
      setError(
        'Tu cuenta todavía no tiene permisos de administrador en Firestore (falta el documento admins/{UID}).'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const clean = buildSanitizedMatch();
    if (!clean) return;

    setSaving(true);
    setError(null);
    setDebugInfo(null);
    try {
      await saveMatch(clean);
      navigate('/admin', {
        state: {
          flash: isEditing
            ? `Partido vs ${clean.opponent} actualizado en Firebase en tiempo real.`
            : `Partido vs ${clean.opponent} creado en Firebase en tiempo real.`,
        },
      });
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code: unknown }).code)
          : 'unknown';
      const rawMessage = err instanceof Error ? err.message : String(err);
      setError(translateFirestoreError(err));
      setDebugInfo(
        JSON.stringify(
          {
            code,
            message: rawMessage,
            payload: serializeMatchForFirestore(clean),
          },
          null,
          2
        )
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  };

  const catPcPct = formatPercent(
    draft.stats.cat.penaltyCorners.converted,
    draft.stats.cat.penaltyCorners.total
  );
  const rivalPcPct = formatPercent(
    draft.stats.rival.penaltyCorners.converted,
    draft.stats.rival.penaltyCorners.total
  );

  return (
    <main className="mx-auto max-w-5xl px-4 py-5 pb-28 sm:px-6 sm:py-7">
      {/* Top Breadcrumb */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] transition-colors hover:border-[#1A0B0D]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver al panel
        </Link>

        <span className="font-mono-tech text-[11px] text-[#2A1518]/55">ID: {draft.id}</span>
      </div>

      {/* Header */}
      <section className="bp-panel relative overflow-hidden rounded-xl p-5 sm:p-6">
        <div className="absolute inset-x-0 top-0 h-1 bg-[#E11D2E]" />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono-tech text-[11px] font-semibold uppercase tracking-widest text-[#B91C1C]">
              {isEditing ? 'EDITAR PARTIDO' : 'NUEVO PARTIDO'}
            </p>
            <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-[#1A0B0D]">
              {draft.opponent.trim()
                ? `${APP_CONFIG.clubShort} ${draft.score.cat} - ${draft.score.rival} ${draft.opponent}`
                : isEditing
                  ? 'Editar partido'
                  : 'Cargar nuevo partido'}
            </h1>
            <p className="mt-1 text-xs text-[#2A1518]/65">
              Completá los bloques que necesites. Al guardar, los cambios quedan disponibles al
              instante en Firebase para todo el club.
            </p>
          </div>

          {isEditing && existingMatch && (
            <Link
              to={`/equipo/${existingMatch.teamId}/partido/${existingMatch.id}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/20 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#1A0B0D] hover:border-[#1A0B0D]"
            >
              Ver vista pública
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>

        {/* Section Anchor Pills */}
        <nav className="mt-4 flex flex-wrap gap-1.5 border-t border-[#1A0B0D]/10 pt-3.5">
          {[
            ['#sec-datos', '1. Datos'],
            ['#sec-stats', '2. Marcador y Stats'],
            ['#sec-video', '3. Video'],
            ['#sec-clips', `4. Clips (${draft.clips.length})`],
            ['#sec-notas', `5. Conclusiones (${draft.analystNotes.length})`],
            ['#sec-heatmap', draft.heatmap ? '6. Mapa de Calor ✓' : '6. Mapa de Calor'],
          ].map(([href, label]) => (
            <a
              key={href}
              href={href}
              className="rounded-md border border-[#1A0B0D]/15 bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#1A0B0D] transition-colors hover:border-[#E11D2E] hover:text-[#B91C1C]"
            >
              {label}
            </a>
          ))}
        </nav>
      </section>

      {/* Error & Permission Banners */}
      {!isAdmin && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-500/45 bg-amber-500/10 p-3.5 text-xs font-medium text-amber-950">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Tu cuenta no tiene permisos de administrador en Firestore todavía. Volvé al{' '}
            <Link to="/admin" className="font-bold underline">
              panel de gestión
            </Link>{' '}
            para ver tu UID y habilitar el guardado.
          </span>
        </div>
      )}

      {error && (
        <div className="mt-4 space-y-2 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3.5 text-xs font-medium text-[#B91C1C]">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          {debugInfo && (
            <details className="border-t border-[#EF4444]/25 pt-2 text-[11px] font-normal">
              <summary className="cursor-pointer font-bold uppercase tracking-wider select-none">
                Ver detalle técnico
              </summary>
              <pre className="mt-2 max-h-56 overflow-auto rounded border border-[#1A0B0D]/20 bg-white p-2.5 font-mono-tech text-[10px] leading-snug text-[#1A0B0D]">
                {debugInfo}
              </pre>
            </details>
          )}
        </div>
      )}

      <div className="mt-5 space-y-5">
        {/* SECTION 1: Datos del partido */}
        <section id="sec-datos" className="bp-panel scroll-mt-20 overflow-hidden rounded-xl">
          <div className="flex items-center gap-2 border-b border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-3">
            <span className="flex h-6 w-6 items-center justify-center rounded border border-[#1A0B0D]/15 bg-[#1A0B0D] text-[#FF7A82]">
              <Info className="h-3.5 w-3.5" />
            </span>
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#1A0B0D]">
              1. Datos del partido
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
            <div>
              <label htmlFor="ed-team" className={LABEL_CLS}>
                Equipo / Categoría *
              </label>
              <select
                id="ed-team"
                value={draft.teamId}
                onChange={(e) => {
                  const newTeamId = e.target.value as TeamId;
                  const newTeam = getTeamById(newTeamId);
                  setDraft((prev) => ({
                    ...prev,
                    teamId: newTeamId,
                    tournament:
                      !isEditing && newTeam ? newTeam.tournamentDefault : prev.tournament,
                  }));
                }}
                className={INPUT_CLS}
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code} · {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ed-date" className={LABEL_CLS}>
                Fecha *
              </label>
              <input
                id="ed-date"
                type="date"
                value={draft.date}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  setDraft((prev) => {
                    const prevDateYear = prev.date.slice(0, 4);
                    const nextDateYear = nextDate.slice(0, 4);
                    const shouldAutoSyncSeason =
                      /^20\d{2}$/.test(nextDateYear) &&
                      (!prev.season || prev.season === prevDateYear);
                    return {
                      ...prev,
                      date: nextDate,
                      season: shouldAutoSyncSeason ? nextDateYear : prev.season,
                    };
                  });
                }}
                className={INPUT_MONO_CLS}
              />
            </div>

            <div>
              <label htmlFor="ed-season" className={LABEL_CLS}>
                Temporada / Año *
              </label>
              <select
                id="ed-season"
                value={draft.season ?? draft.date.slice(0, 4)}
                onChange={(e) => setDraft((prev) => ({ ...prev, season: e.target.value }))}
                className={INPUT_MONO_CLS}
              >
                {seasonOptions.map((year) => (
                  <option key={year} value={year}>
                    Temporada {year}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ed-tournament" className={LABEL_CLS}>
                Torneo
              </label>
              <input
                id="ed-tournament"
                type="text"
                value={draft.tournament}
                onChange={(e) => setDraft((prev) => ({ ...prev, tournament: e.target.value }))}
                placeholder="Torneo Oficial Damas A"
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label htmlFor="ed-round" className={LABEL_CLS}>
                Ronda / Fecha
              </label>
              <input
                id="ed-round"
                type="text"
                value={draft.round}
                onChange={(e) => setDraft((prev) => ({ ...prev, round: e.target.value }))}
                placeholder="Fecha 5"
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label htmlFor="ed-opponent" className={LABEL_CLS}>
                Rival *
              </label>
              <input
                id="ed-opponent"
                type="text"
                value={draft.opponent}
                onChange={(e) => setDraft((prev) => ({ ...prev, opponent: e.target.value }))}
                placeholder="Jockey Club Córdoba"
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label htmlFor="ed-opponent-short" className={LABEL_CLS}>
                Abreviatura rival
              </label>
              <input
                id="ed-opponent-short"
                type="text"
                maxLength={6}
                value={draft.opponentShort ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    opponentShort: e.target.value.toUpperCase(),
                  }))
                }
                placeholder="JCC"
                className={INPUT_MONO_CLS}
              />
            </div>

            <div>
              <label htmlFor="ed-venue-type" className={LABEL_CLS}>
                Condición
              </label>
              <select
                id="ed-venue-type"
                value={draft.venueType}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, venueType: e.target.value as VenueType }))
                }
                className={INPUT_CLS}
              >
                <option value="Local">Local</option>
                <option value="Visitante">Visitante</option>
                <option value="Neutral">Neutral</option>
              </select>
            </div>

            <div>
              <label htmlFor="ed-venue" className={LABEL_CLS}>
                Cancha / Sede
              </label>
              <input
                id="ed-venue"
                type="text"
                value={draft.venue ?? ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, venue: e.target.value }))}
                placeholder="Cancha Sintética CAT"
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label htmlFor="ed-analyst" className={LABEL_CLS}>
                Analista
              </label>
              <input
                id="ed-analyst"
                type="text"
                value={draft.analyst ?? ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, analyst: e.target.value }))}
                placeholder="Área Videoanálisis CAT"
                className={INPUT_CLS}
              />
            </div>
          </div>
        </section>

        {/* SECTION 2: Marcador, Cuartos y Estadísticas */}
        <section id="sec-stats" className="bp-panel scroll-mt-20 overflow-hidden rounded-xl">
          <div className="flex items-center justify-between gap-2 border-b border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded border border-[#1A0B0D]/15 bg-[#1A0B0D] text-[#FF7A82]">
                <BarChart3 className="h-3.5 w-3.5" />
              </span>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#1A0B0D]">
                2. Marcador, Cuartos y Estadísticas
              </h2>
            </div>

            <button
              type="button"
              onClick={calculateScoreFromQuarters}
              className="rounded-md border border-[#1A0B0D]/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1A0B0D] hover:border-[#E11D2E] hover:text-[#B91C1C] cursor-pointer"
            >
              Calcular marcador desde cuartos
            </button>
          </div>

          <div className="space-y-5 p-4 sm:p-5">
            {/* Final score */}
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#E11D2E]/30 bg-[#E11D2E]/6 p-4 sm:max-w-md">
              <div>
                <label htmlFor="ed-score-cat" className={LABEL_CLS}>
                  Goles {APP_CONFIG.clubShort} (Final)
                </label>
                <input
                  id="ed-score-cat"
                  type="number"
                  min={0}
                  value={draft.score.cat}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      score: { ...prev.score, cat: toNum(e.target.value) },
                    }))
                  }
                  className={`${INPUT_MONO_CLS} text-center text-lg font-extrabold`}
                />
              </div>
              <div>
                <label htmlFor="ed-score-rival" className={LABEL_CLS}>
                  Goles {draft.opponentShort || 'Rival'} (Final)
                </label>
                <input
                  id="ed-score-rival"
                  type="number"
                  min={0}
                  value={draft.score.rival}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      score: { ...prev.score, rival: toNum(e.target.value) },
                    }))
                  }
                  className={`${INPUT_MONO_CLS} text-center text-lg font-extrabold`}
                />
              </div>
            </div>

            {/* Quarters table */}
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className={LABEL_CLS}>Marcador por cuartos</span>
                <button
                  type="button"
                  onClick={toggleShootout}
                  className="text-[11px] font-semibold text-[#B91C1C] hover:underline cursor-pointer"
                >
                  {hasSO ? 'Quitar Shootout (SO)' : '+ Agregar Shootout (SO)'}
                </button>
              </div>
              <div className="overflow-x-auto rounded-lg border border-[#1A0B0D]/12">
                <table className="w-full border-collapse text-center font-mono-tech text-xs">
                  <thead>
                    <tr className="border-b border-[#1A0B0D]/12 bg-[#F8FAFC]">
                      <th className="px-3 py-2 text-left text-[11px] text-[#2A1518]/70">
                        EQUIPO
                      </th>
                      {draft.quarters.map((q) => (
                        <th key={q.quarter} className="px-2 py-2 text-[11px] text-[#2A1518]/70">
                          {q.quarter}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-[#1A0B0D]/10 bg-white">
                      <td className="px-3 py-2 text-left font-sans text-xs font-bold text-[#1A0B0D]">
                        {APP_CONFIG.clubShort}
                      </td>
                      {draft.quarters.map((q, idx) => (
                        <td key={`cat-${q.quarter}`} className="px-1.5 py-1.5">
                          <input
                            type="number"
                            min={0}
                            aria-label={`Goles CAT ${q.quarter}`}
                            value={q.cat}
                            onChange={(e) => updateQuarter(idx, 'cat', toNum(e.target.value))}
                            className="w-14 rounded border border-[#1A0B0D]/20 px-1.5 py-1 text-center font-mono-tech text-xs font-bold focus:border-[#B91C1C] focus:outline-none"
                          />
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-[#F8FAFC]/60">
                      <td className="px-3 py-2 text-left font-sans text-xs font-semibold text-[#2A1518]/80">
                        {draft.opponentShort || 'Rival'}
                      </td>
                      {draft.quarters.map((q, idx) => (
                        <td key={`riv-${q.quarter}`} className="px-1.5 py-1.5">
                          <input
                            type="number"
                            min={0}
                            aria-label={`Goles Rival ${q.quarter}`}
                            value={q.rival}
                            onChange={(e) => updateQuarter(idx, 'rival', toNum(e.target.value))}
                            className="w-14 rounded border border-[#1A0B0D]/20 bg-white px-1.5 py-1 text-center font-mono-tech text-xs font-bold focus:border-[#B91C1C] focus:outline-none"
                          />
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Side-by-side Stats */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* CAT */}
              <div className="space-y-3 rounded-lg border border-[#E11D2E]/30 bg-[#E11D2E]/4 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-xs font-bold uppercase text-[#B91C1C]">
                    Estadísticas {APP_CONFIG.clubShort}
                  </span>
                  <span className="rounded bg-[#1A0B0D] px-2 py-0.5 font-mono-tech text-[10px] font-bold text-[#FF7A82]">
                    CC: {catPcPct}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLS}>Ingresos al área</label>
                    <input
                      type="number"
                      min={0}
                      value={draft.stats.cat.circleEntries}
                      onChange={(e) =>
                        updateTeamStats('cat', { circleEntries: toNum(e.target.value) })
                      }
                      className={INPUT_MONO_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Tiros al arco</label>
                    <input
                      type="number"
                      min={0}
                      value={draft.stats.cat.shotsOnGoal}
                      onChange={(e) =>
                        updateTeamStats('cat', { shotsOnGoal: toNum(e.target.value) })
                      }
                      className={INPUT_MONO_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>CC convertidos</label>
                    <input
                      type="number"
                      min={0}
                      value={draft.stats.cat.penaltyCorners.converted}
                      onChange={(e) =>
                        updateTeamStats('cat', {
                          penaltyCorners: {
                            ...draft.stats.cat.penaltyCorners,
                            converted: toNum(e.target.value),
                          },
                        })
                      }
                      className={INPUT_MONO_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>CC totales</label>
                    <input
                      type="number"
                      min={0}
                      value={draft.stats.cat.penaltyCorners.total}
                      onChange={(e) =>
                        updateTeamStats('cat', {
                          penaltyCorners: {
                            ...draft.stats.cat.penaltyCorners,
                            total: toNum(e.target.value),
                          },
                        })
                      }
                      className={INPUT_MONO_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Posesión % (opc.)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={draft.stats.cat.possessionPct ?? ''}
                      onChange={(e) =>
                        updateTeamStats('cat', {
                          possessionPct: e.target.value === '' ? undefined : toNum(e.target.value),
                        })
                      }
                      className={INPUT_MONO_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Recuperaciones (opc.)</label>
                    <input
                      type="number"
                      min={0}
                      value={draft.stats.cat.recoveries ?? ''}
                      onChange={(e) =>
                        updateTeamStats('cat', {
                          recoveries: e.target.value === '' ? undefined : toNum(e.target.value),
                        })
                      }
                      className={INPUT_MONO_CLS}
                    />
                  </div>
                </div>

                <div>
                  <span className={LABEL_CLS}>Tarjetas (Verde / Amarilla / Roja)</span>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      min={0}
                      aria-label="Tarjetas verdes CAT"
                      value={draft.stats.cat.cards?.green ?? 0}
                      onChange={(e) => updateCards('cat', 'green', toNum(e.target.value))}
                      className={`${INPUT_MONO_CLS} border-l-4 border-l-[#22C55E]`}
                    />
                    <input
                      type="number"
                      min={0}
                      aria-label="Tarjetas amarillas CAT"
                      value={draft.stats.cat.cards?.yellow ?? 0}
                      onChange={(e) => updateCards('cat', 'yellow', toNum(e.target.value))}
                      className={`${INPUT_MONO_CLS} border-l-4 border-l-amber-400`}
                    />
                    <input
                      type="number"
                      min={0}
                      aria-label="Tarjetas rojas CAT"
                      value={draft.stats.cat.cards?.red ?? 0}
                      onChange={(e) => updateCards('cat', 'red', toNum(e.target.value))}
                      className={`${INPUT_MONO_CLS} border-l-4 border-l-[#EF4444]`}
                    />
                  </div>
                </div>
              </div>

              {/* Rival */}
              <div className="space-y-3 rounded-lg border border-[#1A0B0D]/15 bg-[#F8FAFC] p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-xs font-bold uppercase text-[#1A0B0D]">
                    Estadísticas {draft.opponentShort || 'Rival'}
                  </span>
                  <span className="rounded border border-[#1A0B0D]/15 bg-white px-2 py-0.5 font-mono-tech text-[10px] font-bold text-[#1A0B0D]">
                    CC: {rivalPcPct}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLS}>Ingresos al área</label>
                    <input
                      type="number"
                      min={0}
                      value={draft.stats.rival.circleEntries}
                      onChange={(e) =>
                        updateTeamStats('rival', { circleEntries: toNum(e.target.value) })
                      }
                      className={INPUT_MONO_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Tiros al arco</label>
                    <input
                      type="number"
                      min={0}
                      value={draft.stats.rival.shotsOnGoal}
                      onChange={(e) =>
                        updateTeamStats('rival', { shotsOnGoal: toNum(e.target.value) })
                      }
                      className={INPUT_MONO_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>CC convertidos</label>
                    <input
                      type="number"
                      min={0}
                      value={draft.stats.rival.penaltyCorners.converted}
                      onChange={(e) =>
                        updateTeamStats('rival', {
                          penaltyCorners: {
                            ...draft.stats.rival.penaltyCorners,
                            converted: toNum(e.target.value),
                          },
                        })
                      }
                      className={INPUT_MONO_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>CC totales</label>
                    <input
                      type="number"
                      min={0}
                      value={draft.stats.rival.penaltyCorners.total}
                      onChange={(e) =>
                        updateTeamStats('rival', {
                          penaltyCorners: {
                            ...draft.stats.rival.penaltyCorners,
                            total: toNum(e.target.value),
                          },
                        })
                      }
                      className={INPUT_MONO_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Posesión % (opc.)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={draft.stats.rival.possessionPct ?? ''}
                      onChange={(e) =>
                        updateTeamStats('rival', {
                          possessionPct: e.target.value === '' ? undefined : toNum(e.target.value),
                        })
                      }
                      className={INPUT_MONO_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Recuperaciones (opc.)</label>
                    <input
                      type="number"
                      min={0}
                      value={draft.stats.rival.recoveries ?? ''}
                      onChange={(e) =>
                        updateTeamStats('rival', {
                          recoveries: e.target.value === '' ? undefined : toNum(e.target.value),
                        })
                      }
                      className={INPUT_MONO_CLS}
                    />
                  </div>
                </div>

                <div>
                  <span className={LABEL_CLS}>Tarjetas (Verde / Amarilla / Roja)</span>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      min={0}
                      aria-label="Tarjetas verdes rival"
                      value={draft.stats.rival.cards?.green ?? 0}
                      onChange={(e) => updateCards('rival', 'green', toNum(e.target.value))}
                      className={`${INPUT_MONO_CLS} border-l-4 border-l-[#22C55E]`}
                    />
                    <input
                      type="number"
                      min={0}
                      aria-label="Tarjetas amarillas rival"
                      value={draft.stats.rival.cards?.yellow ?? 0}
                      onChange={(e) => updateCards('rival', 'yellow', toNum(e.target.value))}
                      className={`${INPUT_MONO_CLS} border-l-4 border-l-amber-400`}
                    />
                    <input
                      type="number"
                      min={0}
                      aria-label="Tarjetas rojas rival"
                      value={draft.stats.rival.cards?.red ?? 0}
                      onChange={(e) => updateCards('rival', 'red', toNum(e.target.value))}
                      className={`${INPUT_MONO_CLS} border-l-4 border-l-[#EF4444]`}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: Video */}
        <section id="sec-video" className="bp-panel scroll-mt-20 overflow-hidden rounded-xl">
          <div className="flex items-center gap-2 border-b border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-3">
            <span className="flex h-6 w-6 items-center justify-center rounded border border-[#1A0B0D]/15 bg-[#1A0B0D] text-[#FF7A82]">
              <Video className="h-3.5 w-3.5" />
            </span>
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#1A0B0D]">
              3. Video (YouTube / Google Drive)
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5">
            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="ed-yt-video" className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/70">
                  URL Video completo de YouTube
                </label>
                <span
                  className={`rounded border px-2 py-0.5 font-mono-tech text-[10px] font-semibold ${ytVideoStatus.cls}`}
                >
                  {ytVideoStatus.label}
                </span>
              </div>
              <input
                id="ed-yt-video"
                type="url"
                value={draft.video.youtubeUrl ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    video: { ...prev.video, youtubeUrl: e.target.value },
                  }))
                }
                placeholder="https://www.youtube.com/watch?v=..."
                className={INPUT_MONO_CLS}
              />
            </div>

            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="ed-yt-playlist" className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/70">
                  URL Playlist no listada de YouTube
                </label>
                <span
                  className={`rounded border px-2 py-0.5 font-mono-tech text-[10px] font-semibold ${ytPlaylistStatus.cls}`}
                >
                  {ytPlaylistStatus.label}
                </span>
              </div>
              <input
                id="ed-yt-playlist"
                type="url"
                value={draft.video.youtubePlaylistUrl ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    video: { ...prev.video, youtubePlaylistUrl: e.target.value },
                  }))
                }
                placeholder="https://www.youtube.com/playlist?list=..."
                className={INPUT_MONO_CLS}
              />
            </div>

            <div>
              <label htmlFor="ed-drive" className={LABEL_CLS}>
                URL Carpeta Google Drive
              </label>
              <input
                id="ed-drive"
                type="url"
                value={draft.video.driveFolderUrl ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    video: { ...prev.video, driveFolderUrl: e.target.value },
                  }))
                }
                placeholder="https://drive.google.com/drive/folders/..."
                className={INPUT_MONO_CLS}
              />
            </div>

            <div>
              <label htmlFor="ed-video-label" className={LABEL_CLS}>
                Etiqueta de cámara
              </label>
              <input
                id="ed-video-label"
                type="text"
                value={draft.video.label ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    video: { ...prev.video, label: e.target.value },
                  }))
                }
                placeholder="Cámara Táctica Alta · Partido Completo"
                className={INPUT_CLS}
              />
            </div>
          </div>
        </section>

        {/* SECTION 4: Clips y Etiquetas (Importación automática) */}
        <section id="sec-clips" className="bp-panel scroll-mt-20 overflow-hidden rounded-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded border border-[#1A0B0D]/15 bg-[#1A0B0D] text-[#FF7A82]">
                <Clapperboard className="h-3.5 w-3.5" />
              </span>
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#1A0B0D]">
                  4. Clips y Etiquetas · Importación automática ({draft.clips.length})
                </h2>
                <p className="text-[11px] text-[#2A1518]/60">
                  Subí el archivo de etiquetas y se generan todos los saltos ?t=... al video
                </p>
              </div>
            </div>

            <span className="rounded border border-[#1A0B0D]/15 bg-white px-2 py-0.5 font-mono-tech text-[10px] font-semibold text-[#2A1518]/70">
              Máx. {MAX_IMPORT_CLIPS} clips
            </span>
          </div>

          <div className="space-y-4 p-4 sm:p-5">
            {/* Hidden file input */}
            <input
              ref={clipFileInputRef}
              type="file"
              accept=".csv,.tsv,.txt,.xlsx,.xls,.xml,.json"
              onChange={handleClipFileSelected}
              className="hidden"
            />

            {/* Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingClips(true);
              }}
              onDragLeave={() => setIsDraggingClips(false)}
              onDrop={handleClipDrop}
              onClick={() => clipFileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  clipFileInputRef.current?.click();
                }
              }}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-7 text-center transition-colors ${
                isDraggingClips
                  ? 'border-[#E11D2E] bg-[#E11D2E]/8'
                  : 'border-[#1A0B0D]/25 bg-[#F8FAFC] hover:border-[#B91C1C] hover:bg-[#E11D2E]/5'
              }`}
            >
              {importingClips ? (
                <>
                  <Loader2 className="h-7 w-7 animate-spin text-[#E11D2E]" />
                  <p className="mt-2.5 text-sm font-bold text-[#1A0B0D]">
                    Leyendo archivo de clips...
                  </p>
                </>
              ) : (
                <>
                  <span className="flex h-11 w-11 items-center justify-center rounded-full border border-[#E11D2E]/35 bg-[#E11D2E]/10 text-[#B91C1C]">
                    <Upload className="h-5 w-5" />
                  </span>
                  <p className="mt-2.5 text-sm font-bold text-[#1A0B0D]">
                    Arrastrá tu archivo de recortes o hacé clic para elegirlo
                  </p>
                  <p className="mt-1 max-w-lg text-xs text-[#2A1518]/65">
                    Compatible con <strong>LongoMatch</strong>, <strong>Nacsport</strong>,{' '}
                    <strong>SportsCode</strong>, <strong>Excel/CSV</strong> y <strong>JSON</strong>{' '}
                    — hasta 1.000 clips con salto automático <code>?t=...</code> al video de
                    YouTube.
                  </p>
                  <div className="mt-3 flex flex-wrap justify-center gap-1.5 font-mono-tech text-[10px]">
                    {['.CSV', '.XLSX', '.XLS', '.XML', '.JSON'].map((ext) => (
                      <span
                        key={ext}
                        className="rounded border border-[#1A0B0D]/15 bg-white px-2 py-0.5 font-semibold text-[#1A0B0D]"
                      >
                        {ext}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>

            {clipImportError && (
              <div className="flex items-start gap-2 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs font-medium text-[#B91C1C]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{clipImportError}</span>
              </div>
            )}

            {clipFeedback && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 p-3 text-xs font-medium text-[#15803D]">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{clipFeedback}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setClipFeedback(null)}
                  aria-label="Cerrar aviso"
                  className="rounded p-0.5 hover:bg-[#22C55E]/15 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Staging Preview Panel */}
            {stagedImport && (
              <div className="space-y-4 rounded-xl border border-[#B91C1C]/35 bg-white p-4 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#1A0B0D]/10 pb-3">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="h-4.5 w-4.5 text-[#B91C1C]" />
                    <div>
                      <p className="text-sm font-bold text-[#1A0B0D]">{stagedImport.fileName}</p>
                      <p className="font-mono-tech text-[11px] text-[#2A1518]/65">
                        {stagedImport.format.toUpperCase()} · {stagedImport.clips.length} clips
                        detectados · {filteredStagedClips.length} seleccionados
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStagedImport(null)}
                    className="inline-flex items-center gap-1 rounded border border-[#1A0B0D]/15 bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#1A0B0D] hover:border-[#1A0B0D] cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                    Cancelar
                  </button>
                </div>

                {stagedImport.truncatedCount > 0 && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-950">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      El archivo tenía {stagedImport.clips.length + stagedImport.truncatedCount}{' '}
                      recortes. Se cargaron los primeros <strong>{MAX_IMPORT_CLIPS}</strong> por
                      orden cronológico (límite máximo por partido).
                    </span>
                  </div>
                )}

                {/* Excel Sheet Selector */}
                {stagedImport.sheetNames && stagedImport.sheetNames.length > 1 && (
                  <div className="max-w-xs">
                    <label htmlFor="clip-sheet-select" className={LABEL_CLS}>
                      Hoja del Excel
                    </label>
                    <select
                      id="clip-sheet-select"
                      value={stagedImport.activeSheet ?? stagedImport.sheetNames[0]}
                      onChange={(e) => void handleChangeExcelSheet(e.target.value)}
                      className={INPUT_CLS}
                    >
                      {stagedImport.sheetNames.map((sn) => (
                        <option key={sn} value={sn}>
                          {sn}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Detected Column Mapping Bar + Live Override */}
                {stagedImport.columns && stagedImport.columnMapping && (
                  <div className="space-y-2.5 rounded-lg border border-[#1A0B0D]/12 bg-[#F8FAFC] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono-tech text-[10px]">
                        <span className="font-semibold uppercase tracking-wider text-[#2A1518]/65">
                          Columnas:
                        </span>
                        <span className="rounded border border-[#22C55E]/40 bg-[#22C55E]/12 px-1.5 py-0.5 font-semibold text-[#15803D]">
                          Video: {stagedImport.columnMapping.videoTime || '—'}
                        </span>
                        <span className="rounded border border-[#1A0B0D]/15 bg-white px-1.5 py-0.5 font-semibold text-[#1A0B0D]">
                          Reloj: {stagedImport.columnMapping.matchClock || '—'}
                        </span>
                        <span className="rounded border border-[#1A0B0D]/15 bg-white px-1.5 py-0.5 font-semibold text-[#1A0B0D]">
                          Cat.: {stagedImport.columnMapping.category || '—'}
                        </span>
                        <span className="rounded border border-[#1A0B0D]/15 bg-white px-1.5 py-0.5 font-semibold text-[#1A0B0D]">
                          Equipo: {stagedImport.columnMapping.team || '—'}
                        </span>
                        <span className="rounded border border-[#1A0B0D]/15 bg-white px-1.5 py-0.5 font-semibold text-[#1A0B0D]">
                          Cuarto: {stagedImport.columnMapping.quarter || '—'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowColumnMapper((prev) => !prev)}
                        className="text-[11px] font-bold text-[#B91C1C] hover:underline cursor-pointer"
                      >
                        {showColumnMapper ? 'Ocultar ajuste' : 'Ajustar columnas'}
                      </button>
                    </div>

                    {showColumnMapper && (
                      <div className="grid grid-cols-1 gap-2 border-t border-[#1A0B0D]/10 pt-2.5 sm:grid-cols-2 lg:grid-cols-5">
                        {(
                          [
                            ['videoTime', 'Tiempo video (?t=)'],
                            ['matchClock', 'Reloj del partido'],
                            ['category', 'Categoría'],
                            ['team', 'Equipo'],
                            ['quarter', 'Cuarto / Periodo'],
                          ] as const
                        ).map(([key, label]) => (
                          <div key={key}>
                            <label className={LABEL_CLS}>{label}</label>
                            <select
                              value={stagedImport.columnMapping?.[key] ?? ''}
                              onChange={(e) => handleChangeColumnMapping(key, e.target.value)}
                              className="w-full rounded-md border border-[#1A0B0D]/20 bg-white px-2 py-1.5 text-xs text-[#1A0B0D] focus:border-[#B91C1C] focus:outline-none"
                            >
                              <option value="">(Sin asignar)</option>
                              {stagedImport.columns?.map((col) => (
                                <option key={col} value={col}>
                                  {col}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Team Filters */}
                {stagedImport.teams.length > 1 && (
                  <div>
                    <span className={LABEL_CLS}>Filtrar por equipo</span>
                    <div className="flex flex-wrap gap-1.5">
                      {stagedImport.teams.map((tm) => {
                        const active = selectedImportTeams.has(tm);
                        return (
                          <button
                            key={tm}
                            type="button"
                            onClick={() => toggleImportTeam(tm)}
                            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'border-[#E11D2E] bg-[#E11D2E] text-white'
                                : 'border-[#1A0B0D]/15 bg-[#F8FAFC] text-[#2A1518]/65 hover:border-[#E11D2E]/50'
                            }`}
                          >
                            <span>{tm}</span>
                            <span className="font-mono-tech text-[10px] opacity-80">
                              {stagedCounts.teamCounts[tm] ?? 0}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Category Filters */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/70">
                      Filtrar por categoría ({selectedImportCategories.size}/
                      {stagedImport.categories.length})
                    </span>
                    <div className="flex items-center gap-2 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedImportCategories(new Set(stagedImport.categories))
                        }
                        className="text-[#B91C1C] hover:underline cursor-pointer"
                      >
                        Todas
                      </button>
                      <span className="text-[#2A1518]/30">·</span>
                      <button
                        type="button"
                        onClick={() => setSelectedImportCategories(new Set())}
                        className="text-[#2A1518]/65 hover:underline cursor-pointer"
                      >
                        Ninguna
                      </button>
                    </div>
                  </div>
                  <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                    {stagedImport.categories.map((cat) => {
                      const active = selectedImportCategories.has(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => toggleImportCategory(cat)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'border-[#1A0B0D] bg-[#1A0B0D] text-white'
                              : 'border-[#1A0B0D]/15 bg-[#F8FAFC] text-[#2A1518]/65 hover:border-[#1A0B0D]/45'
                          }`}
                        >
                          <span>{cat}</span>
                          <span
                            className={`font-mono-tech text-[10px] ${
                              active ? 'text-[#FF7A82]' : 'text-[#2A1518]/45'
                            }`}
                          >
                            {stagedCounts.catCounts[cat] ?? 0}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Sync Offset */}
                <div className="flex flex-wrap items-end gap-2 rounded-lg border border-[#1A0B0D]/12 bg-[#F8FAFC] p-3">
                  <div className="w-36">
                    <label htmlFor="clip-import-offset" className={LABEL_CLS}>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> Ajuste sync (seg)
                      </span>
                    </label>
                    <input
                      id="clip-import-offset"
                      type="number"
                      value={importOffsetSeconds}
                      onChange={(e) => setImportOffsetSeconds(Number(e.target.value) || 0)}
                      className={INPUT_MONO_CLS}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {[-5, -3, 0, 5].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setImportOffsetSeconds(preset)}
                        className={`rounded border px-2 py-1.5 font-mono-tech text-[11px] font-semibold cursor-pointer ${
                          importOffsetSeconds === preset
                            ? 'border-[#1A0B0D] bg-[#1A0B0D] text-[#FF7A82]'
                            : 'border-[#1A0B0D]/15 bg-white text-[#1A0B0D] hover:border-[#1A0B0D]'
                        }`}
                      >
                        {preset > 0 ? `+${preset}s` : `${preset}s`}
                      </button>
                    ))}
                  </div>
                  <p className="w-full text-[11px] text-[#2A1518]/60">
                    Usalo si tu video de YouTube empieza antes o después que el software de
                    etiquetado (ej. <code>-3s</code> para mostrar 3 segundos de previa).
                  </p>
                </div>

                {/* First 5 Clips Preview */}
                {filteredStagedClips.length > 0 && (
                  <div className="overflow-hidden rounded-lg border border-[#1A0B0D]/12">
                    <div className="border-b border-[#1A0B0D]/10 bg-[#F8FAFC] px-3 py-1.5 font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/65">
                      Vista previa (primeros {Math.min(5, filteredStagedClips.length)} de{' '}
                      {filteredStagedClips.length})
                    </div>
                    <div className="divide-y divide-[#1A0B0D]/8">
                      {filteredStagedClips.slice(0, 5).map((clip) => (
                        <div
                          key={clip.id}
                          className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs"
                        >
                          <span className="rounded bg-[#1A0B0D] px-1.5 py-0.5 font-mono-tech text-[10px] font-bold text-[#FF7A82]">
                            {clip.quarter} · {clip.matchClock}
                          </span>
                          {clip.team && (
                            <span className="rounded border border-[#1A0B0D]/15 bg-[#F8FAFC] px-1.5 py-0.5 font-mono-tech text-[10px] text-[#2A1518]/80">
                              {clip.team}
                            </span>
                          )}
                          <span className="rounded border border-[#E11D2E]/30 bg-[#E11D2E]/10 px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold text-[#991B1B]">
                            {clip.category}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-semibold text-[#1A0B0D]">
                            {clip.title}
                          </span>
                          <span className="shrink-0 font-mono-tech text-[10px] font-semibold text-[#15803D]">
                            Video {formatSeconds(clip.timestampSeconds)} (?t={clip.timestampSeconds}s)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Sync Score & Stats Option */}
                {stagedDerivedStats.hasAnyStats && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/8 p-3">
                    <input
                      type="checkbox"
                      checked={syncStatsOnImport}
                      onChange={(e) => setSyncStatsOnImport(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#15803D]"
                    />
                    <div className="min-w-0 text-xs">
                      <span className="block font-bold text-[#1A0B0D]">
                        Actualizar también marcador, cuartos y estadísticas desde estos eventos
                      </span>
                      <span className="mt-0.5 block font-mono-tech text-[10px] text-[#15803D]">
                        {formatDerivedSummary(stagedDerivedStats)}
                      </span>
                    </div>
                  </label>
                )}

                {/* Staging Actions */}
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#1A0B0D]/10 pt-3">
                  {draft.clips.length > 0 && (
                    <button
                      type="button"
                      disabled={filteredStagedClips.length === 0}
                      onClick={() => applyStagedClips('append')}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/25 bg-white px-3.5 py-2 text-xs font-bold text-[#1A0B0D] hover:border-[#1A0B0D] disabled:opacity-45 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Sumar a los existentes
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={filteredStagedClips.length === 0}
                    onClick={() => applyStagedClips('replace')}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#E11D2E] px-4 py-2 text-xs font-bold text-white hover:bg-[#B91C1C] disabled:opacity-45 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Importar {filteredStagedClips.length} clips
                  </button>
                </div>
              </div>
            )}

            {/* Loaded Clips Management Panel */}
            {draft.clips.length > 0 && (
              <div className="space-y-3 rounded-xl border border-[#1A0B0D]/15 bg-[#F8FAFC] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[#1A0B0D] px-2 py-0.5 font-mono-tech text-xs font-bold text-[#FF7A82]">
                      {draft.clips.length}
                    </span>
                    <span className="text-xs font-bold text-[#1A0B0D]">
                      {draft.clips.length === 1 ? 'clip cargado' : 'clips cargados'} en este
                      partido
                    </span>
                  </div>

                  {!confirmClearClips ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClearClips(true)}
                      className="inline-flex items-center gap-1 rounded border border-[#EF4444]/35 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#B91C1C] hover:bg-[#EF4444]/10 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      Vaciar todos
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleClearAllClips}
                        className="rounded bg-[#EF4444] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#B91C1C] cursor-pointer"
                      >
                        Confirmar vaciar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearClips(false)}
                        className="rounded border border-[#1A0B0D]/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1A0B0D] cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>

                {/* Bulk Sync Score & Stats from Loaded Clips */}
                {loadedDerivedStats.hasAnyStats && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/8 px-3 py-2.5">
                    <div className="min-w-0 text-[11px]">
                      <span className="block font-bold text-[#1A0B0D]">
                        Detectado desde los clips cargados:
                      </span>
                      <span className="font-mono-tech text-[10px] text-[#15803D]">
                        {formatDerivedSummary(loadedDerivedStats)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleSyncStatsFromLoadedClips}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#15803D] px-3 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-[#166534] cursor-pointer"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      Sincronizar marcador, cuartos y stats desde los clips
                    </button>
                  </div>
                )}

                {/* Category summary pills with quick remove */}
                <div className="flex flex-wrap gap-1.5">
                  {loadedCategoryCounts.map(([cat, count]) => (
                    <span
                      key={cat}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/15 bg-white px-2 py-1 text-[11px] font-semibold text-[#1A0B0D]"
                    >
                      <span>{cat}</span>
                      <span className="font-mono-tech text-[10px] text-[#2A1518]/55">{count}</span>
                      <button
                        type="button"
                        onClick={() => removeCategoryClips(cat)}
                        title={`Quitar todos los clips de ${cat}`}
                        aria-label={`Quitar categoría ${cat}`}
                        className="rounded p-0.5 text-[#2A1518]/45 hover:bg-[#EF4444]/12 hover:text-[#B91C1C] cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>

                {/* Bulk timestamp shift */}
                <div className="flex flex-wrap items-center gap-2 border-t border-[#1A0B0D]/10 pt-3">
                  <span className="inline-flex items-center gap-1 font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/70">
                    <Clock className="h-3 w-3" /> Sincronizar todos (± seg):
                  </span>
                  <input
                    type="number"
                    value={bulkShiftSeconds}
                    onChange={(e) => setBulkShiftSeconds(Number(e.target.value) || 0)}
                    className="w-24 rounded-md border border-[#1A0B0D]/20 bg-white px-2.5 py-1 font-mono-tech text-xs text-[#1A0B0D] focus:border-[#B91C1C] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleBulkShiftClips}
                    disabled={bulkShiftSeconds === 0}
                    className="rounded-md bg-[#1A0B0D] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#3A1519] disabled:opacity-45 cursor-pointer"
                  >
                    Desplazar todos
                  </button>
                </div>

                {/* Collapsible sample table */}
                <details className="border-t border-[#1A0B0D]/10 pt-2">
                  <summary className="cursor-pointer text-[11px] font-bold text-[#B91C1C] hover:underline select-none">
                    Ver muestra de clips (primeros {Math.min(15, draft.clips.length)} de{' '}
                    {draft.clips.length})
                  </summary>
                  <div className="mt-2 overflow-x-auto rounded-lg border border-[#1A0B0D]/12 bg-white">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1A0B0D]/10 bg-[#F8FAFC] font-mono-tech text-[10px] uppercase text-[#2A1518]/65">
                          <th className="px-2.5 py-1.5">Cuarto</th>
                          <th className="px-2.5 py-1.5">Reloj</th>
                          <th className="px-2.5 py-1.5">Video (?t=)</th>
                          <th className="px-2.5 py-1.5">Equipo</th>
                          <th className="px-2.5 py-1.5">Categoría</th>
                          <th className="px-2.5 py-1.5">Título / Detalle</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1A0B0D]/8">
                        {draft.clips.slice(0, 15).map((clip) => (
                          <tr key={clip.id}>
                            <td className="px-2.5 py-1.5 font-mono-tech text-[11px] font-bold text-[#1A0B0D]">
                              {clip.quarter}
                            </td>
                            <td className="px-2.5 py-1.5 font-mono-tech text-[11px] text-[#2A1518]/75">
                              {clip.matchClock}
                            </td>
                            <td className="px-2.5 py-1.5 font-mono-tech text-[11px] font-semibold text-[#15803D]">
                              {formatSeconds(clip.timestampSeconds)}{' '}
                              <span className="font-normal text-[#2A1518]/45">
                                (?t={clip.timestampSeconds}s)
                              </span>
                            </td>
                            <td className="px-2.5 py-1.5 text-[11px] text-[#2A1518]/75">
                              {clip.team || '—'}
                            </td>
                            <td className="px-2.5 py-1.5 font-mono-tech text-[10px] font-semibold text-[#991B1B]">
                              {clip.category}
                            </td>
                            <td className="max-w-xs truncate px-2.5 py-1.5 text-[11px] font-medium text-[#1A0B0D]">
                              {clip.title}
                              {clip.note ? ` · ${clip.note}` : ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </div>
            )}
          </div>
        </section>

        {/* SECTION 5: Notas del Analista */}
        <section id="sec-notas" className="bp-panel scroll-mt-20 overflow-hidden rounded-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded border border-[#1A0B0D]/15 bg-[#1A0B0D] text-[#FF7A82]">
                <FileText className="h-3.5 w-3.5" />
              </span>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#1A0B0D]">
                5. Conclusiones fijadas del Entrenador ({draft.analystNotes.length})
              </h2>
            </div>

            <button
              type="button"
              onClick={addNote}
              className="inline-flex items-center gap-1 rounded-md bg-[#1A0B0D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3A1519] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-[#FF7A82]" />
              Agregar conclusión
            </button>
          </div>

          <div className="space-y-3 p-4 sm:p-5">
            {draft.analystNotes.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#1A0B0D]/20 bg-[#F8FAFC] p-6 text-center text-xs text-[#2A1518]/60">
                Sin conclusiones fijadas todavía. Hacé clic en <strong>+ Agregar conclusión</strong>{' '}
                para destacar puntos clave. Los entrenadores y jugadores también pueden comentar en
                vivo en el partido o en cada clip desde la vista pública.
              </div>
            ) : (
              draft.analystNotes.map((note, idx) => {
                const borderCls =
                  note.type === 'fortaleza'
                    ? 'border-l-[#22C55E]'
                    : note.type === 'mejora'
                      ? 'border-l-[#EF4444]'
                      : 'border-l-[#E11D2E]';
                const Icon =
                  note.type === 'fortaleza'
                    ? CheckCircle2
                    : note.type === 'mejora'
                      ? AlertTriangle
                      : Compass;

                return (
                  <article
                    key={idx}
                    className={`rounded-lg border border-[#1A0B0D]/15 border-l-4 ${borderCls} bg-[#F8FAFC] p-3.5`}
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <div className="sm:col-span-4">
                        <label className={LABEL_CLS}>
                          <span className="inline-flex items-center gap-1">
                            <Icon className="h-3 w-3" /> Tipo
                          </span>
                        </label>
                        <select
                          value={note.type}
                          onChange={(e) =>
                            updateNote(idx, { type: e.target.value as AnalystNote['type'] })
                          }
                          className={INPUT_CLS}
                        >
                          <option value="fortaleza">Fortaleza</option>
                          <option value="clave">Clave táctica</option>
                          <option value="mejora">A mejorar</option>
                        </select>
                      </div>

                      <div className="sm:col-span-7">
                        <label className={LABEL_CLS}>Título</label>
                        <input
                          type="text"
                          value={note.title}
                          onChange={(e) => updateNote(idx, { title: e.target.value })}
                          placeholder="Dominio territorial en Q3 y Q4"
                          className={INPUT_CLS}
                        />
                      </div>

                      <div className="flex items-end justify-end sm:col-span-1">
                        <button
                          type="button"
                          onClick={() => removeNote(idx)}
                          title="Eliminar nota"
                          className="rounded border border-[#EF4444]/35 bg-white p-2 text-[#B91C1C] hover:bg-[#EF4444]/10 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="sm:col-span-12">
                        <label className={LABEL_CLS}>Texto</label>
                        <textarea
                          rows={2}
                          value={note.body}
                          onChange={(e) => updateNote(idx, { body: e.target.value })}
                          placeholder="Describí la conclusión clave del partido..."
                          className={INPUT_CLS}
                        />
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>

        {/* SECTION 6: Mapa de Calor (Opcional) */}
        <section id="sec-heatmap" className="bp-panel scroll-mt-20 overflow-hidden rounded-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1A0B0D]/12 bg-[#F8FAFC] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded border border-[#1A0B0D]/15 bg-[#1A0B0D] text-[#FF7A82]">
                <Flame className="h-3.5 w-3.5" />
              </span>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#1A0B0D]">
                6. Mapa de Calor (Opcional)
              </h2>
            </div>
            <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/55">
              {draft.heatmap?.imageDataUrl || draft.heatmap?.imageUrl
                ? 'Imagen cargada'
                : draft.heatmap?.points?.length
                  ? `${draft.heatmap.points.length} puntos`
                  : 'Sin cargar'}
            </span>
          </div>

          <div className="p-4 sm:p-5">
            <HeatmapEditor
              heatmap={draft.heatmap}
              catName={APP_CONFIG.clubShort}
              opponentName={draft.opponent.trim() || 'Rival'}
              onChange={(next) => setDraft((prev) => ({ ...prev, heatmap: next }))}
            />
          </div>
        </section>
      </div>

      {/* Sticky Bottom Action Bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#1A0B0D]/15 bg-white/95 px-4 py-3 shadow-lg backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
          <Link
            to="/admin"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1A0B0D]/20 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#1A0B0D] hover:border-[#1A0B0D]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Volver al panel</span>
            <span className="sm:hidden">Volver</span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !isAdmin}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#E11D2E] px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Guardar partido
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
