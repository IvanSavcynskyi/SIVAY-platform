/**
 * Demonstration payloads strictly based on SIVAY-model contracts:
 * - Primary scenario (`ok`) uses the exact `SIVAY-model/examples/response.json`
 *   and `SIVAY-model/examples/request.json` field geometry.
 * - Additional scenarios (`ok-economics`, `limited`, `needs_input`, `abstain`, `loading`, `error`)
 *   are clearly marked synthetic test fixtures for verifying all UI states.
 */

export const BASE_EXAMPLE_RESPONSE = {
  recommendation_id: 'rec_e4dfccc8b25bb791ee1eb5fdb3884b42',
  snapshot_id: 'snap_5c58cd615e48634dc456a4b1155ec198',
  status: 'ok',
  as_of_date: '2026-10-21',
  demo: false,
  results: [
    {
      rank: 1,
      crop_id: 'oat',
      name_uk: 'Овес',
      score: 0.8075,
      score_explanation:
        'Центральне значення оцінки у шкалі 0–1; не ймовірність урожаю. Базова придатність за GAEZ: 100.0 зі 100. Після погодних та індексних поправок: 80.8 зі 100; множник до базового бала 0.807. Повторний посів тієї самої культури за наданою історією не виявлено.',
      economics: {
        price_uah_t: null,
        price_date: null,
        yield_t_field: null,
        revenue_uah_field: null,
        costs_uah_field: null,
        margin_uah_field: null,
      },
    },
    {
      rank: 2,
      crop_id: 'pea_dry',
      name_uk: 'Горох сухий',
      score: 0.8075,
      score_explanation:
        'Центральне значення оцінки у шкалі 0–1; не ймовірність урожаю. Базова придатність за GAEZ: 100.0 зі 100. Після погодних та індексних поправок: 80.8 зі 100; множник до базового бала 0.807. Повторний посів тієї самої культури за наданою історією не виявлено.',
      economics: {
        price_uah_t: null,
        price_date: null,
        yield_t_field: null,
        revenue_uah_field: null,
        costs_uah_field: null,
        margin_uah_field: null,
      },
    },
    {
      rank: 3,
      crop_id: 'sugar_beet',
      name_uk: 'Буряк цукровий',
      score: 0.6280735000000001,
      score_explanation:
        'Центральне значення оцінки у шкалі 0–1; не ймовірність урожаю. Базова придатність за GAEZ: 77.8 зі 100. Після погодних та індексних поправок: 62.8 зі 100; множник до базового бала 0.807. Повторний посів тієї самої культури за наданою історією не виявлено.',
      economics: {
        price_uah_t: null,
        price_date: null,
        yield_t_field: null,
        revenue_uah_field: null,
        costs_uah_field: null,
        margin_uah_field: null,
      },
    },
    {
      rank: 4,
      crop_id: 'barley_spring',
      name_uk: 'Ячмінь ярий',
      score: 0.4824005,
      score_explanation:
        'Центральне значення оцінки у шкалі 0–1; не ймовірність урожаю. Базова придатність за GAEZ: 59.7 зі 100. Після погодних та індексних поправок: 48.2 зі 100; множник до базового бала 0.807. Повторний посів тієї самої культури за наданою історією не виявлено.',
      economics: {
        price_uah_t: null,
        price_date: null,
        yield_t_field: null,
        revenue_uah_field: null,
        costs_uah_field: null,
        margin_uah_field: null,
      },
    },
    {
      rank: 5,
      crop_id: 'maize_grain',
      name_uk: 'Кукурудза на зерно',
      score: 0.471055125,
      score_explanation:
        'Центральне значення оцінки у шкалі 0–1; не ймовірність урожаю. Базова придатність за GAEZ: 77.8 зі 100. Після погодних та індексних поправок: 47.1 зі 100; множник до базового бала 0.606. Повторний посів тієї самої культури за наданою історією не виявлено.',
      economics: {
        price_uah_t: null,
        price_date: null,
        yield_t_field: null,
        revenue_uah_field: null,
        costs_uah_field: null,
        margin_uah_field: null,
      },
    },
  ],
  warnings: ['Рекомендації містять умовні кандидати; врахуйте обмеження перед посівом.'],
};

/**
 * Synthetic test fixture matching GET /v1/recommendations/{id}/analysis schema
 * and the geometry from SIVAY-model/examples/request.json.
 */
export const TEST_FIXTURE_ANALYSIS_DETAIL = {
  recommendation_id: 'rec_e4dfccc8b25bb791ee1eb5fdb3884b42',
  snapshot_id: 'snap_5c58cd615e48634dc456a4b1155ec198',
  prepared_at: '2026-10-21T10:14:22Z',
  algorithm: 'personalized-2.0.0',
  demo: false,
  field: {
    field_id: 'poltava_example',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [34.501, 49.612],
          [34.523, 49.612],
          [34.523, 49.598],
          [34.501, 49.598],
          [34.501, 49.612],
        ],
      ],
    },
    crs: 'EPSG:4326',
  },
  area_ha: 247.6,
  region: 'UA-53',
  metrics: {
    'NDVI.mean': 0.36,
    'NDVI.delta': -0.04,
    'NDMI.mean': 0.14,
    'NDMI.delta': -0.06,
    'weather.precip_7d': 8.4,
    'weather.precip_30d': 29.2,
    'weather.balance_30d': -22.5,
    'weather.soil_moisture': 0.24,
    'weather.tmin_7d': 3.1,
    'weather.tmax_7d': 13.8,
    'forecast.tmin_7d': -0.8,
    'forecast.tmax_7d': 11.4,
    'forecast.precip_7d': 6.0,
  },
  metric_dates: {
    'NDVI.mean': '2026-10-18',
    'NDMI.mean': '2026-10-18',
    'weather.precip_30d': '2026-10-20',
    'forecast.tmin_7d': '2026-10-21',
  },
  weather: {
    provider: 'Open-Meteo / ECMWF IFS',
    model_run: '2026-10-21T00:00:00+00:00',
  },
  indices: {
    NDVI: {
      index: 'NDVI',
      sensor: 'Sentinel-2 L2A',
      native_resolution_m: 20,
      processing_version: 'c1-l2a',
      observations: [
        { date: '2026-09-25', mean: 0.42, median: 0.43, p10: 0.31, p90: 0.54, valid_pixel_fraction: 0.96 },
        { date: '2026-10-05', mean: 0.4, median: 0.41, p10: 0.29, p90: 0.51, valid_pixel_fraction: 0.92 },
        { date: '2026-10-18', mean: 0.36, median: 0.37, p10: 0.25, p90: 0.48, valid_pixel_fraction: 0.89 },
      ],
    },
    NDMI: {
      index: 'NDMI',
      sensor: 'Sentinel-2 L2A',
      native_resolution_m: 20,
      processing_version: 'c1-l2a',
      observations: [
        { date: '2026-09-25', mean: 0.2, median: 0.21, p10: 0.12, p90: 0.29, valid_pixel_fraction: 0.96 },
        { date: '2026-10-05', mean: 0.18, median: 0.18, p10: 0.1, p90: 0.27, valid_pixel_fraction: 0.92 },
        { date: '2026-10-18', mean: 0.14, median: 0.15, p10: 0.08, p90: 0.23, valid_pixel_fraction: 0.89 },
      ],
    },
  },
  images: [{ stac_item_id: 'S2A_36UXA_20261018_0_L2A', collection: 'sentinel-2-c1-l2a' }],
  issues: [],
  source_errors: [],
  crops: [
    {
      crop_id: 'oat',
      gaez: {
        layer: 'RES05-SUX-OAT-HRLM',
        crop_code: 'OAT',
        match: 'exact',
        scenario: { period: 'HP0120', clim: 'AGERA5', ssp: 'HIST', wsim: 'HRLM' },
        suitability_index: { lo: 92.0, mid: 100.0, hi: 100.0 },
        coverage_valid: 1.0,
        resolution_deg: 0.08333,
        field_to_cell_ratio: 0.04,
      },
      weighted: {
        method: 'group_max_multiplicative',
        base_score: { lo: 0.92, mid: 1.0, hi: 1.0 },
        multiplier: { lo: 0.807, mid: 0.807, hi: 0.807 },
        final_score: { lo: 0.742, mid: 0.8075, hi: 0.8075 },
        complete: true,
        groups: [
          {
            group: 'moisture',
            rule_ids: ['moisture.atmospheric_balance', 'moisture.ndmi_decline'],
            penalty: { lo: 0.193, mid: 0.193, hi: 0.193 },
            multiplier: { lo: 0.807, mid: 0.807, hi: 0.807 },
          },
        ],
      },
      assessments: [
        {
          rule_id: 'rotation.predecessor',
          source: 'field-policy-2.0.0',
          outcome: 'pass',
          priority: 0,
          explanation_uk: 'Повторний посів тієї самої культури за наданою історією не виявлено.',
          facts: {},
        },
        {
          rule_id: 'moisture.atmospheric_balance',
          source: 'field-policy-2.0.0',
          outcome: 'risk',
          priority: 1,
          explanation_uk:
            'Опади за 30 діб нижчі за еталонну випаровуваність; застосовано обмежену поправку до умов близького посіву.',
          facts: { value: -22.5, threshold: 0 },
        },
      ],
    },
    {
      crop_id: 'pea_dry',
      gaez: {
        layer: 'RES05-SUX-PEA-HRLM',
        crop_code: 'PEA',
        match: 'exact',
        scenario: { period: 'HP0120', clim: 'AGERA5', ssp: 'HIST', wsim: 'HRLM' },
        suitability_index: { lo: 90.0, mid: 100.0, hi: 100.0 },
        coverage_valid: 1.0,
        resolution_deg: 0.08333,
        field_to_cell_ratio: 0.04,
      },
      weighted: null,
      assessments: [
        {
          rule_id: 'rotation.predecessor',
          source: 'field-policy-2.0.0',
          outcome: 'pass',
          priority: 0,
          explanation_uk: 'Повторний посів тієї самої культури за наданою історією не виявлено.',
          facts: {},
        },
      ],
    },
    {
      crop_id: 'sugar_beet',
      gaez: {
        layer: 'RES05-SUX-SUG-HRLM',
        crop_code: 'SUG',
        match: 'exact',
        scenario: { period: 'HP0120', clim: 'AGERA5', ssp: 'HIST', wsim: 'HRLM' },
        suitability_index: { lo: 71.0, mid: 77.8, hi: 84.0 },
        coverage_valid: 1.0,
        resolution_deg: 0.08333,
        field_to_cell_ratio: 0.04,
      },
      weighted: null,
      assessments: [
        {
          rule_id: 'rotation.predecessor',
          source: 'field-policy-2.0.0',
          outcome: 'pass',
          priority: 0,
          explanation_uk: 'Повторний посів тієї самої культури за наданою історією не виявлено.',
          facts: {},
        },
      ],
    },
    {
      crop_id: 'barley_spring',
      gaez: {
        layer: 'RES05-SUX-BRL-HRLM',
        crop_code: 'BRL',
        match: 'parent_crop',
        scenario: { period: 'HP0120', clim: 'AGERA5', ssp: 'HIST', wsim: 'HRLM' },
        suitability_index: { lo: 54.0, mid: 59.7, hi: 65.0 },
        coverage_valid: 1.0,
        resolution_deg: 0.08333,
        field_to_cell_ratio: 0.04,
      },
      weighted: null,
      assessments: [
        {
          rule_id: 'rotation.predecessor',
          source: 'field-policy-2.0.0',
          outcome: 'pass',
          priority: 0,
          explanation_uk: 'Повторний посів тієї самої культури за наданою історією не виявлено.',
          facts: {},
        },
      ],
    },
    {
      crop_id: 'maize_grain',
      gaez: {
        layer: 'RES05-SUX-MZE-HRLM',
        crop_code: 'MZE',
        match: 'exact',
        scenario: { period: 'HP0120', clim: 'AGERA5', ssp: 'HIST', wsim: 'HRLM' },
        suitability_index: { lo: 70.0, mid: 77.8, hi: 83.0 },
        coverage_valid: 1.0,
        resolution_deg: 0.08333,
        field_to_cell_ratio: 0.04,
      },
      weighted: {
        method: 'group_max_multiplicative',
        base_score: { lo: 0.7, mid: 0.778, hi: 0.83 },
        multiplier: { lo: 0.606, mid: 0.606, hi: 0.606 },
        final_score: { lo: 0.424, mid: 0.471, hi: 0.503 },
        complete: true,
        groups: [
          {
            group: 'moisture',
            rule_ids: ['moisture.atmospheric_balance'],
            penalty: { lo: 0.193, mid: 0.193, hi: 0.193 },
            multiplier: { lo: 0.807, mid: 0.807, hi: 0.807 },
          },
          {
            group: 'temperature',
            rule_ids: ['temperature.maize_frost'],
            penalty: { lo: 0.25, mid: 0.25, hi: 0.25 },
            multiplier: { lo: 0.75, mid: 0.75, hi: 0.75 },
          },
        ],
      },
      assessments: [
        {
          rule_id: 'rotation.predecessor',
          source: 'field-policy-2.0.0',
          outcome: 'pass',
          priority: 0,
          explanation_uk: 'Повторний посів тієї самої культури за наданою історією не виявлено.',
          facts: {},
        },
        {
          rule_id: 'temperature.maize_frost',
          source: 'field-policy-2.0.0',
          outcome: 'risk',
          priority: 3,
          explanation_uk:
            'У найближчому прогнозі є від’ємна температура; враховано чутливість кукурудзи до заморозків.',
          facts: { value: -0.8, threshold: 0 },
        },
      ],
    },
  ],
};


/**
 * Synthetic fixtures for the combined rating R = 0.6*S + 0.4*M (see SIVAY-model docs/api-contract.md).
 * M is the min-max normalised margin over all evaluated crops, so the numbers below are mutually consistent.
 */
const RATING_ROWS = [
  { rank: 1, id: 'soybean', name: 'Соя', s: 100, m: 100, price: 15000, yieldT: 9.7, costs: 83100, margin: 62400, sat: true },
  { rank: 2, id: 'maize_grain', name: 'Кукурудза', s: 100, m: 60.3, price: 7800, yieldT: 25.0, costs: 168200, margin: 26800, sat: true, prelim: true },
  { rank: 3, id: 'sunflower', name: 'Соняшник', s: 95, m: 41.0, price: 17000, yieldT: 7.0, costs: 109500, margin: 9500, sat: false },
  { rank: 4, id: 'barley_spring', name: 'Ячмінь ярий', s: 100, m: 12.4, price: 7800, yieldT: 10.1, costs: 94920, margin: -16140, sat: true },
  { rank: 5, id: 'wheat_spring', name: 'Пшениця яра', s: 88.5, m: 25.6, price: 7200, yieldT: 9.0, costs: 69100, margin: -4300, sat: false },
  { rank: 6, id: 'pea_dry', name: 'Горох сухий', s: 100, m: 0, price: 13000, yieldT: 6.5, costs: 111703, margin: -27203, sat: true, selected: true },
];

function ratingResult(row, { economics }) {
  const rating = economics ? Math.round((0.6 * row.s + 0.4 * row.m) * 10) / 10 : null;
  return {
    rank: row.rank,
    crop_id: row.id,
    name_uk: row.name,
    score: row.s / 100,
    score_explanation: `Індекс придатності: ${row.s} зі 100 (GAEZ, сівозміна, погода).`,
    rating_index: rating,
    suitability_index: row.s,
    profit_index: economics ? row.m : null,
    suitability_rank: row.rank,
    margin_rank: economics ? row.rank : null,
    is_profitable: economics ? row.margin > 0 : null,
    missing_price: !economics,
    economics_issues: economics ? [] : ['ECON_PRICE_MISSING'],
    economics_notes_uk: economics ? [] : ['Немає ринкової ціни'],
    economics_preliminary: Boolean(economics && row.prelim),
    weather_applied: false,
    rotation_applied: true,
    saturated: row.sat,
    is_selected: Boolean(row.selected) || row.id === 'maize_grain',
    economics: economics
      ? {
          price_uah_t: row.price,
          price_date: '2026-10-15',
          yield_t_field: row.yieldT,
          revenue_uah_field: Math.round(row.price * row.yieldT),
          costs_uah_field: row.costs,
          margin_uah_field: row.margin,
        }
      : {
          price_uah_t: null,
          price_date: null,
          yield_t_field: row.yieldT,
          revenue_uah_field: null,
          costs_uah_field: null,
          margin_uah_field: null,
        },
  };
}

export const RATING_EXAMPLE_RESPONSE = {
  recommendation_id: 'rec_demo_rating',
  snapshot_id: 'snap_demo_rating',
  status: 'limited',
  verdict: 'Перший кандидат для розгляду — Соя.',
  as_of_date: '2026-10-21',
  demo: true,
  results: RATING_ROWS.map((row) => ratingResult(row, { economics: true })),
  warnings: ['Посівне вікно для озимих завершилося.'],
  rank_total: 12,
  primary_ok: true,
  no_profitable_crop: false,
  economics_unknown: false,
  selected_not_ranked: [
    { crop_id: 'millet', name_uk: null, reason: 'Модель поки не оцінює цю культуру.' },
  ],
  rating_weights: { suitability: 0.6, profit: 0.4 },
};

export const RATING_NO_ECONOMICS_RESPONSE = {
  ...RATING_EXAMPLE_RESPONSE,
  recommendation_id: 'rec_demo_rating_no_economics',
  verdict: 'Однакова оцінка серед лідерів рейтингу — Соя, Кукурудза, Ячмінь ярий.',
  results: RATING_ROWS.map((row) => ratingResult(row, { economics: false })),
  primary_ok: false,
  economics_unknown: true,
};

export const RATING_NO_PROFIT_RESPONSE = {
  ...RATING_EXAMPLE_RESPONSE,
  recommendation_id: 'rec_demo_rating_no_profit',
  verdict: 'За поточними цінами жодна з оцінених культур не прибуткова. Найвища придатність — Соя.',
  results: RATING_EXAMPLE_RESPONSE.results.map((crop) => ({
    ...crop,
    rating_index: Math.round(0.6 * crop.suitability_index * 10) / 10,
    profit_index: 0,
    is_profitable: false,
    economics: { ...crop.economics, margin_uah_field: -Math.abs(crop.economics.margin_uah_field ?? 1000) },
  })),
  primary_ok: false,
  no_profitable_crop: true,
};

export const DEMO_SCENARIOS = [
  {
    id: 'ok',
    label: 'Успішний (приклад моделі)',
    response: BASE_EXAMPLE_RESPONSE,
    analysisDetail: TEST_FIXTURE_ANALYSIS_DETAIL,
    context: {
      fieldName: 'Поле Полтава (приклад)',
      harvestYear: 2027,
      isDemoView: true,
    },
  },
  {
    id: 'ok-economics',
    label: 'З економікою (тест-фікстура)',
    response: {
      ...BASE_EXAMPLE_RESPONSE,
      demo: true,
      results: BASE_EXAMPLE_RESPONSE.results.map((crop, idx) => {
        if (idx === 0) {
          return {
            ...crop,
            economics: {
              price_uah_t: 6800,
              price_date: '2026-10-15',
              yield_t_field: 866.6,
              revenue_uah_field: 5892880,
              costs_uah_field: 3714000,
              margin_uah_field: 2178880,
            },
          };
        }
        if (idx === 1) {
          return {
            ...crop,
            economics: {
              price_uah_t: 9400,
              price_date: '2026-10-15',
              yield_t_field: 619.0,
              revenue_uah_field: 5818600,
              costs_uah_field: 0,
              margin_uah_field: 5818600,
            },
          };
        }
        if (idx === 2) {
          return {
            ...crop,
            economics: {
              price_uah_t: 1850,
              price_date: '2026-10-15',
              yield_t_field: 11142.0,
              revenue_uah_field: 20612700,
              costs_uah_field: 21100000,
              margin_uah_field: -487300,
            },
          };
        }
        return crop;
      }),
      warnings: [
        'Демонстраційний результат на синтетичних даних.',
        'Економічні дані неповні; суми враховують лише надані статті витрат.',
      ],
    },
    analysisDetail: TEST_FIXTURE_ANALYSIS_DETAIL,
    context: {
      fieldName: 'Поле Полтава (тестова економіка)',
      harvestYear: 2027,
      isDemoView: true,
    },
  },
  {
    id: 'limited',
    label: 'Обмежений (без /analysis)',
    response: {
      ...BASE_EXAMPLE_RESPONSE,
      status: 'limited',
      demo: true,
      warnings: [
        'Результат потребує агрономічної перевірки.',
        'Відсутні дані: погода, супутникові індекси, ціни, витрати.',
        'Рекомендації містять умовні кандидати; врахуйте обмеження перед посівом.',
      ],
    },
    analysisDetail: null,
    context: {
      fieldName: 'Поле без детального зрізу',
      harvestYear: 2027,
      isDemoView: true,
    },
  },
  {
    id: 'needs_input',
    label: 'Потрібні дані',
    response: {
      recommendation_id: 'rec_demo_needs_input',
      snapshot_id: 'snap_demo_needs_input',
      status: 'needs_input',
      as_of_date: '2026-10-21',
      demo: true,
      results: [],
      warnings: [
        'Для формування повної рекомендації уточніть історію попередніх культур та заплановані строки посіву.',
      ],
    },
    analysisDetail: null,
    context: {
      fieldName: 'Поле №3',
      harvestYear: 2027,
      isDemoView: true,
    },
  },
  {
    id: 'abstain',
    label: 'Немає рекомендацій',
    response: {
      recommendation_id: 'rec_demo_abstain',
      snapshot_id: 'snap_demo_abstain',
      status: 'abstain',
      as_of_date: '2026-10-21',
      demo: true,
      results: [],
      warnings: [
        'Недостатньо даних або немає придатних культур для заданих умов.',
        'Рік посіву для заданого сезону вже минув; уточніть сезон.',
      ],
    },
    analysisDetail: null,
    context: {
      fieldName: 'Поле №4',
      harvestYear: 2025,
      isDemoView: true,
    },
  },
  {
    id: 'loading',
    label: 'Очікування',
    response: null,
    analysisDetail: null,
    context: { state: 'loading', isDemoView: true },
  },
  {
    id: 'error',
    label: 'Помилка сервера',
    response: null,
    analysisDetail: null,
    context: {
      state: 'error',
      errorMessage: 'Сервіс аналізу тимчасово недоступний; повторіть запит пізніше.',
      isDemoView: true,
    },
  },
  {
    id: 'rating',
    label: 'Новий рейтинг (тест-фікстура)',
    response: RATING_EXAMPLE_RESPONSE,
    analysisDetail: null,
    context: { fieldName: 'Поле Полтава (приклад)', harvestYear: 2027, isDemoView: true },
  },
  {
    id: 'rating-no-economics',
    label: 'Рейтинг без економіки',
    response: RATING_NO_ECONOMICS_RESPONSE,
    analysisDetail: null,
    context: { fieldName: 'Поле Полтава (приклад)', harvestYear: 2027, isDemoView: true },
  },
  {
    id: 'rating-no-profit',
    label: 'Жодна не прибуткова',
    response: RATING_NO_PROFIT_RESPONSE,
    analysisDetail: null,
    context: { fieldName: 'Поле Полтава (приклад)', harvestYear: 2027, isDemoView: true },
  },
];

export function getDemoScenario(scenarioId = 'ok') {
  return DEMO_SCENARIOS.find((s) => s.id === scenarioId) || DEMO_SCENARIOS[0];
}
