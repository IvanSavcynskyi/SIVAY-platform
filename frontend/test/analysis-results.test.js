import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MISSING_LABEL,
  formatCurrencyUah,
  formatDateUk,
  formatPriceUahT,
  formatRegion,
  formatScore100,
  formatTons,
  geojsonToPath,
  normalizeAnalysis,
} from '../src/pages/AnalysisResults/lib/normalizeAnalysis.js';
import {
  BASE_EXAMPLE_RESPONSE,
  TEST_FIXTURE_ANALYSIS_DETAIL,
  getDemoScenario,
} from '../src/pages/AnalysisResults/lib/demoResults.js';

test('1. Formatters distinguish null/undefined from numeric 0', () => {
  assert.equal(formatTons(null), MISSING_LABEL);
  assert.equal(formatTons(undefined), MISSING_LABEL);
  assert.equal(formatTons(0), '0,0 т');

  assert.equal(formatCurrencyUah(null), MISSING_LABEL);
  assert.equal(formatCurrencyUah(0), '0 грн');
  assert.equal(formatCurrencyUah(-487300).includes('-487'), true);

  assert.equal(formatPriceUahT(null), MISSING_LABEL);
  assert.equal(formatPriceUahT(0), '0 грн/т');

  assert.equal(formatDateUk(null), MISSING_LABEL);
  assert.equal(formatDateUk('2026-10-21'), '21.10.2026');
  assert.equal(formatRegion('UA-53'), 'Полтавська область (UA-53)');
  assert.equal(formatRegion(null), MISSING_LABEL);
  assert.equal(formatScore100(0.8075), 80.8);
  assert.equal(formatScore100(0), 0);
  assert.equal(formatScore100(null), null);
});

test('2. geojsonToPath converts Polygon and MultiPolygon coordinates to {lat, lng}', () => {
  const polygon = {
    type: 'Polygon',
    coordinates: [
      [
        [34.501, 49.612],
        [34.523, 49.612],
        [34.523, 49.598],
      ],
    ],
  };
  const path = geojsonToPath(polygon);
  assert.equal(path.length, 3);
  assert.deepEqual(path[0], { lat: 49.612, lng: 34.501 });

  const multi = {
    type: 'MultiPolygon',
    coordinates: [polygon.coordinates],
  };
  assert.equal(geojsonToPath(multi).length, 3);
  assert.deepEqual(geojsonToPath(null), []);
});

test('3. normalizeAnalysis handles real response.json with /analysis detail', () => {
  const data = normalizeAnalysis(BASE_EXAMPLE_RESPONSE, TEST_FIXTURE_ANALYSIS_DETAIL, {
    fieldName: 'Полтава',
    harvestYear: 2027,
    isDemoView: true,
  });

  assert.equal(data.state, 'ready');
  assert.equal(data.status, 'ok');
  assert.equal(data.crops.length, 5);
  assert.equal(data.crops[0].cropId, 'oat');
  assert.equal(data.crops[0].rank, 1);
  assert.equal(data.crops[0].score100, 80.8);
  assert.equal(data.crops[0].economics.hasAny, false);
  assert.equal(data.crops[0].economics.marginUahField, null);
  assert.equal(data.crops[0].hasDetail, true);
  assert.equal(data.crops[0].gaez.suitability.mid, 100);
  assert.equal(data.conditions.available, true);
  assert.equal(data.conditions.hasWeather, true);
  assert.equal(data.conditions.hasSatellite, true);
  assert.equal(data.field.path.length, 5);
});

test('4. normalizeAnalysis works gracefully when /analysis detail is absent', () => {
  const limited = getDemoScenario('limited');
  const data = normalizeAnalysis(limited.response, null, limited.context);

  assert.equal(data.state, 'ready');
  assert.equal(data.status, 'limited');
  assert.equal(data.crops.length, 5);
  assert.equal(data.crops[0].hasDetail, false);
  assert.equal(data.crops[0].gaez, null);
  assert.equal(data.conditions.available, false);
  assert.equal(data.conditions.hasWeather, false);
  assert.equal(data.conditions.hasSatellite, false);
  assert.deepEqual(data.field.path, []);
});

test('5. normalizeAnalysis preserves 0 costs and negative margin in economics', () => {
  const econScenario = getDemoScenario('ok-economics');
  const data = normalizeAnalysis(econScenario.response, econScenario.analysisDetail, econScenario.context);

  assert.equal(data.crops[1].economics.costsUahField, 0);
  assert.equal(formatCurrencyUah(data.crops[1].economics.costsUahField), '0 грн');
  assert.equal(data.crops[2].economics.marginUahField, -487300);
});

test('6. normalizeAnalysis handles empty results, loading, and error states', () => {
  const needsInput = getDemoScenario('needs_input');
  const d1 = normalizeAnalysis(needsInput.response, null, needsInput.context);
  assert.equal(d1.state, 'ready');
  assert.equal(d1.status, 'needs_input');
  assert.equal(d1.crops.length, 0);

  const abstain = getDemoScenario('abstain');
  const d2 = normalizeAnalysis(abstain.response, null, abstain.context);
  assert.equal(d2.status, 'abstain');
  assert.equal(d2.crops.length, 0);

  const loading = getDemoScenario('loading');
  const d3 = normalizeAnalysis(loading.response, null, loading.context);
  assert.equal(d3.state, 'loading');

  const error = getDemoScenario('error');
  const d4 = normalizeAnalysis(error.response, null, error.context);
  assert.equal(d4.state, 'error');
  assert.ok(d4.errorMessage.length > 0);
});
