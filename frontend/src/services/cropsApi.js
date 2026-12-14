import { apiRequest, getStoredToken } from '../components/AuthModal/authApi.js';

export const FALLBACK_CROPS = [
  { id: 1, slug: 'wheat', code: 'wheat_winter', name: 'Пшениця', group: 'Зернові' },
  { id: 2, slug: 'corn', code: 'maize_grain', name: 'Кукурудза', group: 'Зернові' },
  { id: 3, slug: 'sunflower', code: 'sunflower', name: 'Соняшник', group: 'Олійні' },
  { id: 4, slug: 'soy', code: 'soybean', name: 'Соя', group: 'Бобові' },
  { id: 5, slug: 'rapeseed', code: 'rapeseed_winter', name: 'Ріпак', group: 'Олійні' },
  { id: 6, slug: 'barley', code: 'barley_spring', name: 'Ячмінь', group: 'Зернові' },
  { id: 7, slug: 'peas', code: 'pea_dry', name: 'Горох', group: 'Бобові' },
  { id: 8, slug: 'buckwheat', code: 'buckwheat', name: 'Гречка', group: "Круп'яні" },
];

// Відома проблема бекенду: код 'rye' не узгоджений із ML-моделлю, тому не пропонуємо його для рекомендацій (але залишаємо для історії).
const UNSUPPORTED_MODEL_CROP_CODES = new Set(['rye']);

export function isModelSupportedCrop(crop) {
  const code = typeof crop?.code === 'string' ? crop.code.trim() : '';
  return Boolean(code) && !UNSUPPORTED_MODEL_CROP_CODES.has(code);
}

export function filterModelSupportedCrops(cropsList = []) {
  if (!Array.isArray(cropsList)) return [];
  return cropsList.filter(isModelSupportedCrop);
}

// Культури каталогу моделі SIVAY. Інші культури довідника можна вибрати для порівняння,
// але модель поки їх не оцінює: після аналізу для них буде пояснення, чому немає місця.
export const MODEL_CATALOG_CODES = new Set([
  'wheat_winter',
  'wheat_spring',
  'barley_winter',
  'barley_spring',
  'rapeseed_winter',
  'rye_winter',
  'maize_grain',
  'sunflower',
  'soybean',
  'pea_dry',
  'sugar_beet',
  'oat',
]);

export function isEvaluatedByModel(crop) {
  const code = typeof crop?.code === 'string' ? crop.code.trim() : '';
  return MODEL_CATALOG_CODES.has(code);
}

const KNOWN_GROUPS = {
  пшениця: 'Зернові',
  кукурудза: 'Зернові',
  ячмінь: 'Зернові',
  жито: 'Зернові',
  овес: 'Зернові',
  соняшник: 'Олійні',
  ріпак: 'Олійні',
  соя: 'Бобові',
  горох: 'Бобові',
  нут: 'Бобові',
  квасоля: 'Бобові',
  гречка: "Круп'яні",
  просо: "Круп'яні",
  цукровий_буряк: 'Технічні',
  буряк: 'Технічні',
};

let cachedCrops = null;

function inferGroup(cropName) {
  if (!cropName) return 'Інші';
  const lower = cropName.trim().toLowerCase();
  for (const [key, group] of Object.entries(KNOWN_GROUPS)) {
    if (lower.includes(key)) {
      return group;
    }
  }
  return 'Інші';
}

export async function listCrops({ forceRefresh = false } = {}) {
  if (cachedCrops && !forceRefresh) {
    return cachedCrops;
  }

  const token = getStoredToken();
  if (!token) {
    return FALLBACK_CROPS;
  }

  const response = await apiRequest('/api/v1/crops/?limit=500', {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    throw new Error(response.message || 'Не вдалося завантажити довідник культур із сервера.');
  }

  if (Array.isArray(response.data) && response.data.length > 0) {
    cachedCrops = response.data.map((c) => {
      const code = typeof c.code === 'string' && c.code.trim() ? c.code.trim() : null;
      return {
        id: c.id,
        name: c.name,
        code,
        group: inferGroup(c.name),
        slug: code || String(c.id),
      };
    });
    return cachedCrops;
  }

  return [];
}

export async function listModelCrops(options = {}) {
  const all = await listCrops(options);
  return filterModelSupportedCrops(all);
}

export function getCropName(id, cropsList = null) {
  if (id == null) return null;
  const list = cropsList || cachedCrops || FALLBACK_CROPS;

  const found = list.find((c) => {
    if (c.id === id || String(c.id) === String(id)) return true;
    if (c.code && c.code === id) return true;
    if (c.slug && c.slug === id) return true;
    return false;
  });

  if (found) return found.name;

  const fallback = FALLBACK_CROPS.find((c) => c.id === id || c.code === id || c.slug === id || String(c.id) === String(id));
  return fallback ? fallback.name : null;
}

export function resolveCropId(idOrSlug, cropsList = null) {
  if (idOrSlug == null) return null;
  const num = Number(idOrSlug);
  if (Number.isInteger(num) && num > 0) {
    return num;
  }

  const list = cropsList || cachedCrops || FALLBACK_CROPS;
  const found = list.find(
    (c) => c.code === idOrSlug || c.slug === idOrSlug || c.name?.toLowerCase() === String(idOrSlug).toLowerCase()
  );
  if (found && Number.isInteger(Number(found.id))) {
    return Number(found.id);
  }

  const fallback = FALLBACK_CROPS.find(
    (c) => c.code === idOrSlug || c.slug === idOrSlug || c.name?.toLowerCase() === String(idOrSlug).toLowerCase()
  );
  return fallback ? fallback.id : null;
}

export function clearCropsCache() {
  cachedCrops = null;
}
