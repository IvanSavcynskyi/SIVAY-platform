import { apiRequest, getStoredToken } from '../components/AuthModal/authApi.js';
import { geoJSONToPath, pathToGeoJSON, polygonAreaHa } from '../utils/geo.js';

function assertPositiveInt(value, label) {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new Error(`${label} має бути коректним числовим ідентифікатором.`);
  }
  return num;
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

  return {
    id: plot.id,
    field_id: plot.field_id,
    label: plot.label || String.fromCharCode(65 + (index % 26)),
    path,
    areaHa,
    cropId: null,
    historyId: null,
  };
}

export async function listPlots(fieldId) {
  const numericFieldId = assertPositiveInt(fieldId, 'ID поля');
  const token = requireToken('перегляду ділянок');

  const result = await apiRequest(`/api/v1/fields/${numericFieldId}/plots/`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!result.ok) {
    throw new Error(result.message || 'Не вдалося завантажити ділянки поля з сервера.');
  }

  const rawList = Array.isArray(result.data) ? result.data : [];
  return rawList.map((p, idx) => normalizePlotResponse(p, idx)).filter(Boolean);
}

export async function createPlot(fieldId, { label, geom, path }) {
  const numericFieldId = assertPositiveInt(fieldId, 'ID поля');
  const token = requireToken('створення ділянки');
  const payloadGeom = resolveGeom({ geom, path });

  const body = { geom: payloadGeom };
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
    throw new Error(result.message || 'Не вдалося створити ділянку на сервері.');
  }

  return normalizePlotResponse(result.data);
}

export async function updatePlot(fieldId, plotId, { label, geom, path }) {
  const numericFieldId = assertPositiveInt(fieldId, 'ID поля');
  const numericPlotId = assertPositiveInt(plotId, 'ID ділянки');
  const token = requireToken('оновлення ділянки');

  const body = {};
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
    throw new Error(result.message || 'Не вдалося оновити ділянку на сервері.');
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
    throw new Error(result.message || 'Не вдалося видалити ділянку на сервері.');
  }

  return true;
}
