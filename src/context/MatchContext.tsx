import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import bundledMatchesRaw from '../data/matches.json';
import type { Match, TeamId } from '../types';
import { sortMatchesByDateDesc } from '../utils/stats';

const LOCAL_STORAGE_KEY = 'videocat_local_matches_v1';
const ANALYST_MODE_KEY = 'videocat_analyst_mode_v1';

const bundledMatches: Match[] = (bundledMatchesRaw as Match[]).map((m) => ({
  ...m,
  source: 'bundled',
}));

function loadLocalMatches(): Match[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Match[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((m) => ({ ...m, source: 'local' }));
  } catch {
    return [];
  }
}

interface MatchContextValue {
  matches: Match[];
  localMatchCount: number;
  analystMode: boolean;
  importModalOpen: boolean;
  importDefaultTeamId: TeamId | undefined;
  toggleAnalystMode: () => void;
  openImportModal: (defaultTeamId?: TeamId) => void;
  closeImportModal: () => void;
  getTeamMatches: (teamId: TeamId) => Match[];
  getMatchById: (matchId: string) => Match | undefined;
  importMatches: (incoming: Match[]) => number;
  removeLocalMatch: (matchId: string) => void;
  clearLocalMatches: () => void;
  exportAllMatchesJson: () => void;
}

const MatchContext = createContext<MatchContextValue | undefined>(undefined);

export function MatchProvider({ children }: { children: ReactNode }) {
  const [localMatches, setLocalMatches] = useState<Match[]>(() => loadLocalMatches());
  const [analystMode, setAnalystMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ANALYST_MODE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importDefaultTeamId, setImportDefaultTeamId] = useState<TeamId | undefined>(undefined);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localMatches));
    } catch {
      // Ignore storage quota errors silently
    }
  }, [localMatches]);

  useEffect(() => {
    try {
      localStorage.setItem(ANALYST_MODE_KEY, String(analystMode));
    } catch {
      // Ignore storage errors silently
    }
  }, [analystMode]);

  const matches = useMemo(() => {
    const map = new Map<string, Match>();
    for (const m of bundledMatches) {
      map.set(m.id, m);
    }
    for (const m of localMatches) {
      map.set(m.id, { ...m, source: 'local' });
    }
    return sortMatchesByDateDesc(Array.from(map.values()));
  }, [localMatches]);

  const getTeamMatches = useCallback(
    (teamId: TeamId) => matches.filter((m) => m.teamId === teamId),
    [matches]
  );

  const getMatchById = useCallback(
    (matchId: string) => matches.find((m) => m.id === matchId),
    [matches]
  );

  const importMatches = useCallback((incoming: Match[]) => {
    setLocalMatches((prev) => {
      const map = new Map<string, Match>();
      for (const m of prev) map.set(m.id, m);
      for (const m of incoming) {
        map.set(m.id, { ...m, source: 'local' });
      }
      return Array.from(map.values());
    });
    return incoming.length;
  }, []);

  const removeLocalMatch = useCallback((matchId: string) => {
    setLocalMatches((prev) => prev.filter((m) => m.id !== matchId));
  }, []);

  const clearLocalMatches = useCallback(() => {
    setLocalMatches([]);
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

  const toggleAnalystMode = useCallback(() => {
    setAnalystMode((v) => !v);
  }, []);

  const openImportModal = useCallback((defaultTeamId?: TeamId) => {
    setImportDefaultTeamId(defaultTeamId);
    setImportModalOpen(true);
  }, []);

  const closeImportModal = useCallback(() => {
    setImportModalOpen(false);
  }, []);

  const value: MatchContextValue = {
    matches,
    localMatchCount: localMatches.length,
    analystMode,
    importModalOpen,
    importDefaultTeamId,
    toggleAnalystMode,
    openImportModal,
    closeImportModal,
    getTeamMatches,
    getMatchById,
    importMatches,
    removeLocalMatch,
    clearLocalMatches,
    exportAllMatchesJson,
  };

  return <MatchContext.Provider value={value}>{children}</MatchContext.Provider>;
}

export function useMatches() {
  const ctx = useContext(MatchContext);
  if (!ctx) {
    throw new Error('useMatches debe usarse dentro de MatchProvider');
  }
  return ctx;
}
