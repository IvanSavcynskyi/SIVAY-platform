import {
  formatCurrencyUah,
  formatNumberUk,
  formatPriceUahT,
  formatTons,
} from '../lib/normalizeAnalysis';
import { formulaLabel, mainIndex, topBadgeLabel } from '../lib/rankingView';
import { EconomicsFlags, EconomicsNotes, ProfitBadge } from './RankingBits';

export default function TopCropCard({ crop, ranking }) {
  if (!crop) return null;

  const modern = Boolean(ranking?.isModern);
  const main = mainIndex(crop, ranking);
  const pct = main != null ? Math.min(100, Math.max(0, main)) : 0;
  const econ = crop.economics;
  const marginPositive = econ.marginUahField != null && econ.marginUahField > 0;
  const marginNegative = econ.marginUahField != null && econ.marginUahField < 0;
  const formula = formulaLabel(ranking?.weights);

  return (
    <section
      className="flex flex-col gap-4 rounded-3xl border-2 border-brand bg-brand-tint p-5 shadow-[0_8px_10px_rgba(13,45,32,0.06)] md:p-6"
      aria-labelledby="top-crop-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-1 text-[12px] font-bold text-brand-darkest">
            #{crop.rank} {topBadgeLabel(ranking)}
          </span>
          <h2 id="top-crop-heading" className="m-0 mt-2.5 text-[24px] leading-[1.2] font-bold text-brand-text md:text-[28px]">
            {crop.nameUk}
          </h2>
          {modern && (
            <div className="mt-2">
              <ProfitBadge crop={crop} />
            </div>
          )}
        </div>

        <div className="text-left sm:text-right">
          <div className="text-[11px] font-bold tracking-[0.5px] text-muted uppercase">
            {modern ? 'Підсумковий рейтинг' : 'Індекс придатності'}
          </div>
          <div className="text-[28px] leading-none font-bold text-brand-dark md:text-[32px]">
            {main != null ? formatNumberUk(main, 1) : '—'}
            <span className="text-[15px] font-semibold text-muted"> / 100</span>
          </div>
          {modern && (
            <div className="mt-1.5 text-[12.5px] text-muted">
              Придатність: <strong className="text-brand-text">{crop.suitabilityIndex != null ? formatNumberUk(crop.suitabilityIndex, 1) : '—'}</strong>
              {crop.profitIndex != null && (
                <>
                  {' · '}Вигідність: <strong className="text-brand-text">{formatNumberUk(crop.profitIndex, 1)}</strong>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div>
        <div
          className="h-3 w-full overflow-hidden rounded-full bg-white ring-1 ring-border-soft"
          role="progressbar"
          aria-valuenow={Math.round(pct)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={modern ? 'Підсумковий рейтинг культури' : 'Індекс придатності культури'}
        >
          <div className="h-full rounded-full bg-brand transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
        <p className="m-0 mt-1.5 text-[12px] text-muted">
          {modern
            ? `${formula ? `${formula}, ` : ''}де S — індекс придатності, M — індекс вигідності відносно оцінених культур (0–100). Не є ймовірністю врожаю.`
            : 'Оцінка придатності у шкалі 0–100 (не є ймовірністю врожаю).'}
        </p>
        {modern && main == null && (
          <p className="m-0 mt-1.5 text-[12.5px] font-semibold text-[#7c5800]">
            Рейтинг не розраховано: немає даних для маржі. Показано лише придатність.
          </p>
        )}
        {modern && crop.saturated && (
          <p className="m-0 mt-1.5 text-[12.5px] text-muted">
            Індекс придатності 100 (максимум): за придатністю культури не відрізняються, порядок визначає економіка.
          </p>
        )}
      </div>

      {crop.scoreExplanation && (
        <p className="m-0 rounded-2xl border border-[#bbf7d0] bg-white px-4 py-3 text-[14px] leading-[1.55] text-brand-text">
          {crop.scoreExplanation}
        </p>
      )}

      {econ.hasAny ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-2xl border border-border-soft bg-white p-3">
            <div className="text-[11px] font-bold text-muted uppercase">Урожай на поле</div>
            <div className="mt-1 text-[15px] font-bold text-brand-text">{formatTons(econ.yieldTField)}</div>
          </div>
          <div className="rounded-2xl border border-border-soft bg-white p-3">
            <div className="text-[11px] font-bold text-muted uppercase">Ринкова ціна</div>
            <div className="mt-1 text-[15px] font-bold text-brand-text">{formatPriceUahT(econ.priceUahT)}</div>
          </div>
          <div className="rounded-2xl border border-border-soft bg-white p-3">
            <div className="text-[11px] font-bold text-muted uppercase">Витрати</div>
            <div className="mt-1 text-[15px] font-bold text-brand-text">{formatCurrencyUah(econ.costsUahField)}</div>
          </div>
          <div className="rounded-2xl border border-border-soft bg-white p-3">
            <div className="text-[11px] font-bold text-muted uppercase">Орієнт. маржа</div>
            <div
              className={`mt-1 text-[15px] font-bold ${
                marginPositive ? 'text-brand-dark' : marginNegative ? 'text-danger' : 'text-brand-text'
              }`}
            >
              {formatCurrencyUah(econ.marginUahField)}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-border-soft bg-white px-4 py-3 text-[13.5px] text-muted">
          Економічні показники для цієї культури не розраховані (відсутні дані про ціни, урожайність або витрати).
        </div>
      )}

      {modern && (crop.missingPrice || crop.economicsPreliminary || crop.economicsNotes.length > 0) && (
        <div className="flex flex-col gap-1.5">
          <EconomicsFlags crop={crop} />
          <EconomicsNotes crop={crop} />
        </div>
      )}
    </section>
  );
}
