import { useCallback, useEffect, useMemo, useState } from 'react';
import Button from '../../components/Button/Button';
import ErrorBoundary from '../../components/ErrorBoundary/ErrorBoundary';
import GoogleMapView from '../../components/GoogleMap/GoogleMapView';
import { FieldBoundaryLayer, PlotsLayer } from '../../components/GoogleMap/MapLayers';
import { IconPin } from '../../components/AnalysisIcons/AnalysisIcons';
import { useAuthModal } from '../../components/AuthModal/useAuthModal';
import { useNotice } from '../../components/Notice/useNotice';
import { useAuth } from '../../context/useAuth';
import { navigate } from '../../router/navigation';
import { listAnalyses } from '../../services/analysisApi';
import { getCropName, listCrops } from '../../services/cropsApi';
import { deleteField, getFieldWithPlots } from '../../services/fieldsApi';
import { formatHa } from '../../utils/format';
import { pathBounds } from '../../utils/geo';
import { formatDateUk } from '../AnalysisResults/lib/normalizeAnalysis';
import {
  formatDateTimeUk,
  getAnalysisStatusMeta,
  STATUS_BADGE_CLASSES,
} from '../History/lib/historyHelpers';
import { withColors } from '../NewAnalysis/lib/plots';
import { Chip, InfoNote } from '../NewAnalysis/components/ui';
import DeleteFieldModal from './components/DeleteFieldModal';
import { buildNewAnalysisUrl, getSeasonEntries, getSelectedSeason } from './lib/fieldsHelpers';

export default function FieldDetails({ fieldId }) {
  const { isAuthenticated, isLoading } = useAuth();
  const { openAuth } = useAuthModal();
  const { showNotice } = useNotice();

  const [field, setField] = useState(null);
  const [crops, setCrops] = useState([]);
  const [selectedYear, setSelectedYear] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const [recentAnalyses, setRecentAnalyses] = useState([]);
  const [analysesLoading, setAnalysesLoading] = useState(true);
  const [analysesError, setAnalysesError] = useState('');

  const loadField = useCallback(() => {
    setLoading(true);
    setError('');
    setAnalysesLoading(true);
    setAnalysesError('');
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (isLoading || !isAuthenticated || !fieldId) {
      return undefined;
    }
    let cancelled = false;
    const numericFieldId = Number(fieldId);
    const canFetchAnalyses = Number.isInteger(numericFieldId) && numericFieldId > 0;

    Promise.all([
      getFieldWithPlots(fieldId),
      listCrops().catch(() => []),
      canFetchAnalyses
        ? listAnalyses({ fieldId: numericFieldId, limit: 5, offset: 0 })
            .then((list) => ({ ok: true, list: Array.isArray(list) ? list : [] }))
            .catch((err) => ({
              ok: false,
              message: err?.message || 'Не вдалося завантажити останні аналізи.',
            }))
        : Promise.resolve({ ok: true, list: [] }),
    ])
      .then(([loadedField, loadedCrops, analysesResult]) => {
        if (!cancelled) {
          setField(loadedField);
          setCrops(Array.isArray(loadedCrops) ? loadedCrops : []);
          setError('');
          if (analysesResult.ok) {
            setRecentAnalyses(analysesResult.list);
            setAnalysesError('');
          } else {
            setRecentAnalyses([]);
            setAnalysesError(analysesResult.message);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err?.message || 'Не вдалося завантажити дані поля.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setAnalysesLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isLoading, isAuthenticated, fieldId, reloadTick]);

  const hasGeometry = Array.isArray(field?.boundary) && field.boundary.length >= 3;
  const focus = useMemo(() => {
    if (!hasGeometry) return null;
    const bounds = pathBounds(field.boundary);
    return bounds ? { bounds } : null;
  }, [hasGeometry, field]);

  const seasonEntries = useMemo(() => getSeasonEntries(field), [field]);
  const selectedSeason = useMemo(
    () => getSelectedSeason(seasonEntries, selectedYear),
    [seasonEntries, selectedYear]
  );
  const currentPlots = useMemo(
    () => (Array.isArray(selectedSeason?.plots) ? selectedSeason.plots.filter(Boolean) : []),
    [selectedSeason]
  );
  const coloredPlots = useMemo(() => withColors(currentPlots), [currentPlots]);

  const handleConfirmDelete = async () => {
    if (!field) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteField(field.id);
      showNotice(`Поле «${field.name}» видалено.`);
      navigate('/fields');
    } catch (err) {
      setDeleteError(err?.message || 'Не вдалося видалити поле.');
      setDeleting(false);
    }
  };

  if (isLoading || (isAuthenticated && loading)) {
    return (
      <main className="mx-auto w-full max-w-[1440px] px-4 py-10 md:px-8 xl:px-20" aria-busy="true">
        <div className="h-24 animate-pulse rounded-3xl border border-border-soft bg-surface-alt" />
        <div className="mt-4 h-72 animate-pulse rounded-3xl border border-border-soft bg-surface-alt" />
      </main>
    );
  }

  if (!isAuthenticated) {
    return (
      <main className="mx-auto max-w-[720px] px-4 py-16 text-center">
        <h1 className="m-0 text-[28px] font-bold text-brand-text">Деталі поля</h1>
        <p className="m-0 mt-3 text-[16px] text-muted">
          Увійдіть в акаунт, щоб переглянути інформацію про поле.
        </p>
        <div className="mt-6 flex justify-center">
          <Button size="sm" onClick={() => openAuth('signin')}>
            Увійти в акаунт
          </Button>
        </div>
      </main>
    );
  }

  if (error || !field) {
    return (
      <main className="mx-auto w-full max-w-[1440px] px-4 py-10 md:px-8 xl:px-20">
        <div className="flex flex-col gap-4 rounded-3xl border border-[#f3c9c5] bg-white p-6">
          <InfoNote tone="error">
            <strong>Не вдалося відкрити поле.</strong>
            <br />
            {error || 'Поле не знайдено або у вас немає доступу.'}
          </InfoNote>
          <div className="flex flex-wrap gap-3">
            <Button size="sm" onClick={loadField}>
              Повторити
            </Button>
            <Button variant="secondary" size="sm" href="/fields">
              Повернутися до списку полів
            </Button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[1440px] px-4 pt-6 pb-12 md:px-8 md:pt-9 xl:px-20 xl:pt-[42px] xl:pb-14">
      <header className="mb-6 flex flex-col gap-4 rounded-3xl border border-border-soft bg-white p-5 shadow-[0_8px_10px_rgba(13,45,32,0.06)] md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="m-0 text-[12px] font-bold tracking-[0.5px] text-brand-dark uppercase">
              Картка поля
            </p>
            <h1 className="m-0 mt-1 text-[28px] leading-[1.15] font-bold text-brand-text md:text-[36px]">
              {field.name}
            </h1>
            <p className="m-0 mt-1 text-[15px] text-muted">
              {field.region || 'Регіон не вказано'} · <strong className="text-brand-text">{formatHa(field.areaHa)}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="secondary" size="sm" href="/fields">
              Усі поля
            </Button>
            <Button size="sm" href={buildNewAnalysisUrl(field.id)}>
              Новий аналіз
            </Button>
            <button
              type="button"
              onClick={() => {
                setDeleteError('');
                setDeleteOpen(true);
              }}
              className="cursor-pointer rounded-xl border border-[#f3c9c5] bg-danger-soft px-4 py-2.5 text-[14px] font-semibold text-danger hover:opacity-90"
            >
              Видалити
            </button>
          </div>
        </div>
      </header>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
        <section
          className="flex flex-col gap-3 rounded-3xl border border-border-soft bg-white p-4 shadow-[0_8px_10px_rgba(13,45,32,0.06)] md:p-5"
          aria-label="Карта поля"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="m-0 text-[18px] font-bold text-brand-text">
              Межі поля на карті{selectedSeason ? ` · ${selectedSeason.year}` : ''}
            </h2>
            {seasonEntries.length > 1 && (
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Сезон на карті">
                {seasonEntries.map((s) => (
                  <Chip
                    key={s.year}
                    active={Number(s.year) === Number(selectedSeason?.year)}
                    onClick={() => setSelectedYear(Number(s.year))}
                  >
                    {s.year}
                  </Chip>
                ))}
              </div>
            )}
          </div>
          {hasGeometry ? (
            <ErrorBoundary title="Помилка карти" message="Не вдалося відобразити карту поля.">
              <GoogleMapView
                focus={focus}
                className="h-[280px] w-full md:h-[340px]"
                ariaLabel={`Карта поля ${field.name}`}
              >
                <FieldBoundaryLayer path={field.boundary} editable={false} showVertices={false} />
                {coloredPlots.length > 0 && (
                  <PlotsLayer plots={coloredPlots} interactive={false} editable={false} />
                )}
              </GoogleMapView>
            </ErrorBoundary>
          ) : (
            <div className="flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border-main bg-surface-panel p-6 text-center">
              <IconPin size={24} className="text-muted" />
              <p className="m-0 text-[14px] font-semibold text-brand-text">Геометрія поля відсутня</p>
            </div>
          )}
        </section>

        <section
          className="flex flex-col gap-3 rounded-3xl border border-border-soft bg-white p-5 shadow-[0_8px_10px_rgba(13,45,32,0.06)]"
          aria-labelledby="plots-heading"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="plots-heading" className="m-0 text-[18px] font-bold text-brand-text">
              Ділянки поля{selectedSeason ? ` · ${selectedSeason.year}` : ''}
            </h2>
            <span className="rounded-full bg-brand-tint px-2.5 py-0.5 text-[12px] font-semibold text-brand-dark">
              {currentPlots.length}
            </span>
          </div>

          {currentPlots.length === 0 ? (
            <p className="m-0 text-[14px] text-muted">Ділянок не знайдено.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {currentPlots.map((plot) => {
                const cropLabel = plot.cropId ? getCropName(plot.cropId, crops) : null;
                return (
                  <li
                    key={plot.id ?? plot.label}
                    className="flex items-center justify-between gap-2 rounded-2xl bg-surface-panel px-4 py-3"
                  >
                    <div className="min-w-0">
                      <span className="block text-[15px] font-bold text-brand-text">
                        Ділянка {plot.label}
                      </span>
                      <span className={`block text-[12.5px] ${cropLabel ? 'font-semibold text-brand-dark' : 'text-muted'}`}>
                        {cropLabel || 'Культуру не вказано'}
                      </span>
                    </div>
                    <span className="shrink-0 text-[14px] font-semibold text-brand-dark">
                      {formatHa(plot.areaHa)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section
        className="mt-5 flex flex-col gap-4 rounded-3xl border border-border-soft bg-white p-5 shadow-[0_8px_10px_rgba(13,45,32,0.06)] md:p-6"
        aria-labelledby="history-heading"
      >
        <h2 id="history-heading" className="m-0 text-[20px] font-bold text-brand-text">
          Історія посівів за роками
        </h2>

        {seasonEntries.length === 0 ? (
          <InfoNote tone="info">
            Історію посівів для цього поля ще не додано. Ви можете вказати попередні культури під час запуску нового аналізу.
          </InfoNote>
        ) : (
          <div className="flex flex-col gap-3">
            {seasonEntries.map((season) => (
              <div
                key={season.year}
                className={`rounded-2xl border p-4 ${
                  Number(season.year) === Number(selectedSeason?.year)
                    ? 'border-brand bg-brand-tint/20'
                    : 'border-border-soft'
                }`}
              >
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="text-[16px] font-bold text-brand-text">
                    Сезон {season.year}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedYear(Number(season.year))}
                    className="cursor-pointer bg-transparent text-[13px] font-bold text-brand-dark hover:underline"
                  >
                    {Number(season.year) === Number(selectedSeason?.year) ? 'На карті' : 'Показати на карті'}
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {season.plots.map((plot) => {
                    const cropLabel = plot.cropId ? getCropName(plot.cropId, crops) : null;
                    return (
                      <div
                        key={`${season.year}-${plot.id ?? plot.label}`}
                        className="flex items-center justify-between gap-2 rounded-xl bg-surface-panel px-3.5 py-2.5 text-[14px]"
                      >
                        <span className="font-semibold text-brand-text">
                          Ділянка {plot.label} ({formatHa(plot.areaHa)})
                        </span>
                        <span className={cropLabel ? 'font-bold text-brand-dark' : 'text-muted'}>
                          {cropLabel || 'Не вказано'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section
        className="mt-5 flex flex-col gap-4 rounded-3xl border border-border-soft bg-white p-5 shadow-[0_8px_10px_rgba(13,45,32,0.06)] md:p-6"
        aria-labelledby="recent-analyses-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="recent-analyses-heading" className="m-0 text-[20px] font-bold text-brand-text">
            Останні аналізи
          </h2>
          <Button variant="secondary" size="sm" href={`/history?fieldId=${encodeURIComponent(field.id)}`}>
            Уся історія поля
          </Button>
        </div>

        {analysesLoading ? (
          <div className="grid gap-3 md:grid-cols-2" aria-busy="true">
            {[1, 2].map((n) => (
              <div key={n} className="h-24 animate-pulse rounded-2xl border border-border-soft bg-surface-alt" />
            ))}
          </div>
        ) : analysesError ? (
          <InfoNote tone="error">{analysesError}</InfoNote>
        ) : recentAnalyses.length === 0 ? (
          <InfoNote tone="info">
            Для цього поля ще не запускали аналізів. Натисніть «Новий аналіз», щоб отримати рекомендації культур.
          </InfoNote>
        ) : (
          <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
            {recentAnalyses.map((analysis) => {
              const statusInfo = getAnalysisStatusMeta(analysis.status);
              const badgeClass = STATUS_BADGE_CLASSES[statusInfo.tone] || STATUS_BADGE_CLASSES.neutral;
              return (
                <li
                  key={analysis.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-soft bg-surface-panel p-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] font-bold text-brand-text">
                        Аналіз #{analysis.id}
                      </span>
                      <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold ${badgeClass}`}>
                        {statusInfo.label}
                      </span>
                    </div>
                    <p className="m-0 mt-1 text-[13px] text-muted">
                      {formatDateTimeUk(analysis.created_at)} · Урожай {analysis.harvest_year}
                      {analysis.plot_label ? ` · Ділянка ${analysis.plot_label}` : ''}
                      {analysis.as_of_date ? ` · Оцінка ${formatDateUk(analysis.as_of_date)}` : ''}
                    </p>
                  </div>
                  <Button variant="secondary" size="sm" href={`/analysis/results/${analysis.id}`}>
                    Результати
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <DeleteFieldModal
        field={deleteOpen ? field : null}
        deleting={deleting}
        error={deleteError}
        onCancel={() => !deleting && setDeleteOpen(false)}
        onConfirm={handleConfirmDelete}
      />
    </main>
  );
}
