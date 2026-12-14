/**
 * Pure normalization layer for SIVAY-model RecommendationResponse
 * and optional GET /v1/recommendations/{id}/analysis payload.
 *
 * Rules:
 * - Never replace null/undefined with 0; preserve 0 as 0.
 * - Never assume /analysis detail is always present.
 * - Never parse economic numbers out of warning strings.
 */

export const MISSING_LABEL = 'Дані відсутні';

const REGION_NAMES = {
  'UA-05': 'Вінницька область',
  'UA-07': 'Волинська область',
  'UA-09': 'Луганська область',
  'UA-12': 'Дніпропетровська область',
  'UA-14': 'Донецька область',
  'UA-18': 'Житомирська область',
  'UA-21': 'Закарпатська область',
  'UA-23': 'Запорізька область',
  'UA-26': 'Івано-Франківська область',
  'UA-32': 'Київська область',
  'UA-35': 'Кіровоградська область',
  'UA-46': 'Львівська область',
  'UA-48': 'Миколаївська область',
  'UA-51': 'Одеська область',
  'UA-53': 'Полтавська область',
  'UA-56': 'Рівненська область',
  'UA-59': 'Сумська область',
  'UA-61': 'Тернопільська область',
  'UA-63': 'Харківська область',
  'UA-65': 'Херсонська область',
  'UA-68': 'Хмельницька область',
  'UA-71': 'Черкаська область',
  'UA-74': 'Чернігівська область',
  'UA-77': 'Чернівецька область',
  UA: 'Україна',
};

export const STATUS_META = {
  ok: { label: 'Успішно', tone: 'success' },
  limited: { label: 'З обмеженнями', tone: 'warning' },
  needs_input: { label: 'Потрібні дані', tone: 'warning' },
  abstain: { label: 'Немає рекомендацій', tone: 'neutral' },
  error: { label: 'Помилка', tone: 'error' },
};

export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function formatRegion(regionCode) {
  if (!regionCode) return MISSING_LABEL;
  const name = REGION_NAMES[regionCode];
  return name ? `${name} (${regionCode})` : regionCode;
}

export function formatDateUk(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return MISSING_LABEL;
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

export function formatScore100(score) {
  if (!isFiniteNumber(score)) return null;
  return Math.round(score * 1000) / 10;
}

/** Індекс 0–100 з одним знаком після коми; null, коли значення невідоме (не 0). */
export function formatIndex(value) {
  if (!isFiniteNumber(value)) return null;
  return Math.round(value * 10) / 10;
}

export function formatNumberUk(value, decimals = 1) {
  if (!isFiniteNumber(value)) return MISSING_LABEL;
  return value.toLocaleString('uk-UA', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatCurrencyUah(value) {
  if (!isFiniteNumber(value)) return MISSING_LABEL;
  return `${Math.round(value).toLocaleString('uk-UA')} грн`;
}

export function formatPriceUahT(value) {
  if (!isFiniteNumber(value)) return MISSING_LABEL;
  return `${Math.round(value).toLocaleString('uk-UA')} грн/т`;
}

export function formatTons(value) {
  if (!isFiniteNumber(value)) return MISSING_LABEL;
  return `${formatNumberUk(value, 1)} т`;
}

export function geojsonToPath(geometry) {
  if (!geometry || typeof geometry !== 'object') return [];
  let ring = null;
  if (geometry.type === 'Polygon' && Array.isArray(geometry.coordinates?.[0])) {
    ring = geometry.coordinates[0];
  } else if (geometry.type === 'MultiPolygon' && Array.isArray(geometry.coordinates?.[0]?.[0])) {
    ring = geometry.coordinates[0][0];
  }
  if (!Array.isArray(ring)) return [];
  return ring
    .filter((pt) => Array.isArray(pt) && pt.length >= 2 && isFiniteNumber(pt[0]) && isFiniteNumber(pt[1]))
    .map(([lng, lat]) => ({ lat, lng }));
}

function optionalBoolean(value) {
  return typeof value === 'boolean' ? value : null;
}

function normalizeSelectedNotRanked(items) {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item) => item && typeof item.crop_id === 'string')
    .map((item) => ({
      cropId: item.crop_id,
      nameUk: item.name_uk || item.crop_id,
      reason: typeof item.reason === 'string' ? item.reason : '',
    }));
}

function normalizeRanking(response, crops) {
  const isModern = isFiniteNumber(response.rank_total);
  const weights = response.rating_weights && typeof response.rating_weights === 'object'
    ? response.rating_weights
    : null;
  return {
    // false для відповіді старої версії моделі без рейтингу R: тоді інтерфейс показує лише придатність.
    isModern,
    rankTotal: isModern ? response.rank_total : crops.length,
    primaryOk: response.primary_ok === true,
    noProfitableCrop: response.no_profitable_crop === true,
    economicsUnknown: response.economics_unknown === true,
    weights:
      weights && isFiniteNumber(weights.suitability) && isFiniteNumber(weights.profit)
        ? { suitability: weights.suitability, profit: weights.profit }
        : null,
    selectedNotRanked: normalizeSelectedNotRanked(response.selected_not_ranked),
    verdict: typeof response.verdict === 'string' ? response.verdict : '',
  };
}

function normalizeEconomics(econ) {
  const safe = econ && typeof econ === 'object' ? econ : {};
  const priceUahT = isFiniteNumber(safe.price_uah_t) ? safe.price_uah_t : null;
  const priceDate = typeof safe.price_date === 'string' && safe.price_date ? safe.price_date : null;
  const yieldTField = isFiniteNumber(safe.yield_t_field) ? safe.yield_t_field : null;
  const revenueUahField = isFiniteNumber(safe.revenue_uah_field) ? safe.revenue_uah_field : null;
  const costsUahField = isFiniteNumber(safe.costs_uah_field) ? safe.costs_uah_field : null;
  const marginUahField = isFiniteNumber(safe.margin_uah_field) ? safe.margin_uah_field : null;

  const hasAny =
    priceUahT !== null ||
    yieldTField !== null ||
    revenueUahField !== null ||
    costsUahField !== null ||
    marginUahField !== null;

  return {
    priceUahT,
    priceDate,
    yieldTField,
    revenueUahField,
    costsUahField,
    marginUahField,
    hasAny,
  };
}

function normalizeGaez(gaez) {
  if (!gaez || typeof gaez !== 'object') return null;
  const idx = gaez.suitability_index;
  return {
    layer: gaez.layer ?? null,
    cropCode: gaez.crop_code ?? null,
    match: gaez.match ?? null,
    scenario: gaez.scenario ?? null,
    suitability: idx && isFiniteNumber(idx.mid)
      ? {
          lo: isFiniteNumber(idx.lo) ? idx.lo : null,
          mid: idx.mid,
          hi: isFiniteNumber(idx.hi) ? idx.hi : null,
        }
      : null,
    coverageValid: isFiniteNumber(gaez.coverage_valid) ? gaez.coverage_valid : null,
    resolutionDeg: isFiniteNumber(gaez.resolution_deg) ? gaez.resolution_deg : null,
    fieldToCellRatio: isFiniteNumber(gaez.field_to_cell_ratio) ? gaez.field_to_cell_ratio : null,
    classShares: gaez.class_shares && typeof gaez.class_shares === 'object' ? gaez.class_shares : null,
  };
}

function normalizeWeighted(weighted) {
  if (!weighted || typeof weighted !== 'object') return null;
  return {
    method: weighted.method ?? null,
    baseScore: weighted.base_score ?? null,
    multiplier: weighted.multiplier ?? null,
    finalScore: weighted.final_score ?? null,
    complete: Boolean(weighted.complete),
    groups: Array.isArray(weighted.groups) ? weighted.groups : [],
    contributions: Array.isArray(weighted.contributions) ? weighted.contributions : [],
  };
}

function normalizeAssessments(assessments) {
  if (!Array.isArray(assessments)) return [];
  return assessments.map((item) => ({
    ruleId: item.rule_id,
    source: item.source,
    outcome: item.outcome,
    priority: isFiniteNumber(item.priority) ? item.priority : 0,
    explanationUk: item.explanation_uk ?? '',
    facts: item.facts && typeof item.facts === 'object' ? item.facts : {},
    isRotation: typeof item.rule_id === 'string' && item.rule_id.startsWith('rotation.'),
  }));
}

function normalizeIndices(indices) {
  if (!indices || typeof indices !== 'object') return {};
  const out = {};
  for (const key of ['NDVI', 'NDMI']) {
    const series = indices[key];
    if (!series || typeof series !== 'object') continue;
    const observations = Array.isArray(series.observations)
      ? series.observations
          .filter((o) => o && typeof o.date === 'string')
          .map((o) => ({
            date: o.date,
            mean: isFiniteNumber(o.mean) ? o.mean : null,
            median: isFiniteNumber(o.median) ? o.median : null,
            p10: isFiniteNumber(o.p10) ? o.p10 : null,
            p90: isFiniteNumber(o.p90) ? o.p90 : null,
            validPixelFraction: isFiniteNumber(o.valid_pixel_fraction) ? o.valid_pixel_fraction : null,
          }))
          .sort((a, b) => a.date.localeCompare(b.date))
      : [];
    out[key] = {
      sensor: series.sensor ?? null,
      resolutionM: isFiniteNumber(series.native_resolution_m) ? series.native_resolution_m : null,
      processingVersion: series.processing_version ?? null,
      observations,
    };
  }
  return out;
}

export function normalizeAnalysis(response, analysisDetail = null, context = {}) {
  const state = context.state || (response ? 'ready' : 'error');
  if (!response && state !== 'loading') {
    return {
      state: 'error',
      status: 'error',
      errorMessage: context.errorMessage || 'Не вдалося завантажити результати аналізу.',
      isDemoView: Boolean(context.isDemoView),
      meta: null,
      field: null,
      crops: [],
      ranking: null,
      warnings: [],
      conditions: null,
      sources: null,
    };
  }

  if (state === 'loading') {
    return {
      state: 'loading',
      status: 'loading',
      errorMessage: '',
      isDemoView: Boolean(context.isDemoView),
      meta: null,
      field: null,
      crops: [],
      ranking: null,
      warnings: [],
      conditions: null,
      sources: null,
    };
  }

  const detail = analysisDetail && typeof analysisDetail === 'object' ? analysisDetail : null;
  const detailCropsById = new Map(
    Array.isArray(detail?.crops) ? detail.crops.map((c) => [c.crop_id, c]) : []
  );

  const rawResults = Array.isArray(response.results) ? response.results : [];
  const crops = rawResults.map((item) => {
    const cropDetail = detailCropsById.get(item.crop_id) || null;
    const assessments = normalizeAssessments(cropDetail?.assessments);
    const risks = assessments.filter((a) => a.outcome === 'risk');
    const rotation = assessments.filter((a) => a.isRotation);

    return {
      rank: item.rank,
      cropId: item.crop_id,
      nameUk: item.name_uk || item.crop_id,
      score: isFiniteNumber(item.score) ? item.score : null,
      score100: formatScore100(item.score),
      scoreExplanation: item.score_explanation || '',
      // Підсумковий рейтинг R (головне число), індекс придатності S і вигідності M, усе 0–100.
      ratingIndex: formatIndex(item.rating_index),
      suitabilityIndex: isFiniteNumber(item.suitability_index)
        ? formatIndex(item.suitability_index)
        : formatScore100(item.score),
      profitIndex: formatIndex(item.profit_index),
      suitabilityRank: isFiniteNumber(item.suitability_rank) ? item.suitability_rank : null,
      marginRank: isFiniteNumber(item.margin_rank) ? item.margin_rank : null,
      // null означає «маржа невідома», а не «збиткова».
      isProfitable: optionalBoolean(item.is_profitable),
      missingPrice: item.missing_price === true,
      economicsNotes: Array.isArray(item.economics_notes_uk)
        ? item.economics_notes_uk.filter((note) => typeof note === 'string' && note)
        : [],
      economicsPreliminary: item.economics_preliminary === true,
      weatherApplied: item.weather_applied === true,
      rotationApplied: item.rotation_applied === true,
      saturated: item.saturated === true,
      isSelected: item.is_selected === true,
      economics: normalizeEconomics(item.economics),
      gaez: normalizeGaez(cropDetail?.gaez),
      weighted: normalizeWeighted(cropDetail?.weighted),
      assessments,
      rotationAssessments: rotation,
      riskAssessments: risks,
      hasDetail: Boolean(cropDetail),
    };
  });

  const geometry = detail?.field?.geometry ?? context.geometry ?? null;
  const contextPath = Array.isArray(context.path)
    ? context.path.filter((p) => p && isFiniteNumber(p.lat) && isFiniteNumber(p.lng))
    : [];
  const path = contextPath.length >= 3 ? contextPath : geojsonToPath(geometry);
  const areaHa = isFiniteNumber(detail?.area_ha)
    ? detail.area_ha
    : isFiniteNumber(context.areaHa)
      ? context.areaHa
      : null;

  const metrics = detail?.metrics && typeof detail.metrics === 'object' ? detail.metrics : {};
  const metricDates = detail?.metric_dates && typeof detail.metric_dates === 'object' ? detail.metric_dates : {};
  const indices = normalizeIndices(detail?.indices);

  const hasWeather = Object.keys(metrics).some((k) => k.startsWith('weather.') || k.startsWith('forecast.'));
  const hasSatellite =
    Object.keys(metrics).some((k) => k.startsWith('NDVI.') || k.startsWith('NDMI.')) ||
    Boolean(indices.NDVI?.observations?.length || indices.NDMI?.observations?.length);

  return {
    state: 'ready',
    status: response.status || 'ok',
    errorMessage: '',
    isDemoView: Boolean(context.isDemoView) || Boolean(response.demo),
    demoFlag: Boolean(response.demo),
    meta: {
      recommendationId: response.recommendation_id ?? detail?.recommendation_id ?? null,
      snapshotId: response.snapshot_id ?? detail?.snapshot_id ?? null,
      asOfDate: response.as_of_date ?? null,
      harvestYear: isFiniteNumber(context.harvestYear) ? context.harvestYear : null,
      preparedAt: detail?.prepared_at ?? null,
      algorithm: detail?.algorithm ?? null,
    },
    field: {
      fieldId: detail?.field?.field_id ?? context.fieldId ?? null,
      name: context.fieldName || detail?.field?.field_id || null,
      region: detail?.region ?? context.region ?? null,
      areaHa,
      geometry,
      path,
    },
    crops,
    ranking: normalizeRanking(response, crops),
    warnings: Array.isArray(response.warnings) ? response.warnings : [],
    conditions: detail
      ? {
          available: true,
          hasWeather,
          hasSatellite,
          metrics,
          metricDates,
          indices,
          weatherMeta: detail.weather && typeof detail.weather === 'object' ? detail.weather : null,
        }
      : {
          available: false,
          hasWeather: false,
          hasSatellite: false,
          metrics: {},
          metricDates: {},
          indices: {},
          weatherMeta: null,
        },
    sources: detail
      ? {
          issues: Array.isArray(detail.issues) ? detail.issues : [],
          sourceErrors: Array.isArray(detail.source_errors) ? detail.source_errors : [],
          images: Array.isArray(detail.images) ? detail.images : [],
        }
      : {
          issues: [],
          sourceErrors: [],
          images: [],
        },
  };
}
