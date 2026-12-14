import { MISSING_LABEL, STATUS_META } from '../../AnalysisResults/lib/normalizeAnalysis.js';

export const HISTORY_PAGE_SIZE = 12;

export const STATUS_BADGE_CLASSES = {
  success: 'border-[#bbf7d0] bg-brand-tint text-brand-dark',
  warning: 'border-[#f5d782] bg-sun text-[#7c5800]',
  neutral: 'border-border-main bg-surface-panel text-brand-text',
  error: 'border-[#f3c9c5] bg-danger-soft text-danger',
};

export function getAnalysisStatusMeta(status) {
  if (status && STATUS_META[status]) {
    return STATUS_META[status];
  }
  return {
    label: status ? String(status) : 'Невідомо',
    tone: 'neutral',
  };
}

export function formatDateTimeUk(isoValue) {
  if (!isoValue || typeof isoValue !== 'string') return MISSING_LABEL;
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) {
    const match = isoValue.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match ? `${match[3]}.${match[2]}.${match[1]}` : isoValue;
  }
  const datePart = parsed.toLocaleDateString('uk-UA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timePart = parsed.toLocaleTimeString('uk-UA', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart}, ${timePart}`;
}

export function resolveFieldName(analysis, fieldsById = null) {
  if (analysis?.field_name) return analysis.field_name;
  const fieldId = analysis?.field_id;
  if (fieldId != null && fieldsById) {
    const matched =
      typeof fieldsById.get === 'function'
        ? fieldsById.get(String(fieldId))
        : fieldsById[String(fieldId)];
    if (matched?.name) return matched.name;
  }
  return fieldId != null ? `Поле #${fieldId}` : 'Поле не вказано';
}

function getCreatedTimestamp(item) {
  if (!item?.created_at) return 0;
  const ts = Date.parse(item.created_at);
  return Number.isFinite(ts) ? ts : 0;
}

export function sortAnalysesByDate(items, sortOrder = 'date-desc') {
  const list = Array.isArray(items) ? [...items] : [];
  const dir = sortOrder === 'date-asc' ? 1 : -1;
  return list.sort((a, b) => {
    const diff = getCreatedTimestamp(a) - getCreatedTimestamp(b);
    if (diff !== 0) return diff * dir;
    return ((Number(a?.id) || 0) - (Number(b?.id) || 0)) * dir;
  });
}

export function buildFieldFilterOptions(fields = [], analyses = []) {
  const byId = new Map();
  if (Array.isArray(fields)) {
    fields.forEach((field) => {
      if (field?.id == null) return;
      const key = String(field.id);
      byId.set(key, {
        id: key,
        name: field.name || `Поле #${key}`,
      });
    });
  }
  if (Array.isArray(analyses)) {
    analyses.forEach((item) => {
      if (item?.field_id == null) return;
      const key = String(item.field_id);
      if (!byId.has(key)) {
        byId.set(key, {
          id: key,
          name: item.field_name || `Поле #${key}`,
        });
      }
    });
  }
  return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name, 'uk'));
}

export function paginateHistorySlice(rawItems, pageSize = HISTORY_PAGE_SIZE) {
  const list = Array.isArray(rawItems) ? rawItems : [];
  const hasNextPage = list.length > pageSize;
  return {
    items: hasNextPage ? list.slice(0, pageSize) : list,
    hasNextPage,
  };
}

export function readInitialFieldIdFromSearch(search = '') {
  if (!search || typeof search !== 'string') return '';
  try {
    const params = new URLSearchParams(search);
    const raw = params.get('fieldId');
    if (!raw) return '';
    const num = Number(raw);
    return Number.isInteger(num) && num > 0 ? String(num) : '';
  } catch {
    return '';
  }
}
