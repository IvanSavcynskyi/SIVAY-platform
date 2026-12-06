import { InfoNote } from '../../NewAnalysis/components/ui';
import { MISSING_LABEL, formatDateUk, formatNumberUk, isFiniteNumber } from '../lib/normalizeAnalysis';

function IndexSparkline({ title, series, strokeColor }) {
  const obs = series?.observations || [];
  const points = obs.filter((o) => isFiniteNumber(o.mean));
  if (points.length < 2) return null;

  const width = 320;
  const height = 100;
  const padX = 16;
  const padY = 14;

  const values = points.map((p) => p.mean);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = maxVal - minVal || 0.1;

  const coords = points.map((p, i) => {
    const x = padX + (i / (points.length - 1)) * (width - padX * 2);
    const y = height - padY - ((p.mean - minVal) / span) * (height - padY * 2);
    return { x, y, date: p.date, mean: p.mean };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-border-soft bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[14px] font-bold text-brand-text">Динаміка {title}</span>
        {series.sensor && <span className="text-[12px] text-muted">{series.sensor}</span>}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-24 w-full overflow-visible"
        role="img"
        aria-label={`Графік динаміки ${title}`}
      >
        <polyline
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />
        {coords.map((c) => (
          <circle key={c.date} cx={c.x} cy={c.y} r="4" fill={strokeColor} stroke="#ffffff" strokeWidth="1.5" />
        ))}
      </svg>

      <div className="flex flex-wrap justify-between gap-2 text-[12px] text-muted">
        {coords.map((c) => (
          <span key={c.date}>
            {formatDateUk(c.date)}: <strong className="text-brand-text">{formatNumberUk(c.mean, 2)}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}

export default function FieldConditionsPanel({ conditions }) {
  if (!conditions?.available) {
    return (
      <section
        className="rounded-3xl border border-border-soft bg-white p-5 shadow-[0_8px_10px_rgba(13,45,32,0.06)] md:p-6"
        aria-labelledby="conditions-heading"
      >
        <h2 id="conditions-heading" className="m-0 text-[20px] font-bold text-brand-text">
          Погодні та супутникові показники
        </h2>
        <div className="mt-3">
          <InfoNote tone="info">
            Детальні погодні та супутникові дані для цього результату недоступні.
          </InfoNote>
        </div>
      </section>
    );
  }

  const { metrics, indices, hasWeather, hasSatellite } = conditions;

  const weatherCards = [
    { label: 'Опади за 7 діб', value: metrics['weather.precip_7d'], unit: 'мм', dec: 1 },
    { label: 'Опади за 30 діб', value: metrics['weather.precip_30d'], unit: 'мм', dec: 1 },
    { label: 'Баланс вологи (30 діб)', value: metrics['weather.balance_30d'], unit: 'мм', dec: 1 },
    { label: 'Вологість ґрунту (0–7 см)', value: metrics['weather.soil_moisture'], unit: 'м³/м³', dec: 2 },
    {
      label: 'Температура (7 діб)',
      text:
        isFiniteNumber(metrics['weather.tmin_7d']) && isFiniteNumber(metrics['weather.tmax_7d'])
          ? `${formatNumberUk(metrics['weather.tmin_7d'], 1)} … ${formatNumberUk(metrics['weather.tmax_7d'], 1)} °C`
          : MISSING_LABEL,
    },
    {
      label: 'Прогноз (7 діб)',
      text:
        isFiniteNumber(metrics['forecast.tmin_7d']) && isFiniteNumber(metrics['forecast.tmax_7d'])
          ? `${formatNumberUk(metrics['forecast.tmin_7d'], 1)} … ${formatNumberUk(metrics['forecast.tmax_7d'], 1)} °C`
          : MISSING_LABEL,
    },
  ];

  const satCards = [
    { label: 'NDVI (середній)', value: metrics['NDVI.mean'], dec: 2 },
    { label: 'Зміна NDVI (delta)', value: metrics['NDVI.delta'], dec: 2 },
    { label: 'NDMI (середній)', value: metrics['NDMI.mean'], dec: 2 },
    { label: 'Зміна NDMI (delta)', value: metrics['NDMI.delta'], dec: 2 },
  ];

  return (
    <section
      className="flex flex-col gap-4 rounded-3xl border border-border-soft bg-white p-5 shadow-[0_8px_10px_rgba(13,45,32,0.06)] md:p-6"
      aria-labelledby="conditions-heading"
    >
      <h2 id="conditions-heading" className="m-0 text-[20px] font-bold text-brand-text">
        Погодні та супутникові показники
      </h2>

      {hasWeather ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {weatherCards.map((c) => (
            <div key={c.label} className="rounded-2xl bg-surface-panel p-3.5">
              <div className="text-[11px] font-bold text-muted uppercase">{c.label}</div>
              <div className="mt-1 text-[16px] font-bold text-brand-text">
                {c.text
                  ? c.text
                  : isFiniteNumber(c.value)
                    ? `${formatNumberUk(c.value, c.dec)} ${c.unit}`
                    : MISSING_LABEL}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <InfoNote tone="info">Погодні показники для цього аналізу відсутні.</InfoNote>
      )}

      {hasSatellite ? (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {satCards.map((c) => (
              <div key={c.label} className="rounded-2xl border border-border-soft bg-brand-tint/60 p-3.5">
                <div className="text-[11px] font-bold text-muted uppercase">{c.label}</div>
                <div className="mt-1 text-[17px] font-bold text-brand-text">
                  {isFiniteNumber(c.value) ? formatNumberUk(c.value, c.dec) : MISSING_LABEL}
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <IndexSparkline title="NDVI" series={indices.NDVI} strokeColor="#19c463" />
            <IndexSparkline title="NDMI" series={indices.NDMI} strokeColor="#0b5a3e" />
          </div>
        </>
      ) : (
        <InfoNote tone="info">Супутникові індекси NDVI та NDMI для цього аналізу відсутні.</InfoNote>
      )}
    </section>
  );
}
