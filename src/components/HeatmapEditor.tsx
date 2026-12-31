import { useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Crosshair,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import type {
  HeatmapPoint,
  HeatmapPointCategory,
  HeatmapTeamSide,
  MatchHeatmap,
} from '../types';
import {
  compressHeatmapImageFile,
  createSampleHeatmapPoints,
  estimateDataUrlKb,
  HEATMAP_CATEGORY_META,
  MAX_HEATMAP_POINTS,
} from '../utils/heatmap';
import { PitchHeatmap } from './PitchHeatmap';

interface HeatmapEditorProps {
  heatmap?: MatchHeatmap;
  catName?: string;
  opponentName: string;
  onChange: (next: MatchHeatmap | undefined) => void;
}

export function HeatmapEditor({
  heatmap,
  catName = 'CAT',
  opponentName,
  onChange,
}: HeatmapEditorProps) {
  const hasImage = Boolean(heatmap?.imageDataUrl || heatmap?.imageUrl);
  const hasPoints = Boolean(heatmap?.points && heatmap.points.length > 0);

  const [mode, setMode] = useState<'points' | 'image'>(
    hasImage && !hasPoints ? 'image' : 'points'
  );
  const [brushTeam, setBrushTeam] = useState<HeatmapTeamSide>('cat');
  const [brushCategory, setBrushCategory] = useState<HeatmapPointCategory>('entry');
  const [showPoints, setShowPoints] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentPoints = heatmap?.points ?? [];
  const attackDirection = heatmap?.attackDirection ?? 'right';

  const patchHeatmap = (patch: Partial<MatchHeatmap>) => {
    const next: MatchHeatmap = {
      ...(heatmap ?? {}),
      ...patch,
    };
    const empty =
      (!next.points || next.points.length === 0) &&
      !next.imageDataUrl &&
      !next.imageUrl?.trim();
    onChange(empty ? undefined : next);
  };

  const handlePitchClick = (x: number, y: number) => {
    if (currentPoints.length >= MAX_HEATMAP_POINTS) return;
    const newPoint: HeatmapPoint = {
      x,
      y,
      team: brushTeam,
      category: brushCategory,
    };
    patchHeatmap({ points: [...currentPoints, newPoint] });
  };

  const handleImageFile = async (file: File) => {
    setUploadError(null);
    setUploading(true);
    try {
      const dataUrl = await compressHeatmapImageFile(file);
      patchHeatmap({
        title: heatmap?.title || 'Mapa de calor exportado',
        imageDataUrl: dataUrl,
        imageUrl: undefined,
      });
      setMode('image');
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'No se pudo cargar la imagen.'
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex overflow-hidden rounded-md border border-[#1A0B0D]/20 bg-white">
          <button
            type="button"
            onClick={() => setMode('points')}
            className={`inline-flex cursor-pointer items-center gap-1.5 px-3 py-1.5 font-mono-tech text-[11px] font-semibold transition-colors ${
              mode === 'points'
                ? 'bg-[#1A0B0D] text-white'
                : 'text-[#2A1518]/75 hover:bg-[#F8FAFC]'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5 text-[#FF7A82]" />
            Cancha interactiva ({currentPoints.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('image')}
            className={`inline-flex cursor-pointer items-center gap-1.5 border-l border-[#1A0B0D]/15 px-3 py-1.5 font-mono-tech text-[11px] font-semibold transition-colors ${
              mode === 'image'
                ? 'bg-[#1A0B0D] text-white'
                : 'text-[#2A1518]/75 hover:bg-[#F8FAFC]'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5 text-[#FF7A82]" />
            Imagen externa {hasImage ? '✓' : '(PNG/JPG)'}
          </button>
        </div>

        <span className="font-mono-tech text-[10px] uppercase tracking-wider text-[#2A1518]/55">
          Opcional · Sincronizado con CorteStats
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/70">
            Título del mapa
          </label>
          <input
            type="text"
            maxLength={120}
            value={heatmap?.title ?? ''}
            onChange={(e) => onChange({ ...(heatmap ?? {}), title: e.target.value })}
            placeholder="Ej: Mapa de calor · Ingresos y tiros"
            className="w-full rounded-md border border-[#1A0B0D]/20 bg-white px-3 py-2 text-sm text-[#1A0B0D] placeholder:text-[#2A1518]/35 focus:border-[#B91C1C] focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/70">
            Nota breve (opcional)
          </label>
          <input
            type="text"
            maxLength={240}
            value={heatmap?.note ?? ''}
            onChange={(e) => onChange({ ...(heatmap ?? {}), note: e.target.value })}
            placeholder="Ej: Mayor presencia por banda derecha en Q3-Q4"
            className="w-full rounded-md border border-[#1A0B0D]/20 bg-white px-3 py-2 text-sm text-[#1A0B0D] placeholder:text-[#2A1518]/35 focus:border-[#B91C1C] focus:outline-none"
          />
        </div>
      </div>

      {mode === 'points' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#1A0B0D]/12 bg-[#F8FAFC] p-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono-tech text-[10px] font-semibold uppercase text-[#2A1518]/55">
                Equipo:
              </span>
              <button
                type="button"
                onClick={() => setBrushTeam('cat')}
                className={`cursor-pointer rounded border px-2 py-0.5 font-mono-tech text-[10px] font-semibold transition-colors ${
                  brushTeam === 'cat'
                    ? 'border-[#E11D2E] bg-[#E11D2E] text-white'
                    : 'border-[#1A0B0D]/15 bg-white text-[#1A0B0D]'
                }`}
              >
                {catName}
              </button>
              <button
                type="button"
                onClick={() => setBrushTeam('rival')}
                className={`cursor-pointer rounded border px-2 py-0.5 font-mono-tech text-[10px] font-semibold transition-colors ${
                  brushTeam === 'rival'
                    ? 'border-[#0284C7] bg-[#0284C7] text-white'
                    : 'border-[#1A0B0D]/15 bg-white text-[#1A0B0D]'
                }`}
              >
                {opponentName || 'Rival'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {HEATMAP_CATEGORY_META.map((cat) => {
                const active = brushCategory === cat.key;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => setBrushCategory(cat.key)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-0.5 font-mono-tech text-[10px] font-semibold transition-colors ${
                      active
                        ? 'border-[#1A0B0D] bg-[#1A0B0D] text-white'
                        : 'border-[#1A0B0D]/15 bg-white text-[#2A1518]/75 hover:border-[#1A0B0D]/45'
                    }`}
                  >
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ backgroundColor: cat.color }}
                    />
                    {cat.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <PitchHeatmap
            heatmap={heatmap}
            catName={catName}
            opponentName={opponentName || 'Rival'}
            showPoints={showPoints}
            interactive
            onPitchClick={handlePitchClick}
            showZones
            forceMode="points"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                patchHeatmap({
                  title: heatmap?.title || 'Mapa de calor · Distribución ofensiva',
                  points: createSampleHeatmapPoints(),
                  attackDirection: 'right',
                })
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#1A0B0D]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#1A0B0D] hover:border-[#E11D2E]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#E11D2E]" />
              Cargar ejemplo
            </button>

            <button
              type="button"
              onClick={() =>
                patchHeatmap({
                  attackDirection: attackDirection === 'right' ? 'left' : 'right',
                })
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#1A0B0D]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#1A0B0D] hover:border-[#1A0B0D]"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              Ataque: {attackDirection === 'right' ? '→ Der.' : '← Izq.'}
            </button>

            <button
              type="button"
              onClick={() => setShowPoints((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#1A0B0D]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#1A0B0D] hover:border-[#1A0B0D]"
            >
              {showPoints ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              {showPoints ? 'Ocultar puntos' : 'Mostrar puntos'}
            </button>

            <button
              type="button"
              disabled={currentPoints.length === 0}
              onClick={() => patchHeatmap({ points: currentPoints.slice(0, -1) })}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#1A0B0D]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#1A0B0D] disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Deshacer
            </button>

            <button
              type="button"
              disabled={currentPoints.length === 0}
              onClick={() => patchHeatmap({ points: undefined })}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#EF4444]/35 bg-[#EF4444]/10 px-2.5 py-1 text-xs font-semibold text-[#B91C1C] hover:bg-[#EF4444]/20 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpiar
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#1A0B0D]/25 bg-[#F8FAFC] px-4 py-6 text-center transition-colors hover:border-[#E11D2E] hover:bg-[#E11D2E]/5"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImageFile(file);
                e.target.value = '';
              }}
            />
            {uploading ? (
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1A0B0D]">
                <Loader2 className="h-4 w-4 animate-spin text-[#E11D2E]" />
                Optimizando imagen para Firestore...
              </div>
            ) : (
              <>
                <Upload className="mb-2 h-5 w-5 text-[#E11D2E]" />
                <p className="text-xs font-bold text-[#1A0B0D]">
                  Subí el mapa de calor exportado (.png, .jpg o .webp)
                </p>
                <p className="mt-1 text-[11px] text-[#2A1518]/60">
                  Se comprime automáticamente (&lt;260 KB) para guardarse en la nube y mostrarse en ambas apps.
                </p>
              </>
            )}
          </div>

          <div>
            <label className="mb-1 block font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[#2A1518]/70">
              O pegá una URL externa (https://...)
            </label>
            <input
              type="url"
              value={heatmap?.imageUrl ?? ''}
              onChange={(e) =>
                patchHeatmap({
                  imageUrl: e.target.value,
                  imageDataUrl: e.target.value.trim()
                    ? undefined
                    : heatmap?.imageDataUrl,
                })
              }
              placeholder="https://..."
              className="w-full rounded-md border border-[#1A0B0D]/20 bg-white px-3 py-2 text-sm text-[#1A0B0D] placeholder:text-[#2A1518]/35 focus:border-[#B91C1C] focus:outline-none"
            />
          </div>

          {uploadError && (
            <div className="rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs font-medium text-[#B91C1C]">
              {uploadError}
            </div>
          )}

          {hasImage && (
            <div className="space-y-2">
              <PitchHeatmap
                heatmap={heatmap}
                catName={catName}
                opponentName={opponentName || 'Rival'}
                forceMode="image"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                <span className="font-mono-tech text-[#15803D]">
                  {heatmap?.imageDataUrl
                    ? `Imagen lista · ~${estimateDataUrlKb(heatmap.imageDataUrl)} KB`
                    : 'Imagen externa vinculada'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    patchHeatmap({ imageDataUrl: undefined, imageUrl: undefined })
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#EF4444]/35 bg-[#EF4444]/10 px-2.5 py-1 text-xs font-semibold text-[#B91C1C] hover:bg-[#EF4444]/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Quitar imagen
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
