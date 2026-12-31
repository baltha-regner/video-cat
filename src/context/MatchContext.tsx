import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { APP_CONFIG } from '../config';
import bundledMatchesRaw from '../data/matches.json';
import { isFirebaseConfigured } from '../lib/firebase';
import {
  deleteMatchInFirestore,
  subscribeMatches,
  upsertMatchesBatchInFirestore,
  upsertMatchInFirestore,
} from '../services/matchesService';
import {
  savePortalSettings,
  sortSeasonsDesc,
  subscribePortalSettings,
} from '../services/settingsService';
import {
  deleteTeamInFirestore,
  sortTeams,
  subscribeTeams,
  upsertTeamInFirestore,
  upsertTeamsBatchInFirestore,
} from '../services/teamsService';
import type { Match, PortalSettings, SeasonFilter, TeamConfig, TeamId } from '../types';
import { getMatchSeason, sortMatchesByDateDesc } from '../utils/stats';
import { useAuth } from './AuthContext';

const SEASON_SESSION_KEY = 'videocat_selected_season_v1';

const bundledMatches: Match[] = sortMatchesByDateDesc(
  (bundledMatchesRaw as Match[]).map((m) => ({
    ...m,
    source: 'bundled',
  }))
);

const defaultTeams: TeamConfig[] = sortTeams(
  APP_CONFIG.teams.map((t, idx) => ({
    ...t,
    order: typeof t.order === 'number' ? t.order : idx,
  }))
);

function readSessionSeason(): SeasonFilter | null {
  try {
    const val = sessionStorage.getItem(SEASON_SESSION_KEY);
    if (!val) return null;
    if (val === 'all' || /^20\d{2}$/.test(val)) return val;
    return null;
  } catch {
    return null;
  }
}

export type BackendMode = 'firebase' | 'demo';

interface MatchContextValue {
  allMatches: Match[];
  matches: Match[];
  teams: TeamConfig[];
  teamsInFirestore: boolean;
  availableSeasons: string[];
  configuredSeasons: string[];
  defaultSeason: string;
  selectedSeason: SeasonFilter;
  setSelectedSeason: (season: SeasonFilter) => void;
  saveSeasonSettings: (settings: PortalSettings) => Promise<void>;
  backendMode: BackendMode;
  loadingMatches: boolean;
  loadingTeams: boolean;
  syncError: string | null;
  analystMode: boolean;
  importModalOpen: boolean;
  importDefaultTeamId: TeamId | undefined;
  openImportModal: (defaultTeamId?: TeamId) => void;
  closeImportModal: () => void;
  getTeamById: (teamId: string | undefined) => TeamConfig | undefined;
  getTeamMatches: (teamId: TeamId, season?: SeasonFilter) => Match[];
  getMatchById: (matchId: string) => Match | undefined;
  saveMatch: (match: Match) => Promise<void>;
  deleteMatch: (matchId: string) => Promise<void>;
  duplicateMatch: (matchId: string) => Promise<Match | null>;
  saveTeam: (team: TeamConfig) => Promise<void>;
  deleteTeam: (teamId: TeamId) => Promise<void>;
  reorderTeams: (ordered: TeamConfig[]) => Promise<void>;
  importMatches: (incoming: Match[]) => Promise<number>;
  seedSampleMatches: () => Promise<number>;
  exportAllMatchesJson: () => void;
}

const MatchContext = createContext<MatchContextValue | undefined>(undefined);

export function MatchProvider({ children }: { children: ReactNode }) {
  const { user, isAdmin, isApproved, loading: authLoading, adminCheckPending } = useAuth();
  const analystMode = Boolean(user && isAdmin);

  const backendMode: BackendMode = isFirebaseConfigured ? 'firebase' : 'demo';

  const [allMatches, setAllMatches] = useState<Match[]>(() =>
    isFirebaseConfigured ? [] : bundledMatches
  );
  const [remoteTeams, setRemoteTeams] = useState<TeamConfig[] | null>(null);
  const [portalSettings, setPortalSettings] = useState<PortalSettings | null>(null);
  const [userSeasonSelection, setUserSeasonSelection] = useState<SeasonFilter | null>(() =>
    readSessionSeason()
  );
  const [loadingMatches, setLoadingMatches] = useState<boolean>(isFirebaseConfigured);
  const [loadingTeams, setLoadingTeams] = useState<boolean>(isFirebaseConfigured);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importDefaultTeamId, setImportDefaultTeamId] = useState<TeamId | undefined>(undefined);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAllMatches(bundledMatches);
      setRemoteTeams(null);
      setPortalSettings(null);
      setLoadingMatches(false);
      setLoadingTeams(false);
      setSyncError(null);
      return;
    }

    if (!isApproved) {
      setAllMatches([]);
      setRemoteTeams(null);
      setPortalSettings(null);
      setLoadingMatches(authLoading || adminCheckPending);
      setLoadingTeams(authLoading || adminCheckPending);
      setSyncError(null);
      return;
    }

    setLoadingMatches(true);
    setLoadingTeams(true);
    setSyncError(null);

    const unsubMatches = subscribeMatches(
      (nextMatches) => {
        setAllMatches(nextMatches);
        setLoadingMatches(false);
        setSyncError(null);
      },
      (err) => {
        setSyncError(
          err.message || 'No se pudieron sincronizar los partidos desde Firebase.'
        );
        setLoadingMatches(false);
      }
    );

    const unsubTeams = subscribeTeams(
      (nextTeams) => {
        setRemoteTeams(nextTeams.length > 0 ? nextTeams : null);
        setLoadingTeams(false);
      },
      () => {
        setLoadingTeams(false);
      }
    );

    const unsubSettings = subscribePortalSettings(
      (nextSettings) => {
        setPortalSettings(nextSettings);
      },
      () => {
        // Keep fallback default seasons cleanly if settings doc/rules aren't ready yet
      }
    );

    return () => {
      unsubMatches();
      unsubTeams();
      unsubSettings();
    };
  }, [isApproved, authLoading, adminCheckPending]);

  const configuredSeasons = useMemo(
    () => sortSeasonsDesc(portalSettings?.seasons ?? APP_CONFIG.defaultSeasons),
    [portalSettings]
  );

  const defaultSeason = useMemo(() => {
    if (portalSettings?.defaultSeason && configuredSeasons.includes(portalSettings.defaultSeason)) {
      return portalSettings.defaultSeason;
    }
    return configuredSeasons.includes(APP_CONFIG.defaultSeason)
      ? APP_CONFIG.defaultSeason
      : configuredSeasons[0] ?? '2026';
  }, [portalSettings, configuredSeasons]);

  const availableSeasons = useMemo(() => {
    const set = new Set<string>(configuredSeasons);
    for (const m of allMatches) {
      set.add(getMatchSeason(m));
    }
    return sortSeasonsDesc(set);
  }, [configuredSeasons, allMatches]);

  const selectedSeason: SeasonFilter = useMemo(() => {
    if (userSeasonSelection === 'all') return 'all';
    if (userSeasonSelection && availableSeasons.includes(userSeasonSelection)) {
      return userSeasonSelection;
    }
    return defaultSeason;
  }, [userSeasonSelection, availableSeasons, defaultSeason]);

  const setSelectedSeason = useCallback((season: SeasonFilter) => {
    setUserSeasonSelection(season);
    try {
      sessionStorage.setItem(SEASON_SESSION_KEY, season);
    } catch {
      // ignore storage errors
    }
  }, []);

  const saveSeasonSettings = useCallback(async (settings: PortalSettings): Promise<void> => {
    await savePortalSettings(settings);
  }, []);

  const matches = useMemo(() => {
    if (selectedSeason === 'all') return allMatches;
    return allMatches.filter((m) => getMatchSeason(m) === selectedSeason);
  }, [allMatches, selectedSeason]);

  const teamsInFirestore = remoteTeams !== null && remoteTeams.length > 0;
  const teams = useMemo(
    () => (teamsInFirestore && remoteTeams ? remoteTeams : defaultTeams),
    [teamsInFirestore, remoteTeams]
  );

  const getTeamById = useCallback(
    (teamId: string | undefined) => {
      if (!teamId) return undefined;
      return teams.find((t) => t.id === teamId);
    },
    [teams]
  );

  const getTeamMatches = useCallback(
    (teamId: TeamId, season?: SeasonFilter) => {
      const targetSeason = season ?? selectedSeason;
      return allMatches.filter((m) => {
        if (m.teamId !== teamId) return false;
        if (targetSeason === 'all') return true;
        return getMatchSeason(m) === targetSeason;
      });
    },
    [allMatches, selectedSeason]
  );

  const getMatchById = useCallback(
    (matchId: string) => allMatches.find((m) => m.id === matchId),
    [allMatches]
  );

  const saveMatch = useCallback(async (match: Match): Promise<void> => {
    await upsertMatchInFirestore(match);
  }, []);

  const deleteMatch = useCallback(async (matchId: string): Promise<void> => {
    await deleteMatchInFirestore(matchId);
  }, []);

  const duplicateMatch = useCallback(
    async (matchId: string): Promise<Match | null> => {
      const sourceMatch = allMatches.find((m) => m.id === matchId);
      if (!sourceMatch) return null;
      const today = new Date().toISOString().slice(0, 10);
      const rand = Math.random().toString(36).slice(2, 6);
      const newId = `cat-${sourceMatch.teamId.slice(0, 6)}-${today}-${rand}`;
      const cloned: Match = {
        ...(JSON.parse(JSON.stringify(sourceMatch)) as Match),
        id: newId,
        date: today,
        season: getMatchSeason(sourceMatch),
        round: `${sourceMatch.round} (Copia)`,
      };
      await upsertMatchInFirestore(cloned);
      return cloned;
    },
    [allMatches]
  );

  const saveTeam = useCallback(
    async (team: TeamConfig): Promise<void> => {
      if (!teamsInFirestore) {
        const exists = teams.some((t) => t.id === team.id);
        const merged = exists
          ? teams.map((t, idx) =>
              t.id === team.id ? { ...team, order: team.order ?? idx } : { ...t, order: t.order ?? idx }
            )
          : [...teams.map((t, idx) => ({ ...t, order: t.order ?? idx })), { ...team, order: teams.length }];
        await upsertTeamsBatchInFirestore(merged);
        return;
      }
      await upsertTeamInFirestore(team);
    },
    [teamsInFirestore, teams]
  );

  const deleteTeam = useCallback(
    async (teamId: TeamId): Promise<void> => {
      if (!teamsInFirestore) {
        const remaining = teams
          .filter((t) => t.id !== teamId)
          .map((t, idx) => ({ ...t, order: idx }));
        await upsertTeamsBatchInFirestore(remaining);
        return;
      }
      await deleteTeamInFirestore(teamId);
    },
    [teamsInFirestore, teams]
  );

  const reorderTeams = useCallback(async (ordered: TeamConfig[]): Promise<void> => {
    const withOrders = ordered.map((t, idx) => ({ ...t, order: idx }));
    await upsertTeamsBatchInFirestore(withOrders);
  }, []);

  const importMatches = useCallback(async (incoming: Match[]): Promise<number> => {
    await upsertMatchesBatchInFirestore(incoming);
    return incoming.length;
  }, []);

  const seedSampleMatches = useCallback(async (): Promise<number> => {
    await upsertMatchesBatchInFirestore(bundledMatches);
    return bundledMatches.length;
  }, []);

  const exportAllMatchesJson = useCallback(() => {
    const cleaned = allMatches.map(({ source: _source, ...rest }) => rest);
    const blob = new Blob([JSON.stringify(cleaned, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'matches.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, [allMatches]);

  const openImportModal = useCallback((defaultTeamId?: TeamId) => {
    setImportDefaultTeamId(defaultTeamId);
    setImportModalOpen(true);
  }, []);

  const closeImportModal = useCallback(() => {
    setImportModalOpen(false);
  }, []);

  const value = useMemo<MatchContextValue>(
    () => ({
      allMatches,
      matches,
      teams,
      teamsInFirestore,
      availableSeasons,
      configuredSeasons,
      defaultSeason,
      selectedSeason,
      setSelectedSeason,
      saveSeasonSettings,
      backendMode,
      loadingMatches,
      loadingTeams,
      syncError,
      analystMode,
      importModalOpen,
      importDefaultTeamId,
      openImportModal,
      closeImportModal,
      getTeamById,
      getTeamMatches,
      getMatchById,
      saveMatch,
      deleteMatch,
      duplicateMatch,
      saveTeam,
      deleteTeam,
      reorderTeams,
      importMatches,
      seedSampleMatches,
      exportAllMatchesJson,
    }),
    [
      allMatches,
      matches,
      teams,
      teamsInFirestore,
      availableSeasons,
      configuredSeasons,
      defaultSeason,
      selectedSeason,
      setSelectedSeason,
      saveSeasonSettings,
      backendMode,
      loadingMatches,
      loadingTeams,
      syncError,
      analystMode,
      importModalOpen,
      importDefaultTeamId,
      openImportModal,
      closeImportModal,
      getTeamById,
      getTeamMatches,
      getMatchById,
      saveMatch,
      deleteMatch,
      duplicateMatch,
      saveTeam,
      deleteTeam,
      reorderTeams,
      importMatches,
      seedSampleMatches,
      exportAllMatchesJson,
    ]
  );

  return <MatchContext.Provider value={value}>{children}</MatchContext.Provider>;
}

export function useMatches() {
  const ctx = useContext(MatchContext);
  if (!ctx) {
    throw new Error('useMatches debe usarse dentro de MatchProvider');
  }
  return ctx;
}
