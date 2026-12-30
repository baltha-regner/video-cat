import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileJson,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMatches } from '../context/MatchContext';
import type { TeamId } from '../types';
import { createCorteStatsTemplate, parseCorteStatsJson } from '../utils/cortestats';

export function ImportModal() {
  const {
    teams,
    selectedSeason,
    defaultSeason,
    importModalOpen,
    importDefaultTeamId,
    closeImportModal,
    importMatches,
    exportAllMatchesJson,
  } = useMatches();
  const activeTemplateSeason = selectedSeason !== 'all' ? selectedSeason : defaultSeason;
  const { isAdmin } = useAuth();

  const [selectedTeamId, setSelectedTeamId] = useState<TeamId>(
    importDefaultTeamId ?? teams[0]?.id ?? 'primera-damas-blanca'
  );
  const [jsonInput, setJsonInput] = useState('');
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (importDefaultTeamId) {
      setSelectedTeamId(importDefaultTeamId);
    }
  }, [importDefaultTeamId]);

  useEffect(() => {
    if (!importModalOpen) {
      setError(null);
      setSuccessMsg(null);
      setImporting(false);
    }
  }, [importModalOpen]);

  if (!importModalOpen) return null;

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSuccessMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setJsonInput(reader.result);
      }
    };
    reader.onerror = () => {
      setError('No se pudo leer el archivo seleccionado.');
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    setError(null);
    setSuccessMsg(null);

    if (!isAdmin) {
      setError(
        'Tu cuenta todavía no tiene permisos de administrador en Firestore (falta el documento admins/{UID}).'
      );
      return;
    }

    if (!jsonInput.trim()) {
      setError('Pegá un JSON de partido o cargá un archivo .json.');
      return;
    }

    const result = parseCorteStatsJson(
      jsonInput,
      selectedTeamId,
      teams.map((t) => t.id)
    );
    if (!result.ok) {
      setError(result.error);
      return;
    }

    setImporting(true);
    try {
      const count = await importMatches(result.matches);
      setSuccessMsg(
        count === 1
          ? `Se importó 1 partido (${result.matches[0].opponent}) directamente en Firebase.`
          : `Se importaron ${count} partidos directamente en Firebase.`
      );
      setJsonInput('');
    } catch (err) {
      setError(
        err instanceof Error
          ? `No se pudo guardar en Firebase: ${err.message}`
          : 'No se pudo guardar en Firebase.'
      );
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadTemplate = () => {
    const template = createCorteStatsTemplate(selectedTeamId, activeTemplateSeason);
    const blob = new Blob([JSON.stringify(template, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `video-cat-plantilla-${selectedTeamId}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleFillSample = () => {
    const template = createCorteStatsTemplate(selectedTeamId, activeTemplateSeason);
    setJsonInput(JSON.stringify(template, null, 2));
    setError(null);
    setSuccessMsg(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A0B0D]/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
    >
      <div className="bp-panel relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#1A0B0D]/12 bg-[#F8FAFC] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#1A0B0D]/15 bg-[#1A0B0D] text-[#FF7A82]">
              <FileJson className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2
                id="import-modal-title"
                className="text-base font-bold tracking-tight text-[#1A0B0D]"
              >
                Importar partido (JSON)
              </h2>
              <p className="text-xs text-[#2A1518]/65">
                Los partidos importados se guardan directamente en Firebase en tiempo real.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeImportModal}
            className="rounded-md p-1.5 text-[#2A1518]/55 transition-colors hover:bg-[#1A0B0D]/8 hover:text-[#1A0B0D] cursor-pointer"
            aria-label="Cerrar modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Team fallback selector & utilities */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="import-team-select"
                className="mb-1 block font-mono-tech text-[11px] font-semibold uppercase tracking-wider text-[#2A1518]/70"
              >
                Equipo por defecto (si falta teamId)
              </label>
              <select
                id="import-team-select"
                value={selectedTeamId}
                onChange={(e) => setSelectedTeamId(e.target.value as TeamId)}
                className="w-full rounded-md border border-[#1A0B0D]/20 bg-white px-3 py-2 text-sm font-medium text-[#1A0B0D] focus:border-[#B91C1C] focus:outline-none"
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code} · {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#1A0B0D]/20 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#1A0B0D] transition-colors hover:border-[#1A0B0D] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Plantilla JSON
              </button>
              <button
                type="button"
                onClick={handleFillSample}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#E11D2E]/50 bg-[#E11D2E]/12 px-3 py-2 text-xs font-semibold text-[#1A0B0D] transition-colors hover:bg-[#E11D2E]/22 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#B91C1C]" />
                Cargar ejemplo
              </button>
            </div>
          </div>

          {/* File upload drop button */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-[#1A0B0D]/30 bg-[#F8FAFC] px-4 py-3 text-xs font-semibold text-[#1A0B0D] transition-colors hover:border-[#B91C1C] hover:bg-[#E11D2E]/8 cursor-pointer"
            >
              <Upload className="h-4 w-4 text-[#B91C1C]" />
              Seleccionar archivo .json de partido
            </button>
          </div>

          {/* Raw JSON textarea */}
          <div>
            <label
              htmlFor="cortestats-json-input"
              className="mb-1 block font-mono-tech text-[11px] font-semibold uppercase tracking-wider text-[#2A1518]/70"
            >
              Contenido JSON (1 partido o array de partidos)
            </label>
            <textarea
              id="cortestats-json-input"
              rows={9}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder='{\n  "teamId": "primera-damas-blanca",\n  "date": "2026-04-25",\n  "opponent": "Barrio Parque",\n  "score": { "cat": 2, "rival": 1 },\n  ...\n}'
              className="w-full rounded-md border border-[#1A0B0D]/20 bg-[#F8FAFC] p-3 font-mono-tech text-xs text-[#1A0B0D] placeholder:text-[#2A1518]/35 focus:border-[#B91C1C] focus:bg-white focus:outline-none"
            />
          </div>

          {/* Feedback */}
          {error && (
            <div className="flex items-start gap-2 rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-[#B91C1C]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2 rounded-md border border-[#22C55E]/40 bg-[#22C55E]/12 p-3 text-xs text-[#15803D]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 rounded-md border border-[#1A0B0D]/12 bg-[#F8FAFC] px-3 py-2.5 text-xs">
            <span className="text-[#2A1518]/75">Respaldo manual en archivo JSON:</span>
            <button
              type="button"
              onClick={exportAllMatchesJson}
              className="inline-flex items-center gap-1 font-semibold text-[#B91C1C] hover:underline cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar matches.json
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-[#1A0B0D]/12 bg-[#F8FAFC] px-5 py-3">
          <button
            type="button"
            onClick={closeImportModal}
            className="rounded-md border border-[#1A0B0D]/20 bg-white px-4 py-2 text-xs font-semibold text-[#1A0B0D] hover:bg-[#F4F6F8] cursor-pointer"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={handleImport}
            disabled={importing || !isAdmin}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1A0B0D] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#3A1519] disabled:opacity-50 cursor-pointer"
          >
            {importing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF7A82]" />
            ) : (
              <Upload className="h-3.5 w-3.5 text-[#FF7A82]" />
            )}
            Importar a Firebase
          </button>
        </div>
      </div>
    </div>
  );
}
