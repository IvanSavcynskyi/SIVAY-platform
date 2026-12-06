import { useMemo, useState } from 'react';
import Button from '../../components/Button/Button';
import ErrorBoundary from '../../components/ErrorBoundary/ErrorBoundary';
import { Chip, InfoNote } from '../NewAnalysis/components/ui';
import { DEMO_SCENARIOS, getDemoScenario } from './lib/demoResults';
import { normalizeAnalysis } from './lib/normalizeAnalysis';
import CropDetailsPanel from './components/CropDetailsPanel';
import CropRankingList from './components/CropRankingList';
import FieldConditionsPanel from './components/FieldConditionsPanel';
import FieldSummaryMap from './components/FieldSummaryMap';
import ResultsHeader from './components/ResultsHeader';
import { EmptyResultsState, ErrorState, LoadingState } from './components/ResultsStates';
import TopCropCard from './components/TopCropCard';
import WarningsAndSources from './components/WarningsAndSources';

export default function AnalysisResults({ mode = 'demo', analysisId = null }) {
  const [scenarioId, setScenarioId] = useState('ok');
  const [selectedCropId, setSelectedCropId] = useState(null);

  const data = useMemo(() => {
    if (mode !== 'demo') {
      return null;
    }
    const scenario = getDemoScenario(scenarioId);
    return normalizeAnalysis(scenario.response, scenario.analysisDetail, scenario.context);
  }, [mode, scenarioId]);

  if (mode !== 'demo') {
    return (
      <main className="mx-auto w-full max-w-[1440px] px-4 pt-6 pb-12 md:px-8 md:pt-9 xl:px-20 xl:pt-[42px] xl:pb-14">
        <div className="flex flex-col gap-4 rounded-3xl border border-border-soft bg-white p-6">
          <h1 className="m-0 text-[26px] font-bold text-brand-text">
            Аналіз {analysisId ? `#${analysisId}` : ''}
          </h1>
          <InfoNote tone="info">
            Отримання реального результату за ID ще не підключено до бекенду платформи. Щоб переглянути спроєктований інтерфейс, відкрийте демонстраційну сторінку.
          </InfoNote>
          <div className="flex flex-wrap gap-3">
            <Button size="sm" href="/analysis/results/demo">
              Переглянути приклад результатів
            </Button>
            <Button variant="secondary" size="sm" href="/analysis/new">
              Повернутися до нового аналізу
            </Button>
          </div>
        </div>
      </main>
    );
  }

  const activeCrop =
    data.crops.find((c) => c.cropId === selectedCropId) || data.crops[0] || null;

  return (
    <main className="mx-auto w-full max-w-[1440px] px-4 pt-6 pb-12 md:px-8 md:pt-9 xl:px-20 xl:pt-[42px] xl:pb-14">
      <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-border-soft bg-surface-panel p-3">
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

      {data.state === 'loading' && <LoadingState />}

      {data.state === 'error' && (
        <ErrorState
          message={data.errorMessage}
          onRetry={() => setScenarioId('ok')}
        />
      )}

      {data.state === 'ready' && (
        <div className="flex flex-col gap-5">
          <ResultsHeader data={data} />

          {data.status === 'limited' && (
            <InfoNote tone="info">
              <strong>Результат з обмеженнями:</strong> модель рекомендує перевірити агрономічні умови та заповнити відсутні дані перед посівом.
            </InfoNote>
          )}

          {data.crops.length === 0 ? (
            <EmptyResultsState status={data.status} warnings={data.warnings} />
          ) : (
            <>
              <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
                <TopCropCard crop={data.crops[0]} warnings={data.warnings} />
                <ErrorBoundary
                  title="Помилка відображення карти"
                  message="Не вдалося відобразити карту поля."
                >
                  <FieldSummaryMap field={data.field} />
                </ErrorBoundary>
              </div>

              <CropRankingList
                crops={data.crops}
                selectedCropId={activeCrop?.cropId}
                onSelect={setSelectedCropId}
              />

              <CropDetailsPanel crop={activeCrop} />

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
