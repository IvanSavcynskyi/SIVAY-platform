import { normalizeAnalysis } from './normalizeAnalysis.js';

function buildFallbackPlotResults(result) {
  if (!result?.response) return [];
  return [
    {
      plotId: result.response.plot_id ?? 'default',
      plotLabel: 'A',
      areaHa: null,
      analysisId: result.response.analysis_id ?? result.analysis_id ?? null,
      recommendationId: result.response.recommendation_id ?? result.recommendation_id ?? null,
      status: result.response.status || result.status || 'ok',
      response: result.response,
      error: result.response.status === 'error' ? result.response.message || 'ML-сервіс повернув помилку.' : null,
    },
  ];
}

export function resolveSessionAnalysis(envelope, selectedPlotId = null, analysisDetailsById = null) {
  const result = envelope?.result || null;
  const context = envelope?.context || {};

  if (!result) {
    return {
      found: false,
      isDemo: false,
      plotResults: [],
      activePlot: null,
      failedPlots: [],
      data: normalizeAnalysis(null, null, {
        errorMessage:
          'Результати аналізу не знайдено в поточній сесії браузера. Запустіть новий аналіз або відкрийте демонстраційний приклад.',
      }),
    };
  }

  const rawPlotResults =
    Array.isArray(result.plotResults) && result.plotResults.length > 0
      ? result.plotResults
      : buildFallbackPlotResults(result);

  const plotResults = rawPlotResults.map((pr, index) => {
    const hasResponse = Boolean(pr?.response);
    const modelError = pr?.response?.status === 'error';
    const errorText = pr?.error || (modelError ? pr?.response?.message || 'ML-сервіс повернув помилку.' : null);
    return {
      plotId: pr?.plotId ?? pr?.response?.plot_id ?? `plot_${index + 1}`,
      plotLabel: pr?.plotLabel || String(index + 1),
      areaHa: pr?.areaHa ?? null,
      analysisId: pr?.analysisId ?? pr?.response?.analysis_id ?? null,
      recommendationId: pr?.recommendationId ?? pr?.response?.recommendation_id ?? null,
      status: pr?.status || pr?.response?.status || (errorText ? 'error' : 'ok'),
      response: hasResponse ? pr.response : null,
      error: errorText,
      hasError: Boolean(errorText) || !hasResponse,
    };
  });

  const failedPlots = plotResults.filter((pr) => pr.hasError);

  const activePlot =
    plotResults.find((pr) => String(pr.plotId) === String(selectedPlotId)) ||
    plotResults.find((pr) => !pr.hasError) ||
    plotResults[0] ||
    null;

  if (!activePlot) {
    return {
      found: true,
      isDemo: Boolean(result.isDemo),
      plotResults: [],
      activePlot: null,
      failedPlots: [],
      data: normalizeAnalysis(null, null, {
        errorMessage: result.message || 'У відповіді сервера відсутні результати по ділянках.',
      }),
    };
  }

  if (activePlot.hasError || !activePlot.response) {
    return {
      found: true,
      isDemo: Boolean(result.isDemo),
      plotResults,
      activePlot,
      failedPlots,
      data: normalizeAnalysis(null, null, {
        errorMessage:
          activePlot.error || `Не вдалося отримати результати для ділянки ${activePlot.plotLabel}.`,
        isDemoView: Boolean(result.isDemo),
      }),
    };
  }

  const contextPlots = Array.isArray(context.plots) ? context.plots : [];
  const matchedPlot = contextPlots.find((p) => String(p?.id) === String(activePlot.plotId)) || null;
  const field = context.field || null;
  const baseFieldName = field?.name || null;
  const fieldName =
    plotResults.length > 1 && baseFieldName
      ? `${baseFieldName} · Ділянка ${activePlot.plotLabel}`
      : baseFieldName || (plotResults.length > 1 ? `Ділянка ${activePlot.plotLabel}` : null);

  const plotPath =
    Array.isArray(matchedPlot?.path) && matchedPlot.path.length >= 3
      ? matchedPlot.path
      : Array.isArray(field?.boundary) && field.boundary.length >= 3
        ? field.boundary
        : null;

  const activeDetail =
    activePlot.analysisId != null && analysisDetailsById
      ? analysisDetailsById[String(activePlot.analysisId)] || null
      : null;

  const plotContext = {
    fieldId: activePlot.response.field_id ?? activeDetail?.field_id ?? field?.id ?? null,
    fieldName,
    region: field?.region ?? null,
    areaHa: activePlot.areaHa ?? matchedPlot?.areaHa ?? activeDetail?.area_ha ?? field?.areaHa ?? null,
    path: plotPath,
    harvestYear: context.targetSeason?.harvest_year ?? result.payload?.targetHarvestYear ?? activeDetail?.harvest_year ?? null,
    isDemoView: Boolean(result.isDemo),
  };

  return {
    found: true,
    isDemo: Boolean(result.isDemo),
    plotResults,
    activePlot,
    failedPlots,
    data: normalizeAnalysis(activePlot.response, activeDetail, plotContext),
  };
}
