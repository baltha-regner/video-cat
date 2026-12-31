export type TeamId = string;

export type MatchResult = 'win' | 'draw' | 'loss';

export type VenueType = 'Local' | 'Visitante' | 'Neutral';

export type QuarterLabel = 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'SO';

export type ClipCategory = string;

export const CLIP_CATEGORIES: readonly ClipCategory[] = [
  'Goles',
  'Córner Corto',
  'Ingresos',
  'Salidas',
  'Defensa',
] as const;

export interface QuarterScore {
  quarter: QuarterLabel;
  cat: number;
  rival: number;
}

export interface PenaltyCornerStats {
  converted: number;
  total: number;
}

export interface CardStats {
  green: number;
  yellow: number;
  red: number;
}

export interface TeamMatchStats {
  circleEntries: number;
  shotsOnGoal: number;
  penaltyCorners: PenaltyCornerStats;
  possessionPct?: number;
  recoveries?: number;
  cards?: CardStats;
}

export interface MatchStats {
  cat: TeamMatchStats;
  rival: TeamMatchStats;
}

export interface VideoClip {
  id: string;
  title: string;
  category: ClipCategory;
  quarter: QuarterLabel;
  /** Clock shown on pitch / video, e.g. "08:42" */
  matchClock: string;
  /** Seconds offset inside the match video (?t=...) */
  timestampSeconds: number;
  /** Optional individual YouTube clip URL (overrides main video when selected) */
  youtubeUrl?: string;
  /** Optional direct Google Drive clip URL */
  driveUrl?: string;
  /** Optional team label from tagging software (e.g. "CAT" / "Rival") */
  team?: string;
  outcome?: string;
  players?: string[];
  note?: string;
}

export interface AnalystNote {
  type: 'fortaleza' | 'mejora' | 'clave';
  title: string;
  body: string;
}

export interface MatchVideo {
  /** Unlisted YouTube full-match video URL or ID */
  youtubeUrl?: string;
  /** Unlisted YouTube clips playlist URL or ID */
  youtubePlaylistUrl?: string;
  /** Google Drive folder URL with raw video & exports */
  driveFolderUrl?: string;
  /** Optional descriptive label */
  label?: string;
}

export interface Match {
  id: string;
  teamId: TeamId;
  date: string; // ISO YYYY-MM-DD
  tournament: string;
  round: string;
  opponent: string;
  opponentShort?: string;
  venueType: VenueType;
  venue?: string;
  score: {
    cat: number;
    rival: number;
  };
  quarters: QuarterScore[];
  stats: MatchStats;
  video: MatchVideo;
  clips: VideoClip[];
  analystNotes: AnalystNote[];
  analyst?: string;
  season?: string;
  cortestatsVersion?: string;
  /** Runtime metadata to distinguish bundled matches.json vs locally imported matches */
  source?: 'bundled' | 'local';
}

export type SeasonFilter = string; // 4-digit year e.g. '2026' | '2027', or 'all'

export interface PortalSettings {
  seasons: string[];
  defaultSeason: string;
}

export interface TeamConfig {
  id: TeamId;
  code: string;
  name: string;
  shortName: string;
  division: string;
  branch: 'Damas' | 'Caballeros' | 'Formativas' | 'Mixto';
  coach?: string;
  tournamentDefault: string;
  order?: number;
}

export interface AppConfig {
  appName: string;
  appShort: string;
  clubName: string;
  clubShort: string;
  department: string;
  season: string;
  defaultSeason: string;
  defaultSeasons: string[];
  contactNote: string;
  teams: TeamConfig[];
}

export interface TeamSeasonKPIs {
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  pcConverted: number;
  pcTotal: number;
  pcEfficiency: number | null;
  avgCircleEntries: number | null;
  avgRivalCircleEntries: number | null;
  avgShotsOnGoal: number | null;
  totalClips: number;
}
