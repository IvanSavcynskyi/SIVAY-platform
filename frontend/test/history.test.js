import test from 'node:test';
import assert from 'node:assert/strict';

import { NAV_LINKS } from '../src/constants/siteLinks.js';
import {
  buildFieldFilterOptions,
  formatDateTimeUk,
  getAnalysisStatusMeta,
  paginateHistorySlice,
  readInitialFieldIdFromSearch,
  resolveFieldName,
  sortAnalysesByDate,
} from '../src/pages/History/lib/historyHelpers.js';
import {
  getLatestAnalysisResult,
  saveAnalysisResultsToSession,
} from '../src/services/analysisApi.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

test('1. NAV_LINKS marks history route as ready with /history href', () => {
  const historyLink = NAV_LINKS.find((link) => link.id === 'history');
  assert.ok(historyLink);
  assert.equal(historyLink.href, '/history');
  assert.equal(historyLink.ready, true);
});

test('2. getAnalysisStatusMeta maps known statuses and falls back safely', () => {
  assert.deepEqual(getAnalysisStatusMeta('ok'), { label: 'Успішно', tone: 'success' });
  assert.deepEqual(getAnalysisStatusMeta('error'), { label: 'Помилка', tone: 'error' });
  assert.deepEqual(getAnalysisStatusMeta('custom_status'), {
    label: 'custom_status',
    tone: 'neutral',
  });
});

test('3. resolveFieldName uses field_name, fields map, or fallback id', () => {
  const fieldsById = new Map([['7', { id: 7, name: 'Північне поле' }]]);
  assert.equal(
    resolveFieldName({ field_id: 7, field_name: 'Власна назва' }, fieldsById),
    'Власна назва'
  );
  assert.equal(resolveFieldName({ field_id: 7, field_name: null }, fieldsById), 'Північне поле');
  assert.equal(resolveFieldName({ field_id: 99, field_name: null }, fieldsById), 'Поле #99');
});

test('4. sortAnalysesByDate sorts newest-first and oldest-first', () => {
  const items = [
    { id: 1, created_at: '2026-10-01T10:00:00Z' },
    { id: 3, created_at: '2026-10-03T10:00:00Z' },
    { id: 2, created_at: '2026-10-01T10:00:00Z' },
  ];

  assert.deepEqual(
    sortAnalysesByDate(items, 'date-desc').map((i) => i.id),
    [3, 2, 1]
  );
  assert.deepEqual(
    sortAnalysesByDate(items, 'date-asc').map((i) => i.id),
    [1, 2, 3]
  );
});

test('5. buildFieldFilterOptions deduplicates fields and analyses', () => {
  const fields = [
    { id: 2, name: 'Бета' },
    { id: 1, name: 'Альфа' },
  ];
  const analyses = [
    { field_id: 1, field_name: 'Альфа' },
    { field_id: 3, field_name: 'Гамма' },
  ];
  assert.deepEqual(buildFieldFilterOptions(fields, analyses), [
    { id: '1', name: 'Альфа' },
    { id: '2', name: 'Бета' },
    { id: '3', name: 'Гамма' },
  ]);
});

test('6. paginateHistorySlice detects next page using limit + 1', () => {
  const four = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  const pageWithNext = paginateHistorySlice(four, 3);
  assert.equal(pageWithNext.hasNextPage, true);
  assert.equal(pageWithNext.items.length, 3);

  const pageWithoutNext = paginateHistorySlice(four.slice(0, 3), 3);
  assert.equal(pageWithoutNext.hasNextPage, false);
  assert.equal(pageWithoutNext.items.length, 3);
});

test('7. readInitialFieldIdFromSearch and formatDateTimeUk handle valid and invalid inputs', () => {
  assert.equal(readInitialFieldIdFromSearch('?fieldId=15'), '15');
  assert.equal(readInitialFieldIdFromSearch('?fieldId=abc'), '');
  assert.equal(readInitialFieldIdFromSearch(''), '');
  assert.equal(formatDateTimeUk(null), 'Дані відсутні');
});

test('8. getLatestAnalysisResult does not return mismatched analysisId from latest slot', () => {
  const prevStorage = globalThis.sessionStorage;
  globalThis.sessionStorage = createMemoryStorage();
  try {
    saveAnalysisResultsToSession({
      id: 42,
      analysis_id: 42,
      recommendation_id: 'rec_42',
    });

    assert.equal(getLatestAnalysisResult(42)?.result?.analysis_id, 42);
    assert.equal(getLatestAnalysisResult(99), null);
    assert.equal(getLatestAnalysisResult(null)?.result?.analysis_id, 42);
  } finally {
    globalThis.sessionStorage = prevStorage;
  }
});
