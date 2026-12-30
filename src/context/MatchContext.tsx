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
  deleteTeamInFirestore,
  sortTeams,
  subscribeTeams,
  upsertTeamInFirestore,
  upsertTeamsBatchInFirestore,
} from '../services/teamsService';
import type { Match, TeamConfig, TeamId } from '../types';
import { sortMatchesByDateDesc } from '../utils/stats';
import { useAuth } from './AuthContext';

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

export type BackendMode = 'firebase' | 'demo';

interface MatchContextValue {
  matches: Match[];
  teams: TeamConfig[];
  teamsInFirestore: boolean;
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
  getTeamMatches: (teamId: TeamId) => Match[];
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
  const { user } = useAuth();
  const analystMode = Boolean(user);

  const backendMode: BackendMode = isFirebaseConfigured ? 'firebase' : 'demo';

  const [matches, setMatches] = useState<Match[]>(() =>
    isFirebaseConfigured ? [] : bundledMatches
  );
  const [remoteTeams, setRemoteTeams] = useState<TeamConfig[] | null>(null);
  const [loadingMatches, setLoadingMatches] = useState<boolean>(isFirebaseConfigured);
  const [loadingTeams, setLoadingTeams] = useState<boolean>(isFirebaseConfigured);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importDefaultTeamId, setImportDefaultTeamId] = useState<TeamId | undefined>(undefined);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setMatches(bundledMatches);
      setRemoteTeams(null);
      setLoadingMatches(false);
      setLoadingTeams(false);
      setSyncError(null);
      return;
    }

    setLoadingMatches(true);
    setLoadingTeams(true);
    setSyncError(null);

    const unsubMatches = subscribeMatches(
      (nextMatches) => {
        setMatches(nextMatches);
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
        // Keep fallback default teams cleanly if rules/collection aren't ready yet
        setLoadingTeams(false);
      }
    );

    return () => {
      unsubMatches();
      unsubTeams();
    };
  }, []);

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
    (teamId: TeamId) => matches.filter((m) => m.teamId === teamId),
    [matches]
  );

  const getMatchById = useCallback(
    (matchId: string) => matches.find((m) => m.id === matchId),
    [matches]
  );

  const saveMatch = useCallback(async (match: Match): Promise<void> => {
    await upsertMatchInFirestore(match);
  }, []);

  const deleteMatch = useCallback(async (matchId: string): Promise<void> => {
    await deleteMatchInFirestore(matchId);
  }, []);

  const duplicateMatch = useCallback(
    async (matchId: string): Promise<Match | null> => {
      const sourceMatch = matches.find((m) => m.id === matchId);
      if (!sourceMatch) return null;
      const today = new Date().toISOString().slice(0, 10);
      const rand = Math.random().toString(36).slice(2, 6);
      const newId = `cat-${sourceMatch.teamId.slice(0, 6)}-${today}-${rand}`;
      const cloned: Match = {
        ...(JSON.parse(JSON.stringify(sourceMatch)) as Match),
        id: newId,
        date: today,
        round: `${sourceMatch.round} (Copia)`,
      };
      await upsertMatchInFirestore(cloned);
      return cloned;
    },
    [matches]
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
    const cleaned = matches.map(({ source: _source, ...rest }) => rest);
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
  }, [matches]);

  const openImportModal = useCallback((defaultTeamId?: TeamId) => {
    setImportDefaultTeamId(defaultTeamId);
    setImportModalOpen(true);
  }, []);

  const closeImportModal = useCallback(() => {
    setImportModalOpen(false);
  }, []);

  const value = useMemo<MatchContextValue>(
    () => ({
      matches,
      teams,
      teamsInFirestore,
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
      matches,
      teams,
      teamsInFirestore,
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
