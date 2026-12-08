import { apiRequest, getStoredToken } from '../components/AuthModal/authApi.js';
import { resolveCropId } from './cropsApi.js';

const CURRENT_YEAR = new Date().getFullYear();

export async function getPlotHistory(plotId) {
  if (!plotId || !Number.isInteger(Number(plotId))) return [];

  const token = getStoredToken();
  if (!token) return [];

  const result = await apiRequest(`/api/v1/plots/${plotId}/history/`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!result.ok) {
    return [];
  }

  return Array.isArray(result.data) ? result.data : [];
}

export async function savePlotCropHistory({ plotId, year, cropId }) {
  if (!plotId) {
    throw new Error('ID ділянки є обов’язковим.');
  }

  const numericYear = Number(year);
  if (!Number.isFinite(numericYear) || numericYear < 1900 || numericYear > CURRENT_YEAR + 1) {
    throw new Error('Некоректний рік сезону.');
  }

  let resolvedCropId = null;
  if (cropId !== null && cropId !== undefined && cropId !== '') {
    resolvedCropId = resolveCropId(cropId);
    if (!resolvedCropId) {
      throw new Error('Необхідно обрати культуру зі списку.');
    }
  }

  const token = getStoredToken();
  if (!token) {
    throw new Error('Для збереження історії увійдіть, будь ласка, до акаунта.');
  }

  const result = await apiRequest(`/api/v1/plots/${plotId}/history/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      crop_id: resolvedCropId,
      year: numericYear,
    }),
  });

  if (!result.ok) {
    throw new Error(result.message || 'Не вдалося зберегти запис посіву на сервері.');
  }

  return result.data;
}

export async function updatePlotCropHistory({ plotId, historyId, cropId, year }) {
  const numericPlotId = Number(plotId);
  const numericHistoryId = Number(historyId);
  if (!Number.isInteger(numericPlotId) || numericPlotId <= 0) {
    throw new Error('ID ділянки має бути коректним числовим ідентифікатором.');
  }
  if (!Number.isInteger(numericHistoryId) || numericHistoryId <= 0) {
    throw new Error('ID запису історії має бути коректним числовим ідентифікатором.');
  }

  const body = {};
  if (cropId !== undefined) {
    if (cropId === null || cropId === '') {
      body.crop_id = null;
    } else {
      const resolvedCropId = resolveCropId(cropId);
      if (!resolvedCropId) {
        throw new Error('Необхідно обрати культуру зі списку.');
      }
      body.crop_id = resolvedCropId;
    }
  }
  if (year !== undefined) {
    const numericYear = Number(year);
    if (!Number.isFinite(numericYear) || numericYear < 1900 || numericYear > CURRENT_YEAR + 1) {
      throw new Error('Некоректний рік сезону.');
    }
    body.year = numericYear;
  }

  if (Object.keys(body).length === 0) {
    throw new Error('Не вказано даних для оновлення запису історії.');
  }

  const token = getStoredToken();
  if (!token) {
    throw new Error('Для оновлення історії увійдіть, будь ласка, до акаунта.');
  }

  const result = await apiRequest(`/api/v1/plots/${numericPlotId}/history/${numericHistoryId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  if (!result.ok) {
    throw new Error(result.message || 'Не вдалося оновити запис посіву на сервері.');
  }

  return result.data;
}

export async function deletePlotCropHistory({ plotId, historyId }) {
  const numericPlotId = Number(plotId);
  const numericHistoryId = Number(historyId);
  if (!Number.isInteger(numericPlotId) || numericPlotId <= 0) {
    throw new Error('ID ділянки має бути коректним числовим ідентифікатором.');
  }
  if (!Number.isInteger(numericHistoryId) || numericHistoryId <= 0) {
    throw new Error('ID запису історії має бути коректним числовим ідентифікатором.');
  }

  const token = getStoredToken();
  if (!token) {
    throw new Error('Для видалення запису історії увійдіть, будь ласка, до акаунта.');
  }

  const result = await apiRequest(`/api/v1/plots/${numericPlotId}/history/${numericHistoryId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!result.ok) {
    throw new Error(result.message || 'Не вдалося видалити запис посіву на сервері.');
  }

  return true;
}

export async function getFieldPlotsHistory(plots) {
  const historyMap = new Map();
  if (!Array.isArray(plots) || plots.length === 0) {
    return historyMap;
  }

  const validPlots = plots.filter((p) => p && p.id && Number.isInteger(Number(p.id)));

  const results = await Promise.allSettled(
    validPlots.map((plot) => getPlotHistory(plot.id))
  );

  results.forEach((res, idx) => {
    const plot = validPlots[idx];
    if (res.status === 'fulfilled' && Array.isArray(res.value)) {
      historyMap.set(plot.id, res.value);
    } else {
      historyMap.set(plot.id, []);
    }
  });

  return historyMap;
}

export function hydrateFieldSeasons(field, basePlots, historyMap) {
  const validPlots = Array.isArray(basePlots) ? basePlots.filter(Boolean) : [];
  const plotsByYear = new Map();
  const unscopedPlots = [];

  validPlots.forEach((plot) => {
    const plotYear = plot?.year != null && Number.isFinite(Number(plot.year)) ? Number(plot.year) : null;
    if (plotYear !== null) {
      if (!plotsByYear.has(plotYear)) {
        plotsByYear.set(plotYear, []);
      }
      plotsByYear.get(plotYear).push(plot);
    } else {
      unscopedPlots.push(plot);
    }
  });

  const yearsSet = new Set(plotsByYear.keys());
  if (unscopedPlots.length > 0 || validPlots.length === 0) {
    yearsSet.add(CURRENT_YEAR);
  }

  if (historyMap && typeof historyMap.forEach === 'function') {
    historyMap.forEach((records) => {
      if (Array.isArray(records)) {
        records.forEach((r) => {
          if (r && Number.isFinite(Number(r.year))) {
            yearsSet.add(Number(r.year));
          }
        });
      }
    });
  }

  const seasons = {};
  Array.from(yearsSet)
    .sort((a, b) => b - a)
    .forEach((year) => {
      let yearPlots = plotsByYear.get(year);
      if (!yearPlots || yearPlots.length === 0) {
        if (unscopedPlots.length > 0) {
          yearPlots = unscopedPlots;
        } else if (validPlots.length > 0) {
          // Legacy pre-migration fallback: plot has history for this year even if plot.year differs.
          yearPlots = validPlots.filter((plot) => {
            const plotRecords = plot.id ? historyMap?.get?.(plot.id) || [] : [];
            return plotRecords.some((r) => Number(r.year) === year);
          });
        } else {
          yearPlots = [
            {
              id: null,
              year,
              label: 'A',
              path: field?.boundary || [],
              areaHa: field?.areaHa || 0,
              cropId: null,
              historyId: null,
            },
          ];
        }
      }

      if (!yearPlots || yearPlots.length === 0) {
        return;
      }

      const seenPlotKeys = new Set();
      const dedupedPlots = [];
      for (const plot of yearPlots) {
        const key = plot.id != null ? `id:${plot.id}` : `label:${plot.label || ''}`;
        if (seenPlotKeys.has(key)) continue;
        seenPlotKeys.add(key);

        const plotRecords = plot.id ? historyMap?.get?.(plot.id) || [] : [];
        const record = plotRecords.find((r) => Number(r.year) === year);
        dedupedPlots.push({
          ...plot,
          year: plot.year ?? year,
          cropId: record ? (record.crop_id ?? null) : null,
          historyId: record ? record.id : null,
        });
      }

      seasons[year] = {
        year,
        plots: dedupedPlots,
        updatedAt: new Date().toISOString(),
      };
    });

  return seasons;
}
