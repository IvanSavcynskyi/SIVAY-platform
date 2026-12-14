import { useState } from 'react';
import { Chip, InfoNote } from '../../NewAnalysis/components/ui';
import {
  MISSING_LABEL,
  formatCurrencyUah,
  formatDateUk,
  formatNumberUk,
  formatPriceUahT,
  formatTons,
} from '../lib/normalizeAnalysis';
import { formulaLabel, placeLabel } from '../lib/rankingView';
import { EconomicsFlags, EconomicsNotes, ProfitBadge } from './RankingBits';

const OUTCOME_STYLE = {
  pass: { label: 'ОК', cls: 'border-[#bbf7d0] bg-brand-tint text-brand-dark' },
  risk: { label: 'Ризик', cls: 'border-[#f5d782] bg-sun text-[#7c5800]' },
  unknown: { label: 'Невідомо', cls: 'border-border-main bg-surface-panel text-muted' },
  not_applicable: { label: 'Не застосовно', cls: 'border-border-main bg-surface-panel text-muted' },
};

const GROUP_LABELS = {
  moisture: 'Зволоження',
  temperature: 'Температурний режим',
  vegetation: 'Стан рослинності',
};

function RatingBreakdown({ crop, ranking }) {
  const formula = formulaLabel(ranking.weights);
  const indexText = (value) => (value != null ? formatNumberUk(value, 1) : '—');
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border-soft p-4">
      <div className="grid gap-2.5 sm:grid-cols-3">
        <div className="rounded-xl bg-brand-tint px-3.5 py-2.5">
          <div className="text-[12px] font-semibold text-muted">Підсумковий рейтинг R</div>
          <div className="mt-0.5 text-[20px] font-bold text-brand-dark">{indexText(crop.ratingIndex)}</div>
        </div>
        <div className="rounded-xl bg-surface-panel px-3.5 py-2.5">
          <div className="text-[12px] font-semibold text-muted">Індекс придатності S</div>
          <div className="mt-0.5 text-[20px] font-bold text-brand-text">{indexText(crop.suitabilityIndex)}</div>
        </div>
        <div className="rounded-xl bg-surface-panel px-3.5 py-2.5">
          <div className="text-[12px] font-semibold text-muted">Індекс вигідності M</div>
          <div className="mt-0.5 text-[20px] font-bold text-brand-text">{indexText(crop.profitIndex)}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <ProfitBadge crop={crop} />
        <EconomicsFlags crop={crop} />
      </div>
      <EconomicsNotes crop={crop} />

      <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[13.5px] leading-[1.5] text-brand-text">
        <li>
          {placeLabel(crop.rank, ranking.rankTotal)}
          {crop.suitabilityRank != null && `; за придатністю: ${crop.suitabilityRank}-те`}
          {crop.marginRank != null ? `; за маржею: ${crop.marginRank}-те` : '; маржі для рейтингу немає'}.
        </li>
        <li>
          {crop.weatherApplied
            ? 'Погодні та індексні поправки враховано в придатності.'
            : 'Погодні та індексні поправки не застосовано (для цього горизонту оцінки це нормально).'}
        </li>
        <li>
          {crop.rotationApplied
            ? 'Сівозміну перевірено за історією ділянки.'
            : 'Сівозміну не перевірено: недостатньо історії ділянки.'}
        </li>
        {crop.saturated && (
          <li>Індекс придатності 100 (максимум): за придатністю культури не відрізняються, порядок визначає економіка.</li>
        )}
      </ul>

      <p className="m-0 text-[12.5px] leading-[1.5] text-muted">
        {formula ? `${formula}. ` : ''}M відносний: це нормована маржа серед оцінених культур, тож вона змінюється,
        коли змінюється набір культур. Високий рейтинг не гарантує прибутковість.
      </p>
    </div>
  );
}

export default function CropDetailsPanel({ crop, ranking }) {
  const [tab, setTab] = useState('agronomy');

  if (!crop) return null;

  const econ = crop.economics;

  return (
    <section
      className="flex flex-col gap-4 rounded-3xl border border-border-soft bg-white p-5 shadow-[0_8px_10px_rgba(13,45,32,0.06)] md:p-6"
      aria-labelledby="crop-details-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="m-0 text-[12px] font-bold tracking-[0.5px] text-brand-dark uppercase">
            Детальний аналіз культури
          </p>
          <h2 id="crop-details-heading" className="m-0 mt-1 text-[22px] font-bold text-brand-text">
            #{crop.rank} {crop.nameUk}
          </h2>
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Розділи детального аналізу">
          <Chip
            active={tab === 'agronomy'}
            role="tab"
            aria-selected={tab === 'agronomy'}
            onClick={() => setTab('agronomy')}
          >
            Агрономічний аналіз
          </Chip>
          <Chip
            active={tab === 'economics'}
            role="tab"
            aria-selected={tab === 'economics'}
            onClick={() => setTab('economics')}
          >
            Економічний аналіз
          </Chip>
        </div>
      </div>

      {ranking?.isModern && <RatingBreakdown crop={crop} ranking={ranking} />}

      {tab === 'agronomy' ? (
        <div className="flex flex-col gap-4" role="tabpanel">
          {crop.scoreExplanation && (
            <div className="rounded-2xl bg-surface-panel p-4">
              <div className="text-[12px] font-bold text-muted uppercase">Пояснення оцінки</div>
              <p className="m-0 mt-1 text-[14.5px] leading-[1.55] text-brand-text">
                {crop.scoreExplanation}
              </p>
            </div>
          )}

          {!crop.hasDetail ? (
            <InfoNote tone="info">
              Розширена агрономічна декомпозиція (інтервал GAEZ, фактори персоналізації та перевірка окремих правил) для цього результату не передана. Доступне лише зведене пояснення вище.
            </InfoNote>
          ) : (
            <>
              {crop.gaez && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-2xl border border-border-soft p-4">
                    <div className="text-[11.5px] font-bold text-muted uppercase">
                      Базова придатність GAEZ
                    </div>
                    <div className="mt-1 text-[20px] font-bold text-brand-text">
                      {crop.gaez.suitability?.mid != null
                        ? `${formatNumberUk(crop.gaez.suitability.mid, 1)} / 100`
                        : MISSING_LABEL}
                    </div>
                    {crop.gaez.suitability?.lo != null && crop.gaez.suitability?.hi != null && (
                      <div className="mt-1 text-[13px] text-muted">
                        Інтервал по полю: {formatNumberUk(crop.gaez.suitability.lo, 1)}–{formatNumberUk(crop.gaez.suitability.hi, 1)}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-border-soft p-4">
                    <div className="text-[11.5px] font-bold text-muted uppercase">Покриття поля GAEZ</div>
                    <div className="mt-1 text-[20px] font-bold text-brand-text">
                      {crop.gaez.coverageValid != null
                        ? `${Math.round(crop.gaez.coverageValid * 100)}%`
                        : MISSING_LABEL}
                    </div>
                    <div className="mt-1 text-[13px] text-muted">
                      Відповідність: {crop.gaez.match === 'parent_crop' ? 'спільний код (без поділу озима/яра)' : 'точний код'}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border-soft p-4 sm:col-span-2 lg:col-span-1">
                    <div className="text-[11.5px] font-bold text-muted uppercase">Сівозміна</div>
                    <div className="mt-1 text-[15px] font-bold text-brand-text">
                      {crop.rotationAssessments.length > 0
                        ? crop.rotationAssessments.some((a) => a.outcome === 'risk')
                          ? 'Виявлено застереження'
                          : crop.rotationAssessments.every((a) => a.outcome === 'pass')
                            ? 'Порушень не виявлено'
                            : 'Часткова історія'
                        : MISSING_LABEL}
                    </div>
                  </div>
                </div>
              )}

              {crop.weighted && crop.weighted.groups.length > 0 && (
                <div className="rounded-2xl border border-border-soft p-4">
                  <div className="mb-2.5 text-[13px] font-bold text-brand-text">
                    Фактори персоналізації (множники до базового бала)
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {crop.weighted.groups.map((g) => (
                      <div key={g.group} className="rounded-xl bg-surface-panel px-3.5 py-2.5">
                        <div className="text-[12px] font-semibold text-muted">
                          {GROUP_LABELS[g.group] || g.group}
                        </div>
                        <div className="mt-0.5 text-[16px] font-bold text-brand-text">
                          ×{formatNumberUk(g.multiplier?.mid, 3)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {crop.assessments.length > 0 && (
                <div>
                  <h3 className="m-0 mb-2.5 text-[15px] font-bold text-brand-text">
                    Перевірені правила, сівозміна та ризики
                  </h3>
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {crop.assessments.map((item) => {
                      const badge = OUTCOME_STYLE[item.outcome] || OUTCOME_STYLE.unknown;
                      return (
                        <li
                          key={item.ruleId}
                          className="flex flex-wrap items-start justify-between gap-2 rounded-2xl border border-border-soft px-4 py-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-[14px] font-medium text-brand-text">
                              {item.explanationUk}
                            </div>
                            <div className="mt-0.5 text-[12px] text-muted">
                              Правило: {item.ruleId}
                            </div>
                          </div>
                          <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4" role="tabpanel">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-2xl border border-border-soft p-4">
              <div className="text-[11.5px] font-bold text-muted uppercase">Ринкова ціна</div>
              <div className="mt-1 text-[20px] font-bold text-brand-text">
                {formatPriceUahT(econ.priceUahT)}
              </div>
              <div className="mt-1 text-[12.5px] text-muted">
                Дата ціни: {formatDateUk(econ.priceDate)}
              </div>
            </div>

            <div className="rounded-2xl border border-border-soft p-4">
              <div className="text-[11.5px] font-bold text-muted uppercase">
                Очікуваний урожай на все поле
              </div>
              <div className="mt-1 text-[20px] font-bold text-brand-text">
                {formatTons(econ.yieldTField)}
              </div>
              <div className="mt-1 text-[12.5px] text-muted">
                Валовий збір у тоннах на всю площу поля
              </div>
            </div>

            <div className="rounded-2xl border border-border-soft p-4">
              <div className="text-[11.5px] font-bold text-muted uppercase">Виручка на поле</div>
              <div className="mt-1 text-[20px] font-bold text-brand-text">
                {formatCurrencyUah(econ.revenueUahField)}
              </div>
            </div>

            <div className="rounded-2xl border border-border-soft p-4">
              <div className="text-[11.5px] font-bold text-muted uppercase">Надані витрати на поле</div>
              <div className="mt-1 text-[20px] font-bold text-brand-text">
                {formatCurrencyUah(econ.costsUahField)}
              </div>
            </div>

            <div className="rounded-2xl border border-border-soft p-4 sm:col-span-2">
              <div className="text-[11.5px] font-bold text-muted uppercase">
                Орієнтовна маржа на поле (за наданими витратами)
              </div>
              <div
                className={`mt-1 text-[22px] font-bold ${
                  econ.marginUahField != null && econ.marginUahField > 0
                    ? 'text-brand-dark'
                    : econ.marginUahField != null && econ.marginUahField < 0
                      ? 'text-danger'
                      : 'text-brand-text'
                }`}
              >
                {formatCurrencyUah(econ.marginUahField)}
              </div>
              <p className="m-0 mt-1 text-[12.5px] text-muted">
                Розрахунок враховує лише надані витрати й не є гарантованим чистим прибутком.
              </p>
            </div>
          </div>

          {!econ.hasAny && (
            <InfoNote tone="info">
              У відповіді моделі всі економічні показники для цієї культури мають значення «Дані відсутні» (`null`).
            </InfoNote>
          )}
        </div>
      )}
    </section>
  );
}
