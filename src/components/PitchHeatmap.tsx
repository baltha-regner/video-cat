import { useMemo, type MouseEvent } from 'react';
import type {
  HeatmapPointCategory,
  HeatmapTeamSide,
  MatchHeatmap,
} from '../types';
import {
  computeHeatmapZones,
  filterHeatmapPoints,
  HEATMAP_CATEGORY_MAP,
  isValidHttpImageUrl,
  isValidImageDataUrl,
  renderHeatmapOverlayDataUrl,
} from '../utils/heatmap';

interface PitchHeatmapProps {
  heatmap?: MatchHeatmap | null;
  catName?: string;
  opponentName: string;
  teamFilter?: 'all' | HeatmapTeamSide;
  categoryFilter?: 'all' | HeatmapPointCategory;
  showPoints?: boolean;
  interactive?: boolean;
  onPitchClick?: (x: number, y: number) => void;
  showZones?: boolean;
  forceMode?: 'auto' | 'points' | 'image';
}

export function PitchHeatmap({
  heatmap,
  catName = 'CAT',
  opponentName,
  teamFilter = 'all',
  categoryFilter = 'all',
  showPoints = true,
  interactive = false,
  onPitchClick,
  showZones = true,
  forceMode = 'auto',
}: PitchHeatmapProps) {
  const externalImageSrc =
    heatmap?.imageDataUrl && isValidImageDataUrl(heatmap.imageDataUrl)
      ? heatmap.imageDataUrl
      : heatmap?.imageUrl && isValidHttpImageUrl(heatmap.imageUrl)
        ? heatmap.imageUrl
        : null;

  const filteredPoints = useMemo(
    () => filterHeatmapPoints(heatmap?.points, teamFilter, categoryFilter),
    [heatmap?.points, teamFilter, categoryFilter]
  );

  const hasPoints = Boolean(heatmap?.points && heatmap.points.length > 0);
  const renderAsImage =
    !interactive &&
    Boolean(externalImageSrc) &&
    (forceMode === 'image' || (forceMode === 'auto' && !hasPoints));

  const overlayDataUrl = useMemo(() => {
    if (renderAsImage || filteredPoints.length === 0) return null;
    return renderHeatmapOverlayDataUrl(filteredPoints, 140, 74);
  }, [renderAsImage, filteredPoints]);

  const attackDirection = heatmap?.attackDirection === 'left' ? 'left' : 'right';
  const zones = useMemo(
    () => computeHeatmapZones(filteredPoints, attackDirection),
    [filteredPoints, attackDirection]
  );

  const handleSvgClick = (e: MouseEvent<SVGSVGElement>) => {
    if (!interactive || !onPitchClick) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const vx = ((e.clientX - rect.left) / rect.width) * 420;
    const vy = ((e.clientY - rect.top) / rect.height) * 220;

    const px = Math.max(0, Math.min(100, ((vx - 14) / 392) * 100));
    const py = Math.max(0, Math.min(100, ((vy - 12) / 196) * 100));
    onPitchClick(Math.round(px * 10) / 10, Math.round(py * 10) / 10);
  };

  if (renderAsImage && externalImageSrc) {
    return (
      <div className="space-y-2.5">
        <div className="overflow-hidden rounded-lg border border-[#1A0B0D]/15 bg-[#F8FAFC] p-2">
          <img
            src={externalImageSrc}
            alt={heatmap?.title || 'Mapa de calor'}
            className="mx-auto max-h-[420px] w-full object-contain"
          />
        </div>
        {heatmap?.note && (
          <p className="text-center text-xs text-[#2A1518]/70">{heatmap.note}</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="relative overflow-hidden rounded-lg border border-[#1A0B0D]/15 bg-[#F8FAFC] p-1.5">
        <svg
          viewBox="0 0 420 220"
          className={`block h-auto w-full ${interactive ? 'cursor-crosshair' : ''}`}
          role={interactive ? 'button' : 'img'}
          aria-label={heatmap?.title || 'Mapa de calor en cancha de hockey'}
          onClick={handleSvgClick}
        >
          <rect x="14" y="12" width="392" height="196" fill="#FFFFFF" />

          {Array.from({ length: 8 }).map((_, i) => (
            <rect
              key={i}
              x={14 + i * 49}
              y="12"
              width="49"
              height="196"
              fill={i % 2 === 0 ? 'rgba(26,11,13,0.024)' : 'transparent'}
            />
          ))}

          {/* Third divider guides */}
          <line
            x1={14 + 392 / 3}
            y1="12"
            x2={14 + 392 / 3}
            y2="208"
            stroke="#1A0B0D"
            strokeOpacity="0.1"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
          <line
            x1={14 + (392 * 2) / 3}
            y1="12"
            x2={14 + (392 * 2) / 3}
            y2="208"
            stroke="#1A0B0D"
            strokeOpacity="0.1"
            strokeWidth="1"
            strokeDasharray="3 5"
          />

          {/* Thermal density PNG overlay */}
          {overlayDataUrl && (
            <image
              href={overlayDataUrl}
              x="14"
              y="12"
              width="392"
              height="196"
              preserveAspectRatio="none"
              style={{ imageRendering: 'auto', opacity: 0.9 }}
            />
          )}

          {/* Field hockey pitch lines */}
          <rect
            x="14"
            y="12"
            width="392"
            height="196"
            fill="none"
            stroke="#1A0B0D"
            strokeWidth="1.7"
            strokeOpacity="0.88"
          />
          <rect x="6" y="95" width="8" height="30" fill="none" stroke="#1A0B0D" strokeWidth="1.3" />
          <rect x="406" y="95" width="8" height="30" fill="none" stroke="#1A0B0D" strokeWidth="1.3" />
          <line x1="210" y1="12" x2="210" y2="208" stroke="#1A0B0D" strokeWidth="1.2" strokeOpacity="0.8" />
          <line
            x1="112"
            y1="12"
            x2="112"
            y2="208"
            stroke="#1A0B0D"
            strokeWidth="1"
            strokeOpacity="0.6"
            strokeDasharray="5 4"
          />
          <line
            x1="308"
            y1="12"
            x2="308"
            y2="208"
            stroke="#1A0B0D"
            strokeWidth="1"
            strokeOpacity="0.6"
            strokeDasharray="5 4"
          />
          <path d="M 14 58 A 52 52 0 0 1 14 162" fill="none" stroke="#1A0B0D" strokeWidth="1.4" strokeOpacity="0.9" />
          <path
            d="M 14 42 A 68 68 0 0 1 14 178"
            fill="none"
            stroke="#1A0B0D"
            strokeWidth="1"
            strokeOpacity="0.4"
            strokeDasharray="3 4"
          />
          <path d="M 406 58 A 52 52 0 0 0 406 162" fill="none" stroke="#1A0B0D" strokeWidth="1.4" strokeOpacity="0.9" />
          <path
            d="M 406 42 A 68 68 0 0 0 406 178"
            fill="none"
            stroke="#1A0B0D"
            strokeWidth="1"
            strokeOpacity="0.4"
            strokeDasharray="3 4"
          />
          <circle cx="42" cy="110" r="2.2" fill="#1A0B0D" />
          <circle cx="378" cy="110" r="2.2" fill="#1A0B0D" />
          <circle cx="210" cy="110" r="2.6" fill="#1A0B0D" />

          {showPoints &&
            filteredPoints.map((pt, idx) => {
              const cx = 14 + (pt.x / 100) * 392;
              const cy = 12 + (pt.y / 100) * 196;
              const isRival = pt.team === 'rival';
              const catMeta = HEATMAP_CATEGORY_MAP[pt.category ?? 'general'];
              const fill = isRival ? '#0284C7' : catMeta.color;
              const isGoal = pt.category === 'goal';
              return (
                <circle
                  key={`${idx}-${pt.x}-${pt.y}`}
                  cx={cx}
                  cy={cy}
                  r={isGoal ? 4.8 : 3.2}
                  fill={fill}
                  stroke="#FFFFFF"
                  strokeWidth={isGoal ? 1.5 : 1}
                  fillOpacity={isGoal ? 0.98 : 0.88}
                />
              );
            })}

          {/* Attack direction */}
          <g opacity="0.78">
            <line x1="176" y1="215" x2="244" y2="215" stroke="#E11D2E" strokeWidth="1.4" />
            {attackDirection === 'right' ? (
              <polygon points="248,215 241,212 241,218" fill="#E11D2E" />
            ) : (
              <polygon points="172,215 179,212 179,218" fill="#E11D2E" />
            )}
          </g>
        </svg>

        {interactive && filteredPoints.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 text-center font-mono-tech text-[11px] font-bold uppercase tracking-wider text-[#2A1518]/45">
            Hacé clic en la cancha para marcar puntos
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[10px] font-semibold uppercase tracking-wide text-[#2A1518]/65">
        <div className="flex items-center gap-2">
          <span>Baja</span>
          <span
            className="inline-block h-2 w-20 rounded-xs border border-[#1A0B0D]/20"
            style={{
              background:
                'linear-gradient(90deg, #0EA5E9 0%, #22C55E 32%, #FACC15 58%, #F97316 80%, #E11D2E 100%)',
            }}
          />
          <span>Alta</span>
        </div>
        <span>
          {filteredPoints.length} {filteredPoints.length === 1 ? 'punto' : 'puntos'} ·{' '}
          {teamFilter === 'cat'
            ? catName
            : teamFilter === 'rival'
              ? opponentName
              : `${catName} / ${opponentName}`}
        </span>
      </div>

      {/* Zone Breakdown */}
      {showZones && zones.total > 0 && (
        <div className="grid grid-cols-3 divide-x divide-[#1A0B0D]/10 overflow-hidden rounded-md border border-[#1A0B0D]/12 bg-[#F8FAFC]">
          <div className="px-2 py-2 text-center">
            <span className="block font-mono-tech text-[9px] font-semibold uppercase text-[#2A1518]/50">
              Defensiva
            </span>
            <span className="font-mono-tech text-sm font-bold text-[#1A0B0D]">
              {zones.defensivePct}%{' '}
              <span className="text-[10px] font-normal text-[#2A1518]/55">
                ({zones.defensiveCount})
              </span>
            </span>
          </div>
          <div className="px-2 py-2 text-center">
            <span className="block font-mono-tech text-[9px] font-semibold uppercase text-[#2A1518]/50">
              Mediocampo
            </span>
            <span className="font-mono-tech text-sm font-bold text-[#1A0B0D]">
              {zones.midfieldPct}%{' '}
              <span className="text-[10px] font-normal text-[#2A1518]/55">
                ({zones.midfieldCount})
              </span>
            </span>
          </div>
          <div className="bg-[#E11D2E]/8 px-2 py-2 text-center">
            <span className="block font-mono-tech text-[9px] font-semibold uppercase text-[#991B1B]">
              Ofensiva
            </span>
            <span className="font-mono-tech text-sm font-bold text-[#1A0B0D]">
              {zones.attackingPct}%{' '}
              <span className="text-[10px] font-normal text-[#2A1518]/55">
                ({zones.attackingCount})
              </span>
            </span>
          </div>
        </div>
      )}

      {heatmap?.note && !interactive && (
        <p className="text-center text-xs text-[#2A1518]/70">{heatmap.note}</p>
      )}
    </div>
  );
}
