import { IconDownload } from '../../../components/AnalysisIcons/AnalysisIcons';
import Button from '../../../components/Button/Button';
import { InfoNote } from '../../NewAnalysis/components/ui';
import { formatHa } from '../../../utils/format';
import { MISSING_LABEL, STATUS_META, formatDateUk, formatRegion } from '../lib/normalizeAnalysis';

const TONE_CLASSES = {
  success: 'border-[#bbf7d0] bg-brand-tint text-brand-dark',
  warning: 'border-[#f5d782] bg-sun text-[#7c5800]',
  neutral: 'border-border-main bg-surface-panel text-brand-text',
  error: 'border-[#f3c9c5] bg-danger-soft text-danger',
};

export default function ResultsHeader({ data, onExportPdf, exportingPdf = false }) {
  const { field, meta, status, isDemoView } = data;
  const statusInfo = STATUS_META[status] || STATUS_META.ok;
  const badgeClass = TONE_CLASSES[statusInfo.tone] || TONE_CLASSES.neutral;

  return (
    <header className="mb-6 flex flex-col gap-4">
      {isDemoView && (
        <InfoNote tone="info">
          <strong>Демонстраційні дані</strong>
        </InfoNote>
      )}

      <div className="flex flex-col gap-4 rounded-3xl border border-border-soft bg-white p-5 shadow-[0_8px_10px_rgba(13,45,32,0.06)] md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="m-0 text-[12px] font-bold tracking-[0.5px] text-brand-dark uppercase">
                Результати аналізу
              </p>
              {status !== 'limited' && (
                <span className={`inline-flex items-center rounded-full border px-3 py-0.5 text-[12px] font-semibold ${badgeClass}`}>
                  {statusInfo.label}
                </span>
              )}
            </div>
            <h1 className="m-0 mt-1.5 text-[28px] leading-[1.15] font-bold text-brand-text md:text-[36px]">
              {field?.name || 'Поле без назви'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 print:hidden" data-pdf-ignore="true">
            {onExportPdf && (
              <Button variant="secondary" size="sm" disabled={exportingPdf} onClick={onExportPdf}>
                <span className="inline-flex items-center gap-1.5">
                  <IconDownload size={16} />
                  <span>{exportingPdf ? 'Формуємо PDF…' : 'Зберегти PDF'}</span>
                </span>
              </Button>
            )}
            <Button variant="secondary" size="sm" href="/analysis/new">
              Новий аналіз
            </Button>
          </div>
        </div>

        <dl className="m-0 grid grid-cols-2 gap-3 rounded-2xl bg-surface-panel p-3.5 sm:grid-cols-4 md:gap-5 md:px-5 md:py-4">
          <div>
            <dt className="text-[11px] font-bold tracking-[0.5px] text-muted uppercase">Площа</dt>
            <dd className="m-0 mt-0.5 text-[14px] font-bold text-brand-text">
              {field?.areaHa != null ? formatHa(field.areaHa) : MISSING_LABEL}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold tracking-[0.5px] text-muted uppercase">Область</dt>
            <dd className="m-0 mt-0.5 text-[14px] font-bold text-brand-text">
              {formatRegion(field?.region)}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold tracking-[0.5px] text-muted uppercase">Дата оцінки</dt>
            <dd className="m-0 mt-0.5 text-[14px] font-bold text-brand-text">
              {formatDateUk(meta?.asOfDate)}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold tracking-[0.5px] text-muted uppercase">Рік урожаю</dt>
            <dd className="m-0 mt-0.5 text-[14px] font-bold text-brand-text">
              {meta?.harvestYear != null ? String(meta.harvestYear) : MISSING_LABEL}
            </dd>
          </div>
        </dl>
      </div>
    </header>
  );
}
