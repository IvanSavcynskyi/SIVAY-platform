export function snapshotAnalysisParams({
  field,
  season,
  plots,
  candidateCropIds,
  targetHarvestYear,
  seasonPeriods,
  management,
  targetPlotIds,
}) {
  return {
    field: field ? structuredClone(field) : null,
    season: season ? structuredClone(season) : null,
    plots: Array.isArray(plots) ? structuredClone(plots) : [],
    candidateCropIds: Array.isArray(candidateCropIds) ? [...candidateCropIds] : [],
    targetHarvestYear,
    seasonPeriods: Array.isArray(seasonPeriods) ? [...seasonPeriods] : [],
    management: management ? { ...management } : { inputLevel: 'high', irrigation: 'none' },
    targetPlotIds: Array.isArray(targetPlotIds) ? [...targetPlotIds] : null,
  };
}

export function resolveResultsRoute(nextResult) {
  if (nextResult?.isDemo) return '/analysis/results/demo';
  const targetId = nextResult?.analysis_id ?? nextResult?.recommendation_id ?? nextResult?.id;
  return targetId != null ? `/analysis/results/${encodeURIComponent(targetId)}` : '/analysis/results';
}

export function createAnalysisRunner({
  submitFn,
  onSubmittingChange,
  onProgress,
  onResult,
  onError,
  onNavigate,
}) {
  let inFlight = false;

  const isRunning = () => inFlight;

  const run = async (params) => {
    if (!params?.field || !params?.season || inFlight) {
      return { started: false, reason: inFlight ? 'already_running' : 'missing_params' };
    }
    inFlight = true;
    onSubmittingChange?.(true);
    onProgress?.(null);
    onError?.('');

    const snapshot = snapshotAnalysisParams(params);

    try {
      const nextResult = await submitFn(snapshot, { onProgress });
      onResult?.(nextResult);
      onNavigate?.(resolveResultsRoute(nextResult));
      return { started: true, ok: true, result: nextResult };
    } catch (e) {
      const message = e?.message || 'Не вдалося виконати аналіз.';
      onError?.(message);
      return { started: true, ok: false, error: message };
    } finally {
      inFlight = false;
      onProgress?.(null);
      onSubmittingChange?.(false);
    }
  };

  return { run, isRunning };
}
