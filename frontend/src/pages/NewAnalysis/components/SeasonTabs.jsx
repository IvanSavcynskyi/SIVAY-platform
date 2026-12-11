import { IconCalendar, IconPlus } from '../../../components/AnalysisIcons/AnalysisIcons';
import { plotsWord } from '../../../utils/format';

function getSeasonSubtitle(year, currentYear, latestYear, plotCount, isActive) {
  if (isActive && plotCount > 1) {
    return `${plotCount} ${plotsWord(plotCount)}`;
  }
  if (year === currentYear) return 'Поточний';
  if (year === currentYear - 1) return 'Попередній';
  const base = Math.max(currentYear, latestYear ?? currentYear);
  const diff = base - year;
  if (diff === 1) return 'Попередній';
  if (diff >= 2 && diff <= 4) return `-${diff} роки`;
  if (diff > 4) return `-${diff} років`;
  return String(year);
}

export default function SeasonTabs({
  years,
  effectiveYear,
  currentYear,
  latestYear,
  fieldSeasons,
  disabled = false,
  layout = 'compact',
  onSelectYear,
  onAddSeason,
}) {
  const isWide = layout === 'wide';

  return (
    <div
      role="tablist"
      aria-label="Оберіть сезон"
      className={`flex flex-wrap items-stretch gap-2 ${isWide ? 'w-full' : ''}`}
    >
      {years.map((y) => {
        const active = y === effectiveYear;
        const plotCount = Array.isArray(fieldSeasons?.[y]?.plots) ? fieldSeasons[y].plots.length : 1;
        const subtitle = getSeasonSubtitle(y, currentYear, latestYear, plotCount, active);

        if (isWide) {
          return (
            <button
              key={y}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={disabled}
              onClick={() => onSelectYear(y)}
              className={`flex min-h-[46px] cursor-pointer items-center gap-2.5 rounded-[14px] border px-4 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                active
                  ? 'border-brand bg-brand text-brand-darkest shadow-button-soft'
                  : 'border-border-main bg-white text-brand-text hover:border-brand'
              }`}
            >
              <span className="text-[16px] font-bold leading-none">{y}</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold leading-tight ${
                  active ? 'bg-white/90 text-brand-dark' : 'bg-surface-alt text-muted'
                }`}
              >
                {subtitle}
              </span>
            </button>
          );
        }

        return (
          <button
            key={y}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={disabled}
            onClick={() => onSelectYear(y)}
            className={`flex min-w-[82px] flex-1 cursor-pointer flex-col items-start justify-between gap-1 rounded-[14px] border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none ${
              active
                ? 'border-brand bg-brand text-brand-darkest shadow-button-soft'
                : 'border-border-main bg-white text-brand-text hover:border-brand'
            }`}
          >
            <span className="flex items-center gap-1.5 text-[15px] font-bold leading-none">
              {active && <IconCalendar size={14} className="text-brand-darkest" />}
              {y}
            </span>
            <span
              className={`text-[11.5px] font-semibold leading-tight ${
                active ? 'text-brand-darkest/90' : 'text-muted'
              }`}
            >
              {active ? `• ${subtitle}` : subtitle}
            </span>
          </button>
        );
      })}

      <button
        type="button"
        disabled={disabled}
        onClick={onAddSeason}
        className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-[14px] border border-dashed border-border-main bg-white px-3.5 py-2 text-[13px] font-semibold text-muted transition-colors hover:border-brand hover:text-brand-dark disabled:cursor-not-allowed disabled:opacity-50 ${
          isWide ? 'ml-auto min-h-[46px]' : 'min-h-[56px] flex-col gap-0.5 px-3'
        }`}
      >
        <IconPlus size={15} />
        <span>Додати сезон</span>
      </button>
    </div>
  );
}
