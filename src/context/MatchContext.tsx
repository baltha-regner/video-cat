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

const LEGACY_LOCAL_STORAGE_KEY = 'videocat_local_matches_v1';
const STORE_V2_KEY = 'videocat_store_v2';
const ANALYST_MODE_KEY = 'videocat_analyst_mode_v1';

interface StoredMatchesState {
  matches: Match[];
  baseBundledHash: string;
  status: 'draft' | 'published';
  updatedAt: string;
}

function hashString(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

const BUNDLED_HASH = hashString(JSON.stringify(bundledMatchesRaw));

const bundledMatches: Match[] = (bundledMatchesRaw as Match[]).map((m) => ({
  ...m,
  source: 'bundled',
}));

function mergeWithBundled(base: Match[], overrides: Match[]): Match[] {
  const map = new Map<string, Match>();
  for (const m of base) map.set(m.id, m);
  for (const m of overrides) {
    map.set(m.id, { ...m, source: 'local' });
  }
  return sortMatchesByDateDesc(Array.from(map.values()));
}

function loadInitialStore(): StoredMatchesState | null {
  try {
    const rawV2 = localStorage.getItem(STORE_V2_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<StoredMatchesState>;
      if (
        parsed &&
        Array.isArray(parsed.matches) &&
        (parsed.status === 'draft' || parsed.status === 'published')
      ) {
        if (parsed.status === 'published' && parsed.baseBundledHash !== BUNDLED_HASH) {
          localStorage.removeItem(STORE_V2_KEY);
          return null;
        }
        return {
          matches: parsed.matches,
          baseBundledHash: parsed.baseBundledHash ?? BUNDLED_HASH,
          status: parsed.status,
          updatedAt: parsed.updatedAt ?? new Date().toISOString(),
        };
      }
    }

    // Migrate legacy v1 local imports once into a v2 draft
    const rawV1 = localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
    if (rawV1) {
      const legacy = JSON.parse(rawV1) as Match[];
      if (Array.isArray(legacy) && legacy.length > 0) {
        const migrated: StoredMatchesState = {
          matches: mergeWithBundled(bundledMatches, legacy),
          baseBundledHash: BUNDLED_HASH,
          status: 'draft',
          updatedAt: new Date().toISOString(),
        };
        localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
        localStorage.setItem(STORE_V2_KEY, JSON.stringify(migrated));
        return migrated;
      }
      localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
    }
  } catch {
    return null;
  }
  return null;
}

interface MatchContextValue {
  matches: Match[];
  localMatchCount: number;
  hasUnsavedChanges: boolean;
  isPublishedPendingBuild: boolean;
  analystMode: boolean;
  importModalOpen: boolean;
  importDefaultTeamId: TeamId | undefined;
  toggleAnalystMode: () => void;
  openImportModal: (defaultTeamId?: TeamId) => void;
  closeImportModal: () => void;
  getTeamMatches: (teamId: TeamId) => Match[];
  getMatchById: (matchId: string) => Match | undefined;
  saveMatch: (match: Match) => void;
  deleteMatch: (matchId: string) => void;
  duplicateMatch: (matchId: string) => Match | null;
  replaceAllMatches: (nextMatches: Match[], status?: 'draft' | 'published') => void;
  markPublished: (overrideMatches?: Match[]) => void;
  discardDraft: () => void;
  importMatches: (incoming: Match[]) => number;
  removeLocalMatch: (matchId: string) => void;
  clearLocalMatches: () => void;
  exportAllMatchesJson: () => void;
}

const MatchContext = createContext<MatchContextValue | undefined>(undefined);

export function MatchProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<StoredMatchesState | null>(() => loadInitialStore());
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
      if (store === null) {
        localStorage.removeItem(STORE_V2_KEY);
      } else {
        localStorage.setItem(STORE_V2_KEY, JSON.stringify(store));
      }
    } catch {
      // Ignore storage quota errors silently
    }
  }, [store]);

  useEffect(() => {
    try {
      localStorage.setItem(ANALYST_MODE_KEY, String(analystMode));
    } catch {
      // Ignore storage errors silently
    }
  }, [analystMode]);

  const matches = useMemo(() => {
    const list = store ? store.matches : bundledMatches;
    return sortMatchesByDateDesc(list);
  }, [store]);

  const hasUnsavedChanges = store !== null && store.status === 'draft';
  const isPublishedPendingBuild = store !== null && store.status === 'published';

  const localMatchCount = useMemo(() => {
    if (!hasUnsavedChanges || !store) return 0;
    const bundledMap = new Map<string, string>();
    for (const m of bundledMatches) {
      const { source: _s, ...rest } = m;
      bundledMap.set(m.id, JSON.stringify(rest));
    }
    let diffs = 0;
    const seen = new Set<string>();
    for (const m of store.matches) {
      seen.add(m.id);
      const { source: _s, ...rest } = m;
      if (bundledMap.get(m.id) !== JSON.stringify(rest)) {
        diffs++;
      }
    }
    for (const id of bundledMap.keys()) {
      if (!seen.has(id)) diffs++;
    }
    return diffs;
  }, [hasUnsavedChanges, store]);

  const getTeamMatches = useCallback(
    (teamId: TeamId) => matches.filter((m) => m.teamId === teamId),
    [matches]
  );

  const getMatchById = useCallback(
    (matchId: string) => matches.find((m) => m.id === matchId),
    [matches]
  );

  const saveMatch = useCallback((match: Match) => {
    setStore((prev) => {
      const current = prev ? prev.matches : bundledMatches;
      const exists = current.some((m) => m.id === match.id);
      const saved: Match = { ...match, source: 'local' };
      const nextMatches = exists
        ? current.map((m) => (m.id === match.id ? saved : m))
        : [saved, ...current];
      return {
        matches: sortMatchesByDateDesc(nextMatches),
        baseBundledHash: BUNDLED_HASH,
        status: 'draft',
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const deleteMatch = useCallback((matchId: string) => {
    setStore((prev) => {
      const current = prev ? prev.matches : bundledMatches;
      return {
        matches: sortMatchesByDateDesc(current.filter((m) => m.id !== matchId)),
        baseBundledHash: BUNDLED_HASH,
        status: 'draft',
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const duplicateMatch = useCallback(
    (matchId: string): Match | null => {
      const sourceMatch = matches.find((m) => m.id === matchId);
      if (!sourceMatch) return null;
      const today = new Date().toISOString().slice(0, 10);
      const rand = Math.random().toString(36).slice(2, 6);
      const newId = `cat-${sourceMatch.teamId.slice(0, 6)}-${today}-${rand}`;
      const cloned: Match = {
        ...JSON.parse(JSON.stringify(sourceMatch)),
        id: newId,
        date: today,
        round: `${sourceMatch.round} (Copia)`,
        source: 'local',
      };
      setStore((prev) => {
        const current = prev ? prev.matches : bundledMatches;
        return {
          matches: sortMatchesByDateDesc([cloned, ...current]),
          baseBundledHash: BUNDLED_HASH,
          status: 'draft',
          updatedAt: new Date().toISOString(),
        };
      });
      return cloned;
    },
    [matches]
  );

  const replaceAllMatches = useCallback(
    (nextMatches: Match[], status: 'draft' | 'published' = 'published') => {
      const normalized = sortMatchesByDateDesc(
        nextMatches.map((m) => ({
          ...m,
          source: status === 'draft' ? 'local' : 'bundled',
        }))
      );
      setStore({
        matches: normalized,
        baseBundledHash: BUNDLED_HASH,
        status,
        updatedAt: new Date().toISOString(),
      });
    },
    []
  );

  const markPublished = useCallback((overrideMatches?: Match[]) => {
    setStore((prev) => {
      const list = overrideMatches ?? (prev ? prev.matches : bundledMatches);
      return {
        matches: sortMatchesByDateDesc(list.map((m) => ({ ...m, source: 'bundled' }))),
        baseBundledHash: BUNDLED_HASH,
        status: 'published',
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const discardDraft = useCallback(() => {
    setStore(null);
  }, []);

  const importMatches = useCallback((incoming: Match[]) => {
    setStore((prev) => {
      const current = prev ? prev.matches : bundledMatches;
      return {
        matches: mergeWithBundled(current, incoming),
        baseBundledHash: BUNDLED_HASH,
        status: 'draft',
        updatedAt: new Date().toISOString(),
      };
    });
    return incoming.length;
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
    localMatchCount,
    hasUnsavedChanges,
    isPublishedPendingBuild,
    analystMode,
    importModalOpen,
    importDefaultTeamId,
    toggleAnalystMode,
    openImportModal,
    closeImportModal,
    getTeamMatches,
    getMatchById,
    saveMatch,
    deleteMatch,
    duplicateMatch,
    replaceAllMatches,
    markPublished,
    discardDraft,
    importMatches,
    removeLocalMatch: deleteMatch,
    clearLocalMatches: discardDraft,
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
