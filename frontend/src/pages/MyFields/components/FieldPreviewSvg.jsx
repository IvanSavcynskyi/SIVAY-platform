import { IconPolygon } from '../../../components/AnalysisIcons/AnalysisIcons';
import { boundaryToSvgPoints } from '../lib/fieldsHelpers';

export default function FieldPreviewSvg({ boundary, className = '' }) {
  const points = boundaryToSvgPoints(boundary, 120, 72, 6);

  if (!points) {
    return (
      <div
        className={`flex h-[72px] w-[120px] shrink-0 flex-col items-center justify-center rounded-xl border border-dashed border-border-main bg-surface-panel text-muted ${className}`}
        title="Контур поля відсутній"
      >
        <IconPolygon size={20} />
        <span className="mt-0.5 text-[10px] font-semibold">Без контуру</span>
      </div>
    );
  }

  return (
    <svg
      viewBox="0 0 120 72"
      width="120"
      height="72"
      className={`h-[72px] w-[120px] shrink-0 rounded-xl border border-border-soft bg-brand-tint ${className}`}
      role="img"
      aria-label="Схематичний контур поля"
    >
      <polygon
        points={points}
        fill="rgba(25, 196, 99, 0.25)"
        stroke="#0b5a3e"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
