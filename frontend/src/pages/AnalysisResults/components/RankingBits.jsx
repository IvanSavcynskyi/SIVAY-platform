import { PROFIT_LABELS, profitState } from '../lib/rankingView';

const PROFIT_CLASSES = {
  profit: 'border-[#bbf7d0] bg-brand-tint text-brand-dark',
  loss: 'border-[#f3c9c5] bg-danger-soft text-danger',
  unknown: 'border-border-main bg-surface-panel text-muted',
};

/** Прибуткова / збиткова / маржа невідома. Невідома маржа не є збитком. */
export function ProfitBadge({ crop }) {
  const state = profitState(crop);
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${PROFIT_CLASSES[state]}`}
    >
      {PROFIT_LABELS[state]}
    </span>
  );
}

/** Позначки про якість економіки прибрано з бейджів — текст виводиться у EconomicsNotes. */
export function EconomicsFlags() {
  return null;
}

/** Причини, чому економіка неповна (текст із попередніх жовтих бейджів). */
export function EconomicsNotes({ crop }) {
  const notes = [];
  if (crop?.missingPrice) notes.push('Немає ціни');
  if (crop?.economicsPreliminary) notes.push('Маржа орієнтовна (довідкові дані)');
  if (notes.length === 0) return null;
  return <span className="text-[12.5px] text-muted">{notes.join(' · ')}</span>;
}
