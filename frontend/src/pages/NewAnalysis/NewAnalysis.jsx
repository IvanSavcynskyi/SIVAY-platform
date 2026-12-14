import { useEffect, useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { useAuthModal } from '../../components/AuthModal/useAuthModal';
import { getCropName } from '../../constants/crops';
import { listCrops } from '../../services/cropsApi';
import { getFieldWithPlots } from '../../services/fieldsApi';
import ErrorBoundary from '../../components/ErrorBoundary/ErrorBoundary';
import { submitAnalysisRequest } from '../../services/analysisApi';
import { navigate } from '../../router/navigation';
import { formatHa, plotsWord } from '../../utils/format';
import { totalAreaHa } from './lib/plots';
import { createAnalysisRunner } from './lib/analysisRunner';
import AccordionSection from './components/AccordionSection';
import AnalysisLoadingModal from './components/AnalysisLoadingModal';
import CropsStep from './components/CropsStep';
import FieldStep from './components/FieldStep';
import SeasonsStep from './components/SeasonsStep';
import { InfoNote } from './components/ui';

export default function NewAnalysis() {
  const { isAuthenticated, isLoading } = useAuth();
  const { openAuth } = useAuthModal();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      openAuth('signin');
    }
  }, [isLoading, isAuthenticated, openAuth]);

  useEffect(() => {
    listCrops().catch(() => {});
  }, []);

  const requestedFieldId =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('fieldId') : null;

  const currentYear = new Date().getFullYear();
  const [openStep, setOpenStep] = useState(1);
  const [field, setField] = useState(null);
  const [preloadingField, setPreloadingField] = useState(Boolean(requestedFieldId));
  const [preloadError, setPreloadError] = useState('');
  const [seasonYear, setSeasonYear] = useState(null);
  const [selectedCrops, setSelectedCrops] = useState([]);
  const [targetHarvestYear, setTargetHarvestYear] = useState(currentYear + 1);
  const [seasonPeriods, setSeasonPeriods] = useState(['winter', 'spring', 'summer']);
  const [management, setManagement] = useState({ inputLevel: 'high', irrigation: 'none' });
  const [targetPlotIds, setTargetPlotIds] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [submitError, setSubmitError] = useState('');
  const [runner] = useState(() =>
    createAnalysisRunner({
      submitFn: submitAnalysisRequest,
      onSubmittingChange: setSubmitting,
      onResult: setResult,
      onError: setSubmitError,
      onNavigate: navigate,
    })
  );

  useEffect(() => {
    if (!submitting || typeof window === 'undefined') return undefined;
    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [submitting]);

  useEffect(() => {
    if (isLoading || !isAuthenticated || !requestedFieldId) return undefined;

    let cancelled = false;
    getFieldWithPlots(requestedFieldId)
      .then((loaded) => {
        if (cancelled) return;
        setField(loaded);
        setSeasonYear(null);
        setSelectedCrops([]);
        setResult(null);
        setPreloadError('');
        setOpenStep(2);
      })
      .catch((err) => {
        if (!cancelled) {
          setPreloadError(err?.message || 'Не вдалося завантажити вибране поле або у вас немає доступу.');
        }
      })
      .finally(() => {
        if (!cancelled) setPreloadingField(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isLoading, isAuthenticated, requestedFieldId]);

  const season = field?.seasons && seasonYear ? field.seasons[seasonYear] : null;
  const seasonPlots = Array.isArray(season?.plots) ? season.plots.filter(Boolean) : [];
  const done = { 1: Boolean(field), 2: Boolean(season), 3: Boolean(result) };
  const canOpen = { 1: true, 2: Boolean(field), 3: Boolean(season) };

  const sectionProps = (n) => {
    const open = openStep === n && canOpen[n];
    return {
      id: `analysis-step-${n}`,
      number: n,
      open,
      disabled: submitting,
      status: open ? 'current' : done[n] ? 'complete' : 'upcoming',
      onToggle: () => {
        if (!submitting) setOpenStep(open ? 0 : n);
      },
      onChange: () => {
        if (!submitting) setOpenStep(n);
      },
    };
  };

  const handleFieldReady = (picked) => {
    setField(picked);
    setSeasonYear(null);
    setSelectedCrops([]);
    setTargetPlotIds(null);
    setResult(null);
    setSubmitError('');
    setOpenStep(2);
  };

  const handleSeasonConfirm = (year) => {
    const targetYear =
      field?.seasons && currentYear in field.seasons
        ? currentYear
        : (year ?? (field?.seasons && Object.keys(field.seasons).length > 0 ? Math.max(...Object.keys(field.seasons).map(Number)) : currentYear));
    setSeasonYear(targetYear);
    const nextPlots = Array.isArray(field?.seasons?.[targetYear]?.plots)
      ? field.seasons[targetYear].plots.filter(Boolean)
      : [];
    setTargetPlotIds(nextPlots.map((p) => p.id));
    setResult(null);
    setSubmitError('');
    setOpenStep(3);
  };

  const handleSubmit = async () => {
    if (!field || !season || submitting || runner.isRunning()) return;
    await runner.run({
      field,
      season,
      plots: seasonPlots,
      candidateCropIds: selectedCrops,
      targetHarvestYear,
      seasonPeriods,
      management,
      targetPlotIds,
    });
  };

  const step2Summary = season
    ? `Сезон ${season.year} · ${seasonPlots.length} ${plotsWord(seasonPlots.length)} · ${formatHa(totalAreaHa(seasonPlots))} · ${seasonPlots
        .map((p) => `${p.label} — ${getCropName(p.cropId) ?? 'не вказано'}`)
        .join(', ')}`
    : 'Сезони, поділ поля на ділянки та культури, що на них росли.';

  if (isLoading || !isAuthenticated) {
    return (
      <div className="mx-auto max-w-[720px] px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-brand-text">
          Новий аналіз
        </h1>
        <p className="mt-3 text-muted">
          Увійдіть або зареєструйтеся, щоб створити новий аналіз.
        </p>
      </div>
    );
  }
  return (
    <main className="mx-auto w-full max-w-[1440px] px-4 pt-6 pb-12 md:px-8 md:pt-9 xl:px-20 xl:pt-[42px] xl:pb-14">
      <header className="mb-6 flex flex-col gap-2 md:mb-7">
        <p className="m-0 text-[13px] font-bold tracking-[0.4px] text-brand-dark uppercase">Новий розрахунок</p>
        <h1 className="m-0 text-[32px] leading-[1.14] font-bold text-brand-text md:text-[42px]">Новий аналіз</h1>
        <p className="m-0 max-w-[720px] text-[15px] leading-[1.55] text-muted md:text-[17px]">
          Оберіть поле, додайте культури сезону та розрахуйте найкращий варіант для господарства.
        </p>
      </header>

      <div
        className={`flex flex-col gap-3.5 ${submitting ? 'pointer-events-none select-none opacity-75' : ''}`}
        aria-busy={submitting}
        inert={submitting ? '' : undefined}
      >
        {preloadingField && (
          <InfoNote tone="info">Завантажуємо вибране поле та перевіряємо доступ…</InfoNote>
        )}
        {preloadError && (
          <InfoNote tone="error">{preloadError}</InfoNote>
        )}
        <AccordionSection
          {...sectionProps(1)}
          title="Оберіть поле"
          summary={
            field
              ? `${field.name} · ${formatHa(field.areaHa)}${field.region ? ` · ${field.region}` : ''}`
              : 'Знайдіть населений пункт на карті — це лише переміщення до місця. Далі позначте межі свого поля.'
          }
        >
          <ErrorBoundary title="Помилка при виборі поля" message="Не вдалося відобразити карту або вибір поля. Спробуйте оновити сторінку.">
            <FieldStep onFieldReady={handleFieldReady} />
          </ErrorBoundary>
        </AccordionSection>

        <AccordionSection
          {...sectionProps(2)}
          title="Сівозміна та попередні культури"
          summary={step2Summary}
        >
          <ErrorBoundary title="Помилка при налаштуванні сезонів" message="Не вдалося відобразити ділянки цього сезону.">
            {field && <SeasonsStep key={field.id} field={field} onFieldChange={setField} onConfirm={handleSeasonConfirm} />}
          </ErrorBoundary>
        </AccordionSection>

        <AccordionSection
          {...sectionProps(3)}
          title={openStep === 3 ? 'Які культури розглядаємо?' : 'Культури цього сезону'}
          summary={
            result
              ? selectedCrops.length > 0
                ? `Обрано культур для порівняння: ${selectedCrops.length}`
                : 'Оцінено всі культури каталогу'
              : 'Оберіть культури, які хочете порівняти (необов’язково). SIVAY оцінить усі культури й покаже найкращі.'
          }
        >
          <ErrorBoundary title="Помилка при виборі культур" message="Не вдалося завантажити перелік культур.">
            {season && (
              <CropsStep
                field={field}
                season={season}
                selectedIds={selectedCrops}
                onChange={(ids) => {
                  setSelectedCrops(ids);
                  setResult(null);
                  setSubmitError('');
                }}
                targetHarvestYear={targetHarvestYear}
                onTargetHarvestYearChange={(y) => {
                  setTargetHarvestYear(y);
                  setResult(null);
                  setSubmitError('');
                }}
                seasonPeriods={seasonPeriods}
                onSeasonPeriodsChange={(periods) => {
                  setSeasonPeriods(periods);
                  setResult(null);
                  setSubmitError('');
                }}
                management={management}
                onManagementChange={(next) => {
                  setManagement(next);
                  setResult(null);
                  setSubmitError('');
                }}
                targetPlotIds={targetPlotIds}
                onTargetPlotIdsChange={(ids) => {
                  setTargetPlotIds(ids);
                  setResult(null);
                  setSubmitError('');
                }}
                onBack={() => setOpenStep(2)}
                onEditSeason={() => setOpenStep(2)}
                onSubmit={handleSubmit}
                submitting={submitting}
                result={result}
              />
            )}
            {submitError && <p className="m-0 mt-3 text-[14px] text-danger" role="alert">{submitError}</p>}
          </ErrorBoundary>
        </AccordionSection>
      </div>

      <AnalysisLoadingModal open={submitting} />
    </main>
  );
}
