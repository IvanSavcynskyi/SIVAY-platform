import { formatCurrencyUah, formatNumberUk, formatTons } from '../lib/normalizeAnalysis';

function RiskBadge({ crop }) {
  if (!crop.hasDetail) {
    return <span className="text-[12.5px] text-muted">—</span>;
  }
  if (crop.riskAssessments.length > 0) {
    return (
      <span className="inline-flex rounded-full border border-[#f5d782] bg-sun px-2.5 py-0.5 text-[12px] font-semibold text-[#7c5800]">
        Ризиків: {crop.riskAssessments.length}
      </span>
    );
  }
  return (
    <span className="inline-flex rounded-full border border-[#bbf7d0] bg-brand-tint px-2.5 py-0.5 text-[12px] font-semibold text-brand-dark">
      Без зауважень
    </span>
  );
}

export default function CropRankingList({ crops, selectedCropId, onSelect }) {
  if (!crops.length) return null;

  return (
    <section
      className="flex flex-col gap-3.5 rounded-3xl border border-border-soft bg-white p-5 shadow-[0_8px_10px_rgba(13,45,32,0.06)] md:p-6"
      aria-labelledby="ranking-list-heading"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="ranking-list-heading" className="m-0 text-[20px] font-bold text-brand-text">
            Порівняння рекомендованих культур
          </h2>
          <p className="m-0 mt-1 text-[13.5px] text-muted">
            Оберіть культуру, щоб переглянути детальний агрономічний та економічний розбір нижче.
          </p>
        </div>
        <span className="text-[12.5px] font-semibold text-muted">
          Показано {crops.length} з 5 макс.
        </span>
      </div>

      {/* Desktop table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-border-main text-[11.5px] font-bold tracking-[0.5px] text-muted uppercase">
              <th className="py-3 pr-3">#</th>
              <th className="py-3 pr-4">Культура</th>
              <th className="py-3 pr-4">Індекс придатності</th>
              <th className="py-3 pr-4">Урожай на поле</th>
              <th className="py-3 pr-4">Орієнт. маржа</th>
              <th className="py-3">Ризики</th>
            </tr>
          </thead>
          <tbody>
            {crops.map((crop) => {
              const selected = crop.cropId === selectedCropId;
              const pct = crop.score100 != null ? Math.min(100, Math.max(0, crop.score100)) : 0;
              return (
                <tr
                  key={crop.cropId}
                  onClick={() => onSelect(crop.cropId)}
                  className={`cursor-pointer border-b border-border-soft transition-colors last:border-b-0 ${
                    selected ? 'bg-brand-tint' : 'hover:bg-surface-alt'
                  }`}
                >
                  <td className="py-3.5 pr-3 font-bold text-brand-dark">
                    <span
                      className={`inline-grid h-7 w-7 place-items-center rounded-full text-[13px] ${
                        selected ? 'bg-brand text-brand-darkest' : 'bg-surface-panel text-brand-text'
                      }`}
                    >
                      {crop.rank}
                    </span>
                  </td>
                  <td className="py-3.5 pr-4">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect(crop.cropId);
                      }}
                      aria-pressed={selected}
                      className="cursor-pointer bg-transparent p-0 text-left text-[15px] font-bold text-brand-text hover:text-brand-dark"
                    >
                      {crop.nameUk}
                    </button>
                  </td>
                  <td className="py-3.5 pr-4">
                    <div className="flex items-center gap-2.5">
                      <div className="h-2 w-24 overflow-hidden rounded-full bg-surface-panel">
                        <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="text-[14px] font-bold text-brand-text">
                        {crop.score100 != null ? formatNumberUk(crop.score100, 1) : '—'}
                      </span>
                    </div>
                  </td>
                  <td className="py-3.5 pr-4 text-[14px] text-brand-text">
                    {formatTons(crop.economics.yieldTField)}
                  </td>
                  <td className="py-3.5 pr-4 text-[14px] font-semibold text-brand-text">
                    {formatCurrencyUah(crop.economics.marginUahField)}
                  </td>
                  <td className="py-3.5">
                    <RiskBadge crop={crop} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="flex flex-col gap-2.5 md:hidden">
        {crops.map((crop) => {
          const selected = crop.cropId === selectedCropId;
          const pct = crop.score100 != null ? Math.min(100, Math.max(0, crop.score100)) : 0;
          return (
            <button
              key={crop.cropId}
              type="button"
              onClick={() => onSelect(crop.cropId)}
              aria-pressed={selected}
              className={`flex w-full cursor-pointer flex-col gap-2.5 rounded-2xl border p-4 text-left transition-colors ${
                selected ? 'border-brand bg-brand-tint' : 'border-border-soft bg-white hover:border-brand'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[13px] font-bold ${
                      selected ? 'bg-brand text-brand-darkest' : 'bg-surface-panel text-brand-text'
                    }`}
                  >
                    {crop.rank}
                  </span>
                  <span className="text-[16px] font-bold text-brand-text">{crop.nameUk}</span>
                </div>
                <span className="text-[15px] font-bold text-brand-dark">
                  {crop.score100 != null ? `${formatNumberUk(crop.score100, 1)} / 100` : '—'}
                </span>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-panel">
                <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted">
                <span>Урожай: <strong className="text-brand-text">{formatTons(crop.economics.yieldTField)}</strong></span>
                <span>Маржа: <strong className="text-brand-text">{formatCurrencyUah(crop.economics.marginUahField)}</strong></span>
              </div>
              <div>
                <RiskBadge crop={crop} />
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
