import type { AppConfig, TeamConfig, TeamId } from './types';

export const APP_CONFIG: AppConfig = {
  appName: 'Video CAT',
  appShort: 'VCAT',
  clubName: 'Club Atlético Talleres',
  clubShort: 'CAT',
  department: 'Área Videoanálisis',
  season: 'Temporada 2026',
  cortestatsIntegrationLabel: 'Formato CorteStats v2',
  contactNote: 'Base de datos táctica y biblioteca de video — Hockey sobre Césped',
  github: {
    owner: 'baltha-regner',
    repo: 'video-cat',
    branch: 'main',
    filePath: 'src/data/matches.json',
  },
  teams: [
    {
      id: 'primera-damas-blanca',
      code: 'CAT-01',
      name: 'Primera Damas Blanca',
      shortName: '1ª Damas Blanca',
      division: 'Plantel Superior · Damas A',
      branch: 'Damas',
      coach: 'Cuerpo Técnico Damas Blanca',
      tournamentDefault: 'Torneo Oficial Damas A',
    },
    {
      id: 'primera-damas-roja',
      code: 'CAT-02',
      name: 'Primera Damas Roja',
      shortName: '1ª Damas Roja',
      division: 'Plantel Superior · Damas B1',
      branch: 'Damas',
      coach: 'Cuerpo Técnico Damas Roja',
      tournamentDefault: 'Torneo Oficial Damas B1',
    },
    {
      id: 'primera-caballeros',
      code: 'CAT-03',
      name: 'Primera Caballeros',
      shortName: '1ª Caballeros',
      division: 'Plantel Superior · Caballeros',
      branch: 'Caballeros',
      coach: 'Cuerpo Técnico Caballeros',
      tournamentDefault: 'Torneo Oficial Caballeros',
    },
    {
      id: 'sub-16',
      code: 'CAT-16',
      name: 'Sub-16',
      shortName: 'Sub-16',
      division: 'Categoría Formativa · 6ª División',
      branch: 'Formativas',
      coach: 'Staff Juveniles',
      tournamentDefault: 'Torneo Oficial Juveniles',
    },
    {
      id: 'sub-14',
      code: 'CAT-14',
      name: 'Sub-14',
      shortName: 'Sub-14',
      division: 'Categoría Formativa · 7ª División',
      branch: 'Formativas',
      coach: 'Staff Juveniles',
      tournamentDefault: 'Torneo Oficial Juveniles',
    },
    {
      id: 'sub-12',
      code: 'CAT-12',
      name: 'Sub-12',
      shortName: 'Sub-12',
      division: 'Categoría Formativa · 8ª División',
      branch: 'Formativas',
      coach: 'Staff Infantiles',
      tournamentDefault: 'Encuentros Oficiales FACHSC',
    },
  ],
};

export function getTeamById(teamId: string | undefined): TeamConfig | undefined {
  if (!teamId) return undefined;
  return APP_CONFIG.teams.find((t) => t.id === (teamId as TeamId));
}
