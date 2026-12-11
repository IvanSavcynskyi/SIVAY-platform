import test from 'node:test';
import assert from 'node:assert/strict';

import { createAnalysisRunner, resolveResultsRoute } from '../src/pages/NewAnalysis/lib/analysisRunner.js';

const BASE_PARAMS = () => ({
  field: { id: 10, name: 'Поле 1' },
  season: { year: 2025, plots: [{ id: 101, label: 'A', cropId: 1 }] },
  plots: [{ id: 101, label: 'A', cropId: 1 }],
  candidateCropIds: [1, 2],
  targetHarvestYear: 2026,
  seasonPeriods: ['winter', 'spring'],
  management: { inputLevel: 'high', irrigation: 'none' },
  targetPlotIds: [101],
});

test('1. createAnalysisRunner blocks duplicate concurrent launches and snapshots params', async () => {
  let resolveRequest;
  let calls = 0;
  let receivedSnapshot = null;
  const states = [];
  const navigated = [];

  const runner = createAnalysisRunner({
    submitFn: (snapshot) => {
      calls += 1;
      receivedSnapshot = snapshot;
      return new Promise((resolve) => {
        resolveRequest = resolve;
      });
    },
    onSubmittingChange: (val) => states.push(val),
    onNavigate: (path) => navigated.push(path),
  });

  const params = BASE_PARAMS();
  const firstPromise = runner.run(params);

  // Mutate original objects after launch — snapshot must stay intact
  params.field.name = 'Змінене поле';
  params.candidateCropIds.push(999);

  assert.equal(runner.isRunning(), true);
  const duplicate = await runner.run(params);
  assert.deepEqual(duplicate, { started: false, reason: 'already_running' });
  assert.equal(calls, 1);

  resolveRequest({ analysis_id: 42, plotResults: [{ plotId: 101, status: 'ok' }] });
  const outcome = await firstPromise;

  assert.equal(outcome.started, true);
  assert.equal(outcome.ok, true);
  assert.equal(runner.isRunning(), false);
  assert.deepEqual(states, [true, false]);
  assert.deepEqual(navigated, ['/analysis/results/42']);
  assert.equal(receivedSnapshot.field.name, 'Поле 1');
  assert.deepEqual(receivedSnapshot.candidateCropIds, [1, 2]);
});

test('2. createAnalysisRunner unlocks and allows retry after API error', async () => {
  let attempt = 0;
  const states = [];
  const errors = [];
  const results = [];
  const navigated = [];

  const runner = createAnalysisRunner({
    submitFn: async () => {
      attempt += 1;
      if (attempt === 1) {
        throw new Error('Сервер тимчасово недоступний');
      }
      return { analysis_id: 'abc-77', failedPlots: [{ plotId: 102, error: 'Partial' }] };
    },
    onSubmittingChange: (val) => states.push(val),
    onError: (msg) => errors.push(msg),
    onResult: (res) => results.push(res),
    onNavigate: (path) => navigated.push(path),
  });

  const first = await runner.run(BASE_PARAMS());
  assert.equal(first.started, true);
  assert.equal(first.ok, false);
  assert.equal(first.error, 'Сервер тимчасово недоступний');
  assert.equal(runner.isRunning(), false);
  assert.deepEqual(navigated, []);
  assert.deepEqual(errors, ['', 'Сервер тимчасово недоступний']);

  // Retry succeeds and preserves partial results route
  const second = await runner.run(BASE_PARAMS());
  assert.equal(second.started, true);
  assert.equal(second.ok, true);
  assert.equal(runner.isRunning(), false);
  assert.deepEqual(states, [true, false, true, false]);
  assert.equal(results.length, 1);
  assert.deepEqual(navigated, ['/analysis/results/abc-77']);
});

test('3. resolveResultsRoute handles demo, numeric/string IDs, and fallback', () => {
  assert.equal(resolveResultsRoute({ isDemo: true }), '/analysis/results/demo');
  assert.equal(resolveResultsRoute({ analysis_id: 15 }), '/analysis/results/15');
  assert.equal(resolveResultsRoute({ recommendation_id: 'rec 1' }), '/analysis/results/rec%201');
  assert.equal(resolveResultsRoute({}), '/analysis/results');
});
