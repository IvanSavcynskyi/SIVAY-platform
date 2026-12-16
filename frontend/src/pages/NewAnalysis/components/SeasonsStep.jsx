import { useEffect, useMemo, useRef, useState } from 'react';
import Button from '../../../components/Button/Button';
import GoogleMapView from '../../../components/GoogleMap/GoogleMapView';
import { DrawLineLayer, FieldBoundaryLayer, PlotsLayer } from '../../../components/GoogleMap/MapLayers';
import {
  IconArrowLeft,
  IconInfo,
  IconPencil,
  IconScissors,
  IconTrash,
} from '../../../components/AnalysisIcons/AnalysisIcons';
import { CROPS } from '../../../constants/crops';
import { listCrops } from '../../../services/cropsApi';
import { createSeason, saveCropRecord, saveSeasonLayout } from '../../../services/analysisApi';
import { formatHa, plotsWord } from '../../../utils/format';
import { pathBounds } from '../../../utils/geo';
import { MAX_PLOTS, mergePlots, movePlotVertex, removePlot, splitPlotsByLine, totalAreaHa, withColors } from '../lib/plots';
import CropQuickSelector from './CropQuickSelector';
import SeasonTabs from './SeasonTabs';
import { Chip, InfoNote, PlotBadge } from './ui';

const EDIT_TOOLS = [
  ['split', 'Лінією на карті'],
  ['boundaries', 'Редагувати межі'],
  ['merge', 'Об’єднати'],
  ['delete', 'Видалити'],
];
const NO_IDS = [];

const TOOL_HINTS = {
  split: 'Проведіть лінію для поділу поля або перетягніть маркери',
  boundaries: 'Перетягуйте точки меж між ділянками. Зовнішня межа поля незмінна.',
  merge: 'Оберіть на карті дві сусідні ділянки та натисніть «Об’єднати вибрані».',
  delete: 'Натисніть ділянку на карті або кнопку видалення у списку.',
};

function Legend() {
  return (
    <div className="rounded-xl bg-white/95 px-3 py-2 text-[12px] font-semibold text-brand-text shadow-[0_3px_5px_rgba(8,46,32,0.1)]">
      <div className="flex items-center gap-2"><span className="h-[3px] w-4 rounded bg-brand" />Межа поля</div>
      <div className="mt-1 flex items-center gap-2"><span className="h-3 w-4 rounded-sm bg-[#bfd4fb]" />Ділянки сезону</div>
    </div>
  );
}

function pctOfTotal(areaHa, total) {
  if (!Number.isFinite(areaHa) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.round((areaHa / total) * 100);
}

export default function SeasonsStep({ field, onFieldChange, onConfirm }) {
  const currentYear = new Date().getFullYear();

  const fieldSeasons = field?.seasons;
  const years = useMemo(() => {
    if (!fieldSeasons || typeof fieldSeasons !== 'object') return [];
    return Object.keys(fieldSeasons)
      .map(Number)
      .filter((year) => Number.isFinite(year) && year <= currentYear)
      .sort((a, b) => b - a);
  }, [fieldSeasons, currentYear]);

  const latestYear = years[0] ?? currentYear;
  const earliestYear = years.length > 0 ? years[years.length - 1] : currentYear;
  const targetSeasonYear = field?.seasons && currentYear in field.seasons ? currentYear : latestYear;

  const [activeYear, setActiveYear] = useState(() => latestYear);

  const effectiveYear =
    field?.seasons && activeYear in field.seasons
      ? activeYear
      : (latestYear in (field?.seasons || {}) ? latestYear : years[0]);

  const season = field?.seasons?.[effectiveYear] || null;
  const canEditLayout = Boolean(season);
  const [mode, setMode] = useState('view');
  const [cropsList, setCropsList] = useState(CROPS);

  useEffect(() => {
    let cancelled = false;
    listCrops()
      .then((list) => {
        if (!cancelled && Array.isArray(list) && list.length > 0) {
          setCropsList(list);
        }
      })
      .catch(() => {
        // Keep default list if server directory is temporarily unavailable
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const [editPlots, setEditPlots] = useState([]);
  const editPlotsRef = useRef([]);
  const [tool, setTool] = useState('split');
  const [mergeSel, setMergeSel] = useState(NO_IDS);
  const [newSeasonMode, setNewSeasonMode] = useState('single');
  const [newSeasonSourceYear, setNewSeasonSourceYear] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState(() => {
    const bounds = pathBounds(field?.boundary);
    return bounds ? { bounds } : null;
  });

  const editing = mode === 'edit';
  const seasonPlots = useMemo(
    () => (Array.isArray(season?.plots) ? season.plots.filter(Boolean) : []),
    [season]
  );
  const plots = useMemo(
    () => withColors(editing ? editPlots : seasonPlots),
    [editing, editPlots, seasonPlots]
  );

  const totalArea = useMemo(() => totalAreaHa(plots), [plots]);

  const setEdit = (next) => {
    editPlotsRef.current = next;
    setEditPlots(next);
  };
  const error = (text) => setNotice({ type: 'error', text });
  const info = (text) => setNotice({ type: 'info', text });
  const run = async (task) => {
    setBusy(true);
    try {
      await task();
    } catch (e) {
      error(e.message || 'Сталася помилка. Спробуйте ще раз.');
    } finally {
      setBusy(false);
    }
  };

  const selectYear = (year) => {
    setActiveYear(year);
    setMode('view');
    setNotice(null);
    const bounds = pathBounds(field?.boundary);
    if (bounds) {
      setFocus({ bounds });
    }
  };

  const handleSavePlotCrop = (plotId, cropVal) =>
    run(async () => {
      const updated = await saveCropRecord(field, effectiveYear, plotId, cropVal ?? null);
      onFieldChange(updated);
      setNotice(null);
    });

  const startEdit = (initialTool = 'split') => {
    setEdit(seasonPlots.map((p) => ({ ...p })));
    setTool(initialTool);
    setMergeSel(NO_IDS);
    setMode('edit');
    setNotice(null);
  };

  const cancelEdit = () => {
    setMode('view');
    setNotice(null);
  };

  const confirmEdit = () =>
    run(async () => {
      onFieldChange(await saveSeasonLayout(field, effectiveYear, editPlotsRef.current));
      setMode('view');
      info(`Поділ сезону ${effectiveYear} збережено.`);
    });

  const pickTool = (next) => {
    setTool(next);
    setMergeSel(NO_IDS);
    setNotice(null);
  };

  const handleSplit = (a, b) => {
    if (editPlotsRef.current.length >= MAX_PLOTS) {
      error(`Максимум ${MAX_PLOTS} ділянок.`);
      return;
    }
    const result = splitPlotsByLine(editPlotsRef.current, a, b);
    if (result.splitCount === 0) {
      error('Лінія не розділила жодної ділянки. Проведіть її через поле.');
      return;
    }
    setEdit(result.plots);
    setNotice(null);
  };

  const handleMerge = () => {
    const result = mergePlots(editPlotsRef.current, mergeSel[0], mergeSel[1]);
    if (result.error) return error(result.error);
    setEdit(result.plots);
    setMergeSel(NO_IDS);
    return setNotice(null);
  };

  const handleDelete = (id) => {
    const result = removePlot(editPlotsRef.current, id);
    if (result.error) return error(result.error);
    setEdit(result.plots);
    return setNotice(null);
  };

  const handlePlotClick = (id) => {
    if (!editing) return undefined;
    if (tool === 'delete') return handleDelete(id);
    if (tool === 'merge') {
      return setMergeSel((sel) =>
        sel.includes(id) ? sel.filter((s) => s !== id) : sel.length >= 2 ? [sel[1], id] : [...sel, id]
      );
    }
    return undefined;
  };

  const handleVertexMove = (oldPt, newPt) => {
    const result = movePlotVertex(editPlotsRef.current, field.boundary, oldPt, newPt);
    if (result.error) {
      error(result.error);
      return false;
    }
    setEdit(result.plots);
    return true;
  };

  const openNewSeason = () => {
    if (busy) return;
    setNotice(null);
    const yearWithSplit = years.find((y) => (fieldSeasons?.[y]?.plots?.length ?? 0) > 1);
    const defaultSource = yearWithSplit ?? earliestYear;
    setNewSeasonSourceYear(defaultSource);
    setNewSeasonMode(yearWithSplit ? 'copy' : 'single');
    setMode('newSeason');
  };

  const handleNewSeason = ({ openSplitAfter = false } = {}) => {
    if (busy) return;
    setNotice(null);
    return run(async () => {
      const targetYear = earliestYear - 1;
      const updated = await createSeason(field, {
        mode: newSeasonMode,
        year: targetYear,
        sourceYear: newSeasonMode === 'copy' ? newSeasonSourceYear : null,
      });
      onFieldChange(updated);
      setActiveYear(targetYear);
      if (openSplitAfter && newSeasonMode === 'single') {
        const createdPlots = updated?.seasons?.[targetYear]?.plots || [];
        setEdit(createdPlots.map((p) => ({ ...p })));
        setTool('split');
        setMergeSel(NO_IDS);
        setMode('edit');
        info(`Сезон ${targetYear} створено. Проведіть лінію на карті, щоб поділити поле.`);
      } else {
        setMode('view');
        info(`Сезон ${targetYear} створено.`);
      }
    });
  };

  const selectedIds = editing && tool === 'merge' ? mergeSel : NO_IDS;
  const interactive = editing && (tool === 'merge' || tool === 'delete');
  const isSinglePlot = mode === 'view' && plots.length <= 1;
  const isMultiPlot = mode === 'view' && plots.length > 1;
  const singlePlot = plots[0] || null;
  const availableEditTools = plots.length > 1 ? EDIT_TOOLS : EDIT_TOOLS.slice(0, 2);

  return (
    <div className="flex flex-col gap-4">
      {/* State 1: Single plot (Поле без поділу) */}
      {isSinglePlot && singlePlot && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,1fr)] xl:gap-7">
          <GoogleMapView
            className="h-[340px] md:h-[440px] xl:h-[500px]"
            focus={focus}
            badge="Межа поля — постійна"
            legend={<Legend />}
            ariaLabel={`Карта поля сезону ${effectiveYear}`}
          >
            <FieldBoundaryLayer path={field.boundary} showVertices />
            <PlotsLayer
              plots={plots}
              selectedIds={NO_IDS}
              interactive={false}
              getPlotLabel={() => `${field.name} · ${formatHa(singlePlot.areaHa)}`}
            />
          </GoogleMapView>

          <div className="flex min-w-0 flex-col justify-between gap-4">
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <span className="text-[14px] font-bold text-brand-text">Оберіть сезон</span>
                <SeasonTabs
                  years={years}
                  effectiveYear={effectiveYear}
                  currentYear={currentYear}
                  latestYear={latestYear}
                  fieldSeasons={fieldSeasons}
                  disabled={busy}
                  layout="compact"
                  onSelectYear={selectYear}
                  onAddSeason={openNewSeason}
                />
              </div>

              <CropQuickSelector
                id={`crop-select-${singlePlot.id}`}
                label={`Яка культура росла у ${effectiveYear} році?`}
                sublabel={`Вкажіть культуру для всього поля (${formatHa(singlePlot.areaHa)})`}
                cropsList={cropsList}
                value={singlePlot.cropId}
                busy={busy}
                quickCount={6}
                showOtherButton
                onChange={(cropVal) => handleSavePlotCrop(singlePlot.id, cropVal)}
              />

              {canEditLayout && (
                <div className="flex flex-col gap-3 rounded-2xl border border-border-main bg-surface-alt/60 p-4">
                  <div className="flex items-start gap-2.5">
                    <IconInfo size={18} className="mt-0.5 text-muted" />
                    <div className="min-w-0 flex-1">
                      <p className="m-0 text-[14px] font-bold text-brand-text">
                        Чи розділяли культури на цьому полі у {effectiveYear} році?
                      </p>
                      <p className="m-0 mt-1 text-[13px] leading-[1.45] text-muted">
                        Якщо на різних частинах поля росли різні культури, ви можете поділити поле на окремі ділянки.
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    className="w-full"
                    onClick={() => startEdit('split')}
                  >
                    <span className="inline-flex items-center gap-2">
                      <IconScissors size={16} />
                      <span>Поділити поле на ділянки</span>
                    </span>
                  </Button>
                </div>
              )}
            </div>

            {canEditLayout && (
              <Button
                className="h-[52px] w-full text-base"
                arrow
                disabled={busy}
                onClick={() => onConfirm(targetSeasonYear)}
              >
                Перейти до наступного кроку
              </Button>
            )}
          </div>
        </div>
      )}

      {/* State 2: Split / Edit mode (Режим поділу поля) */}
      {editing && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_380px] xl:gap-6">
          <GoogleMapView
            className="h-[380px] md:h-[480px] xl:h-[540px]"
            focus={focus}
            badge="Межа поля — незмінна"
            topCenter={
              <div className="inline-flex items-center gap-2 rounded-xl bg-brand-darkest/90 px-3.5 py-2 text-[12.5px] font-semibold text-white shadow-md">
                <IconScissors size={15} className="text-brand" />
                <span>{TOOL_HINTS[tool]}</span>
              </div>
            }
            bottomRightAction={
              <Button variant="secondary" size="sm" disabled={busy} onClick={cancelEdit}>
                Скасувати поділ
              </Button>
            }
            ariaLabel={`Карта поділу поля для сезону ${effectiveYear}`}
          >
            <FieldBoundaryLayer path={field.boundary} showVertices />
            <PlotsLayer
              plots={plots}
              selectedIds={selectedIds}
              interactive={interactive}
              editable={tool === 'boundaries'}
              getPlotLabel={(p) => `Ділянка ${p.label} · ${formatHa(p.areaHa)}`}
              onPlotClick={handlePlotClick}
              onVertexMove={handleVertexMove}
              onStructureChange={() => error('Додавати чи видаляти точки не можна — лише переміщувати наявні.')}
            />
            {tool === 'split' && <DrawLineLayer onComplete={handleSplit} />}
          </GoogleMapView>

          <div className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-border-main bg-white p-4">
            <div className="flex flex-col gap-3.5">
              <div>
                <h3 className="m-0 text-[17px] font-bold text-brand-text">
                  Поділ поля {field.name} на ділянки
                </h3>
                <p className="m-0 mt-0.5 text-[13.5px] text-muted">
                  Сезон {effectiveYear} · Загальна площа {formatHa(totalArea)}
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5 rounded-xl bg-surface-alt p-1" role="toolbar" aria-label="Інструменти поділу">
                {availableEditTools.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={tool === id}
                    onClick={() => pickTool(id)}
                    className={`flex-1 cursor-pointer rounded-[9px] px-2.5 py-2 text-[12.5px] font-semibold whitespace-nowrap transition-colors ${
                      tool === id
                        ? 'bg-white text-brand-dark shadow-xs'
                        : 'text-muted hover:text-brand-text'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {plots.map((p) => {
                  const pct = pctOfTotal(p.areaHa, totalArea);
                  const isMergeSelected = mergeSel.includes(p.id);
                  return (
                    <li
                      key={p.id ?? p.label}
                      className="flex min-h-[56px] items-center gap-3 rounded-[14px] border-2 px-3.5 py-2 transition-colors"
                      style={{
                        borderColor: isMergeSelected ? '#052f23' : p.color,
                        backgroundColor: `${p.color}12`,
                      }}
                    >
                      <PlotBadge label={p.label} />
                      <div className="min-w-0 flex-1">
                        <div className="text-[14.5px] font-bold text-brand-text">
                          Ділянка {p.label}
                        </div>
                        <div className="text-[13px] text-muted">
                          Площа: {formatHa(p.areaHa)} ({pct}%)
                        </div>
                      </div>
                      {tool === 'merge' ? (
                        <Chip
                          active={isMergeSelected}
                          className="min-h-8 px-2.5 text-[12px]"
                          onClick={() => handlePlotClick(p.id)}
                        >
                          {isMergeSelected ? 'Обрано' : 'Обрати'}
                        </Chip>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(p.cropId) || plots.length <= 1}
                          title={
                            p.cropId
                              ? 'Видалення недоступне для ділянок із записом культури'
                              : plots.length <= 1
                                ? 'У сезоні має лишитися хоча б одна ділянка'
                                : `Видалити ділянку ${p.label}`
                          }
                          aria-label={`Видалити ділянку ${p.label}`}
                          className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-border-main bg-white text-muted transition-colors hover:border-danger hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
                          onClick={() => handleDelete(p.id)}
                        >
                          <IconTrash size={15} />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>

              {plots.some((p) => p.cropId) && (
                <p className="m-0 text-[12.5px] text-muted">
                  Видалення недоступне для ділянок із записом культури ({plots.filter((p) => p.cropId).map((p) => p.label).join(', ')}).
                </p>
              )}

              {tool === 'merge' && (
                <Button variant="secondary" size="sm" disabled={mergeSel.length !== 2} onClick={handleMerge}>
                  Об’єднати вибрані
                </Button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <Button variant="secondary" size="sm" disabled={busy} onClick={cancelEdit}>
                <span className="inline-flex items-center gap-1.5">
                  <IconArrowLeft size={15} />
                  <span>Скасувати</span>
                </span>
              </Button>
              <Button size="sm" disabled={busy} onClick={confirmEdit}>
                {busy ? 'Зберігаємо…' : 'Підтвердити поділ'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* State 3: Multi-plot view (Поле після поділу) — aligned 2-column rows */}
      {isMultiPlot && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-2">
              <span className="text-[14px] font-bold text-brand-text">Оберіть сезон</span>
              <SeasonTabs
                years={years}
                effectiveYear={effectiveYear}
                currentYear={currentYear}
                latestYear={latestYear}
                fieldSeasons={fieldSeasons}
                disabled={busy}
                layout="compact"
                onSelectYear={selectYear}
                onAddSeason={openNewSeason}
              />
            </div>
            <p className="m-0 text-[13.5px] font-semibold text-muted">
              Поле розділено на {plots.length} {plotsWord(plots.length)} у {effectiveYear} році
            </p>
          </div>

          {plots.map((p) => {
            const pct = pctOfTotal(p.areaHa, totalArea);
            return (
              <div
                key={p.id ?? p.label}
                className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,1fr)] xl:gap-7"
              >
                <div
                  className="flex min-w-0 flex-col gap-2.5 rounded-2xl border border-border-main bg-white p-3 shadow-card"
                  style={{ borderLeftWidth: '4px', borderLeftColor: p.color }}
                >
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <div className="flex items-center gap-2">
                      <PlotBadge label={p.label} size="sm" />
                      <span className="text-[14.5px] font-bold text-brand-text">
                        Ділянка {p.label}
                      </span>
                    </div>
                    <span className="text-[13px] font-semibold text-muted">
                      {formatHa(p.areaHa)} ({pct}% поля)
                    </span>
                  </div>

                  <GoogleMapView
                    compact
                    className="min-h-[170px] flex-1 md:min-h-[190px]"
                    focus={focus}
                    badge={
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{ background: p.color }}
                          aria-hidden="true"
                        />
                        <span>Ділянка {p.label} · {formatHa(p.areaHa)}</span>
                      </span>
                    }
                    ariaLabel={`Карта ділянки ${p.label} сезону ${effectiveYear}`}
                  >
                    <FieldBoundaryLayer path={field.boundary} />
                    <PlotsLayer
                      plots={plots}
                      selectedIds={[p.id]}
                      dimUnselected
                      showLabels={false}
                    />
                  </GoogleMapView>
                </div>

                <div
                  className="flex min-w-0 flex-col gap-2.5 rounded-2xl border border-border-main bg-white p-3.5"
                  style={{ borderLeftWidth: '4px', borderLeftColor: p.color }}
                >
                  <div className="flex items-center gap-2">
                    <PlotBadge label={p.label} size="sm" />
                    <span className="text-[14px] font-bold text-brand-text">
                      Ділянка {p.label} · {formatHa(p.areaHa)} ({pct}%)
                    </span>
                  </div>

                  <CropQuickSelector
                    id={`crop-select-${p.id}`}
                    label={`Культура у ${effectiveYear} році`}
                    cropsList={cropsList}
                    value={p.cropId}
                    busy={busy}
                    quickCount={4}
                    showOtherButton
                    showStatusBadge
                    onChange={(cropVal) => handleSavePlotCrop(p.id, cropVal)}
                  />
                </div>
              </div>
            );
          })}

          {canEditLayout && (
            <div className="mx-auto grid w-full max-w-[760px] grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
              <Button variant="secondary" className="h-[52px] w-full text-base" disabled={busy} onClick={() => startEdit('split')}>
                <span className="inline-flex items-center gap-1.5">
                  <IconPencil size={16} />
                  <span>Редагувати поділ</span>
                </span>
              </Button>
              <Button
                className="h-[52px] w-full text-base"
                arrow
                disabled={busy}
                onClick={() => onConfirm(targetSeasonYear)}
              >
                Перейти до наступного кроку
              </Button>
            </div>
          )}
        </div>
      )}

      {/* State 4: New previous season picker */}
      {mode === 'newSeason' && (
        <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4 rounded-2xl border border-border-main bg-white p-5 shadow-card">
          <div>
            <h3 className="m-0 text-[18px] font-bold text-brand-text">
              Додати попередній сезон · {earliestYear - 1}
            </h3>
            <p className="m-0 mt-1 text-[13.5px] leading-[1.5] text-muted">
              Оберіть, як сформувати ділянки для {earliestYear - 1} року. Попередні та наступні сезони не зміняться.
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors ${
                newSeasonMode === 'copy'
                  ? 'border-brand bg-brand-tint'
                  : 'border-border-main bg-white hover:border-brand/50'
              }`}
            >
              <input
                type="radio"
                name="new-season-mode"
                className="mt-1 h-4 w-4 accent-[#19c463]"
                checked={newSeasonMode === 'copy'}
                onChange={() => setNewSeasonMode('copy')}
              />
              <div className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold text-brand-text">
                  Обрати розбивку з іншого року
                </span>
                <span className="mt-0.5 block text-[13px] leading-[1.45] text-muted">
                  Скопіювати контури ділянок із уже збереженого сезону (без культур).
                </span>

                {newSeasonMode === 'copy' && years.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {years.map((y) => {
                      const count = Array.isArray(fieldSeasons?.[y]?.plots) ? fieldSeasons[y].plots.length : 1;
                      const selectedSource = Number(newSeasonSourceYear) === y;
                      return (
                        <Chip
                          key={y}
                          active={selectedSource}
                          className="min-h-9 px-3 text-[13px]"
                          onClick={(e) => {
                            e.preventDefault();
                            setNewSeasonSourceYear(y);
                          }}
                        >
                          {y} · {count} {plotsWord(count)}
                        </Chip>
                      );
                    })}
                  </div>
                )}
              </div>
            </label>

            <label
              className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors ${
                newSeasonMode === 'single'
                  ? 'border-brand bg-brand-tint'
                  : 'border-border-main bg-white hover:border-brand/50'
              }`}
            >
              <input
                type="radio"
                name="new-season-mode"
                className="mt-1 h-4 w-4 accent-[#19c463]"
                checked={newSeasonMode === 'single'}
                onChange={() => setNewSeasonMode('single')}
              />
              <div className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold text-brand-text">
                  Самостійно розбити ділянку (одне поле)
                </span>
                <span className="mt-0.5 block text-[13px] leading-[1.45] text-muted">
                  Створити сезон з одним цілим полем — ви зможете одразу поділити його на ділянки або вказати одну культуру.
                </span>
              </div>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => {
                setMode('view');
                setNotice(null);
              }}
            >
              Скасувати
            </Button>
            {newSeasonMode === 'single' && (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => handleNewSeason({ openSplitAfter: true })}
              >
                Створити й розбити
              </Button>
            )}
            <Button size="sm" disabled={busy} onClick={() => handleNewSeason({ openSplitAfter: false })}>
              {busy ? 'Створюємо…' : `Створити сезон ${earliestYear - 1}`}
            </Button>
          </div>
        </div>
      )}

      {notice && <InfoNote tone={notice.type === 'error' ? 'error' : 'info'}>{notice.text}</InfoNote>}
    </div>
  );
}
