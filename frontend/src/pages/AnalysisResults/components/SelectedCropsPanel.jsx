import { getCropName } from '../../../services/cropsApi';
import { formatCurrencyUah, formatNumberUk } from '../lib/normalizeAnalysis';
import { TOP_N, mainIndex, placeLabel, selectedCrops } from '../lib/rankingView';
import { EconomicsFlags, EconomicsNotes, ProfitBadge } from './RankingBits';

/**
 * «Ваш вибір»: культури, які користувач позначив для порівняння, з їхнім справжнім місцем
 * серед усіх оцінених, навіть якщо вони поза топом. Культури без місця показані з причиною.
 */
export default function SelectedCropsPanel({ crops, ranking, selectedCropId, onSelect, cropsList = null }) {
  const chosen = selectedCrops(crops);
  const notRanked = ranking?.selectedNotRanked ?? [];
  if (!ranking?.isModern || (chosen.length === 0 && notRanked.length === 0)) return null;

  return (
    <section
      className="flex flex-col gap-3.5 rounded-3xl border border-border-soft bg-white p-5 shadow-[0_8px_10px_rgba(13,45,32,0.06)] md:p-6"
      aria-labelledby="selected-crops-heading"
    >
      <div>
        <h2 id="selected-crops-heading" className="m-0 text-[20px] font-bold text-brand-text">
          Ваш вибір
        </h2>
        <p className="m-0 mt-1 text-[13.5px] text-muted">
          Культури, які ви позначили для порівняння, і їхнє місце серед усіх оцінених культур ({ranking.rankTotal}).
        </p>
      </div>

      {chosen.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {chosen.map((crop) => {
            const active = crop.cropId === selectedCropId;
            const main = mainIndex(crop, ranking);
            return (
              <button
                key={crop.cropId}
                type="button"
                onClick={() => onSelect(crop.cropId)}
                aria-pressed={active}
                className={`flex w-full cursor-pointer flex-col gap-2 rounded-2xl border p-4 text-left transition-colors ${
                  active ? 'border-brand bg-brand-tint' : 'border-border-soft bg-white hover:border-brand'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[16px] font-bold text-brand-text">{crop.nameUk}</span>
                  <span className="shrink-0 text-[17px] font-bold text-brand-dark">
                    {main != null ? formatNumberUk(main, 1) : '—'}
                  </span>
                </div>
                <div className="text-[13px] font-semibold text-brand-text">
                  {placeLabel(crop.rank, ranking.rankTotal)}
                  {crop.rank <= TOP_N && <span className="ml-1.5 font-normal text-muted">· у топі</span>}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
                  <span>
                    Придатність:{' '}
                    <strong className="text-brand-text">
                      {crop.suitabilityIndex != null ? formatNumberUk(crop.suitabilityIndex, 1) : '—'}
                    </strong>
                  </span>
                  <span>
                    Маржа: <strong className="text-brand-text">{formatCurrencyUah(crop.economics.marginUahField)}</strong>
                  </span>
                </div>
                <ProfitBadge crop={crop} />
                <EconomicsFlags crop={crop} />
                <EconomicsNotes crop={crop} />
              </button>
            );
          })}
        </div>
      )}

      {notRanked.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {notRanked.map((item) => (
            <li
              key={item.cropId}
              className="rounded-2xl border border-border-soft bg-surface-panel px-4 py-3 text-[14px] text-brand-text"
            >
              {/* Модель не знає назви культур поза каталогом, тож беремо її з довідника платформи. */}
              <strong>{getCropName(item.cropId, cropsList) || item.nameUk}</strong>: не оцінено. {item.reason}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
