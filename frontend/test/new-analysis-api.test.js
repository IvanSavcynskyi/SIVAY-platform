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
  updatePlot,
} from '../src/services/plotsApi.js';
import {
  deletePlotCropHistory,
  hydrateFieldSeasons,
  updatePlotCropHistory,
} from '../src/services/historyApi.js';
import {
  clearCropsCache,
  listCrops,
} from '../src/services/cropsApi.js';
import {
  createSeason,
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

test('4. saveCropRecord: saves and resets crop history on server without storing server field in localStorage', async () => {
  setStoredToken('test_jwt_token');
  const requests = [];

  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url, method: options.method || 'GET' });
    if (url === '/api/v1/plots/701/history/' && options.method === 'POST') {
      return {
        ok: true,
        status: 201,
        json: async () => ({ id: 888, plot_id: 701, crop_id: 2, year: CURRENT_YEAR }),
      };
    }
    if (url === '/api/v1/plots/701/history/888' && options.method === 'DELETE') {
      return { ok: true, status: 204, json: async () => ({}) };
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
        plots: [{ id: 701, label: 'A', path: SAMPLE_PATH, areaHa: 20, cropId: null, historyId: null }],
      },
    },
  };

  const afterSave = await saveCropRecord(serverField, CURRENT_YEAR, 701, 2);
  assert.equal(afterSave.seasons[CURRENT_YEAR].plots[0].cropId, 2);
  assert.equal(afterSave.seasons[CURRENT_YEAR].plots[0].historyId, 888);
  assert.equal(localStorage.getItem('sivay.analysis.v1'), null);

  const afterReset = await saveCropRecord(afterSave, CURRENT_YEAR, 701, null);
  assert.equal(afterReset.seasons[CURRENT_YEAR].plots[0].cropId, null);
  assert.equal(afterReset.seasons[CURRENT_YEAR].plots[0].historyId, null);
  assert.deepEqual(requests, [
    { url: '/api/v1/plots/701/history/', method: 'POST' },
    { url: '/api/v1/plots/701/history/888', method: 'DELETE' },
  ]);
});

test('5. saveSeasonLayout: syncs current season plots safely and blocks unsafe history/historical edits', async () => {
  setStoredToken('test_jwt_token');
  const calls = [];

  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method || 'GET' });
    if (url === '/api/v1/fields/42/plots/701' && options.method === 'PUT') {
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: 701, field_id: 42, label: 'A', total_area: 10, geom: pathToGeoJSON(SAMPLE_PATH) }),
      };
    }
    if (url === '/api/v1/fields/42/plots/' && options.method === 'POST') {
      return {
        ok: true,
        status: 201,
        json: async () => ({ id: 703, field_id: 42, label: 'C', total_area: 10, geom: pathToGeoJSON(SAMPLE_PATH) }),
      };
    }
    if (url === '/api/v1/fields/42/plots/702' && options.method === 'DELETE') {
      return { ok: true, status: 204, json: async () => ({}) };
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
          { id: 701, label: 'A', path: SAMPLE_PATH, areaHa: 10, cropId: null },
          { id: 702, label: 'B', path: SAMPLE_PATH, areaHa: 10, cropId: null },
          { id: 704, label: 'D', path: SAMPLE_PATH, areaHa: 5, cropId: null },
        ],
      },
      [CURRENT_YEAR - 1]: {
        year: CURRENT_YEAR - 1,
        plots: [
          // Plot 704 has history in previous year -> cannot be edited/deleted/merged safely
          { id: 704, label: 'D', path: SAMPLE_PATH, areaHa: 5, cropId: 1, historyId: 11 },
        ],
      },
    },
  };

  // 1) Keeping 704 unchanged while updating 701, creating 703, and deleting 702 succeeds (PUT/POST before DELETE)
  const nextCurrentPlots = [
    { id: 701, label: 'A', path: [...SAMPLE_PATH].reverse(), areaHa: 10, cropId: null },
    { id: 704, label: 'D', path: SAMPLE_PATH, areaHa: 5, cropId: null },
    { id: 'plot_temp_new', label: 'C', path: SAMPLE_PATH, areaHa: 10, cropId: null },
  ];

  const updated = await saveSeasonLayout(serverField, CURRENT_YEAR, nextCurrentPlots);
  assert.equal(updated.seasons[CURRENT_YEAR].plots.length, 3);
  assert.equal(updated.seasons[CURRENT_YEAR].plots[2].id, 703);

  assert.deepEqual(calls, [
    { url: '/api/v1/fields/42/plots/701', method: 'PUT' },
    { url: '/api/v1/fields/42/plots/', method: 'POST' },
    { url: '/api/v1/fields/42/plots/702', method: 'DELETE' },
  ]);

  // 2) Attempting to edit geometry of plot 704 (which has history in previous year) is blocked with zero API calls
  calls.length = 0;
  await assert.rejects(
    () =>
      saveSeasonLayout(updated, CURRENT_YEAR, [
        { id: 701, label: 'A', path: [...SAMPLE_PATH].reverse(), areaHa: 10, cropId: null },
        { id: 704, label: 'D', path: [...SAMPLE_PATH].reverse(), areaHa: 5, cropId: null },
        { id: 703, label: 'C', path: SAMPLE_PATH, areaHa: 10, cropId: null },
      ]),
    /історію посівів за інший сезон/
  );
  assert.equal(calls.length, 0);

  // 3) Attempting to delete/merge plot 704 (which has history in previous year) is blocked with zero API calls
  await assert.rejects(
    () =>
      saveSeasonLayout(updated, CURRENT_YEAR, [
        { id: 701, label: 'A', path: [...SAMPLE_PATH].reverse(), areaHa: 10, cropId: null },
        { id: 703, label: 'C', path: SAMPLE_PATH, areaHa: 10, cropId: null },
      ]),
    /пов’язана з історією посівів/
  );
  assert.equal(calls.length, 0);

  // 4) Historical season layout edits on server field are blocked with zero API calls
  await assert.rejects(
    () =>
      saveSeasonLayout(updated, CURRENT_YEAR - 1, [
        { id: 704, label: 'D', path: SAMPLE_PATH, areaHa: 5, cropId: 1, historyId: 11 },
      ]),
    /окремої розбивки для попередніх сезонів/
  );
  assert.equal(calls.length, 0);
});

test('5b. saveSeasonLayout: rolls back partial PUT/POST mutations when a subsequent request fails', async () => {
  setStoredToken('test_jwt_token');
  const calls = [];

  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method || 'GET' });
    if (url === '/api/v1/fields/42/plots/701' && options.method === 'PUT') {
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: 701, field_id: 42, label: 'A', total_area: 10, geom: pathToGeoJSON(SAMPLE_PATH) }),
      };
    }
    if (url === '/api/v1/fields/42/plots/' && options.method === 'POST') {
      return {
        ok: true,
        status: 201,
        json: async () => ({ id: 703, field_id: 42, label: 'B', total_area: 10, geom: pathToGeoJSON(SAMPLE_PATH) }),
      };
    }
    if (url === '/api/v1/fields/42/plots/702' && options.method === 'DELETE') {
      return { ok: false, status: 500, json: async () => ({ detail: 'Delete failed' }) };
    }
    if (url === '/api/v1/fields/42/plots/703' && options.method === 'DELETE') {
      return { ok: true, status: 204, json: async () => ({}) };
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
          { id: 701, label: 'A', path: SAMPLE_PATH, areaHa: 10, cropId: null },
          { id: 702, label: 'B', path: SAMPLE_PATH, areaHa: 10, cropId: null },
        ],
      },
    },
  };

  await assert.rejects(
    () =>
      saveSeasonLayout(serverField, CURRENT_YEAR, [
        { id: 701, label: 'A', path: [...SAMPLE_PATH].reverse(), areaHa: 10, cropId: null },
        { id: 'plot_new', label: 'B', path: SAMPLE_PATH, areaHa: 10, cropId: null },
      ]),
    /Delete failed.*Зміни цього кроку скасовано/
  );

  // Verify rollback deleted newly created 703 and restored 701
  assert.deepEqual(calls, [
    { url: '/api/v1/fields/42/plots/701', method: 'PUT' },
    { url: '/api/v1/fields/42/plots/', method: 'POST' },
    { url: '/api/v1/fields/42/plots/702', method: 'DELETE' },
    { url: '/api/v1/fields/42/plots/703', method: 'DELETE' },
    { url: '/api/v1/fields/42/plots/701', method: 'PUT' },
  ]);
});

test('5c. createSeason: blocks local-only single mode on server field', async () => {
  const serverField = {
    id: 42,
    boundary: SAMPLE_PATH,
    areaHa: 20,
    seasons: {
      [CURRENT_YEAR]: {
        year: CURRENT_YEAR,
        plots: [{ id: 701, label: 'A', path: SAMPLE_PATH, areaHa: 20, cropId: null }],
      },
    },
  };

  await assert.rejects(
    () => createSeason(serverField, { mode: 'single', year: CURRENT_YEAR - 1 }),
    /окрему геометрію попереднього сезону/
  );

  const copied = await createSeason(serverField, { mode: 'copy', year: CURRENT_YEAR - 1 });
  assert.equal(copied.seasons[CURRENT_YEAR - 1].plots[0].id, 701);
});

test('6. cropsApi: listCrops propagates server errors when authenticated', async () => {
  setStoredToken('test_jwt_token');

  globalThis.fetch = async () => ({
    ok: false,
    status: 500,
    json: async () => ({ detail: 'Помилка бази даних культур' }),
  });

  await assert.rejects(() => listCrops({ forceRefresh: true }), /Помилка бази даних культур/);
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

  const response = await submitAnalysisRequest({
    field: serverField,
    season: serverField.seasons[CURRENT_YEAR],
    plots: serverField.seasons[CURRENT_YEAR].plots,
    candidateCropIds: [2, 3],
  });

  assert.equal(response.status, 'not_implemented_on_backend');
  assert.equal(response.readyForSubmission, true);
  assert.equal(response.id, null);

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
