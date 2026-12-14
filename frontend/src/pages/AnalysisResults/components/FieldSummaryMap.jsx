import { useMemo } from 'react';
import GoogleMapView from '../../../components/GoogleMap/GoogleMapView';
import { FieldBoundaryLayer } from '../../../components/GoogleMap/MapLayers';
import { IconPin } from '../../../components/AnalysisIcons/AnalysisIcons';
import { pathBounds } from '../../../utils/geo';
import { formatHa } from '../../../utils/format';

export default function FieldSummaryMap({ field }) {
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
        <GoogleMapView
          focus={focus}
          className="h-[230px] w-full md:h-[270px] xl:h-full xl:min-h-[270px]"
          ariaLabel="Карта з межами поля у режимі перегляду"
        >
          <FieldBoundaryLayer path={path} editable={false} showVertices={false} />
        </GoogleMapView>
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
