import { apiRequest, getStoredToken } from '../components/AuthModal/authApi.js';
import { geoJSONToPath, pathToGeoJSON, polygonAreaHa } from '../utils/geo.js';

function assertPositiveInt(value, label) {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new Error(`${label} має бути коректним числовим ідентифікатором.`);
  }
  return num;
}

function assertValidYear(value) {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1900 || num > 2100) {
    throw new Error('Рік сезону має бути цілим числом від 1900 до 2100.');
  }
  return num;
}

function createApiError(result, fallbackMessage) {
  const err = new Error(result?.message || fallbackMessage);
  if (result?.status != null) {
    err.status = result.status;
  }
  return err;
}

function requireToken(actionLabel) {
  const token = getStoredToken();
  if (!token) {
    throw new Error(`Для ${actionLabel} увійдіть, будь ласка, до свого акаунта.`);
  }
  return token;
}

function resolveGeom({ geom, path }) {
  if (geom && typeof geom === 'object' && geom.type === 'Polygon') {
    return geom;
  }
  if (Array.isArray(path) && path.length >= 3) {
    return pathToGeoJSON(path);
  }
  throw new Error('Контур ділянки повинен містити щонайменше 3 точки.');
}

export function normalizePlotResponse(plot, index = 0) {
  if (!plot || typeof plot !== 'object') return null;

  const path = geoJSONToPath(plot.geom);
  const areaHa =
    plot.total_area != null && Number.isFinite(Number(plot.total_area))
      ? Number(plot.total_area)
      : polygonAreaHa(path);
  const year =
    plot.year != null && Number.isFinite(Number(plot.year))
      ? Number(plot.year)
      : null;

  return {
    id: plot.id,
    field_id: plot.field_id,
    year,
    label: plot.label || String.fromCharCode(65 + (index % 26)),
    path,
    areaHa,
    cropId: null,
    historyId: null,
  };
}

export async function listPlots(fieldId, yearOrOptions) {
  const numericFieldId = assertPositiveInt(fieldId, 'ID поля');
  const token = requireToken('перегляду ділянок');

  const rawYear =
    yearOrOptions != null && typeof yearOrOptions === 'object'
      ? yearOrOptions.year
      : yearOrOptions;
  const query =
    rawYear != null && rawYear !== ''
      ? `?year=${encodeURIComponent(String(assertValidYear(rawYear)))}`
      : '';

  const result = await apiRequest(`/api/v1/fields/${numericFieldId}/plots/${query}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!result.ok) {
    throw createApiError(result, 'Не вдалося завантажити ділянки поля з сервера.');
  }

  const rawList = Array.isArray(result.data) ? result.data : [];
  return rawList.map((p, idx) => normalizePlotResponse(p, idx)).filter(Boolean);
}

export async function createPlot(fieldId, { label, geom, path, year } = {}) {
  const numericFieldId = assertPositiveInt(fieldId, 'ID поля');
  const token = requireToken('створення ділянки');
  const payloadGeom = resolveGeom({ geom, path });

  const body = { geom: payloadGeom };
  if (year != null && year !== '') {
    body.year = assertValidYear(year);
  }
  if (label != null && String(label).trim()) {
    body.label = String(label).trim();
  }

  const result = await apiRequest(`/api/v1/fields/${numericFieldId}/plots/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  if (!result.ok || !result.data?.id) {
    throw createApiError(result, 'Не вдалося створити ділянку на сервері.');
  }

  return normalizePlotResponse(result.data);
}

export async function savePlotsLayoutBatch(fieldId, { year, plots } = {}) {
  const numericFieldId = assertPositiveInt(fieldId, 'ID поля');
  const numericYear = assertValidYear(year);
  const token = requireToken('збереження розбивки ділянок');

  if (!Array.isArray(plots) || plots.length === 0) {
    throw new Error('Розбивка поля повинна містити щонайменше одну ділянку.');
  }

  const payloadPlots = plots.map((plot, idx) => {
    const item = {
      label:
        plot?.label != null && String(plot.label).trim()
          ? String(plot.label).trim()
          : String.fromCharCode(65 + (idx % 26)),
      geom: resolveGeom({ geom: plot?.geom, path: plot?.path }),
    };

    if (plot && (plot.crop_id !== undefined || plot.cropId !== undefined)) {
      const rawCrop = plot.crop_id !== undefined ? plot.crop_id : plot.cropId;
      if (rawCrop === null || rawCrop === '') {
        item.crop_id = null;
      } else {
        const numericCrop = Number(rawCrop);
        item.crop_id = Number.isInteger(numericCrop) && numericCrop > 0 ? numericCrop : rawCrop;
      }
    }

    return item;
  });

  const result = await apiRequest(`/api/v1/fields/${numericFieldId}/plots/batch`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      year: numericYear,
      plots: payloadPlots,
    }),
  });

  if (!result.ok) {
    throw createApiError(result, 'Не вдалося зберегти розбивку ділянок на сервері.');
  }

  const rawList = Array.isArray(result.data) ? result.data : [];
  return rawList.map((p, idx) => normalizePlotResponse(p, idx)).filter(Boolean);
}

export async function updatePlot(fieldId, plotId, { label, geom, path, year } = {}) {
  const numericFieldId = assertPositiveInt(fieldId, 'ID поля');
  const numericPlotId = assertPositiveInt(plotId, 'ID ділянки');
  const token = requireToken('оновлення ділянки');

  const body = {};
  if (year !== undefined && year !== null && year !== '') {
    body.year = assertValidYear(year);
  }
  if (label !== undefined) {
    body.label = label != null ? String(label).trim() : null;
  }
  if (geom !== undefined || path !== undefined) {
    body.geom = resolveGeom({ geom, path });
  }

  if (Object.keys(body).length === 0) {
    throw new Error('Не вказано даних для оновлення ділянки.');
  }

  const result = await apiRequest(`/api/v1/fields/${numericFieldId}/plots/${numericPlotId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  if (!result.ok || !result.data?.id) {
    throw createApiError(result, 'Не вдалося оновити ділянку на сервері.');
  }

  return normalizePlotResponse(result.data);
}

export async function deletePlot(fieldId, plotId) {
  const numericFieldId = assertPositiveInt(fieldId, 'ID поля');
  const numericPlotId = assertPositiveInt(plotId, 'ID ділянки');
  const token = requireToken('видалення ділянки');

  const result = await apiRequest(`/api/v1/fields/${numericFieldId}/plots/${numericPlotId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!result.ok) {
    throw createApiError(result, 'Не вдалося видалити ділянку на сервері.');
  }

  return true;
}
