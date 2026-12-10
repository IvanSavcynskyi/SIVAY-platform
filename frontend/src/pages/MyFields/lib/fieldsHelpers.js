/**
 * Pure helpers for MyFields and FieldDetails pages.
 */

export function summarizeFields(fields) {
  if (!Array.isArray(fields) || fields.length === 0) {
    return { count: 0, totalAreaHa: 0 };
  }
  let totalAreaHa = 0;
  for (const field of fields) {
    const area = Number(field?.areaHa ?? field?.total_area);
    if (Number.isFinite(area) && area > 0) {
      totalAreaHa += area;
    }
  }
  return { count: fields.length, totalAreaHa };
}

export function filterAndSortFields(fields, { query = '', sortBy = 'name-asc' } = {}) {
  const list = Array.isArray(fields) ? [...fields] : [];
  const q = query.trim().toLowerCase();

  const filtered = q
    ? list.filter((f) => {
        const name = (f?.name || '').toLowerCase();
        const region = (f?.region || '').toLowerCase();
        return name.includes(q) || region.includes(q);
      })
    : list;

  filtered.sort((a, b) => {
    const nameA = a?.name || '';
    const nameB = b?.name || '';
    const areaA = Number.isFinite(Number(a?.areaHa ?? a?.total_area)) ? Number(a?.areaHa ?? a?.total_area) : 0;
    const areaB = Number.isFinite(Number(b?.areaHa ?? b?.total_area)) ? Number(b?.areaHa ?? b?.total_area) : 0;

    switch (sortBy) {
      case 'name-desc':
        return nameB.localeCompare(nameA, 'uk', { sensitivity: 'base', numeric: true });
      case 'area-desc':
        return areaB - areaA || nameA.localeCompare(nameB, 'uk', { sensitivity: 'base', numeric: true });
      case 'area-asc':
        return areaA - areaB || nameA.localeCompare(nameB, 'uk', { sensitivity: 'base', numeric: true });
      case 'name-asc':
      default:
        return nameA.localeCompare(nameB, 'uk', { sensitivity: 'base', numeric: true });
    }
  });

  return filtered;
}

export function boundaryToSvgPoints(boundary, width = 120, height = 72, pad = 6) {
  if (!Array.isArray(boundary)) return null;
  const valid = boundary.filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (valid.length < 3) return null;

  const lats = valid.map((p) => p.lat);
  const lngs = valid.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);

  const midLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
  const lngScale = Math.cos(midLatRad) || 1;

  const spanX = (maxLng - minLng) * lngScale || 1e-6;
  const spanY = maxLat - minLat || 1e-6;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const scale = Math.min(innerW / spanX, innerH / spanY);

  const drawW = spanX * scale;
  const drawH = spanY * scale;
  const offsetX = pad + (innerW - drawW) / 2;
  const offsetY = pad + (innerH - drawH) / 2;

  return valid
    .map((p) => {
      const x = offsetX + (p.lng - minLng) * lngScale * scale;
      const y = offsetY + (maxLat - p.lat) * scale;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export function buildNewAnalysisUrl(fieldId) {
  if (fieldId == null || fieldId === '') return '/analysis/new';
  return `/analysis/new?fieldId=${encodeURIComponent(String(fieldId))}`;
}

export function getSeasonEntries(field) {
  if (!field?.seasons || typeof field.seasons !== 'object') return [];
  return Object.values(field.seasons)
    .filter((s) => s && Number.isFinite(Number(s.year)))
    .sort((a, b) => Number(b.year) - Number(a.year));
}

export function getSelectedSeason(seasonEntries, selectedYear) {
  if (!Array.isArray(seasonEntries) || seasonEntries.length === 0) return null;
  if (selectedYear != null) {
    const match = seasonEntries.find((s) => Number(s.year) === Number(selectedYear));
    if (match) return match;
  }
  return seasonEntries[0];
}
