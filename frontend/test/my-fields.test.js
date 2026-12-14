import test from 'node:test';
import assert from 'node:assert/strict';

import {
  boundaryToSvgPoints,
  buildNewAnalysisUrl,
  filterAndSortFields,
  getSeasonEntries,
  getSelectedSeason,
  summarizeFields,
} from '../src/pages/MyFields/lib/fieldsHelpers.js';
import { clearStoredToken, setStoredToken } from '../src/components/AuthModal/authApi.js';
import { deleteField, listFields } from '../src/services/fieldsApi.js';
import { NAV_LINKS } from '../src/constants/siteLinks.js';

function withMockStorageAndFetch({ token = 'tok', fetchImpl }, fn) {
  const prevStorage = globalThis.localStorage;
  const prevSession = globalThis.sessionStorage;
  const prevFetch = globalThis.fetch;
  const store = new Map();

  const mem = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  globalThis.localStorage = mem;
  globalThis.sessionStorage = mem;
  globalThis.fetch = fetchImpl;
  setStoredToken(token);

  return Promise.resolve()
    .then(fn)
    .finally(() => {
      clearStoredToken();
      globalThis.localStorage = prevStorage;
      globalThis.sessionStorage = prevSession;
      globalThis.fetch = prevFetch;
    });
}

test('1. summarizeFields computes count and totalAreaHa safely', () => {
  assert.deepEqual(summarizeFields([]), { count: 0, totalAreaHa: 0 });
  assert.deepEqual(summarizeFields(null), { count: 0, totalAreaHa: 0 });

  const sum = summarizeFields([
    { id: 1, areaHa: 12.5 },
    { id: 2, total_area: 27.5 },
    { id: 3, areaHa: null },
  ]);
  assert.equal(sum.count, 3);
  assert.equal(sum.totalAreaHa, 40);
});

test('2. filterAndSortFields filters by name and region and sorts by name or area', () => {
  const fields = [
    { id: 1, name: 'Північне', region: 'Полтавська область', areaHa: 45 },
    { id: 2, name: 'Біля річки', region: 'Київська область', areaHa: 120 },
    { id: 3, name: 'Агро-1', region: '', areaHa: 15 },
  ];

  assert.deepEqual(
    filterAndSortFields(fields, { query: 'полтав', sortBy: 'name-asc' }).map((f) => f.id),
    [1]
  );
  assert.deepEqual(
    filterAndSortFields(fields, { query: 'річки', sortBy: 'name-asc' }).map((f) => f.id),
    [2]
  );
  assert.deepEqual(
    filterAndSortFields(fields, { query: '', sortBy: 'name-asc' }).map((f) => f.id),
    [3, 2, 1]
  );
  assert.deepEqual(
    filterAndSortFields(fields, { query: '', sortBy: 'name-desc' }).map((f) => f.id),
    [1, 2, 3]
  );
  assert.deepEqual(
    filterAndSortFields(fields, { query: '', sortBy: 'area-desc' }).map((f) => f.id),
    [2, 1, 3]
  );
  assert.deepEqual(
    filterAndSortFields(fields, { query: '', sortBy: 'area-asc' }).map((f) => f.id),
    [3, 1, 2]
  );
});

test('3. boundaryToSvgPoints handles valid boundaries and missing geometry', () => {
  assert.equal(boundaryToSvgPoints(null), null);
  assert.equal(boundaryToSvgPoints([{ lat: 49.5, lng: 34.5 }]), null);

  const pts = boundaryToSvgPoints([
    { lat: 49.5, lng: 34.5 },
    { lat: 49.5, lng: 34.51 },
    { lat: 49.51, lng: 34.51 },
  ]);
  assert.equal(typeof pts, 'string');
  assert.equal(pts.split(' ').length, 3);
});

test('4. buildNewAnalysisUrl encodes fieldId for New Analysis', () => {
  assert.equal(buildNewAnalysisUrl(42), '/analysis/new?fieldId=42');
  assert.equal(buildNewAnalysisUrl(null), '/analysis/new');
});

test('5. NAV_LINKS marks fields route as ready', () => {
  const fieldsLink = NAV_LINKS.find((l) => l.id === 'fields');
  assert.ok(fieldsLink);
  assert.equal(fieldsLink.href, '/fields');
  assert.equal(fieldsLink.ready, true);
});

test('6. listFields and deleteField handle API success and errors', async () => {
  await withMockStorageAndFetch(
    {
      fetchImpl: async (url, init) => {
        if (url === '/api/v1/fields/' && (!init?.method || init.method === 'GET')) {
          return new Response(
            JSON.stringify([{ id: 10, name: 'Поле 10', region: 'UA-53', total_area: 50, geom: null }]),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url === '/api/v1/fields/10' && init?.method === 'DELETE') {
          return new Response(null, { status: 204 });
        }
        return new Response(JSON.stringify({ detail: 'Server error' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    },
    async () => {
      const list = await listFields();
      assert.equal(list.length, 1);
      assert.equal(list[0].id, 10);
      assert.equal(list[0].areaHa, 50);

      const deleted = await deleteField(10);
      assert.equal(deleted, true);

      await assert.rejects(() => deleteField(999), /Помилка сервера\. Спробуйте пізніше\.|Не вдалося видалити поле/);
    }
  );
});

test('7. getSeasonEntries and getSelectedSeason handle multi-year and empty seasons without mixing plots', () => {
  const field = {
    id: 1,
    seasons: {
      2024: { year: 2024, plots: [{ id: 10, label: 'A', areaHa: 20, cropId: null }] },
      2026: { year: 2026, plots: [{ id: 30, label: 'A', areaHa: 10, cropId: 2 }, { id: 31, label: 'B', areaHa: 10, cropId: null }] },
      2025: { year: 2025, plots: [{ id: 20, label: 'A', areaHa: 20, cropId: 5 }] },
    },
  };

  const entries = getSeasonEntries(field);
  assert.deepEqual(entries.map((s) => s.year), [2026, 2025, 2024]);

  const latest = getSelectedSeason(entries, null);
  assert.equal(latest.year, 2026);
  assert.equal(latest.plots.length, 2);

  const empty2024 = getSelectedSeason(entries, 2024);
  assert.equal(empty2024.year, 2024);
  assert.equal(empty2024.plots.length, 1);
  assert.equal(empty2024.plots[0].cropId, null);
});
