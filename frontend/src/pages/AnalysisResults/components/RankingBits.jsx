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

/** Позначки про якість економіки: немає ціни, маржа з довідкових даних. */
export function EconomicsFlags({ crop }) {
  const flags = [];
  // Якщо модель уже пояснила це в economics_notes_uk, дублювати підпис не потрібно.
  if (crop.missingPrice && !crop.economicsNotes?.includes('Немає ринкової ціни')) flags.push('Немає ціни');
  if (crop.economicsPreliminary) flags.push('Маржа орієнтовна (довідкові дані)');
  if (flags.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {flags.map((flag) => (
        <span
          key={flag}
          className="inline-flex rounded-full border border-[#f5d782] bg-sun px-2.5 py-0.5 text-[12px] font-semibold text-[#7c5800]"
        >
          {flag}
        </span>
      ))}
    </span>
  );
}

/** Причини, чому економіка неповна (economics_notes_uk з моделі). */
export function EconomicsNotes({ crop }) {
  if (!crop.economicsNotes?.length) return null;
  return <span className="text-[12.5px] text-muted">{crop.economicsNotes.join(' · ')}</span>;
}
