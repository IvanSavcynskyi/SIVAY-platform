import { useMemo } from 'react';
import GoogleMapView from '../../../components/GoogleMap/GoogleMapView';
import { FieldBoundaryLayer } from '../../../components/GoogleMap/MapLayers';
import { IconPin } from '../../../components/AnalysisIcons/AnalysisIcons';
import { pathBounds } from '../../../utils/geo';
import { formatHa } from '../../../utils/format';

function boundarySvgPath(path, width = 360, height = 220, pad = 22) {
  const lats = path.map((p) => p.lat);
  const lngs = path.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const spanLng = maxLng - minLng || 1e-6;
  const spanLat = maxLat - minLat || 1e-6;
  const scale = Math.min((width - pad * 2) / spanLng, (height - pad * 2) / spanLat);
  const offsetX = (width - spanLng * scale) / 2;
  const offsetY = (height - spanLat * scale) / 2;
  return path
    .map((p) => {
      const x = offsetX + (p.lng - minLng) * scale;
      const y = height - offsetY - (p.lat - minLat) * scale;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export default function FieldSummaryMap({ field, isPdfExport = false, pdfMapImage = null }) {
  const path = field?.path;
  const hasGeometry = Array.isArray(path) && path.length >= 3;

  const focus = useMemo(() => {
    if (!hasGeometry) return null;
    const bounds = pathBounds(path);
    return bounds ? { bounds } : null;
  }, [hasGeometry, path]);

  return (
    <section
      className="flex flex-col gap-3 rounded-3xl border border-border-soft bg-white p-4 shadow-[0_8px_10px_rgba(13,45,32,0.06)] md:p-5"
      aria-label="Карта поля"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-[16px] font-bold text-brand-text">Межі поля</h2>
        {field?.areaHa != null && (
          <span className="rounded-full bg-brand-tint px-2.5 py-0.5 text-[12px] font-semibold text-brand-dark">
            {formatHa(field.areaHa)}
          </span>
        )}
      </div>

      {hasGeometry ? (
        isPdfExport ? (
          pdfMapImage ? (
            <img
              src={pdfMapImage}
              alt="Супутникова карта поля"
              className="h-[230px] w-full rounded-2xl border border-border-soft object-cover"
            />
          ) : (
            <div className="flex h-[230px] w-full items-center justify-center rounded-2xl border border-border-soft bg-surface-alt p-3">
              <svg viewBox="0 0 360 220" className="h-full w-full" role="img" aria-label="Схема меж поля">
                <polygon
                  points={boundarySvgPath(path)}
                  fill="#19c463"
                  fillOpacity="0.24"
                  stroke="#0b5a3e"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          )
        ) : (
          <GoogleMapView
            focus={focus}
            className="h-[230px] w-full md:h-[270px] xl:h-full xl:min-h-[270px]"
            ariaLabel="Карта з межами поля у режимі перегляду"
          >
            <FieldBoundaryLayer path={path} editable={false} showVertices={false} />
          </GoogleMapView>
        )
      ) : (
        <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border-main bg-surface-panel p-6 text-center">
          <IconPin size={24} className="text-muted" />
          <p className="m-0 text-[14px] font-semibold text-brand-text">Геометрія поля недоступна</p>
          <p className="m-0 max-w-[260px] text-[13px] text-muted">
            Межі ділянки не передані у відповіді, тому карту відобразити неможливо.
          </p>
        </div>
      )}
    </section>
  );
}
