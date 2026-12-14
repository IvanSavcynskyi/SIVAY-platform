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
import { resolveSessionAnalysis } from '../src/pages/AnalysisResults/lib/sessionResults.js';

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

test('7. resolveSessionAnalysis handles missing session data, multi-plot switching, and partial errors', () => {
  const missing = resolveSessionAnalysis(null);
  assert.equal(missing.found, false);
  assert.equal(missing.data.state, 'error');

  const envelope = {
    result: {
      id: 'rec_multi_1',
      recommendation_id: 'rec_multi_1',
      status: 'ok',
      isDemo: false,
      payload: { targetHarvestYear: 2027 },
      plotResults: [
        {
          plotId: 101,
          plotLabel: 'A',
          areaHa: 12.5,
          status: 'error',
          response: null,
          error: 'Таймаут моделі',
        },
        {
          plotId: 102,
          plotLabel: 'B',
          areaHa: 24.0,
          status: 'ok',
          response: {
            ...BASE_EXAMPLE_RESPONSE,
            plot_id: 102,
            field_id: 10,
          },
          error: null,
        },
      ],
    },
    context: {
      field: { id: 10, name: 'Північне поле', region: 'UA-53' },
      plots: [
        {
          id: 102,
          label: 'B',
          areaHa: 24.0,
          path: [
            { lat: 49.61, lng: 34.5 },
            { lat: 49.62, lng: 34.51 },
            { lat: 49.6, lng: 34.52 },
          ],
        },
      ],
      targetSeason: { harvest_year: 2027 },
    },
  };

  // Default selects first successful plot (102)
  const resolvedDefault = resolveSessionAnalysis(envelope);
  assert.equal(resolvedDefault.found, true);
  assert.equal(resolvedDefault.plotResults.length, 2);
  assert.equal(resolvedDefault.failedPlots.length, 1);
  assert.equal(resolvedDefault.activePlot.plotId, 102);
  assert.equal(resolvedDefault.data.state, 'ready');
  assert.equal(resolvedDefault.data.field.name, 'Північне поле · Ділянка B');
  assert.equal(resolvedDefault.data.field.areaHa, 24.0);
  assert.equal(resolvedDefault.data.field.path.length, 3);
  assert.equal(resolvedDefault.data.meta.harvestYear, 2027);

  // Switching to failed plot (101) shows error state for that plot
  const resolvedFailed = resolveSessionAnalysis(envelope, 101);
  assert.equal(resolvedFailed.activePlot.plotId, 101);
  assert.equal(resolvedFailed.data.state, 'error');
  assert.equal(resolvedFailed.data.errorMessage, 'Таймаут моделі');
});

test('8. resolveSessionAnalysis enriches plot result with analysisDetailsById when available', () => {
  const envelope = {
    result: {
      id: 555,
      analysis_id: 555,
      recommendation_id: 'rec_555',
      status: 'ok',
      isDemo: false,
      plotResults: [
        {
          plotId: 201,
          plotLabel: 'A',
          areaHa: 14.0,
          analysisId: 555,
          status: 'ok',
          response: {
            ...BASE_EXAMPLE_RESPONSE,
            analysis_id: 555,
            plot_id: 201,
            field_id: 20,
          },
          error: null,
        },
      ],
    },
    context: {
      field: { id: 20, name: 'Поле Тест', region: 'UA-53' },
      plots: [{ id: 201, label: 'A', areaHa: 14.0 }],
      targetSeason: { harvest_year: 2027 },
    },
  };

  const firstCropId = BASE_EXAMPLE_RESPONSE.results[0].crop_id;
  const resolvedWithDetail = resolveSessionAnalysis(envelope, 201, {
    555: {
      analysis_id: 555,
      crops: [
        {
          crop_id: firstCropId,
          assessments: [
            { rule_id: 'rotation.good', source: 'rules', outcome: 'ok', priority: 1, explanation_uk: 'Добра ротація' },
          ],
        },
      ],
      metrics: { 'weather.temp_avg': 10.5 },
    },
  });

  assert.equal(resolvedWithDetail.activePlot.analysisId, 555);
  assert.equal(resolvedWithDetail.data.conditions.available, true);
  assert.equal(resolvedWithDetail.data.conditions.hasWeather, true);
  assert.equal(resolvedWithDetail.data.crops[0].hasDetail, true);
  assert.equal(resolvedWithDetail.data.crops[0].rotationAssessments.length, 1);
});
