import { useRef } from 'react';
import { IconCheck, IconPlus } from '../../../components/AnalysisIcons/AnalysisIcons';
import { INPUT_CLASS } from './ui';

export default function CropQuickSelector({
  id,
  label,
  sublabel,
  cropsList = [],
  value,
  busy = false,
  quickCount = 6,
  showOtherButton = false,
  showStatusBadge = false,
  onChange,
}) {
  const selectRef = useRef(null);
  const currentValue = value != null ? String(value) : '';
  const quickCrops = cropsList.slice(0, quickCount);

  const handleSelectChange = (e) => {
    const raw = e.target.value;
    onChange(raw ? (Number(raw) || raw) : null);
  };

  const handleQuickClick = (cropId) => {
    const strId = String(cropId);
    if (currentValue === strId) {
      onChange(null);
    } else {
      onChange(Number(cropId) || cropId);
    }
  };

  const handleOtherClick = () => {
    const selectEl = selectRef.current;
    if (!selectEl) return;
    selectEl.focus();
    if (typeof selectEl.showPicker === 'function') {
      try {
        selectEl.showPicker();
      } catch {
        // Fallback to focus when showPicker is unavailable in the browser context
      }
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
      {(label || sublabel) && (
        <div>
          {label && (
            <label htmlFor={id} className="block text-[15px] font-bold text-brand-text">
              {label}
            </label>
          )}
          {sublabel && <p className="m-0 mt-0.5 text-[13px] text-muted">{sublabel}</p>}
        </div>
      )}

      <div className="relative">
        <select
          ref={selectRef}
          id={id}
          disabled={busy}
          value={currentValue}
          onChange={handleSelectChange}
          className={`${INPUT_CLASS} h-11 pr-8 text-[14px] disabled:cursor-not-allowed disabled:opacity-60`}
        >
          <option value="">Оберіть культуру зі списку…</option>
          {cropsList.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {quickCrops.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {quickCrops.map((c) => {
            const active = currentValue === String(c.id);
            return (
              <button
                key={c.id}
                type="button"
                disabled={busy}
                aria-pressed={active}
                onClick={() => handleQuickClick(c.id)}
                className={`inline-flex min-h-9 cursor-pointer items-center justify-center rounded-full border px-3 py-1 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  active
                    ? 'border-brand bg-brand-tint text-brand-dark'
                    : 'border-border-main bg-white text-brand-text hover:border-brand'
                }`}
              >
                {c.name}
              </button>
            );
          })}

          {showOtherButton && (
            <button
              type="button"
              disabled={busy}
              onClick={handleOtherClick}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border border-dashed border-border-main bg-white px-3 py-1 text-[13px] font-semibold text-muted transition-colors hover:border-brand hover:text-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
            >
              <IconPlus size={14} />
              <span>Інша культура…</span>
            </button>
          )}
        </div>
      )}

      {showStatusBadge && (
        <div className="pt-0.5">
          {currentValue ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#bbf7d0] bg-brand-tint px-2.5 py-1 text-[12px] font-semibold text-brand-dark">
              <IconCheck size={13} />
              <span>Культуру вказано</span>
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-border-main bg-surface-alt px-2.5 py-1 text-[12px] font-medium text-muted">
              Культуру не вказано
            </span>
          )}
        </div>
      )}
    </div>
  );
}
