import { makePlot } from '../pages/NewAnalysis/lib/plots.js';
import { deletePlotCropHistory, getPlotHistory, savePlotCropHistory } from './historyApi.js';
import { createPlot, deletePlot, updatePlot } from './plotsApi.js';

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

const cleanPlot = (p) => ({
  id: p.id,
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
        const plots = rawPlots.filter(Boolean).map((p) => cleanPlot({ ...p, path: Array.isArray(p.path) ? p.path : boundary }));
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

function plotHasHistoryInOtherSeason(field, plotId, currentYear) {
  if (!field?.seasons || typeof field.seasons !== 'object') return false;
  return Object.entries(field.seasons).some(([yearKey, s]) => {
    if (Number(yearKey) === Number(currentYear)) return false;
    return Array.isArray(s?.plots) && s.plots.some((p) => String(p?.id) === String(plotId) && p?.cropId != null);
  });
}

function samePath(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((pt, i) => pt?.lat === b[i]?.lat && pt?.lng === b[i]?.lng);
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

    if (numericYear !== CURRENT_YEAR) {
      throw fail(
        'HISTORICAL_LAYOUT_READONLY',
        'Збереження окремої розбивки для попередніх сезонів наразі недоступне: сервер зберігає одну геометрію ділянок для поля.'
      );
    }

    const oldPlots = Array.isArray(season.plots) ? season.plots : [];
    const keptNumericIds = new Set(plots.map((p) => Number(p.id)).filter((id) => isPositiveInt(id)));

    // Pre-validate all changes before issuing any mutating API requests.
    const plotsToDelete = [];
    for (const oldPlot of oldPlots) {
      if (isPositiveInt(oldPlot.id) && !keptNumericIds.has(Number(oldPlot.id))) {
        if (oldPlot.cropId != null || plotHasHistoryInOtherSeason(field, oldPlot.id, numericYear)) {
          throw fail(
            'PLOT_HAS_HISTORY',
            `Неможливо видалити або об’єднати ділянку ${oldPlot.label}: вона пов’язана з історією посівів. Сервер поки не підтримує окрему геометрію за роками.`
          );
        }
        plotsToDelete.push(oldPlot);
      }
    }

    for (const p of plots) {
      const cleaned = cleanPlot(p);
      if (isPositiveInt(cleaned.id)) {
        const oldPlot = oldPlots.find((o) => Number(o.id) === Number(cleaned.id));
        const changed = !oldPlot || oldPlot.label !== cleaned.label || !samePath(oldPlot.path, cleaned.path);
        if (changed && plotHasHistoryInOtherSeason(field, cleaned.id, numericYear)) {
          throw fail(
            'PLOT_HAS_HISTORY',
            `Неможливо змінити межі ділянки ${cleaned.label}: вона має історію посівів за інший сезон, а сервер поки не підтримує окрему геометрію за роками.`
          );
        }
      }
    }

    // Execute non-destructive mutations (PUT/POST) before DELETE, tracking rollback state.
    const createdIds = [];
    const updatedBackups = [];
    const syncedPlots = [];

    try {
      for (const p of plots) {
        const cleaned = cleanPlot(p);
        if (isPositiveInt(cleaned.id)) {
          const oldPlot = oldPlots.find((o) => Number(o.id) === Number(cleaned.id));
          if (!oldPlot || oldPlot.label !== cleaned.label || !samePath(oldPlot.path, cleaned.path)) {
            if (oldPlot) {
              updatedBackups.push({
                id: Number(oldPlot.id),
                label: oldPlot.label,
                path: oldPlot.path,
              });
            }
            const updated = await updatePlot(field.id, cleaned.id, {
              label: cleaned.label,
              path: cleaned.path,
            });
            syncedPlots.push({
              ...updated,
              cropId: cleaned.cropId ?? null,
              historyId: cleaned.historyId ?? null,
            });
          } else {
            syncedPlots.push(cleaned);
          }
        } else {
          const created = await createPlot(field.id, {
            label: cleaned.label,
            path: cleaned.path,
          });
          createdIds.push(created.id);

          let savedHistory = null;
          if (cleaned.cropId) {
            savedHistory = await savePlotCropHistory({
              plotId: created.id,
              year: numericYear,
              cropId: cleaned.cropId,
            });
          }
          syncedPlots.push({
            ...created,
            cropId: savedHistory ? savedHistory.crop_id : null,
            historyId: savedHistory ? savedHistory.id : null,
          });
        }
      }

      for (const oldPlot of plotsToDelete) {
        await deletePlot(field.id, oldPlot.id);
      }
    } catch (err) {
      const rollbackTasks = [
        ...createdIds.map((id) => deletePlot(field.id, id)),
        ...updatedBackups.map((b) => updatePlot(field.id, b.id, { label: b.label, path: b.path })),
      ];
      if (rollbackTasks.length > 0) {
        await Promise.allSettled(rollbackTasks);
      }
      throw fail(
        err?.code || 'LAYOUT_SYNC_FAILED',
        `${err?.message || 'Не вдалося зберегти розбивку ділянок на сервері.'} Зміни цього кроку скасовано.`
      );
    }

    field.seasons[numericYear] = {
      ...season,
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
    plots: plots.map(cleanPlot),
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
  if (serverMode && mode !== 'copy') {
    throw fail(
      'SINGLE_SEASON_UNSUPPORTED',
      'Для збереженого поля неможливо створити окрему геометрію попереднього сезону без ділянок. Оберіть копіювання наявної розбивки.'
    );
  }

  const plots =
    mode === 'copy' && sourceSeason && Array.isArray(sourceSeason.plots) && sourceSeason.plots.length > 0
      ? sourceSeason.plots.map((p) =>
          cleanPlot({
            ...makePlot(p.path, {
              label: p.label,
              id: serverMode && isPositiveInt(p.id) ? Number(p.id) : undefined,
            }),
            cropId: null,
            historyId: null,
          })
        )
      : [cleanPlot(makePlot(field.boundary, { label: 'A' }))];

  field.seasons[targetYear] = {
    year: targetYear,
    plots,
    updatedAt: new Date().toISOString(),
  };

  if (!serverMode) {
    write(db);
    return clone(field);
  }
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
    if (cropId) {
      const saved = await savePlotCropHistory({
        plotId: Number(plotId),
        year: numericYear,
        cropId,
      });
      plot.cropId = saved?.crop_id ?? cropId;
      plot.historyId = saved?.id ?? plot.historyId ?? null;
    } else {
      let historyId = isPositiveInt(plot.historyId) ? Number(plot.historyId) : null;
      if (!historyId) {
        const records = await getPlotHistory(Number(plotId));
        const existing = records.find((r) => Number(r.year) === numericYear);
        historyId = existing?.id ?? null;
      }
      if (historyId) {
        await deletePlotCropHistory({
          plotId: Number(plotId),
          historyId,
        });
      }
      plot.cropId = null;
      plot.historyId = null;
    }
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
