import { useCallback, useEffect, useMemo, useState } from 'react';
import Button from '../../components/Button/Button';
import ErrorBoundary from '../../components/ErrorBoundary/ErrorBoundary';
import { IconPlus, IconSearch } from '../../components/AnalysisIcons/AnalysisIcons';
import { useAuthModal } from '../../components/AuthModal/useAuthModal';
import { useNotice } from '../../components/Notice/useNotice';
import { useAuth } from '../../context/useAuth';
import { deleteField, listFields } from '../../services/fieldsApi';
import { formatHa } from '../../utils/format';
import FieldStep from '../NewAnalysis/components/FieldStep';
import { Chip, InfoNote } from '../NewAnalysis/components/ui';
import DeleteFieldModal from './components/DeleteFieldModal';
import FieldPreviewSvg from './components/FieldPreviewSvg';
import { buildNewAnalysisUrl, filterAndSortFields, summarizeFields } from './lib/fieldsHelpers';

export default function MyFields() {
  const { isAuthenticated, isLoading } = useAuth();
  const { openAuth } = useAuthModal();
  const { showNotice } = useNotice();

  const [fields, setFields] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState('name-asc');
  const [viewMode, setViewMode] = useState('grid');
  const [createOpen, setCreateOpen] = useState(false);

  const [fieldToDelete, setFieldToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const loadFields = useCallback(() => {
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
          setError('');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err?.message || 'Не вдалося завантажити список полів.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isLoading, isAuthenticated, reloadTick]);

  const summary = useMemo(() => summarizeFields(fields), [fields]);
  const visibleFields = useMemo(
    () => filterAndSortFields(fields, { query, sortBy }),
    [fields, query, sortBy]
  );

  const handleFieldCreated = () => {
    setCreateOpen(false);
    showNotice('Нове поле успішно збережено.');
    loadFields();
  };

  const handleConfirmDelete = async () => {
    if (!fieldToDelete) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteField(fieldToDelete.id);
      const deletedName = fieldToDelete.name;
      setFields((prev) => prev.filter((f) => String(f.id) !== String(fieldToDelete.id)));
      setFieldToDelete(null);
      showNotice(`Поле «${deletedName}» видалено.`);
    } catch (err) {
      setDeleteError(err?.message || 'Не вдалося видалити поле.');
    } finally {
      setDeleting(false);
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
        <h1 className="m-0 text-[28px] font-bold text-brand-text md:text-[34px]">Мої поля</h1>
        <p className="m-0 mt-3 text-[16px] text-muted">
          Увійдіть або зареєструйтеся, щоб переглядати, створювати та керувати своїми полями.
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
              Земельний банк
            </p>
            <h1 className="m-0 mt-1 text-[32px] leading-[1.14] font-bold text-brand-text md:text-[42px]">
              Мої поля
            </h1>
            <p className="m-0 mt-1.5 max-w-[700px] text-[15px] leading-[1.55] text-muted md:text-[17px]">
              Керуйте збереженими полями, переглядайте межі та історію посівів або запускайте новий аналіз.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant={createOpen ? 'secondary' : 'primary'}
              size="sm"
              onClick={() => setCreateOpen((v) => !v)}
            >
              {createOpen ? (
                'Закрити форму'
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <IconPlus size={16} />
                  Додати поле
                </span>
              )}
            </Button>
          </div>
        </div>

        <dl className="m-0 grid grid-cols-2 gap-3 rounded-2xl bg-surface-panel p-4 sm:w-fit sm:min-w-[360px] sm:gap-8 sm:px-6">
          <div>
            <dt className="text-[11px] font-bold tracking-[0.5px] text-muted uppercase">
              Усього полів
            </dt>
            <dd className="m-0 mt-0.5 text-[22px] font-bold text-brand-text">
              {summary.count}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold tracking-[0.5px] text-muted uppercase">
              Загальна площа
            </dt>
            <dd className="m-0 mt-0.5 text-[22px] font-bold text-brand-dark">
              {formatHa(summary.totalAreaHa)}
            </dd>
          </div>
        </dl>
      </header>

      {createOpen && (
        <section
          className="mb-6 rounded-3xl border-2 border-brand bg-white p-5 shadow-[0_10px_14px_rgba(13,45,32,0.1)] md:p-6"
          aria-label="Створення нового поля"
        >
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="m-0 text-[20px] font-bold text-brand-text">Додати нове поле</h2>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="cursor-pointer bg-transparent text-[14px] font-semibold text-muted hover:text-brand-text"
            >
              Скасувати
            </button>
          </div>
          <ErrorBoundary
            title="Помилка карти"
            message="Не вдалося відобразити карту створення поля."
          >
            <FieldStep createOnly onFieldReady={handleFieldCreated} />
          </ErrorBoundary>
        </section>
      )}

      {error && (
        <div className="mb-6 flex flex-col gap-3">
          <InfoNote tone="error">
            <strong>Помилка завантаження:</strong> {error}
          </InfoNote>
          <div>
            <Button variant="secondary" size="sm" onClick={loadFields}>
              Повторити завантаження
            </Button>
          </div>
        </div>
      )}

      {!loading && fields.length > 0 && (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-border-soft bg-white p-3.5 md:flex-row md:items-center md:justify-between">
          <div className="flex h-11 flex-1 items-center gap-2.5 rounded-xl border-[1.5px] border-border-main bg-white px-3.5 focus-within:border-brand md:max-w-[380px]">
            <IconSearch size={18} className="text-muted" />
            <label htmlFor="fields-search" className="sr-only">
              Пошук за назвою або областю
            </label>
            <input
              id="fields-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Пошук за назвою або областю…"
              className="min-w-0 flex-1 bg-transparent text-[14.5px] text-brand-text placeholder:text-muted"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label htmlFor="fields-sort" className="text-[13px] font-semibold text-muted">
              Сортування:
            </label>
            <select
              id="fields-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="h-11 rounded-xl border-[1.5px] border-border-main bg-white px-3 text-[14px] font-semibold text-brand-text focus:border-brand"
            >
              <option value="name-asc">За назвою (А–Я)</option>
              <option value="name-desc">За назвою (Я–А)</option>
              <option value="area-desc">За площею (більші спочатку)</option>
              <option value="area-asc">За площею (менші спочатку)</option>
            </select>

            <div className="hidden items-center gap-1 sm:flex">
              <Chip active={viewMode === 'grid'} onClick={() => setViewMode('grid')}>
                Картки
              </Chip>
              <Chip active={viewMode === 'list'} onClick={() => setViewMode('list')}>
                Список
              </Chip>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-48 animate-pulse rounded-3xl border border-border-soft bg-surface-alt" />
          ))}
        </div>
      ) : fields.length === 0 && !error ? (
        <section className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-border-main bg-white p-10 text-center">
          <h2 className="m-0 text-[20px] font-bold text-brand-text">У вас ще немає збережених полів</h2>
          <p className="m-0 max-w-[420px] text-[15px] text-muted">
            Додайте перше поле, щоб зберігати межі, вести історію посівів та запускати аналіз культур.
          </p>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            Додати перше поле
          </Button>
        </section>
      ) : visibleFields.length === 0 ? (
        <section className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-border-soft bg-white p-8 text-center">
          <p className="m-0 text-[16px] font-bold text-brand-text">
            За запитом «{query}» полів не знайдено
          </p>
          <Button variant="secondary" size="sm" onClick={() => setQuery('')}>
            Скинути пошук
          </Button>
        </section>
      ) : (
        <div
          className={
            viewMode === 'list'
              ? 'flex flex-col gap-3'
              : 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3'
          }
        >
          {visibleFields.map((field) => (
            <article
              key={field.id}
              className={`flex gap-4 rounded-3xl border border-border-soft bg-white p-5 shadow-[0_8px_10px_rgba(13,45,32,0.06)] transition-colors hover:border-brand ${
                viewMode === 'list' ? 'flex-col sm:flex-row sm:items-center sm:justify-between' : 'flex-col justify-between'
              }`}
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <FieldPreviewSvg boundary={field.boundary} />
                <div className="min-w-0 flex-1">
                  <h2 className="m-0 truncate text-[18px] font-bold text-brand-text" title={field.name}>
                    {field.name}
                  </h2>
                  <p className="m-0 mt-1 text-[14px] font-semibold text-brand-dark">
                    {formatHa(field.areaHa)}
                  </p>
                  <p className="m-0 mt-0.5 truncate text-[13px] text-muted" title={field.region || undefined}>
                    {field.region || 'Регіон не вказано'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button variant="secondary" size="sm" href={`/fields/${field.id}`}>
                  Переглянути поле
                </Button>
                <Button size="sm" href={buildNewAnalysisUrl(field.id)}>
                  Новий аналіз
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError('');
                    setFieldToDelete(field);
                  }}
                  className="ml-auto cursor-pointer rounded-xl px-2.5 py-2 text-[13px] font-semibold text-danger hover:bg-danger-soft"
                >
                  Видалити
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <DeleteFieldModal
        field={fieldToDelete}
        deleting={deleting}
        error={deleteError}
        onCancel={() => !deleting && setFieldToDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </main>
  );
}
