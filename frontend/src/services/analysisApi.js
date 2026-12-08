import { makePlot } from '../pages/NewAnalysis/lib/plots.js';
import { getFieldPlotsHistory, savePlotCropHistory } from './historyApi.js';
import { savePlotsLayoutBatch } from './plotsApi.js';

const STORAGE_KEY = 'sivay.analysis.v1';
const CURRENT_YEAR = new Date().getFullYear();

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

export async function createSeason(fieldId, { mode = 'copy', year: explicitYear } = {}) {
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

  const sourceSeason = field.seasons[minYear] || Object.values(field.seasons)[0];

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

export function prepareAnalysisPayload({ field, fieldId, season, plots, candidateCropIds }) {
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

  if (!Array.isArray(candidateCropIds) || candidateCropIds.length === 0) {
    throw fail('NO_CANDIDATE_CROPS', 'Оберіть хоча б одну культуру для аналізу.');
  }

  const normalizedCropIds = Array.from(
    new Set(
      candidateCropIds.map((id) => {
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

  return {
    fieldId: isDemo ? resolvedFieldId : Number(resolvedFieldId),
    isDemo,
    previousSeasonYear,
    targetHarvestYear: CURRENT_YEAR + 1,
    plots: normalizedPlots,
    cropHistory,
    candidateCropIds: normalizedCropIds,
  };
}

export async function submitAnalysisRequest(input) {
  const payload = prepareAnalysisPayload(input);
  return {
    id: null,
    status: 'not_implemented_on_backend',
    readyForSubmission: true,
    payload,
    message:
      'Дані поля, ділянок, історії посівів та культур перевірено і підготовлено. Серверний endpoint запуску аналізу ще не реалізовано.',
  };
}
