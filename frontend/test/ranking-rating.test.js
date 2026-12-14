import test from 'node:test';
import assert from 'node:assert/strict';

import { formatIndex, normalizeAnalysis } from '../src/pages/AnalysisResults/lib/normalizeAnalysis.js';
import {
  BASE_EXAMPLE_RESPONSE,
  RATING_EXAMPLE_RESPONSE,
  TEST_FIXTURE_ANALYSIS_DETAIL,
  getDemoScenario,
} from '../src/pages/AnalysisResults/lib/demoResults.js';
import {
  TOP_N,
  formulaLabel,
  mainIndex,
  placeLabel,
  profitState,
  selectedCrops,
  splitRanking,
  topBadgeLabel,
  visibleCrops,
} from '../src/pages/AnalysisResults/lib/rankingView.js';
import { isEvaluatedByModel } from '../src/services/cropsApi.js';

const normalize = (scenarioId) => {
  const scenario = getDemoScenario(scenarioId);
  return normalizeAnalysis(scenario.response, scenario.analysisDetail, scenario.context);
};

test('R1. A response from an older model keeps the suitability-only view', () => {
  const data = normalizeAnalysis(BASE_EXAMPLE_RESPONSE, TEST_FIXTURE_ANALYSIS_DETAIL, {});
  assert.equal(data.ranking.isModern, false);
  assert.equal(data.ranking.rankTotal, data.crops.length);
  assert.equal(data.crops[0].ratingIndex, null);
  assert.equal(data.crops[0].suitabilityIndex, 80.8);
  assert.equal(mainIndex(data.crops[0], data.ranking), 80.8);
  assert.equal(topBadgeLabel(data.ranking), 'Основна рекомендація');
  assert.equal(data.crops[0].isSelected, false);
  assert.deepEqual(data.ranking.selectedNotRanked, []);
});

test('R2. The new model response exposes rating, suitability, profit and ranking meta', () => {
  const data = normalize('rating');
  assert.equal(data.ranking.isModern, true);
  assert.equal(data.ranking.rankTotal, 12);
  assert.equal(data.ranking.primaryOk, true);
  assert.equal(data.ranking.noProfitableCrop, false);
  assert.equal(data.ranking.economicsUnknown, false);
  assert.deepEqual(data.ranking.weights, { suitability: 0.6, profit: 0.4 });
  assert.equal(formulaLabel(data.ranking.weights), 'R = 0,6·S + 0,4·M');
  assert.equal(topBadgeLabel(data.ranking), 'Основна рекомендація');

  const [soy, maize] = data.crops;
  assert.equal(soy.ratingIndex, 100);
  assert.equal(soy.suitabilityIndex, 100);
  assert.equal(soy.profitIndex, 100);
  assert.equal(maize.ratingIndex, 84.1);
  assert.equal(mainIndex(maize, data.ranking), 84.1);
  assert.equal(profitState(soy), 'profit');
  assert.equal(profitState(data.crops.find((c) => c.cropId === 'barley_spring')), 'loss');
  assert.equal(maize.economicsPreliminary, true);
  assert.equal(maize.saturated, true);
  assert.equal(maize.weatherApplied, false);
  assert.equal(maize.rotationApplied, true);
});

test('R3. Selected crops keep their true place and unranked ones carry a reason', () => {
  const data = normalize('rating');
  const chosen = selectedCrops(data.crops);
  assert.deepEqual(chosen.map((c) => c.cropId), ['maize_grain', 'pea_dry']);
  const pea = chosen[1];
  assert.equal(pea.rank, 6);
  assert.equal(placeLabel(pea.rank, data.ranking.rankTotal), '6-те місце з 12');
  assert.ok(pea.rank > TOP_N);
  assert.deepEqual(data.ranking.selectedNotRanked, [
    { cropId: 'millet', nameUk: 'millet', reason: 'Модель поки не оцінює цю культуру.' },
  ]);
  assert.equal(placeLabel(null, 12), '');
  assert.equal(placeLabel(3, null), '3-те місце');
});

test('R4. Unknown margin stays null and is not a loss', () => {
  const data = normalize('rating-no-economics');
  assert.equal(data.ranking.economicsUnknown, true);
  assert.equal(data.ranking.primaryOk, false);
  for (const crop of data.crops) {
    assert.equal(crop.ratingIndex, null);
    assert.equal(crop.profitIndex, null);
    assert.equal(crop.isProfitable, null);
    assert.equal(profitState(crop), 'unknown');
    assert.equal(crop.missingPrice, true);
    assert.deepEqual(crop.economicsNotes, ['Немає ринкової ціни']);
    assert.equal(crop.economics.marginUahField, null);
    // Без рейтингу головним числом лишається придатність, а не 0.
  }
  assert.equal(mainIndex(data.crops[0], data.ranking), null);
  assert.equal(data.crops[0].suitabilityIndex, 100);
});

test('R5. When no crop is profitable the top crop is not a recommendation', () => {
  const data = normalize('rating-no-profit');
  assert.equal(data.ranking.noProfitableCrop, true);
  assert.equal(data.ranking.primaryOk, false);
  assert.equal(topBadgeLabel(data.ranking), 'Перша в рейтингу');
  assert.ok(data.crops.every((c) => c.isProfitable === false));
  assert.match(data.ranking.verdict, /жодна з оцінених культур не прибуткова/);
});

test('R6. Ranking view helpers: top-N, expand, formula, formatting', () => {
  const crops = Array.from({ length: 8 }, (_, i) => ({ cropId: `c${i}`, rank: i + 1 }));
  assert.equal(splitRanking(crops).top.length, 5);
  assert.equal(splitRanking(crops).rest.length, 3);
  assert.equal(visibleCrops(crops).length, 5);
  assert.equal(visibleCrops(crops, { showAll: true }).length, 8);
  assert.equal(visibleCrops(crops.slice(0, 3)).length, 3);
  assert.equal(formulaLabel(null), null);
  assert.equal(formulaLabel({ suitability: 0.75, profit: 0.25 }), 'R = 0,75·S + 0,25·M');
  assert.equal(formatIndex(78.16), 78.2);
  assert.equal(formatIndex(0), 0);
  assert.equal(formatIndex(null), null);
  assert.equal(formatIndex(undefined), null);
});

test('R7. The demo rating fixture is consistent with R = 0.6*S + 0.4*M and min-max M', () => {
  const margins = RATING_EXAMPLE_RESPONSE.results.map((r) => r.economics.margin_uah_field);
  const low = Math.min(...margins);
  const high = Math.max(...margins);
  for (const crop of RATING_EXAMPLE_RESPONSE.results) {
    const m = ((crop.economics.margin_uah_field - low) / (high - low)) * 100;
    assert.ok(Math.abs(m - crop.profit_index) < 0.1, `${crop.crop_id}: M ${m} vs ${crop.profit_index}`);
    const r = 0.6 * crop.suitability_index + 0.4 * crop.profit_index;
    assert.ok(Math.abs(r - crop.rating_index) < 0.1, `${crop.crop_id}: R ${r} vs ${crop.rating_index}`);
  }
  const ratings = RATING_EXAMPLE_RESPONSE.results.map((r) => r.rating_index);
  assert.deepEqual(ratings, [...ratings].sort((a, b) => b - a));
});

test('R8. Crops outside the model catalog are flagged before the analysis', () => {
  assert.equal(isEvaluatedByModel({ code: 'maize_grain' }), true);
  assert.equal(isEvaluatedByModel({ code: ' oat ' }), true);
  assert.equal(isEvaluatedByModel({ code: 'millet' }), false);
  assert.equal(isEvaluatedByModel({ code: 'wheat_durum' }), false);
  assert.equal(isEvaluatedByModel({ code: null }), false);
  assert.equal(isEvaluatedByModel(null), false);
});
