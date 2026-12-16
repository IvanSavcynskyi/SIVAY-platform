import { useEffect, useMemo, useRef, useState } from 'react';
import Button from '../../components/Button/Button';
import ErrorBoundary from '../../components/ErrorBoundary/ErrorBoundary';
import {
  getAnalysisDetail,
  getAnalysisMetadata,
  getLatestAnalysisResult,
  waitForAnalysisCompletion,
} from '../../services/analysisApi';
import { listCrops } from '../../services/cropsApi';
import { formatHa } from '../../utils/format';
import { Chip, InfoNote } from '../NewAnalysis/components/ui';
import { DEMO_SCENARIOS, getDemoScenario } from './lib/demoResults';
import { exportAnalysisToPdf, fetchStaticMapDataUrl } from './lib/exportAnalysisPdf';
import { normalizeAnalysis } from './lib/normalizeAnalysis';
import { resolveSessionAnalysis } from './lib/sessionResults';
import CropDetailsPanel from './components/CropDetailsPanel';
import CropRankingList from './components/CropRankingList';
import FieldConditionsPanel from './components/FieldConditionsPanel';
import FieldSummaryMap from './components/FieldSummaryMap';
import RankingBanners from './components/RankingBanners';
import ResultsHeader from './components/ResultsHeader';
import { EmptyResultsState, ErrorState, LoadingState } from './components/ResultsStates';
import SelectedCropsPanel from './components/SelectedCropsPanel';
import TopCropCard from './components/TopCropCard';
import WarningsAndSources from './components/WarningsAndSources';

export default function AnalysisResults({ mode = 'demo', analysisId = null }) {
  const [scenarioId, setScenarioId] = useState('ok');
  const [selectedPlotId, setSelectedPlotId] = useState(null);
  const [selectedCropId, setSelectedCropId] = useState(null);
  const [detailsById, setDetailsById] = useState({});
  const [detailErrorsById, setDetailErrorsById] = useState({});
  const [processingById, setProcessingById] = useState({});
  const [cropsList, setCropsList] = useState(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportError, setExportError] = useState('');
  const [pdfMapImage, setPdfMapImage] = useState(null);
  const pdfContainerRef = useRef(null);

  useEffect(() => {
    if (mode === 'demo') return undefined;
    let cancelled = false;
    listCrops()
      .then((list) => {
        if (!cancelled && Array.isArray(list) && list.length > 0) setCropsList(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [mode]);

  const isNumericAnalysisId =
    mode !== 'demo' &&
    analysisId != null &&
    /^\d+$/.test(String(analysisId).trim()) &&
    Number(analysisId) > 0;

  const sessionEnvelope = useMemo(() => {
    if (mode === 'demo') return null;
    return getLatestAnalysisResult(analysisId);
  }, [mode, analysisId]);

  const sessionResolved = useMemo(() => {
    if (mode === 'demo' || !sessionEnvelope) return null;
    return resolveSessionAnalysis(sessionEnvelope, selectedPlotId, detailsById);
  }, [mode, sessionEnvelope, selectedPlotId, detailsById]);

  const targetDetailId = useMemo(() => {
    if (mode === 'demo') return null;
    if (sessionResolved?.found) {
      const plotAnalysisId = Number(sessionResolved.activePlot?.analysisId);
      return Number.isInteger(plotAnalysisId) && plotAnalysisId > 0 ? plotAnalysisId : null;
    }
    return isNumericAnalysisId ? Number(analysisId) : null;
  }, [mode, sessionResolved, isNumericAnalysisId, analysisId]);

  useEffect(() => {
    if (!targetDetailId) return undefined;
    const key = String(targetDetailId);
    if (detailsById[key] || detailErrorsById[key]) return undefined;

    let cancelled = false;

    const loadDetail = async () => {
      if (sessionResolved?.found) {
        const detail = await getAnalysisDetail(targetDetailId);
        if (!cancelled && detail) {
          setDetailsById((prev) => ({ ...prev, [key]: detail }));
        }
        return;
      }

      const meta = await getAnalysisMetadata(targetDetailId);
      if (cancelled) return;

      if (meta?.status === 'processing') {
        setProcessingById((prev) => ({ ...prev, [key]: true }));
        const detail = await waitForAnalysisCompletion(targetDetailId);
        if (!cancelled && detail) {
          setProcessingById((prev) => {
            if (!prev[key]) return prev;
            const next = { ...prev };
            delete next[key];
            return next;
          });
          setDetailsById((prev) => ({ ...prev, [key]: detail }));
        }
        return;
      }

      if (meta?.status === 'failed') {
        setDetailErrorsById((prev) => ({
          ...prev,
          [key]: 'Помилка виконання аналізу.',
        }));
        return;
      }

      const detail = await getAnalysisDetail(targetDetailId);
      if (!cancelled && detail) {
        setDetailsById((prev) => ({ ...prev, [key]: detail }));
      }
    };

    loadDetail().catch((err) => {
      if (!cancelled) {
        setProcessingById((prev) => {
          if (!prev[key]) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
        setDetailErrorsById((prev) => ({
          ...prev,
          [key]: err?.message || 'Не вдалося завантажити дані.',
        }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [targetDetailId, detailsById, detailErrorsById, sessionResolved?.found]);

  const resolved = useMemo(() => {
    if (mode === 'demo') {
      const scenario = getDemoScenario(scenarioId);
      return {
        found: true,
        plotResults: [],
        activePlot: null,
        failedPlots: [],
        data: normalizeAnalysis(scenario.response, scenario.analysisDetail, scenario.context),
      };
    }

    if (sessionResolved?.found) {
      return sessionResolved;
    }

    if (isNumericAnalysisId) {
      const key = String(Number(analysisId));
      const directDetail = detailsById[key];
      const directError = detailErrorsById[key];

      if (directDetail) {
        const fieldName = directDetail.plot_label
          ? directDetail.field_name
            ? `${directDetail.field_name} · Ділянка ${directDetail.plot_label}`
            : `Ділянка ${directDetail.plot_label}`
          : directDetail.field_name;
        return {
          found: true,
          plotResults: [],
          activePlot: null,
          failedPlots: [],
          data: normalizeAnalysis(directDetail, directDetail, {
            fieldId: directDetail.field_id,
            fieldName,
            areaHa: directDetail.area_ha,
            harvestYear: directDetail.harvest_year,
          }),
        };
      }

      if (directError) {
        return {
          found: false,
          plotResults: [],
          activePlot: null,
          failedPlots: [],
          data: normalizeAnalysis(null, null, { errorMessage: directError }),
        };
      }

      return {
        found: true,
        plotResults: [],
        activePlot: null,
        failedPlots: [],
        data: normalizeAnalysis(null, null, { state: 'loading' }),
      };
    }

    return resolveSessionAnalysis(sessionEnvelope, selectedPlotId, detailsById);
  }, [
    mode,
    scenarioId,
    sessionResolved,
    isNumericAnalysisId,
    analysisId,
    detailsById,
    detailErrorsById,
    sessionEnvelope,
    selectedPlotId,
  ]);

  const { found, plotResults, activePlot, failedPlots, data } = resolved;

  if (mode !== 'demo' && !found) {
    return (
      <main className="mx-auto w-full max-w-[1440px] px-4 pt-6 pb-12 md:px-8 md:pt-9 xl:px-20 xl:pt-[42px] xl:pb-14">
        <div className="flex flex-col gap-4 rounded-3xl border border-border-soft bg-white p-6">
          <h1 className="m-0 text-[26px] font-bold text-brand-text">
            Результати аналізу
          </h1>
          <InfoNote tone="warning">
            {data.errorMessage}
          </InfoNote>
          <div className="flex flex-wrap gap-3">
            <Button size="sm" href="/analysis/new">
              Запустити новий аналіз
            </Button>
            <Button variant="secondary" size="sm" href="/analysis/results/demo">
              Демонстраційні дані
            </Button>
          </div>
        </div>
      </main>
    );
  }

  const isProcessing = Boolean(
    isNumericAnalysisId &&
      !sessionResolved?.found &&
      processingById[String(Number(analysisId))]
  );

  const activeCrop =
    data.crops.find((c) => c.cropId === selectedCropId) || data.crops[0] || null;

  const handleExportPdf = async () => {
    if (exportingPdf || !pdfContainerRef.current) return;
    setExportingPdf(true);
    setExportError('');
    try {
      const staticMapUrl = await fetchStaticMapDataUrl(data.field?.path);
      setPdfMapImage(staticMapUrl);
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      );
      const rawFieldName = (data.field?.name || 'Аналіз').replace(/[\\/:*?"<>|]+/g, ' ').trim();
      const yearSuffix = data.meta?.harvestYear ? ` (${data.meta.harvestYear})` : '';
      await exportAnalysisToPdf(pdfContainerRef.current, `SIVAY — ${rawFieldName}${yearSuffix}.pdf`);
    } catch {
      setExportError('Не вдалося сформувати PDF. Спробуйте ще раз.');
    } finally {
      setExportingPdf(false);
      setPdfMapImage(null);
    }
  };

  return (
    <main className="mx-auto w-full max-w-[1440px] px-4 pt-6 pb-12 md:px-8 md:pt-9 xl:px-20 xl:pt-[42px] xl:pb-14 print:max-w-none print:px-0 print:py-0">
      {mode === 'demo' && (
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-border-soft bg-surface-panel p-3 print:hidden">
          <span className="mr-1 text-[12px] font-bold tracking-[0.4px] text-muted uppercase">
            Демо-сценарій:
          </span>
          {DEMO_SCENARIOS.map((s) => (
            <Chip
              key={s.id}
              active={scenarioId === s.id}
              className="min-h-8 px-3 text-[12.5px]"
              onClick={() => {
                setScenarioId(s.id);
                setSelectedCropId(null);
              }}
            >
              {s.label}
            </Chip>
          ))}
        </div>
      )}

      {mode !== 'demo' && plotResults.length > 1 && (
        <div
          className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-border-soft bg-surface-panel p-3 print:hidden"
          role="region"
          aria-label="Перемикання між ділянками"
        >
          <span className="mr-1 text-[12px] font-bold tracking-[0.4px] text-muted uppercase">
            Ділянка:
          </span>
          {plotResults.map((pr) => {
            const isActive = activePlot && String(activePlot.plotId) === String(pr.plotId);
            const areaLabel = pr.areaHa != null ? ` · ${formatHa(pr.areaHa)}` : '';
            const statusSuffix = pr.hasError ? ' (помилка)' : '';
            return (
              <Chip
                key={pr.plotId}
                active={Boolean(isActive)}
                className="min-h-8 px-3 text-[12.5px]"
                onClick={() => {
                  setSelectedPlotId(pr.plotId);
                  setSelectedCropId(null);
                }}
              >
                {`Ділянка ${pr.plotLabel}${areaLabel}${statusSuffix}`}
              </Chip>
            );
          })}
        </div>
      )}

      {mode !== 'demo' && failedPlots.length > 0 && failedPlots.length < plotResults.length && (
        <div className="mb-5">
          <InfoNote tone="warning">
            <strong>Часткові результати:</strong> для{' '}
            {failedPlots.map((pr) => `ділянки ${pr.plotLabel}`).join(', ')} не вдалося отримати рекомендації.
          </InfoNote>
        </div>
      )}

      {data.state === 'loading' && <LoadingState isProcessing={isProcessing} />}

      {data.state === 'error' && (
        <ErrorState
          message={data.errorMessage}
          onRetry={mode === 'demo' ? () => setScenarioId('ok') : undefined}
        />
      )}

      {data.state === 'ready' && (
        <div ref={pdfContainerRef} className="flex flex-col gap-5">
          <ResultsHeader data={data} onExportPdf={handleExportPdf} exportingPdf={exportingPdf} />

          {exportError && (
            <div data-pdf-ignore="true">
              <InfoNote tone="error">{exportError}</InfoNote>
            </div>
          )}

          {data.status === 'limited' && (
            <InfoNote tone="info">
              <strong>Результат з обмеженнями:</strong> модель рекомендує перевірити агрономічні умови та заповнити відсутні дані перед посівом.
            </InfoNote>
          )}

          {data.crops.length > 0 && <RankingBanners ranking={data.ranking} />}

          {data.crops.length === 0 ? (
            <EmptyResultsState status={data.status} warnings={data.warnings} />
          ) : (
            <>
              <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
                <TopCropCard crop={data.crops[0]} ranking={data.ranking} />
                <ErrorBoundary
                  title="Помилка відображення карти"
                  message="Не вдалося відобразити карту поля."
                >
                  <FieldSummaryMap field={data.field} isPdfExport={exportingPdf} pdfMapImage={pdfMapImage} />
                </ErrorBoundary>
              </div>

              <SelectedCropsPanel
                crops={data.crops}
                ranking={data.ranking}
                selectedCropId={activeCrop?.cropId}
                onSelect={setSelectedCropId}
                cropsList={cropsList}
              />

              <CropRankingList
                crops={data.crops}
                ranking={data.ranking}
                selectedCropId={activeCrop?.cropId}
                onSelect={setSelectedCropId}
                forceTable={exportingPdf}
              />

              {exportingPdf ? (
                data.crops.map((crop) => (
                  <CropDetailsPanel
                    key={crop.cropId}
                    crop={crop}
                    ranking={data.ranking}
                    showBothTabs
                  />
                ))
              ) : (
                <CropDetailsPanel crop={activeCrop} ranking={data.ranking} />
              )}

              <FieldConditionsPanel conditions={data.conditions} />
            </>
          )}

          <WarningsAndSources
            warnings={data.warnings}
            sources={data.sources}
            meta={data.meta}
            conditions={data.conditions}
          />
        </div>
      )}
    </main>
  );
}
