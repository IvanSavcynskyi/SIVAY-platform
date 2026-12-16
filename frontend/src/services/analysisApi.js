import { apiRequest, getStoredToken } from '../components/AuthModal/authApi.js';
import { makePlot } from '../pages/NewAnalysis/lib/plots.js';
import { listCrops } from './cropsApi.js';
import { getFieldPlotsHistory, savePlotCropHistory } from './historyApi.js';
import { savePlotsLayoutBatch } from './plotsApi.js';
import { analysisWsClient } from './wsClient.js';

const STORAGE_KEY = 'sivay.analysis.v1';
const RESULTS_STORAGE_KEY = 'sivay.analysis.results.v1';
const CURRENT_YEAR = new Date().getFullYear();
// Модель оцінює весь каталог; просимо всі культури, а топ-N вибирає інтерфейс.
const MAX_RESULTS = 50;
const VALID_SEASON_PERIODS = ['winter', 'spring', 'summer'];
const VALID_INPUT_LEVELS = ['high', 'low'];
const VALID_IRRIGATION_TYPES = ['none', 'irrigated'];

const emptyDb = () => ({ fields: [], requests: [], cropProposals: [] });
const clone = (v) => JSON.parse(JSON.stringify(v));
const uid = (prefix) => `${prefix}_${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
const fail = (code, message) => Object.assign(new Error(message), { code });

const isPositiveInt = (value) => Number.isInteger(Number(value)) && Number(value) > 0;
const isServerField = (fieldOrId) =>
  Boolean(
    fieldOrId &&
      typeof fieldOrId === 'object' &&
      !fieldOrId.isDemo &&
      isPositiveInt(fieldOrId.id)
  );

const cleanPlot = (p, year = null) => ({
  id: p.id,
  year: p.year ?? year ?? null,
  label: p.label || 'A',
  path: Array.isArray(p.path) ? p.path : [],
  areaHa: Number.isFinite(p.areaHa) ? p.areaHa : 0,
  cropId: p.cropId ?? null,
  historyId: p.historyId ?? null,
});

function normalizeField(field) {
  if (!field || typeof field !== 'object') return null;
  const boundary = Array.isArray(field.boundary)
    ? field.boundary.filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng))
    : [];

  const seasons = {};
  if (field.seasons && typeof field.seasons === 'object') {
    for (const [y, s] of Object.entries(field.seasons)) {
      const year = Number(y);
      if (Number.isFinite(year) && s && typeof s === 'object') {
        const rawPlots = Array.isArray(s.plots) ? s.plots : [];
        const plots = rawPlots.filter(Boolean).map((p) => cleanPlot({ ...p, path: Array.isArray(p.path) ? p.path : boundary }, year));
        seasons[year] = {
          year,
          plots: plots.length > 0 ? plots : [cleanPlot(makePlot(boundary, { label: 'A' }))],
          updatedAt: s.updatedAt || new Date().toISOString(),
        };
      }
    }
  }

  const seasonYears = Object.keys(seasons);
  if (seasonYears.length === 0 && boundary.length >= 3) {
    seasons[CURRENT_YEAR] = {
      year: CURRENT_YEAR,
      plots: [cleanPlot(makePlot(boundary, { label: 'A' }))],
      updatedAt: new Date().toISOString(),
    };
  }

  return {
    ...field,
    boundary,
    seasons,
  };
}

function read() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    const db = raw ? { ...emptyDb(), ...JSON.parse(raw) } : emptyDb();
    if (Array.isArray(db.fields)) {
      db.fields = db.fields.map(normalizeField).filter(Boolean);
    } else {
      db.fields = [];
    }
    if (!Array.isArray(db.requests)) db.requests = [];
    if (!Array.isArray(db.cropProposals)) db.cropProposals = [];
    return db;
  } catch {
    return emptyDb();
  }
}

function write(db) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    }
  } catch {
    throw fail('STORAGE_FAILED', 'Не вдалося зберегти дані у браузері.');
  }
}

function getField(db, fieldId) {
  const targetId = typeof fieldId === 'object' && fieldId?.id != null ? fieldId.id : fieldId;
  let field = db.fields.find((f) => String(f.id) === String(targetId));
  if (!field && typeof fieldId === 'object' && fieldId?.id != null) {
    field = normalizeField(clone(fieldId));
    db.fields.push(field);
    write(db);
  }
  if (!field) throw fail('FIELD_NOT_FOUND', 'Поле не знайдено.');
  return field;
}

export const latestYear = (field) => {
  if (!field?.seasons || typeof field.seasons !== 'object') {
    throw fail('NO_VALID_SEASON', 'Не знайдено сезонів для цього поля.');
  }
  const availableYears = Object.keys(field.seasons)
    .map(Number)
    .filter((year) => Number.isFinite(year) && year <= CURRENT_YEAR);

  if (availableYears.length === 0) {
    throw fail('NO_VALID_SEASON', 'Не знайдено сезону поточного року або раніше.');
  }

  return Math.max(...availableYears);
};

export async function listFields() {
  return clone(read().fields);
}

export async function createField({ name, region, boundary, areaHa, isDemo = true }) {
  const db = read();
  const validBoundary = Array.isArray(boundary)
    ? boundary.filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng))
    : [];

  const field = {
    id: uid('field'),
    isDemo: Boolean(isDemo),
    name: name || 'Поле',
    region: region || '',
    boundary: validBoundary,
    areaHa: Number.isFinite(areaHa) ? areaHa : 0,
    createdAt: new Date().toISOString(),
    seasons: {
      [CURRENT_YEAR]: {
        year: CURRENT_YEAR,
        plots: [cleanPlot(makePlot(validBoundary, { label: 'A' }))],
        updatedAt: new Date().toISOString(),
      },
    },
  };
  db.fields.push(field);
  write(db);
  return clone(field);
}

export async function saveSeasonLayout(fieldId, year, plots) {
  const numericYear = Number(year);
  if (!Array.isArray(plots) || !plots.length) {
    throw fail('NO_PLOTS', 'У сезоні має бути хоча б одна ділянка.');
  }

  if (isServerField(fieldId)) {
    const field = normalizeField(clone(fieldId));
    const season = field.seasons?.[numericYear];
    if (!season) {
      throw fail('SEASON_NOT_FOUND', 'Сезон не знайдено.');
    }

    const cleanedPlots = plots.map((p) => cleanPlot(p, numericYear));
    const savedPlots = await savePlotsLayoutBatch(field.id, {
      year: numericYear,
      plots: cleanedPlots,
    });

    const hasCrops = cleanedPlots.some((p) => p.cropId != null);
    const historyMap = hasCrops ? await getFieldPlotsHistory(savedPlots) : null;

    const syncedPlots = savedPlots.map((savedPlot, idx) => {
      const requestedCropId = cleanedPlots[idx]?.cropId ?? null;
      const plotRecords = savedPlot.id && historyMap ? historyMap.get(savedPlot.id) || [] : [];
      const record = plotRecords.find((r) => Number(r.year) === numericYear);
      return cleanPlot(
        {
          ...savedPlot,
          year: savedPlot.year ?? numericYear,
          cropId: record ? (record.crop_id ?? null) : requestedCropId,
          historyId: record ? record.id : null,
        },
        numericYear
      );
    });

    field.seasons[numericYear] = {
      ...season,
      year: numericYear,
      plots: syncedPlots,
      updatedAt: new Date().toISOString(),
    };
    return field;
  }

  const db = read();
  const field = getField(db, fieldId);
  if (!field.seasons || !field.seasons[numericYear]) {
    throw fail('SEASON_NOT_FOUND', 'Сезон не знайдено.');
  }
  field.seasons[numericYear] = {
    ...field.seasons[numericYear],
    plots: plots.map((p) => cleanPlot(p, numericYear)),
    updatedAt: new Date().toISOString(),
  };
  write(db);
  return clone(field);
}

export async function createSeason(fieldId, { mode = 'copy', year: explicitYear, sourceYear = null } = {}) {
  const serverMode = isServerField(fieldId);
  const db = serverMode ? null : read();
  const field = serverMode ? normalizeField(clone(fieldId)) : getField(db, fieldId);

  const existingYears = Object.keys(field.seasons || {})
    .map(Number)
    .filter((y) => Number.isFinite(y));

  const minYear = existingYears.length > 0 ? Math.min(...existingYears) : CURRENT_YEAR;
  const targetYear = explicitYear != null ? Number(explicitYear) : minYear - 1;

  if (!Number.isFinite(targetYear) || targetYear < 1900 || targetYear > CURRENT_YEAR) {
    throw fail('INVALID_SEASON', 'Некоректний рік для створення сезону.');
  }

  if (field.seasons[targetYear]) {
    throw fail('SEASON_EXISTS', `Сезон ${targetYear} уже існує.`);
  }

  const resolvedSourceYear = sourceYear != null ? Number(sourceYear) : null;
  const sourceSeason =
    (resolvedSourceYear != null && field.seasons[resolvedSourceYear]) ||
    field.seasons[minYear] ||
    Object.values(field.seasons)[0];

  const draftPlots =
    mode === 'copy' && sourceSeason && Array.isArray(sourceSeason.plots) && sourceSeason.plots.length > 0
      ? sourceSeason.plots.map((p) =>
          cleanPlot(
            {
              ...makePlot(p.path, {
                label: p.label,
                id: serverMode ? undefined : undefined,
              }),
              cropId: null,
              historyId: null,
            },
            targetYear
          )
        )
      : [cleanPlot(makePlot(field.boundary, { label: 'A' }), targetYear)];

  if (!serverMode) {
    field.seasons[targetYear] = {
      year: targetYear,
      plots: draftPlots,
      updatedAt: new Date().toISOString(),
    };
    write(db);
    return clone(field);
  }

  const savedPlots = await savePlotsLayoutBatch(field.id, {
    year: targetYear,
    plots: draftPlots,
  });

  field.seasons[targetYear] = {
    year: targetYear,
    plots: savedPlots.map((p) =>
      cleanPlot(
        {
          ...p,
          year: p.year ?? targetYear,
          cropId: null,
          historyId: null,
        },
        targetYear
      )
    ),
    updatedAt: new Date().toISOString(),
  };

  return field;
}

export async function saveCropRecord(fieldId, year, plotId, cropId) {
  const serverMode = isServerField(fieldId);
  const db = serverMode ? null : read();
  const field = serverMode ? normalizeField(clone(fieldId)) : getField(db, fieldId);
  const numericYear = Number(year);
  const season = field.seasons?.[numericYear];
  if (!season) throw fail('SEASON_NOT_FOUND', 'Сезон не знайдено.');
  const plot = season.plots?.find((p) => String(p.id) === String(plotId));
  if (!plot) throw fail('PLOT_NOT_FOUND', 'Ділянку не знайдено.');

  if (isPositiveInt(plotId)) {
    const normalizedCropId = cropId ? cropId : null;
    const saved = await savePlotCropHistory({
      plotId: Number(plotId),
      year: numericYear,
      cropId: normalizedCropId,
    });
    plot.cropId = saved?.crop_id ?? null;
    plot.historyId = saved?.id ?? plot.historyId ?? null;
  } else {
    plot.cropId = cropId || null;
    plot.historyId = null;
  }

  season.updatedAt = new Date().toISOString();
  if (!serverMode) {
    write(db);
    return clone(field);
  }
  return field;
}

export async function proposeCrop(name) {
  const db = read();
  const proposal = { id: uid('proposal'), name, status: 'pending', createdAt: new Date().toISOString() };
  db.cropProposals.push(proposal);
  write(db);
  return clone(proposal);
}

export async function listCropProposals() {
  return clone(read().cropProposals);
}

/**
 * Коди культур, які користувач позначив для порівняння (crop_id моделі).
 * Це позначка, а не фільтр: модель завжди оцінює весь каталог, а вибрані культури
 * повертаються окремо зі своїм справжнім місцем у рейтингу.
 */
export function buildCompareCropCodes(candidateCropIds = [], availableCrops = []) {
  const selectedSet = new Set(candidateCropIds.map((id) => String(id)));
  if (selectedSet.size === 0) return [];
  return Array.from(
    new Set(
      availableCrops
        .filter((c) => selectedSet.has(String(c.id)))
        .map((c) => (typeof c.code === 'string' ? c.code.trim() : ''))
        .filter(Boolean)
    )
  );
}

export function prepareAnalysisPayload({
  field,
  fieldId,
  season,
  plots,
  candidateCropIds,
  availableCrops = [],
  targetHarvestYear = CURRENT_YEAR + 1,
  seasonPeriods = VALID_SEASON_PERIODS,
  management = {},
  targetPlotIds = null,
  maxResults = MAX_RESULTS,
}) {
  const resolvedFieldId = field?.id ?? fieldId;
  if (resolvedFieldId == null || resolvedFieldId === '') {
    throw fail('INVALID_FIELD', 'Не обрано поле для аналізу.');
  }

  const isDemo = Boolean(field?.isDemo || String(resolvedFieldId).startsWith('field_'));
  if (!isDemo && !isPositiveInt(resolvedFieldId)) {
    throw fail('INVALID_FIELD', 'ID поля має бути коректним числовим ідентифікатором.');
  }

  const previousSeasonYear = Number(season?.year ?? season);
  if (!Number.isInteger(previousSeasonYear) || previousSeasonYear < 1900 || previousSeasonYear > CURRENT_YEAR) {
    throw fail('INVALID_SEASON', 'Некоректний рік попереднього сезону.');
  }

  const resolvedHarvestYear = Number(targetHarvestYear);
  if (!Number.isInteger(resolvedHarvestYear) || resolvedHarvestYear < 1900 || resolvedHarvestYear > 2100) {
    throw fail('INVALID_HARVEST_YEAR', 'Некоректний цільовий рік урожаю.');
  }

  const normalizedPeriods = Array.from(
    new Set(
      (Array.isArray(seasonPeriods) ? seasonPeriods : VALID_SEASON_PERIODS).filter((p) =>
        VALID_SEASON_PERIODS.includes(p)
      )
    )
  );
  if (normalizedPeriods.length === 0) {
    throw fail('INVALID_SEASON_PERIODS', 'Оберіть хоча б один період посіву (озимі, ярі або літні).');
  }

  const inputLevel = VALID_INPUT_LEVELS.includes(management?.inputLevel) ? management.inputLevel : 'high';
  const irrigation = VALID_IRRIGATION_TYPES.includes(management?.irrigation) ? management.irrigation : 'none';
  const clampedMaxResults = Math.min(MAX_RESULTS, Math.max(1, Number(maxResults) || MAX_RESULTS));

  const sourcePlots = Array.isArray(plots) ? plots : Array.isArray(season?.plots) ? season.plots : [];
  if (sourcePlots.length === 0) {
    throw fail('NO_PLOTS', 'Поле повинно містити хоча б одну ділянку.');
  }

  const normalizedPlots = sourcePlots.map((p) => {
    if (!isDemo && !isPositiveInt(p?.id)) {
      throw fail('INVALID_PLOT', `Ділянка ${p?.label || ''} не має серверного ID.`);
    }
    return {
      id: isDemo ? p.id : Number(p.id),
      label: p.label || 'A',
      areaHa: Number.isFinite(Number(p.areaHa)) ? Number(p.areaHa) : 0,
      cropId: p.cropId != null ? Number(p.cropId) || p.cropId : null,
    };
  });

  const targetPlots =
    Array.isArray(targetPlotIds) && targetPlotIds.length > 0
      ? normalizedPlots.filter((p) => targetPlotIds.some((id) => String(id) === String(p.id)))
      : normalizedPlots;

  if (targetPlots.length === 0) {
    throw fail('NO_TARGET_PLOTS', 'Оберіть хоча б одну ділянку для аналізу.');
  }

  // Вибір культур необов'язковий: без нього модель просто покаже найкращі культури каталогу.
  const normalizedCropIds = Array.from(
    new Set(
      (Array.isArray(candidateCropIds) ? candidateCropIds : []).map((id) => {
        const num = Number(id);
        if (!Number.isInteger(num) || num <= 0) {
          throw fail('INVALID_CROP_ID', 'Вибрана культура має некоректний числовий ID.');
        }
        return num;
      })
    )
  );

  const cropHistory = [];
  if (field?.seasons && typeof field.seasons === 'object') {
    Object.values(field.seasons).forEach((s) => {
      if (!s || !Array.isArray(s.plots)) return;
      s.plots.forEach((p) => {
        if (p?.cropId == null) return;
        if (isDemo) {
          cropHistory.push({
            plotId: p.id,
            year: Number(s.year),
            cropId: Number(p.cropId) || p.cropId,
            historyId: null,
          });
        } else if (isPositiveInt(p.id) && isPositiveInt(p.historyId)) {
          cropHistory.push({
            plotId: Number(p.id),
            year: Number(s.year),
            cropId: Number(p.cropId) || p.cropId,
            historyId: Number(p.historyId),
          });
        }
      });
    });
  }

  const compareCropCodes = buildCompareCropCodes(normalizedCropIds, availableCrops);
  const targetSeason = {
    harvest_year: resolvedHarvestYear,
    include: normalizedPeriods,
  };
  const normalizedManagement = {
    input_level: inputLevel,
    irrigation,
  };

  // economics не передаємо: бекенд сам підставляє ціни з парсера.
  // Невибрані культури більше не виключаємо: модель оцінює весь каталог (див. buildCompareCropCodes).
  const recommendationRequest = {
    as_of_date: new Date().toISOString().slice(0, 10),
    target_season: targetSeason,
    management: normalizedManagement,
    constraints: {
      excluded_crops: [],
    },
    ...(compareCropCodes.length > 0 ? { compare_crops: compareCropCodes } : {}),
    options: {
      max_results: clampedMaxResults,
      language: 'uk',
    },
  };

  return {
    fieldId: isDemo ? resolvedFieldId : Number(resolvedFieldId),
    isDemo,
    previousSeasonYear,
    targetHarvestYear: resolvedHarvestYear,
    targetSeason,
    management: normalizedManagement,
    plots: normalizedPlots,
    targetPlots,
    cropHistory,
    candidateCropIds: normalizedCropIds,
    compareCropCodes,
    recommendationRequest,
  };
}

export async function waitForAnalysisCompletion(
  analysisId,
  {
    onProgress,
    wsClient = analysisWsClient,
    pollIntervalMs = 2500,
    timeoutMs = 150000,
  } = {}
) {
  const targetId = Number(analysisId);
  if (!isPositiveInt(targetId)) {
    throw fail('INVALID_ANALYSIS', 'ID аналізу має бути коректним числовим ідентифікатором.');
  }

  wsClient?.connect?.();

  return new Promise((resolve, reject) => {
    let settled = false;
    let pollTimer = null;
    let timeoutTimer = null;
    let unsubscribeWs = null;

    const cleanup = () => {
      if (pollTimer != null) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (timeoutTimer != null) {
        clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
      if (typeof unsubscribeWs === 'function') {
        unsubscribeWs();
        unsubscribeWs = null;
      }
    };

    const finishSuccess = (resultData) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(resultData);
    };

    const finishError = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    if (typeof wsClient?.subscribe === 'function') {
      unsubscribeWs = wsClient.subscribe(async (event) => {
        if (settled || Number(event?.analysis_id) !== targetId) return;

        onProgress?.(event);

        if (event.stage === 'completed') {
          try {
            const detail = event.result || (await getAnalysisDetail(targetId));
            finishSuccess(detail);
          } catch (err) {
            finishError(err);
          }
        } else if (event.stage === 'failed' || event.status === 'failed') {
          finishError(
            fail('RECOMMENDATIONS_FAILED', event.error || event.message || 'Помилка виконання аналізу.')
          );
        }
      });
    }

    const pollOnce = async () => {
      if (settled) return;
      try {
        const meta = await getAnalysisMetadata(targetId);
        if (settled || !meta) return;

        if (meta.status === 'failed') {
          finishError(fail('RECOMMENDATIONS_FAILED', 'Помилка виконання аналізу.'));
          return;
        }
        if (meta.status && meta.status !== 'processing') {
          const detail = await getAnalysisDetail(targetId);
          finishSuccess(detail);
        }
      } catch {
        // Ігноруємо тимчасові збої polling до таймауту
      }
    };

    pollTimer = setInterval(pollOnce, pollIntervalMs);
    if (!wsClient?.isConnected?.()) {
      // Якщо сокет тимчасово недоступний, робимо перший polling-запит швидше
      setTimeout(pollOnce, Math.min(pollIntervalMs, 800));
    }

    timeoutTimer = setTimeout(() => {
      finishError(fail('RECOMMENDATIONS_TIMEOUT', 'Перевищено час очікування завершення аналізу.'));
    }, timeoutMs);
  });
}

export async function requestPlotRecommendations(
  plotId,
  recommendationRequest,
  options = {}
) {
  if (!isPositiveInt(plotId)) {
    throw fail('INVALID_PLOT', 'ID ділянки має бути коректним числовим ідентифікатором.');
  }
  const token = getStoredToken();
  if (!token) {
    throw fail('UNAUTHORIZED', 'Потрібна авторизація для запуску аналізу.');
  }

  const response = await apiRequest(`/api/v1/plots/${Number(plotId)}/recommendations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(recommendationRequest),
  });

  if (!response.ok) {
    throw fail(
      'RECOMMENDATIONS_FAILED',
      response.message || 'Помилка виконання аналізу.'
    );
  }

  const data = response.data;
  if (data?.status === 'processing' && isPositiveInt(data?.analysis_id)) {
    options?.onProgress?.({
      type: 'analysis_progress',
      analysis_id: data.analysis_id,
      plot_id: Number(plotId),
      stage: 'queued',
      status: 'processing',
      message: 'Запит прийнято, запускаємо обробку...',
    });
    return waitForAnalysisCompletion(data.analysis_id, options);
  }

  return data;
}

export async function listAnalyses({ fieldId = null, plotId = null, limit = 50, offset = 0 } = {}) {
  const token = getStoredToken();
  if (!token) {
    throw fail('UNAUTHORIZED', 'Потрібна авторизація для перегляду аналізів.');
  }

  const params = new URLSearchParams();
  if (isPositiveInt(fieldId)) params.set('field_id', String(Number(fieldId)));
  if (isPositiveInt(plotId)) params.set('plot_id', String(Number(plotId)));
  if (Number.isInteger(Number(limit)) && Number(limit) >= 1) params.set('limit', String(Number(limit)));
  if (Number.isInteger(Number(offset)) && Number(offset) >= 0) params.set('offset', String(Number(offset)));

  const query = params.toString();
  const response = await apiRequest(`/api/v1/analyses${query ? `?${query}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    throw fail(
      'ANALYSES_LIST_FAILED',
      response.message || 'Не вдалося завантажити дані.'
    );
  }

  return Array.isArray(response.data) ? response.data : [];
}

export async function getAnalysisMetadata(analysisId) {
  if (!isPositiveInt(analysisId)) {
    throw fail('INVALID_ANALYSIS', 'ID аналізу має бути коректним числовим ідентифікатором.');
  }
  const token = getStoredToken();
  if (!token) {
    throw fail('UNAUTHORIZED', 'Потрібна авторизація для перегляду аналізу.');
  }

  const response = await apiRequest(`/api/v1/analyses/${Number(analysisId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    throw fail(
      'ANALYSIS_NOT_FOUND',
      response.message || 'Не вдалося завантажити дані.'
    );
  }

  return response.data;
}

export async function getAnalysisDetail(analysisId) {
  if (!isPositiveInt(analysisId)) {
    throw fail('INVALID_ANALYSIS', 'ID аналізу має бути коректним числовим ідентифікатором.');
  }
  const token = getStoredToken();
  if (!token) {
    throw fail('UNAUTHORIZED', 'Потрібна авторизація для перегляду деталей аналізу.');
  }

  const response = await apiRequest(`/api/v1/analyses/${Number(analysisId)}/detail`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    throw fail(
      'ANALYSIS_DETAIL_FAILED',
      response.message || 'Не вдалося завантажити дані.'
    );
  }

  return response.data;
}

export function saveAnalysisResultsToSession(result, context = {}) {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const envelope = {
      result,
      context,
      savedAt: new Date().toISOString(),
    };
    const serialized = JSON.stringify(envelope);
    sessionStorage.setItem(RESULTS_STORAGE_KEY, serialized);
    const cacheIds = new Set(
      [result?.id, result?.analysis_id, result?.recommendation_id].filter(
        (val) => val != null && val !== ''
      )
    );
    cacheIds.forEach((cacheId) => {
      sessionStorage.setItem(`${RESULTS_STORAGE_KEY}.${cacheId}`, serialized);
    });
  } catch {
    // Ігноруємо помилки квоти sessionStorage
  }
}

export function getLatestAnalysisResult(analysisId = null) {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    if (analysisId != null && analysisId !== '') {
      const exactRaw = sessionStorage.getItem(`${RESULTS_STORAGE_KEY}.${analysisId}`);
      if (exactRaw) return JSON.parse(exactRaw);

      const latestRaw = sessionStorage.getItem(RESULTS_STORAGE_KEY);
      if (!latestRaw) return null;
      const parsed = JSON.parse(latestRaw);
      const target = String(analysisId);
      const res = parsed?.result;
      const matchesLatest =
        String(res?.id) === target ||
        String(res?.analysis_id) === target ||
        String(res?.recommendation_id) === target ||
        (Array.isArray(res?.plotResults) &&
          res.plotResults.some((pr) => String(pr?.analysisId) === target));
      return matchesLatest ? parsed : null;
    }

    const raw = sessionStorage.getItem(RESULTS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function submitAnalysisRequest(input, options = {}) {
  let availableCrops = Array.isArray(input?.availableCrops) ? input.availableCrops : [];
  if (availableCrops.length === 0 && !input?.field?.isDemo) {
    availableCrops = await listCrops().catch(() => []);
  }

  const payload = prepareAnalysisPayload({ ...input, availableCrops });

  if (payload.isDemo) {
    const demoResult = {
      id: uid('demo_rec'),
      recommendation_id: null,
      status: 'demo',
      isDemo: true,
      readyForSubmission: true,
      payload,
      response: null,
      plotResults: payload.targetPlots.map((p) => ({
        plotId: p.id,
        plotLabel: p.label,
        areaHa: p.areaHa,
        status: 'demo',
        response: null,
        error: null,
      })),
      failedPlots: [],
      message: 'Демонстраційні дані',
    };
    saveAnalysisResultsToSession(demoResult, {
      field: input?.field || null,
      season: input?.season || null,
      plots: payload.targetPlots,
      targetSeason: payload.targetSeason,
      management: payload.management,
      candidateCropIds: payload.candidateCropIds,
    });
    return demoResult;
  }

  const settled = await Promise.allSettled(
    payload.targetPlots.map((plot) =>
      requestPlotRecommendations(plot.id, payload.recommendationRequest, options)
    )
  );

  const plotResults = payload.targetPlots.map((plot, index) => {
    const outcome = settled[index];
    if (outcome.status === 'fulfilled') {
      const data = outcome.value || {};
      return {
        plotId: plot.id,
        plotLabel: plot.label,
        areaHa: plot.areaHa,
        analysisId: data.analysis_id ?? null,
        recommendationId: data.recommendation_id ?? null,
        status: data.status || 'ok',
        response: data,
        error: data.status === 'error' ? data.message || 'Помилка виконання аналізу.' : null,
      };
    }
    return {
      plotId: plot.id,
      plotLabel: plot.label,
      areaHa: plot.areaHa,
      analysisId: null,
      recommendationId: null,
      status: 'error',
      response: null,
      error: outcome.reason?.message || `Помилка виконання аналізу для ділянки ${plot.label}.`,
    };
  });

  const successful = plotResults.filter((r) => r.response && r.status !== 'error');
  const failedPlots = plotResults.filter((r) => r.error || !r.response);

  if (successful.length === 0 && plotResults.every((r) => !r.response)) {
    throw fail(
      'RECOMMENDATIONS_FAILED',
      failedPlots[0]?.error || 'Помилка виконання аналізу.'
    );
  }

  const primary = successful[0]?.response || plotResults.find((r) => r.response)?.response || null;
  const analysisId = primary?.analysis_id ?? null;
  const recommendationId = primary?.recommendation_id ?? null;
  const result = {
    id: analysisId ?? recommendationId ?? null,
    analysis_id: analysisId,
    recommendation_id: recommendationId,
    status: primary?.status ?? 'error',
    isDemo: false,
    readyForSubmission: true,
    payload,
    response: primary,
    plotResults,
    failedPlots,
    message: primary?.message || null,
  };

  saveAnalysisResultsToSession(result, {
    field: input?.field || null,
    season: input?.season || null,
    plots: payload.targetPlots,
    targetSeason: payload.targetSeason,
    management: payload.management,
    candidateCropIds: payload.candidateCropIds,
  });

  return result;
}
