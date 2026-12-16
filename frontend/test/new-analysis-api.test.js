import test from 'node:test';
import assert from 'node:assert/strict';

import {
  clearStoredToken,
  setStoredToken,
} from '../src/components/AuthModal/authApi.js';
import {
  createPlot,
  deletePlot,
  listPlots,
  savePlotsLayoutBatch,
  updatePlot,
} from '../src/services/plotsApi.js';
import {
  deletePlotCropHistory,
  hydrateFieldSeasons,
  savePlotCropHistory,
  updatePlotCropHistory,
} from '../src/services/historyApi.js';
import {
  clearCropsCache,
  filterModelSupportedCrops,
  listCrops,
} from '../src/services/cropsApi.js';
import {
  createField as createDemoField,
  createSeason,
  getAnalysisDetail,
  buildCompareCropCodes,
  getAnalysisMetadata,
  getLatestAnalysisResult,
  listAnalyses,
  prepareAnalysisPayload,
  saveCropRecord,
  saveSeasonLayout,
  submitAnalysisRequest,
} from '../src/services/analysisApi.js';
import { pathToGeoJSON } from '../src/utils/geo.js';

const localStore = new Map();
const sessionStore = new Map();

globalThis.localStorage = {
  getItem: (key) => (localStore.has(key) ? localStore.get(key) : null),
  setItem: (key, value) => localStore.set(key, String(value)),
  removeItem: (key) => localStore.delete(key),
  clear: () => localStore.clear(),
};

globalThis.sessionStorage = {
  getItem: (key) => (sessionStore.has(key) ? sessionStore.get(key) : null),
  setItem: (key, value) => sessionStore.set(key, String(value)),
  removeItem: (key) => sessionStore.delete(key),
  clear: () => sessionStore.clear(),
};

const SAMPLE_PATH = [
  { lat: 50.0, lng: 30.0 },
  { lat: 50.0, lng: 30.05 },
  { lat: 50.05, lng: 30.05 },
  { lat: 50.05, lng: 30.0 },
];

const CURRENT_YEAR = new Date().getFullYear();

test.beforeEach(() => {
  localStore.clear();
  sessionStore.clear();
  clearStoredToken();
  clearCropsCache();
});

test('1. plotsApi: listPlots, createPlot, updatePlot, deletePlot use correct endpoints and preserve labels', async () => {
  setStoredToken('test_jwt_token');
  const calls = [];

  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });

    if (url === '/api/v1/fields/10/plots/' && (!options.method || options.method === 'GET')) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { id: 101, field_id: 10, label: 'A', total_area: 12.5, geom: pathToGeoJSON(SAMPLE_PATH) },
        ],
      };
    }

    if (url === '/api/v1/fields/10/plots/' && options.method === 'POST') {
      return {
        ok: true,
        status: 201,
        json: async () => ({ id: 102, field_id: 10, label: 'B', total_area: 6.2, geom: pathToGeoJSON(SAMPLE_PATH) }),
      };
    }

    if (url === '/api/v1/fields/10/plots/102' && options.method === 'PUT') {
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: 102, field_id: 10, label: 'B2', total_area: 6.4, geom: pathToGeoJSON(SAMPLE_PATH) }),
      };
    }

    if (url === '/api/v1/fields/10/plots/102' && options.method === 'DELETE') {
      return { ok: true, status: 204, json: async () => ({}) };
    }

    return { ok: false, status: 404, json: async () => ({ detail: 'Not found' }) };
  };

  const listed = await listPlots(10);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, 101);
  assert.equal(listed[0].label, 'A');

  const created = await createPlot(10, { label: 'B', path: SAMPLE_PATH });
  assert.equal(created.id, 102);
  assert.equal(created.label, 'B');
  assert.equal(calls[1].body.label, 'B');

  const updated = await updatePlot(10, 102, { label: 'B2', path: SAMPLE_PATH });
  assert.equal(updated.id, 102);
  assert.equal(updated.label, 'B2');

  const deleted = await deletePlot(10, 102);
  assert.equal(deleted, true);
});

test('2. plotsApi: rejects invalid IDs and propagates server errors', async () => {
  setStoredToken('test_jwt_token');

  await assert.rejects(() => listPlots('abc'), /ID поля має бути коректним/);
  await assert.rejects(() => updatePlot(10, 'plot_1', { label: 'A' }), /ID ділянки має бути коректним/);
  await assert.rejects(() => deletePlot(10, 0), /ID ділянки має бути коректним/);

  globalThis.fetch = async () => ({
    ok: false,
    status: 403,
    json: async () => ({ detail: 'Немає доступу до цього поля' }),
  });

  await assert.rejects(() => listPlots(10), /Немає доступу до цього поля/);
});

test('3. historyApi: updatePlotCropHistory, deletePlotCropHistory and hydrateFieldSeasons preserve historyId', async () => {
  setStoredToken('test_jwt_token');
  const methods = [];

  globalThis.fetch = async (url, options = {}) => {
    methods.push({ url, method: options.method || 'GET' });
    if (url === '/api/v1/plots/55/history/901' && options.method === 'PUT') {
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: 901, plot_id: 55, crop_id: 3, year: 2025 }),
      };
    }
    if (url === '/api/v1/plots/55/history/901' && options.method === 'DELETE') {
      return { ok: true, status: 204, json: async () => ({}) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const updated = await updatePlotCropHistory({ plotId: 55, historyId: 901, cropId: 3, year: 2025 });
  assert.equal(updated.id, 901);
  assert.equal(updated.crop_id, 3);

  const deleted = await deletePlotCropHistory({ plotId: 55, historyId: 901 });
  assert.equal(deleted, true);
  assert.deepEqual(methods, [
    { url: '/api/v1/plots/55/history/901', method: 'PUT' },
    { url: '/api/v1/plots/55/history/901', method: 'DELETE' },
  ]);

  const historyMap = new Map([
    [55, [{ id: 901, plot_id: 55, crop_id: 3, year: 2025 }]],
  ]);
  const seasons = hydrateFieldSeasons(
    { id: 10, boundary: SAMPLE_PATH, areaHa: 10 },
    [{ id: 55, label: 'A', path: SAMPLE_PATH, areaHa: 10, cropId: null, historyId: null }],
    historyMap
  );
  assert.equal(seasons[2025].plots[0].cropId, 3);
  assert.equal(seasons[2025].plots[0].historyId, 901);
  assert.equal(seasons[CURRENT_YEAR].plots[0].cropId, null);
  assert.equal(seasons[CURRENT_YEAR].plots[0].historyId, null);
});

test('4. saveCropRecord: saves and resets crop history via crop_id: null without storing server field in localStorage', async () => {
  setStoredToken('test_jwt_token');
  const requests = [];

  globalThis.fetch = async (url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    requests.push({ url, method: options.method || 'GET', body });
    if (url === '/api/v1/plots/701/history/' && options.method === 'POST') {
      return {
        ok: true,
        status: 201,
        json: async () => ({ id: 888, plot_id: 701, crop_id: body?.crop_id ?? null, year: CURRENT_YEAR }),
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const serverField = {
    id: 42,
    name: 'Серверне поле',
    boundary: SAMPLE_PATH,
    areaHa: 20,
    seasons: {
      [CURRENT_YEAR]: {
        year: CURRENT_YEAR,
        plots: [{ id: 701, year: CURRENT_YEAR, label: 'A', path: SAMPLE_PATH, areaHa: 20, cropId: null, historyId: null }],
      },
    },
  };

  const afterSave = await saveCropRecord(serverField, CURRENT_YEAR, 701, 2);
  assert.equal(afterSave.seasons[CURRENT_YEAR].plots[0].cropId, 2);
  assert.equal(afterSave.seasons[CURRENT_YEAR].plots[0].historyId, 888);
  assert.equal(localStorage.getItem('sivay.analysis.v1'), null);

  const afterReset = await saveCropRecord(afterSave, CURRENT_YEAR, 701, null);
  assert.equal(afterReset.seasons[CURRENT_YEAR].plots[0].cropId, null);
  assert.equal(afterReset.seasons[CURRENT_YEAR].plots[0].historyId, 888);
  assert.deepEqual(requests, [
    { url: '/api/v1/plots/701/history/', method: 'POST', body: { crop_id: 2, year: CURRENT_YEAR } },
    { url: '/api/v1/plots/701/history/', method: 'POST', body: { crop_id: null, year: CURRENT_YEAR } },
  ]);
});

test('5. saveSeasonLayout: uses atomic PUT /plots/batch for any year, updates server IDs and historyId', async () => {
  setStoredToken('test_jwt_token');
  const calls = [];

  globalThis.fetch = async (url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url, method: options.method || 'GET', body });

    if (url === '/api/v1/fields/42/plots/batch' && options.method === 'PUT') {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { id: 901, field_id: 42, year: body.year, label: 'A', total_area: 10, geom: pathToGeoJSON(SAMPLE_PATH) },
          { id: 902, field_id: 42, year: body.year, label: 'B', total_area: 10, geom: pathToGeoJSON(SAMPLE_PATH) },
        ],
      };
    }
    if (url === '/api/v1/plots/901/history/' && (!options.method || options.method === 'GET')) {
      return {
        ok: true,
        status: 200,
        json: async () => [{ id: 5001, plot_id: 901, crop_id: 3, year: CURRENT_YEAR - 1 }],
      };
    }
    if (url === '/api/v1/plots/902/history/' && (!options.method || options.method === 'GET')) {
      return { ok: true, status: 200, json: async () => [] };
    }
    return { ok: false, status: 500, json: async () => ({ detail: 'Unexpected call' }) };
  };

  const serverField = {
    id: 42,
    boundary: SAMPLE_PATH,
    areaHa: 20,
    seasons: {
      [CURRENT_YEAR]: {
        year: CURRENT_YEAR,
        plots: [
          { id: 701, year: CURRENT_YEAR, label: 'A', path: SAMPLE_PATH, areaHa: 20, cropId: 1, historyId: 10 },
        ],
      },
      [CURRENT_YEAR - 1]: {
        year: CURRENT_YEAR - 1,
        plots: [
          { id: 704, year: CURRENT_YEAR - 1, label: 'A', path: SAMPLE_PATH, areaHa: 20, cropId: 3, historyId: 11 },
        ],
      },
    },
  };

  // Editing historical year layout via atomic batch works independently and preserves crop_id
  const updated = await saveSeasonLayout(serverField, CURRENT_YEAR - 1, [
    { id: 704, label: 'A', path: [...SAMPLE_PATH].reverse(), areaHa: 10, cropId: 3, historyId: 11 },
    { id: 'plot_temp_new', label: 'B', path: SAMPLE_PATH, areaHa: 10, cropId: null },
  ]);

  assert.equal(updated.seasons[CURRENT_YEAR - 1].plots.length, 2);
  assert.equal(updated.seasons[CURRENT_YEAR - 1].plots[0].id, 901);
  assert.equal(updated.seasons[CURRENT_YEAR - 1].plots[0].cropId, 3);
  assert.equal(updated.seasons[CURRENT_YEAR - 1].plots[0].historyId, 5001);
  assert.equal(updated.seasons[CURRENT_YEAR - 1].plots[1].id, 902);
  assert.equal(updated.seasons[CURRENT_YEAR - 1].plots[1].cropId, null);
  // Current year remains completely untouched
  assert.equal(updated.seasons[CURRENT_YEAR].plots[0].id, 701);

  assert.equal(calls[0].url, '/api/v1/fields/42/plots/batch');
  assert.equal(calls[0].method, 'PUT');
  assert.equal(calls[0].body.year, CURRENT_YEAR - 1);
  assert.equal(calls[0].body.plots.length, 2);
  assert.equal(calls[0].body.plots[0].crop_id, 3);
  assert.equal(calls[0].body.plots[1].crop_id, null);
});

test('5b. saveSeasonLayout: propagates batch validation/server errors without mutating field state', async () => {
  setStoredToken('test_jwt_token');

  globalThis.fetch = async (url, options = {}) => {
    if (url === '/api/v1/fields/42/plots/batch' && options.method === 'PUT') {
      return {
        ok: false,
        status: 400,
        json: async () => ({ detail: 'Ділянки у розбивці перетинаються між собою' }),
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const serverField = {
    id: 42,
    boundary: SAMPLE_PATH,
    areaHa: 20,
    seasons: {
      [CURRENT_YEAR]: {
        year: CURRENT_YEAR,
        plots: [
          { id: 701, year: CURRENT_YEAR, label: 'A', path: SAMPLE_PATH, areaHa: 20, cropId: null },
        ],
      },
    },
  };

  await assert.rejects(
    () =>
      saveSeasonLayout(serverField, CURRENT_YEAR, [
        { id: 701, label: 'A', path: SAMPLE_PATH, areaHa: 10, cropId: null },
        { id: 'plot_new', label: 'B', path: SAMPLE_PATH, areaHa: 10, cropId: null },
      ]),
    /перетинаються між собою/
  );
  // Original field object must not be mutated
  assert.equal(serverField.seasons[CURRENT_YEAR].plots.length, 1);
  assert.equal(serverField.seasons[CURRENT_YEAR].plots[0].id, 701);
});

test('5c. createSeason: persists empty season (single & copy) on server via batch endpoint', async () => {
  setStoredToken('test_jwt_token');
  const batchPayloads = [];

  globalThis.fetch = async (url, options = {}) => {
    if (url === '/api/v1/fields/42/plots/batch' && options.method === 'PUT') {
      const body = JSON.parse(options.body);
      batchPayloads.push(body);
      return {
        ok: true,
        status: 200,
        json: async () =>
          body.plots.map((p, idx) => ({
            id: 1000 + idx,
            field_id: 42,
            year: body.year,
            label: p.label,
            total_area: 20,
            geom: p.geom,
          })),
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const serverField = {
    id: 42,
    boundary: SAMPLE_PATH,
    areaHa: 20,
    seasons: {
      [CURRENT_YEAR]: {
        year: CURRENT_YEAR,
        plots: [{ id: 701, year: CURRENT_YEAR, label: 'A', path: SAMPLE_PATH, areaHa: 20, cropId: 2 }],
      },
    },
  };

  const withSingle = await createSeason(serverField, { mode: 'single', year: CURRENT_YEAR - 1 });
  assert.equal(withSingle.seasons[CURRENT_YEAR - 1].plots[0].id, 1000);
  assert.equal(withSingle.seasons[CURRENT_YEAR - 1].plots[0].year, CURRENT_YEAR - 1);
  assert.equal(withSingle.seasons[CURRENT_YEAR - 1].plots[0].cropId, null);
  assert.equal(batchPayloads[0].year, CURRENT_YEAR - 1);
  assert.equal(batchPayloads[0].plots[0].crop_id, null);

  const withCopy = await createSeason(withSingle, { mode: 'copy', year: CURRENT_YEAR - 2 });
  assert.equal(withCopy.seasons[CURRENT_YEAR - 2].plots[0].id, 1000);
  assert.equal(withCopy.seasons[CURRENT_YEAR - 2].plots[0].cropId, null);

  // Copy explicitly from a chosen sourceYear that has 2 plots
  const multiYearField = {
    ...withSingle,
    seasons: {
      ...withSingle.seasons,
      [CURRENT_YEAR]: {
        year: CURRENT_YEAR,
        plots: [
          { id: 701, year: CURRENT_YEAR, label: 'A', path: SAMPLE_PATH, areaHa: 10, cropId: 2 },
          { id: 702, year: CURRENT_YEAR, label: 'B', path: SAMPLE_PATH, areaHa: 10, cropId: 3 },
        ],
      },
    },
  };
  const withChosenSource = await createSeason(multiYearField, {
    mode: 'copy',
    year: CURRENT_YEAR - 3,
    sourceYear: CURRENT_YEAR,
  });
  assert.equal(withChosenSource.seasons[CURRENT_YEAR - 3].plots.length, 2);
  assert.equal(withChosenSource.seasons[CURRENT_YEAR - 3].plots[0].label, 'A');
  assert.equal(withChosenSource.seasons[CURRENT_YEAR - 3].plots[1].label, 'B');
});

test('6. cropsApi: listCrops propagates server errors when authenticated', async () => {
  setStoredToken('test_jwt_token');

  globalThis.fetch = async () => ({
    ok: false,
    status: 500,
    json: async () => ({ detail: 'Помилка бази даних культур' }),
  });

  await assert.rejects(() => listCrops({ forceRefresh: true }), /Помилка сервера\. Спробуйте пізніше\./);
});

test('7. prepareAnalysisPayload & submitAnalysisRequest: filters unconfirmed local history, fixes targetHarvestYear, validates IDs', async () => {
  const serverField = {
    id: 42,
    boundary: SAMPLE_PATH,
    areaHa: 20,
    seasons: {
      [CURRENT_YEAR]: {
        year: CURRENT_YEAR,
        plots: [{ id: 701, label: 'A', path: SAMPLE_PATH, areaHa: 20, cropId: 1, historyId: 10 }],
      },
      [CURRENT_YEAR - 2]: {
        year: CURRENT_YEAR - 2,
        plots: [
          { id: 701, label: 'A', path: SAMPLE_PATH, areaHa: 20, cropId: 4, historyId: 9 },
          // Unconfirmed local plot/history without server historyId -> must NOT leak into server cropHistory
          { id: 'plot_local_only', label: 'B', path: SAMPLE_PATH, areaHa: 5, cropId: 3, historyId: null },
        ],
      },
    },
  };

  const payload = prepareAnalysisPayload({
    field: serverField,
    season: serverField.seasons[CURRENT_YEAR - 2],
    plots: [serverField.seasons[CURRENT_YEAR].plots[0]],
    candidateCropIds: [2, 3, 2],
  });

  assert.equal(payload.fieldId, 42);
  assert.equal(payload.isDemo, false);
  assert.equal(payload.previousSeasonYear, CURRENT_YEAR - 2);
  assert.equal(payload.targetHarvestYear, CURRENT_YEAR + 1);
  assert.deepEqual(payload.candidateCropIds, [2, 3]);
  assert.equal(payload.cropHistory.length, 2);
  assert.ok(payload.cropHistory.every((h) => Number.isInteger(h.plotId) && Number.isInteger(h.historyId)));

  setStoredToken('test_jwt_token');
  const sentBodies = [];
  globalThis.fetch = async (url, options = {}) => {
    if (url.startsWith('/api/v1/crops/')) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { id: 1, name: 'Пшениця озима', code: 'wheat_winter' },
          { id: 2, name: 'Кукурудза', code: 'maize_grain' },
          { id: 3, name: 'Соняшник', code: 'sunflower' },
          { id: 7, name: 'Жито', code: 'rye' },
          { id: 99, name: 'Локальна трава', code: null },
        ],
      };
    }
    if (url === '/api/v1/plots/701/recommendations' && options.method === 'POST') {
      sentBodies.push(JSON.parse(options.body));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          plot_id: 701,
          field_id: 42,
          recommendation_id: 'rec-701',
          status: 'ok',
          results: [{ rank: 1, crop_id: 'maize_grain', name_uk: 'Кукурудза', score: 0.91 }],
          warnings: [],
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({ detail: 'Not found' }) };
  };

  const response = await submitAnalysisRequest({
    field: serverField,
    season: serverField.seasons[CURRENT_YEAR],
    plots: serverField.seasons[CURRENT_YEAR].plots,
    candidateCropIds: [2, 3],
    targetHarvestYear: CURRENT_YEAR + 1,
    seasonPeriods: ['spring', 'summer'],
    management: { inputLevel: 'low', irrigation: 'irrigated' },
  });

  assert.equal(response.status, 'ok');
  assert.equal(response.recommendation_id, 'rec-701');
  assert.equal(sentBodies.length, 1);
  assert.deepEqual(sentBodies[0].target_season, { harvest_year: CURRENT_YEAR + 1, include: ['spring', 'summer'] });
  assert.deepEqual(sentBodies[0].management, { input_level: 'low', irrigation: 'irrigated' });
  // Невибрані культури більше не виключаються: вибір іде як compare_crops, а модель оцінює весь каталог.
  assert.deepEqual(sentBodies[0].constraints.excluded_crops, []);
  assert.deepEqual(sentBodies[0].compare_crops, ['maize_grain', 'sunflower']);
  assert.equal(sentBodies[0].options.max_results, 50);
  assert.equal(sentBodies[0].economics, undefined);

  const cached = getLatestAnalysisResult('rec-701');
  assert.equal(cached?.result?.recommendation_id, 'rec-701');

  assert.throws(
    () =>
      prepareAnalysisPayload({
        field: serverField,
        season: serverField.seasons[CURRENT_YEAR],
        plots: [{ id: 'plot_fake', label: 'A', areaHa: 20, cropId: null }],
        candidateCropIds: [2],
      }),
    /не має серверного ID/
  );

  assert.throws(
    () =>
      prepareAnalysisPayload({
        field: serverField,
        season: serverField.seasons[CURRENT_YEAR],
        plots: serverField.seasons[CURRENT_YEAR].plots,
        candidateCropIds: ['wheat_winter'],
      }),
    /некоректний числовий ID/
  );
});

test('8. plotsApi: listPlots filters by year and savePlotsLayoutBatch formats payload & handles errors', async () => {
  setStoredToken('test_jwt_token');
  const requests = [];

  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
    if (url === '/api/v1/fields/10/plots/?year=2025' && (!options.method || options.method === 'GET')) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { id: 301, field_id: 10, year: 2025, label: 'A', total_area: 12.5, geom: pathToGeoJSON(SAMPLE_PATH) },
        ],
      };
    }
    if (url === '/api/v1/fields/10/plots/batch' && options.method === 'PUT') {
      return {
        ok: false,
        status: 422,
        json: async () => ({ detail: [{ loc: ['body', 'plots'], msg: 'ensure this value has at least 1 item' }] }),
      };
    }
    return { ok: false, status: 404, json: async () => ({ detail: 'Поле не знайдено' }) };
  };

  const plots2025 = await listPlots(10, { year: 2025 });
  assert.equal(plots2025.length, 1);
  assert.equal(plots2025[0].year, 2025);
  assert.equal(requests[0].url, '/api/v1/fields/10/plots/?year=2025');

  await assert.rejects(
    () => savePlotsLayoutBatch(10, { year: 2025, plots: [{ label: 'A', path: SAMPLE_PATH, cropId: null }] }),
    /ensure this value has at least 1 item/
  );
  assert.equal(requests[1].url, '/api/v1/fields/10/plots/batch');
  assert.equal(requests[1].method, 'PUT');
  assert.equal(requests[1].body.year, 2025);
  assert.equal(requests[1].body.plots[0].crop_id, null);

  // Network error handling
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch');
  };
  await assert.rejects(
    () => savePlotsLayoutBatch(10, { year: 2025, plots: [{ label: 'A', path: SAMPLE_PATH }] }),
    /Помилка підключення до сервера/
  );
});

test('9. historyApi: hydrateFieldSeasons groups plots by plot.year without duplication and restores empty seasons', () => {
  const path2026 = SAMPLE_PATH;
  const path2025A = [
    { lat: 50.0, lng: 30.0 },
    { lat: 50.0, lng: 30.025 },
    { lat: 50.05, lng: 30.025 },
    { lat: 50.05, lng: 30.0 },
  ];
  const path2025B = [
    { lat: 50.0, lng: 30.025 },
    { lat: 50.0, lng: 30.05 },
    { lat: 50.05, lng: 30.05 },
    { lat: 50.05, lng: 30.025 },
  ];

  const plots = [
    { id: 101, year: 2026, label: 'A', path: path2026, areaHa: 20 },
    { id: 201, year: 2025, label: 'A', path: path2025A, areaHa: 10 },
    { id: 202, year: 2025, label: 'B', path: path2025B, areaHa: 10 },
    { id: 301, year: 2024, label: 'A', path: path2026, areaHa: 20 },
  ];

  const historyMap = new Map([
    [101, [{ id: 1, plot_id: 101, crop_id: 2, year: 2026 }]],
    [201, [{ id: 2, plot_id: 201, crop_id: 5, year: 2025 }]],
    [202, [{ id: 3, plot_id: 202, crop_id: null, year: 2025 }]],
    [301, []],
  ]);

  const seasons = hydrateFieldSeasons({ id: 10, boundary: path2026, areaHa: 20 }, plots, historyMap);

  assert.deepEqual(Object.keys(seasons).map(Number).sort((a, b) => b - a), [2026, 2025, 2024]);
  assert.equal(seasons[2026].plots.length, 1);
  assert.equal(seasons[2026].plots[0].id, 101);
  assert.equal(seasons[2026].plots[0].cropId, 2);

  assert.equal(seasons[2025].plots.length, 2);
  assert.equal(seasons[2025].plots[0].id, 201);
  assert.equal(seasons[2025].plots[0].cropId, 5);
  assert.equal(seasons[2025].plots[1].id, 202);
  assert.equal(seasons[2025].plots[1].cropId, null);

  // Empty season 2024 without any crop history is restored cleanly
  assert.equal(seasons[2024].plots.length, 1);
  assert.equal(seasons[2024].plots[0].id, 301);
  assert.equal(seasons[2024].plots[0].cropId, null);
});

test('10. historyApi: savePlotCropHistory allows crop_id: null', async () => {
  setStoredToken('test_jwt_token');
  let sentBody = null;

  globalThis.fetch = async (url, options = {}) => {
    sentBody = JSON.parse(options.body);
    return {
      ok: true,
      status: 201,
      json: async () => ({ id: 77, plot_id: 55, crop_id: null, year: 2025 }),
    };
  };

  const saved = await savePlotCropHistory({ plotId: 55, year: 2025, cropId: null });
  assert.deepEqual(sentBody, { crop_id: null, year: 2025 });
  assert.equal(saved.crop_id, null);
});

test('11. Demo mode: creates demo field, adds seasons, edits layout and saves crops in localStorage', async () => {
  const demoField = await createDemoField({
    name: 'Демо-поле',
    region: 'Полтавська область',
    boundary: SAMPLE_PATH,
    areaHa: 20,
    isDemo: true,
  });
  assert.equal(demoField.isDemo, true);
  assert.equal(demoField.seasons[CURRENT_YEAR].plots.length, 1);

  const withPrev = await createSeason(demoField, { mode: 'single', year: CURRENT_YEAR - 1 });
  assert.equal(withPrev.seasons[CURRENT_YEAR - 1].plots.length, 1);

  const withCrop = await saveCropRecord(withPrev, CURRENT_YEAR - 1, withPrev.seasons[CURRENT_YEAR - 1].plots[0].id, 4);
  assert.equal(withCrop.seasons[CURRENT_YEAR - 1].plots[0].cropId, 4);

  const withLayout = await saveSeasonLayout(withCrop, CURRENT_YEAR - 1, [
    { id: 'demo_a', label: 'A', path: SAMPLE_PATH, areaHa: 10, cropId: 4 },
    { id: 'demo_b', label: 'B', path: SAMPLE_PATH, areaHa: 10, cropId: null },
  ]);
  assert.equal(withLayout.seasons[CURRENT_YEAR - 1].plots.length, 2);
  assert.equal(withLayout.seasons[CURRENT_YEAR].plots.length, 1);
});

test('12. cropsApi: preserves crop.code and separates history crops from model-supported crops', async () => {
  setStoredToken('test_jwt_token');
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => [
      { id: 1, name: 'Пшениця озима', code: 'wheat_winter' },
      { id: 7, name: 'Жито', code: 'rye' },
      { id: 20, name: 'Люцерна', code: null },
    ],
  });

  const allCrops = await listCrops({ forceRefresh: true });
  assert.equal(allCrops.length, 3);
  assert.equal(allCrops[0].code, 'wheat_winter');
  assert.equal(allCrops[2].code, null);

  const modelCrops = filterModelSupportedCrops(allCrops);
  assert.deepEqual(
    modelCrops.map((c) => c.code),
    ['wheat_winter']
  );
});

test('13. submitAnalysisRequest: analyzes all plots individually and handles partial plot errors', async () => {
  setStoredToken('test_jwt_token');
  const calledPlots = [];

  globalThis.fetch = async (url, options = {}) => {
    if (url.startsWith('/api/v1/crops/')) {
      return {
        ok: true,
        status: 200,
        json: async () => [{ id: 2, name: 'Кукурудза', code: 'maize_grain' }],
      };
    }
    if (url === '/api/v1/plots/801/recommendations' && options.method === 'POST') {
      calledPlots.push(801);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          plot_id: 801,
          field_id: 50,
          recommendation_id: 'rec-801',
          status: 'ok',
          results: [{ rank: 1, crop_id: 'maize_grain', name_uk: 'Кукурудза' }],
        }),
      };
    }
    if (url === '/api/v1/plots/802/recommendations' && options.method === 'POST') {
      calledPlots.push(802);
      return {
        ok: false,
        status: 502,
        json: async () => ({ detail: 'ML-сервіс повернув помилку' }),
      };
    }
    return { ok: false, status: 404, json: async () => ({ detail: 'Not found' }) };
  };

  const multiPlotField = {
    id: 50,
    boundary: SAMPLE_PATH,
    areaHa: 30,
    seasons: {
      [CURRENT_YEAR]: {
        year: CURRENT_YEAR,
        plots: [
          { id: 801, label: 'A', path: SAMPLE_PATH, areaHa: 15, cropId: 2, historyId: 11 },
          { id: 802, label: 'B', path: SAMPLE_PATH, areaHa: 15, cropId: null, historyId: null },
        ],
      },
    },
  };

  const result = await submitAnalysisRequest({
    field: multiPlotField,
    season: multiPlotField.seasons[CURRENT_YEAR],
    plots: multiPlotField.seasons[CURRENT_YEAR].plots,
    candidateCropIds: [2],
  });

  assert.deepEqual(calledPlots, [801, 802]);
  assert.equal(result.plotResults.length, 2);
  assert.equal(result.plotResults[0].status, 'ok');
  assert.equal(result.failedPlots.length, 1);
  assert.equal(result.failedPlots[0].plotId, 802);
});

test('14. analysesApi: submitAnalysisRequest preserves analysis_id and /api/v1/analyses endpoints fetch metadata and detail', async () => {
  setStoredToken('test_jwt_token');
  const requests = [];

  globalThis.fetch = async (url, options = {}) => {
    requests.push({
      url,
      method: options.method || 'GET',
      auth: options.headers?.Authorization,
      contentType: options.headers?.['Content-Type'],
    });
    if (url.startsWith('/api/v1/crops/')) {
      return {
        ok: true,
        status: 200,
        json: async () => [{ id: 2, name: 'Кукурудза', code: 'maize_grain' }],
      };
    }
    if (url === '/api/v1/plots/901/recommendations' && options.method === 'POST') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          analysis_id: 321,
          plot_id: 901,
          field_id: 60,
          recommendation_id: 'rec-901',
          snapshot_id: 'snap-901',
          status: 'ok',
          results: [{ rank: 1, crop_id: 'maize_grain', name_uk: 'Кукурудза', score: 0.88 }],
          warnings: [],
        }),
      };
    }
    if (url === '/api/v1/analyses?field_id=60&limit=10&offset=0') {
      return {
        ok: true,
        status: 200,
        json: async () => [{ id: 321, field_id: 60, plot_id: 901, status: 'ok', harvest_year: 2027 }],
      };
    }
    if (url === '/api/v1/analyses/321') {
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: 321, field_id: 60, plot_id: 901, recommendation_id: 'rec-901', status: 'ok' }),
      };
    }
    if (url === '/api/v1/analyses/321/detail') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          analysis_id: 321,
          field_id: 60,
          plot_id: 901,
          field_name: 'Південне поле',
          plot_label: 'A',
          harvest_year: 2027,
          status: 'ok',
          recommendation_id: 'rec-901',
          results: [{ rank: 1, crop_id: 'maize_grain', name_uk: 'Кукурудза', score: 0.88 }],
          crops: [{ crop_id: 'maize_grain', assessments: [] }],
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({ detail: 'Not found' }) };
  };

  const serverField = {
    id: 60,
    boundary: SAMPLE_PATH,
    areaHa: 25,
    seasons: {
      [CURRENT_YEAR]: {
        year: CURRENT_YEAR,
        plots: [{ id: 901, label: 'A', path: SAMPLE_PATH, areaHa: 25, cropId: 2, historyId: 15 }],
      },
    },
  };

  const result = await submitAnalysisRequest({
    field: serverField,
    season: serverField.seasons[CURRENT_YEAR],
    plots: serverField.seasons[CURRENT_YEAR].plots,
    candidateCropIds: [2],
  });

  assert.equal(result.id, 321);
  assert.equal(result.analysis_id, 321);
  assert.equal(result.recommendation_id, 'rec-901');
  assert.equal(result.plotResults[0].analysisId, 321);
  assert.equal(getLatestAnalysisResult(321)?.result?.analysis_id, 321);
  assert.equal(getLatestAnalysisResult('rec-901')?.result?.analysis_id, 321);

  const list = await listAnalyses({ fieldId: 60, limit: 10, offset: 0 });
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 321);

  const meta = await getAnalysisMetadata(321);
  assert.equal(meta.recommendation_id, 'rec-901');

  const detail = await getAnalysisDetail(321);
  assert.equal(detail.analysis_id, 321);
  assert.equal(detail.field_name, 'Південне поле');

  const recReq = requests.find((r) => r.url === '/api/v1/plots/901/recommendations');
  assert.equal(recReq?.contentType, 'application/json');

  await assert.rejects(() => getAnalysisDetail('abc'), /коректним числовим ідентифікатором/);
});

test('8. Selection is optional: no compare_crops without a choice, none are excluded, all crops requested', () => {
  const field = { id: 42, name: 'Поле', areaHa: 10, seasons: {} };
  const season = { year: CURRENT_YEAR - 1, plots: [{ id: 701, label: 'A', areaHa: 10, cropId: null }] };

  const payload = prepareAnalysisPayload({ field, season, plots: season.plots, candidateCropIds: [] });
  assert.deepEqual(payload.candidateCropIds, []);
  assert.deepEqual(payload.compareCropCodes, []);
  assert.equal('compare_crops' in payload.recommendationRequest, false);
  assert.deepEqual(payload.recommendationRequest.constraints, { excluded_crops: [] });
  assert.equal(payload.recommendationRequest.options.max_results, 50);

  const omitted = prepareAnalysisPayload({ field, season, plots: season.plots });
  assert.deepEqual(omitted.candidateCropIds, []);

  const clamped = prepareAnalysisPayload({ field, season, plots: season.plots, maxResults: 500 });
  assert.equal(clamped.recommendationRequest.options.max_results, 50);
  const small = prepareAnalysisPayload({ field, season, plots: season.plots, maxResults: 3 });
  assert.equal(small.recommendationRequest.options.max_results, 3);
});

test('9. buildCompareCropCodes maps ids to model codes, skips crops without a code, keeps unsupported ones', () => {
  const crops = [
    { id: 1, code: 'wheat_winter' },
    { id: 2, code: 'maize_grain' },
    { id: 3, code: null },
    { id: 4, code: ' millet ' },
    { id: 7, code: 'rye' },
  ];
  assert.deepEqual(buildCompareCropCodes([2, 3, 4, 2], crops), ['maize_grain', 'millet']);
  assert.deepEqual(buildCompareCropCodes(['1'], crops), ['wheat_winter']);
  assert.deepEqual(buildCompareCropCodes([], crops), []);
  assert.deepEqual(buildCompareCropCodes([99], crops), []);
});
