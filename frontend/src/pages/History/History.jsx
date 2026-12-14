import { useCallback, useEffect, useMemo, useState } from 'react';
import AppLink from '../../components/AppLink/AppLink';
import Button from '../../components/Button/Button';
import Icon from '../../components/Icon/Icon';
import { useAuthModal } from '../../components/AuthModal/useAuthModal';
import { useAuth } from '../../context/useAuth';
import { getAnalysisMetadata, listAnalyses } from '../../services/analysisApi';
import { listFields } from '../../services/fieldsApi';
import { formatDateUk, MISSING_LABEL } from '../AnalysisResults/lib/normalizeAnalysis';
import { InfoNote } from '../NewAnalysis/components/ui';
import {
  buildFieldFilterOptions,
  formatDateTimeUk,
  getAnalysisStatusMeta,
  HISTORY_PAGE_SIZE,
  paginateHistorySlice,
  readInitialFieldIdFromSearch,
  resolveFieldName,
  sortAnalysesByDate,
  STATUS_BADGE_CLASSES,
} from './lib/historyHelpers';

export default function History() {
  const { isAuthenticated, isLoading } = useAuth();
  const { openAuth } = useAuthModal();

  const [analyses, setAnalyses] = useState([]);
  const [fields, setFields] = useState([]);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [page, setPage] = useState(0);
  const [selectedFieldId, setSelectedFieldId] = useState(() =>
    typeof window !== 'undefined' ? readInitialFieldIdFromSearch(window.location.search) : ''
  );
  const [sortOrder, setSortOrder] = useState('date-desc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const [expandedId, setExpandedId] = useState(null);
  const [metadataById, setMetadataById] = useState({});
  const [metadataLoadingId, setMetadataLoadingId] = useState(null);
  const [metadataErrorById, setMetadataErrorById] = useState({});

  const reload = useCallback(() => {
    setLoading(true);
    setError('');
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (isLoading || !isAuthenticated) {
      return undefined;
    }
    let cancelled = false;
    listFields()
      .then((list) => {
        if (!cancelled) {
          setFields(Array.isArray(list) ? list : []);
        }
      })
      .catch(() => {
        // Поля потрібні лише для назв у фільтрі; помилку списку аналізів обробляємо окремо
      });
    return () => {
      cancelled = true;
    };
  }, [isLoading, isAuthenticated]);

  useEffect(() => {
    if (isLoading || !isAuthenticated) {
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setError('');

    listAnalyses({
      fieldId: selectedFieldId ? Number(selectedFieldId) : null,
      limit: HISTORY_PAGE_SIZE + 1,
      offset: page * HISTORY_PAGE_SIZE,
    })
      .then((rawList) => {
        if (cancelled) return;
        const { items, hasNextPage: next } = paginateHistorySlice(rawList, HISTORY_PAGE_SIZE);
        setAnalyses(items);
        setHasNextPage(next);
        setError('');
      })
      .catch((err) => {
        if (!cancelled) {
          setAnalyses([]);
          setHasNextPage(false);
          setError(err?.message || 'Не вдалося завантажити історію аналізів.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isLoading, isAuthenticated, selectedFieldId, page, reloadTick]);

  const fieldsById = useMemo(() => {
    const map = new Map();
    fields.forEach((field) => {
      if (field?.id != null) {
        map.set(String(field.id), field);
      }
    });
    return map;
  }, [fields]);

  const fieldOptions = useMemo(
    () => buildFieldFilterOptions(fields, analyses),
    [fields, analyses]
  );

  const visibleAnalyses = useMemo(
    () => sortAnalysesByDate(analyses, sortOrder),
    [analyses, sortOrder]
  );

  const selectedFieldName = useMemo(() => {
    if (!selectedFieldId) return 'Усі поля';
    return fieldOptions.find((o) => o.id === selectedFieldId)?.name || `Поле #${selectedFieldId}`;
  }, [selectedFieldId, fieldOptions]);

  const handleFieldFilterChange = (event) => {
    setSelectedFieldId(event.target.value);
    setPage(0);
    setExpandedId(null);
  };

  const handleToggleMetadata = async (analysisId) => {
    const key = String(analysisId);
    if (expandedId === key) {
      setExpandedId(null);
      return;
    }
    setExpandedId(key);

    if (metadataById[key] || metadataLoadingId === key) {
      return;
    }

    setMetadataLoadingId(key);
    setMetadataErrorById((prev) => ({ ...prev, [key]: '' }));
    try {
      const meta = await getAnalysisMetadata(analysisId);
      setMetadataById((prev) => ({ ...prev, [key]: meta }));
    } catch (err) {
      setMetadataErrorById((prev) => ({
        ...prev,
        [key]: err?.message || 'Не вдалося завантажити метадані аналізу.',
      }));
    } finally {
      setMetadataLoadingId((prev) => (prev === key ? null : prev));
    }
  };

  if (isLoading) {
    return (
      <main className="mx-auto w-full max-w-[1440px] px-4 py-12 md:px-8 xl:px-20">
        <p className="m-0 text-[15px] text-muted">Перевіряємо авторизацію…</p>
      </main>
    );
  }

  if (!isAuthenticated) {
    return (
      <main className="mx-auto max-w-[720px] px-4 py-16 text-center">
        <h1 className="m-0 text-[28px] font-bold text-brand-text md:text-[34px]">Історія аналізів</h1>
        <p className="m-0 mt-3 text-[16px] text-muted">
          Увійдіть або зареєструйтеся, щоб переглядати збережені аналізи полів та їхні результати.
        </p>
        <div className="mt-6 flex justify-center">
          <Button size="sm" onClick={() => openAuth('signin')}>
            Увійти в акаунт
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[1440px] px-4 pt-6 pb-12 md:px-8 md:pt-9 xl:px-20 xl:pt-[42px] xl:pb-14">
      <header className="mb-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="m-0 text-[13px] font-bold tracking-[0.4px] text-brand-dark uppercase">
              Журнал запусків
            </p>
            <h1 className="m-0 mt-1 text-[32px] leading-[1.14] font-bold text-brand-text md:text-[42px]">
              Історія аналізів
            </h1>
            <p className="m-0 mt-1.5 max-w-[700px] text-[15px] leading-[1.55] text-muted md:text-[17px]">
              Переглядайте попередні запуски аналізів, фільтруйте за полем та відкривайте збережені рекомендації.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              size="sm"
              href={selectedFieldId ? `/analysis/new?fieldId=${encodeURIComponent(selectedFieldId)}` : '/analysis/new'}
            >
              Новий аналіз
            </Button>
          </div>
        </div>

        <dl className="m-0 grid grid-cols-2 gap-3 rounded-2xl bg-surface-panel p-4 sm:grid-cols-3 sm:w-fit sm:min-w-[440px] sm:gap-8 sm:px-6">
          <div>
            <dt className="text-[11px] font-bold tracking-[0.5px] text-muted uppercase">
              На сторінці
            </dt>
            <dd className="m-0 mt-0.5 text-[22px] font-bold text-brand-text">
              {loading ? '—' : visibleAnalyses.length}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold tracking-[0.5px] text-muted uppercase">
              Сторінка
            </dt>
            <dd className="m-0 mt-0.5 text-[22px] font-bold text-brand-dark">
              {page + 1}
            </dd>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <dt className="text-[11px] font-bold tracking-[0.5px] text-muted uppercase">
              Фільтр поля
            </dt>
            <dd className="m-0 mt-0.5 truncate text-[16px] font-bold text-brand-text" title={selectedFieldName}>
              {selectedFieldName}
            </dd>
          </div>
        </dl>
      </header>

      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-border-soft bg-white p-3.5 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
          <label htmlFor="history-field-filter" className="text-[13px] font-semibold text-muted">
            Поле:
          </label>
          <select
            id="history-field-filter"
            value={selectedFieldId}
            onChange={handleFieldFilterChange}
            className="h-11 rounded-xl border-[1.5px] border-border-main bg-white px-3 text-[14px] font-semibold text-brand-text focus:border-brand"
          >
            <option value="">Усі поля</option>
            {fieldOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="history-sort" className="text-[13px] font-semibold text-muted">
            Сортування:
          </label>
          <select
            id="history-sort"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            className="h-11 rounded-xl border-[1.5px] border-border-main bg-white px-3 text-[14px] font-semibold text-brand-text focus:border-brand"
          >
            <option value="date-desc">Спочатку новіші</option>
            <option value="date-asc">Спочатку старіші</option>
          </select>

          <Button variant="secondary" size="sm" onClick={reload} disabled={loading}>
            Оновити
          </Button>
        </div>
      </div>

      {error && (
        <div className="mb-6 flex flex-col gap-3">
          <InfoNote tone="error">
            <strong>Помилка завантаження:</strong> {error}
          </InfoNote>
          <div>
            <Button variant="secondary" size="sm" onClick={reload}>
              Повторити завантаження
            </Button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-56 animate-pulse rounded-3xl border border-border-soft bg-surface-alt" />
          ))}
        </div>
      ) : !error && visibleAnalyses.length === 0 ? (
        <section className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-border-main bg-white p-10 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-tint text-brand-dark">
            <Icon name="clock" size={24} />
          </span>
          <h2 className="m-0 text-[20px] font-bold text-brand-text">
            {selectedFieldId ? 'Для обраного поля аналізів ще немає' : 'Історія аналізів порожня'}
          </h2>
          <p className="m-0 max-w-[440px] text-[15px] text-muted">
            {selectedFieldId
              ? 'Запустіть новий аналіз для цього поля або скиньте фільтр, щоб переглянути інші записи.'
              : 'Запустіть перший аналіз для одного з ваших полів, щоб побачити збережені рекомендації тут.'}
          </p>
          <div className="mt-1 flex flex-wrap justify-center gap-2.5">
            {selectedFieldId && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSelectedFieldId('');
                  setPage(0);
                }}
              >
                Показати всі поля
              </Button>
            )}
            <Button
              size="sm"
              href={selectedFieldId ? `/analysis/new?fieldId=${encodeURIComponent(selectedFieldId)}` : '/analysis/new'}
            >
              Запустити аналіз
            </Button>
          </div>
        </section>
      ) : !error ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleAnalyses.map((item) => {
              const statusInfo = getAnalysisStatusMeta(item.status);
              const badgeClass = STATUS_BADGE_CLASSES[statusInfo.tone] || STATUS_BADGE_CLASSES.neutral;
              const fieldName = resolveFieldName(item, fieldsById);
              const key = String(item.id);
              const isExpanded = expandedId === key;
              const detailedMeta = metadataById[key];
              const metaError = metadataErrorById[key];
              const isMetaLoading = metadataLoadingId === key;

              return (
                <article
                  key={item.id}
                  className="flex flex-col justify-between gap-4 rounded-3xl border border-border-soft bg-white p-5 shadow-[0_8px_10px_rgba(13,45,32,0.06)] transition-colors hover:border-brand"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="m-0 text-[12px] font-bold tracking-[0.4px] text-muted uppercase">
                          Аналіз #{item.id}
                        </p>
                        {item.field_id ? (
                          <AppLink
                            href={`/fields/${item.field_id}`}
                            ready
                            className="mt-0.5 block truncate text-[18px] font-bold text-brand-text no-underline hover:text-brand-dark hover:underline"
                            title={fieldName}
                          >
                            {fieldName}
                          </AppLink>
                        ) : (
                          <h2 className="m-0 mt-0.5 truncate text-[18px] font-bold text-brand-text" title={fieldName}>
                            {fieldName}
                          </h2>
                        )}
                      </div>
                      <span className={`inline-flex shrink-0 items-center rounded-full border px-3 py-0.5 text-[12px] font-semibold ${badgeClass}`}>
                        {statusInfo.label}
                      </span>
                    </div>

                    <dl className="m-0 mt-4 grid grid-cols-2 gap-3 rounded-2xl bg-surface-panel p-3.5">
                      <div>
                        <dt className="text-[11px] font-bold tracking-[0.4px] text-muted uppercase">
                          Дата запуску
                        </dt>
                        <dd className="m-0 mt-0.5 text-[13.5px] font-bold text-brand-text">
                          {formatDateTimeUk(item.created_at)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-bold tracking-[0.4px] text-muted uppercase">
                          Дата оцінки
                        </dt>
                        <dd className="m-0 mt-0.5 text-[13.5px] font-bold text-brand-text">
                          {formatDateUk(item.as_of_date)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-bold tracking-[0.4px] text-muted uppercase">
                          Рік урожаю
                        </dt>
                        <dd className="m-0 mt-0.5 text-[13.5px] font-bold text-brand-text">
                          {item.harvest_year ?? MISSING_LABEL}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-bold tracking-[0.4px] text-muted uppercase">
                          Ділянка
                        </dt>
                        <dd className="m-0 mt-0.5 text-[13.5px] font-bold text-brand-text">
                          {item.plot_label
                            ? `Ділянка ${item.plot_label}`
                            : item.plot_id
                              ? `#${item.plot_id}`
                              : 'Усе поле'}
                        </dd>
                      </div>
                    </dl>

                    {isExpanded && (
                      <div className="mt-3 rounded-2xl border border-border-soft bg-[#f8fbf9] p-3.5 text-[12.5px]">
                        {isMetaLoading ? (
                          <p className="m-0 text-muted">Завантаження метаданих…</p>
                        ) : metaError ? (
                          <p className="m-0 text-danger">{metaError}</p>
                        ) : detailedMeta ? (
                          <dl className="m-0 grid grid-cols-1 gap-1.5">
                            <div className="flex justify-between gap-2">
                              <dt className="text-muted">ID рекомендації:</dt>
                              <dd className="m-0 truncate font-semibold text-brand-text" title={detailedMeta.recommendation_id || undefined}>
                                {detailedMeta.recommendation_id || MISSING_LABEL}
                              </dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-muted">ID знімка:</dt>
                              <dd className="m-0 truncate font-semibold text-brand-text" title={detailedMeta.snapshot_id || undefined}>
                                {detailedMeta.snapshot_id || MISSING_LABEL}
                              </dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-muted">ID поля / ділянки:</dt>
                              <dd className="m-0 font-semibold text-brand-text">
                                {detailedMeta.field_id} / {detailedMeta.plot_id ?? '—'}
                              </dd>
                            </div>
                          </dl>
                        ) : null}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button size="sm" href={`/analysis/results/${item.id}`}>
                      Переглянути результати
                    </Button>
                    <button
                      type="button"
                      onClick={() => handleToggleMetadata(item.id)}
                      className="cursor-pointer rounded-xl bg-transparent px-2.5 py-2 text-[13px] font-semibold text-brand-dark hover:bg-brand-tint"
                    >
                      {isExpanded ? 'Сховати деталі' : 'Деталі запису'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {(page > 0 || hasNextPage) && (
            <nav
              className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-border-soft bg-white px-4 py-3"
              aria-label="Пагінація історії аналізів"
            >
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0 || loading}
              >
                Попередня
              </Button>
              <span className="text-[14px] font-semibold text-brand-text">
                Сторінка {page + 1}
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPage((p) => p + 1)}
                disabled={!hasNextPage || loading}
              >
                Наступна
              </Button>
            </nav>
          )}
        </>
      ) : null}
    </main>
  );
}
