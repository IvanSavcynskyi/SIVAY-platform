import { useEffect, useId, useMemo, useState } from 'react';
import Button from '../../../components/Button/Button';
import { IconCheck, IconSearch, IconShield } from '../../../components/AnalysisIcons/AnalysisIcons';
import { CROPS } from '../../../constants/crops';
import { filterModelSupportedCrops, listCrops } from '../../../services/cropsApi';
import { listCropProposals, proposeCrop } from '../../../services/analysisApi';
import { formatHa } from '../../../utils/format';
import { Chip, INPUT_CLASS, InfoNote, LinkButton } from './ui';

const SEASON_PERIOD_OPTIONS = [
  { id: 'winter', label: 'Озимі' },
  { id: 'spring', label: 'Ярі' },
  { id: 'summer', label: 'Літні' },
];

export default function CropsStep({
  field,
  season,
  selectedIds,
  onChange,
  targetHarvestYear,
  onTargetHarvestYearChange,
  seasonPeriods = ['winter', 'spring', 'summer'],
  onSeasonPeriodsChange,
  management = { inputLevel: 'high', irrigation: 'none' },
  onManagementChange,
  targetPlotIds = null,
  onTargetPlotIdsChange,
  onBack,
  onEditSeason,
  onSubmit,
  submitting,
  result,
}) {
  const ids = useId();
  const [query, setQuery] = useState('');
  const [proposalOpen, setProposalOpen] = useState(false);
  const [proposalName, setProposalName] = useState('');
  const [proposalError, setProposalError] = useState('');
  const [proposals, setProposals] = useState([]);
  const [cropsList, setCropsList] = useState(field?.isDemo ? CROPS : []);
  const [loadingCrops, setLoadingCrops] = useState(!field?.isDemo);
  const [cropsError, setCropsError] = useState('');

  useEffect(() => {
    let cancelled = false;
    listCrops()
      .then((list) => {
        if (!cancelled) {
          setCropsList(Array.isArray(list) ? list : []);
          setCropsError('');
        }
      })
      .catch((error) => {
        if (!cancelled) {
          if (field?.isDemo) {
            setCropsList(CROPS);
          } else {
            setCropsList([]);
            setCropsError(error?.message || 'Не вдалося завантажити довідник культур із сервера.');
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCrops(false);
      });
    return () => {
      cancelled = true;
    };
  }, [field?.isDemo]);

  const retryLoadCrops = () => {
    setLoadingCrops(true);
    setCropsError('');
    listCrops({ forceRefresh: true })
      .then((list) => {
        setCropsList(Array.isArray(list) ? list : []);
      })
      .catch((error) => {
        setCropsList([]);
        setCropsError(error?.message || 'Не вдалося завантажити довідник культур із сервера.');
      })
      .finally(() => {
        setLoadingCrops(false);
      });
  };

  useEffect(() => {
    let cancelled = false;
    listCropProposals()
      .then((list) => {
        if (!cancelled && Array.isArray(list)) setProposals(list);
      })
      .catch(() => {
        if (!cancelled) setProposals([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const modelCrops = useMemo(() => filterModelSupportedCrops(cropsList), [cropsList]);
  const unsupportedCount = Math.max(0, cropsList.length - modelCrops.length);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? modelCrops.filter((c) => c.name.toLowerCase().includes(q) || c.group.toLowerCase().includes(q)) : modelCrops;
  }, [query, modelCrops]);

  const toggle = (id) => onChange(selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);

  const submitProposal = async () => {
    const name = proposalName.trim();
    if (name.length < 2) {
      setProposalError('Вкажіть назву культури.');
      return;
    }
    if (cropsList.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      setProposalError('Така культура вже є у списку.');
      return;
    }
    try {
      const created = await proposeCrop(name);
      setProposals((list) => [...list, created]);
      setProposalName('');
      setProposalError('');
      setProposalOpen(false);
    } catch (e) {
      setProposalError(e.message || 'Не вдалося надіслати пропозицію.');
    }
  };

  const seasonPlots = Array.isArray(season?.plots) ? season.plots.filter(Boolean) : [];
  const labels = seasonPlots.map((p) => p.label).join(', ');
  const activePlotIds = Array.isArray(targetPlotIds) && targetPlotIds.length > 0 ? targetPlotIds : seasonPlots.map((p) => p.id);
  const currentYear = new Date().getFullYear();
  const resolvedHarvestYear = targetHarvestYear ?? currentYear + 1;
  const harvestYearOptions = [currentYear, currentYear + 1, currentYear + 2];

  const togglePeriod = (periodId) => {
    if (!onSeasonPeriodsChange) return;
    if (seasonPeriods.includes(periodId)) {
      if (seasonPeriods.length <= 1) return;
      onSeasonPeriodsChange(seasonPeriods.filter((p) => p !== periodId));
    } else {
      onSeasonPeriodsChange([...seasonPeriods, periodId]);
    }
  };

  const togglePlot = (plotId) => {
    if (!onTargetPlotIdsChange) return;
    if (activePlotIds.some((id) => String(id) === String(plotId))) {
      if (activePlotIds.length <= 1) return;
      onTargetPlotIdsChange(activePlotIds.filter((id) => String(id) !== String(plotId)));
    } else {
      onTargetPlotIdsChange([...activePlotIds, plotId]);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-2xl bg-surface-panel px-4 py-3.5 md:px-5">
        {[
          ['Поле', `${field?.name || 'Поле'} · ${formatHa(field?.areaHa)}`],
          ['Сезон', String(season?.year ?? currentYear)],
          ['Ділянки', `${seasonPlots.length} — ${labels || '—'}`],
        ].map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[11px] font-bold tracking-[0.6px] text-muted uppercase">{label}</span>
            <span className="text-[14px] font-bold text-brand-text">{value}</span>
          </div>
        ))}
        <LinkButton className="ml-auto min-h-10" onClick={onEditSeason}>Змінити</LinkButton>
      </div>

      <div className="grid gap-3 rounded-2xl border border-border-soft bg-white p-4 md:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] font-bold tracking-[0.4px] text-muted uppercase">Рік урожаю</span>
          <div className="flex flex-wrap gap-1.5">
            {harvestYearOptions.map((y) => (
              <Chip
                key={y}
                active={resolvedHarvestYear === y}
                disabled={submitting}
                className="min-h-9 px-3 text-[13px]"
                onClick={() => onTargetHarvestYearChange?.(y)}
              >
                {y}
              </Chip>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] font-bold tracking-[0.4px] text-muted uppercase">Періоди посіву</span>
          <div className="flex flex-wrap gap-1.5">
            {SEASON_PERIOD_OPTIONS.map((opt) => (
              <Chip
                key={opt.id}
                active={seasonPeriods.includes(opt.id)}
                disabled={submitting}
                className="min-h-9 px-3 text-[13px]"
                onClick={() => togglePeriod(opt.id)}
              >
                {opt.label}
              </Chip>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] font-bold tracking-[0.4px] text-muted uppercase">Технологія та зрошення</span>
          <div className="flex flex-wrap gap-1.5">
            <Chip
              active={management.inputLevel === 'high'}
              disabled={submitting}
              className="min-h-9 px-3 text-[13px]"
              onClick={() => onManagementChange?.({ ...management, inputLevel: management.inputLevel === 'high' ? 'low' : 'high' })}
            >
              {management.inputLevel === 'high' ? 'Інтенсивна' : 'Базова'}
            </Chip>
            <Chip
              active={management.irrigation === 'irrigated'}
              disabled={submitting}
              className="min-h-9 px-3 text-[13px]"
              onClick={() => onManagementChange?.({ ...management, irrigation: management.irrigation === 'irrigated' ? 'none' : 'irrigated' })}
            >
              {management.irrigation === 'irrigated' ? 'Зі зрошенням' : 'Без зрошення'}
            </Chip>
          </div>
        </div>

        {seasonPlots.length > 1 && (
          <div className="flex flex-col gap-1.5 border-t border-border-soft pt-3 md:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] font-bold tracking-[0.4px] text-muted uppercase">
                Ділянки для аналізу ({activePlotIds.length} з {seasonPlots.length})
              </span>
              <span className="text-[12px] text-muted">Модель розраховує рекомендації окремо для кожної вибраної ділянки.</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {seasonPlots.map((p) => (
                <Chip
                  key={p.id}
                  active={activePlotIds.some((id) => String(id) === String(p.id))}
                  disabled={submitting}
                  className="min-h-9 px-3 text-[13px]"
                  onClick={() => togglePlot(p.id)}
                >
                  Ділянка {p.label} · {formatHa(p.areaHa)}
                </Chip>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-7">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex h-[52px] items-center gap-2.5 rounded-[14px] border-[1.5px] border-border-main bg-white px-4 focus-within:border-brand">
            <IconSearch size={18} className="text-muted" />
            <label htmlFor={`${ids}-q`} className="sr-only">Пошук культури</label>
            <input id={`${ids}-q`} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Пошук культури" className="min-w-0 flex-1 bg-transparent text-[15px] text-brand-text placeholder:text-muted" />
          </div>

          {loadingCrops ? (
            <p className="m-0 rounded-[14px] border border-border-soft p-4 text-[14px] text-muted" role="status">Завантажуємо довідник культур…</p>
          ) : cropsError ? (
            <InfoNote tone="error">
              <div className="flex flex-col gap-2">
                <span>{cropsError}</span>
                <Button variant="secondary" size="sm" className="self-start" onClick={retryLoadCrops}>Спробувати знову</Button>
              </div>
            </InfoNote>
          ) : filtered.length === 0 ? (
            <p className="m-0 rounded-[14px] border border-border-soft p-4 text-[14px] text-muted" role="status">Нічого не знайдено. Запропонуйте власну культуру.</p>
          ) : (
            <ul className="m-0 list-none overflow-hidden rounded-[14px] border border-border-soft bg-white p-0" aria-label="Культури">
              {filtered.map((crop) => {
                const checked = selectedIds.includes(crop.id);
                return (
                  <li key={crop.id} className="border-b border-border-soft last:border-b-0">
                    <label className={`flex min-h-[52px] cursor-pointer items-center gap-3 px-4 py-2 ${checked ? 'bg-brand-tint' : 'bg-white hover:bg-brand-tint'}`}>
                      <input type="checkbox" className="peer sr-only" checked={checked} onChange={() => toggle(crop.id)} />
                      <span className={`grid h-[22px] w-[22px] shrink-0 place-items-center rounded-md border-2 text-white peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand/55 ${checked ? 'border-brand bg-brand' : 'border-border-main bg-white'}`}>
                        {checked && <IconCheck size={14} />}
                      </span>
                      <span className="flex-1 text-[15px] font-semibold text-brand-text">{crop.name}</span>
                      <span className="text-[13px] text-muted">{crop.group}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          {unsupportedCount > 0 && !loadingCrops && !cropsError && (
            <p className="m-0 text-[12.5px] text-muted">
              Показано {modelCrops.length} культур, які підтримує ML-модель (ще {unsupportedCount} з довідника доступні лише для історії посівів на кроці 2).
            </p>
          )}
        </div>

        <aside className="flex h-fit flex-col gap-3 rounded-2xl border border-[#bbf7d0] bg-brand-tint p-4">
          <div>
            <h3 className="m-0 text-[15px] font-bold text-brand-text">Не знайшли потрібну культуру?</h3>
            <p className="m-0 mt-1 text-[13px] leading-[1.5] text-muted">Запропонуйте свою. Вона з’явиться у списку лише після підтвердження адміністратором.</p>
          </div>
          {proposalOpen ? (
            <div className="flex flex-col gap-2">
              <label htmlFor={`${ids}-p`} className="text-[13px] font-semibold text-brand-text">Назва культури</label>
              <input id={`${ids}-p`} value={proposalName} onChange={(e) => setProposalName(e.target.value)} maxLength={60} className={INPUT_CLASS} />
              {proposalError && <p className="m-0 text-[13px] text-danger" role="alert">{proposalError}</p>}
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" size="sm" onClick={() => setProposalOpen(false)}>Скасувати</Button>
                <Button size="sm" onClick={submitProposal}>Надіслати</Button>
              </div>
            </div>
          ) : (
            <Button variant="secondary" size="sm" className="w-full" onClick={() => setProposalOpen(true)}>Запропонувати власну культуру</Button>
          )}
          {proposals.length > 0 && (
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {proposals.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 rounded-[10px] bg-white px-3 py-2 text-[13px]">
                  <span className="truncate font-semibold text-brand-text">{p.name}</span>
                  <span className="shrink-0 text-muted">Очікує підтвердження</span>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>

      {result && (
        <InfoNote tone={result.failedPlots?.length ? 'warning' : 'info'}>
          {result.isDemo ? (
            <>
              <strong>Демо-режим: дані підготовлено до аналізу (сезон {result.payload?.previousSeasonYear} → врожай {result.payload?.targetHarvestYear}).</strong>
              <br />
              {result.message}
            </>
          ) : (
            <div className="flex flex-col gap-2">
              <strong>
                Рекомендації отримано (сезон {result.payload?.previousSeasonYear} → врожай {result.payload?.targetHarvestYear}, ділянок: {result.plotResults?.length ?? 1}).
              </strong>
              {Array.isArray(result.plotResults) && result.plotResults.map((pr) => (
                <div key={pr.plotId} className="rounded-lg bg-white/70 px-3 py-2 text-[13px]">
                  <span className="font-semibold text-brand-text">Ділянка {pr.plotLabel}: </span>
                  {pr.error ? (
                    <span className="text-danger">{pr.error}</span>
                  ) : pr.response?.results?.length > 0 ? (
                    <span>
                      {pr.response.results
                        .slice(0, 3)
                        .map((item) => `${item.rank}. ${item.name_uk || item.crop_id}`)
                        .join(' · ')}
                    </span>
                  ) : (
                    <span>{pr.response?.message || `Статус: ${pr.status}`}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </InfoNote>
      )}

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <Button variant="secondary" className="w-full md:w-auto" disabled={submitting} onClick={onBack}>Назад до кроку 2</Button>
          <p className="m-0 flex items-center gap-2 text-[13px] text-muted"><IconShield size={16} className="text-brand-dark" />Дані поля використовуються лише для цього розрахунку.</p>
        </div>
        <Button className="w-full md:w-auto" arrow disabled={selectedIds.length === 0 || activePlotIds.length === 0 || submitting} onClick={onSubmit}>
          {submitting ? 'Виконуємо аналіз…' : selectedIds.length ? `Перейти до аналізу (${selectedIds.length})` : 'Оберіть культури'}
        </Button>
      </div>
    </div>
  );
}
