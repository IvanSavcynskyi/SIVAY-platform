import { useState } from 'react';
import { IconChevronDown, IconChevronUp } from '../../../components/AnalysisIcons/AnalysisIcons';
import { MISSING_LABEL, formatDateUk } from '../lib/normalizeAnalysis';

export default function WarningsAndSources({ warnings, sources, meta, conditions }) {
  const [techOpen, setTechOpen] = useState(false);

  const issues = sources?.issues || [];
  const sourceErrors = sources?.sourceErrors || [];
  const metricDates = conditions?.metricDates ? Object.entries(conditions.metricDates) : [];

  return (
    <section
      className="flex flex-col gap-4 rounded-3xl border border-border-soft bg-white p-5 shadow-[0_8px_10px_rgba(13,45,32,0.06)] md:p-6"
      aria-labelledby="warnings-sources-heading"
    >
      <h2 id="warnings-sources-heading" className="m-0 text-[20px] font-bold text-brand-text">
        Попередження та джерела даних
      </h2>

      {warnings.length > 0 ? (
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-[14px] leading-[1.55] text-brand-text">
          {warnings.map((w, idx) => (
            <li key={idx}>{w}</li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-[14px] text-muted">Додаткових попереджень немає.</p>
      )}

      {(issues.length > 0 || sourceErrors.length > 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          {issues.length > 0 && (
            <div className="rounded-2xl bg-surface-panel p-3.5 text-[13.5px]">
              <div className="font-bold text-brand-text">Обмеження якості даних (issues)</div>
              <ul className="m-0 mt-1.5 list-disc pl-4 text-muted">
                {issues.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {sourceErrors.length > 0 && (
            <div className="rounded-2xl bg-danger-soft p-3.5 text-[13.5px]">
              <div className="font-bold text-danger">Помилки зовнішніх джерел</div>
              <ul className="m-0 mt-1.5 list-disc pl-4 text-brand-text">
                {sourceErrors.map((err, i) => (
                  <li key={i}>
                    {err.source}: {err.code}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="border-t border-border-soft pt-3">
        <button
          type="button"
          onClick={() => setTechOpen((v) => !v)}
          aria-expanded={techOpen}
          className="flex w-full cursor-pointer items-center justify-between gap-2 bg-transparent py-1 text-left text-[14px] font-semibold text-brand-dark hover:underline"
        >
          <span>Технічні деталі та актуальність даних</span>
          {techOpen ? <IconChevronUp size={18} /> : <IconChevronDown size={18} />}
        </button>

        {techOpen && (
          <div className="mt-3 flex flex-col gap-3 rounded-2xl bg-surface-panel p-4 text-[13px]">
            <dl className="m-0 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="font-bold text-muted uppercase">Версія алгоритму</dt>
                <dd className="m-0 mt-0.5 font-mono text-brand-text">{meta?.algorithm || MISSING_LABEL}</dd>
              </div>
              <div>
                <dt className="font-bold text-muted uppercase">Дата підготовки</dt>
                <dd className="m-0 mt-0.5 text-brand-text">{formatDateUk(meta?.preparedAt || meta?.asOfDate)}</dd>
              </div>
              <div>
                <dt className="font-bold text-muted uppercase">Recommendation ID</dt>
                <dd className="m-0 mt-0.5 font-mono break-all text-brand-text">
                  {meta?.recommendationId || MISSING_LABEL}
                </dd>
              </div>
              <div>
                <dt className="font-bold text-muted uppercase">Snapshot ID</dt>
                <dd className="m-0 mt-0.5 font-mono break-all text-brand-text">
                  {meta?.snapshotId || MISSING_LABEL}
                </dd>
              </div>
            </dl>

            {metricDates.length > 0 && (
              <div>
                <div className="font-bold text-muted uppercase">Дати актуальності метрик</div>
                <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-brand-text">
                  {metricDates.map(([k, v]) => (
                    <span key={k}>
                      <span className="text-muted">{k}:</span> {formatDateUk(v)}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
