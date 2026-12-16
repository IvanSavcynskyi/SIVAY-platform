import Button from '../../../components/Button/Button';
import { InfoNote } from '../../NewAnalysis/components/ui';

export function LoadingState({ isProcessing = false }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-live="polite">
      <div className="rounded-3xl border border-border-soft bg-white p-6">
        <p className="m-0 text-[15px] font-semibold text-brand-text">
          {isProcessing ? 'Аналіз виконується' : 'Завантаження результатів аналізу…'}
        </p>
        {!isProcessing && (
          <p className="m-0 mt-1 text-[14px] text-muted">
            Отримуємо оцінку придатності культур та доступні дані поля.
          </p>
        )}
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="h-64 animate-pulse rounded-3xl border border-border-soft bg-surface-alt" />
        <div className="h-64 animate-pulse rounded-3xl border border-border-soft bg-surface-alt" />
      </div>
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="flex flex-col gap-4 rounded-3xl border border-[#f3c9c5] bg-white p-6">
      <InfoNote tone="error">
        <strong>Не вдалося отримати результати аналізу.</strong>
        <br />
        {message || 'Сервіс тимчасово недоступний.'}
      </InfoNote>
      <div className="flex flex-wrap gap-3">
        {onRetry && (
          <Button size="sm" onClick={onRetry}>
            Спробувати знову
          </Button>
        )}
        <Button variant="secondary" size="sm" href="/analysis/new">
          Повернутися до нового аналізу
        </Button>
      </div>
    </div>
  );
}

export function EmptyResultsState({ status, warnings }) {
  const isNeedsInput = status === 'needs_input';
  const title = isNeedsInput
    ? 'Недостатньо вхідних даних для формування рекомендацій'
    : 'Немає рекомендованих культур для заданих умов';
  const subtitle = isNeedsInput
    ? 'Модель потребує уточнення параметрів поля, історії сівозміни або строків посіву.'
    : 'За поточними обмеженнями, сезоном або покриттям даних модель не змогла підібрати придатну культуру.';

  return (
    <section className="flex flex-col gap-4 rounded-3xl border border-border-main bg-white p-6">
      <div>
        <h2 className="m-0 text-[20px] font-bold text-brand-text">{title}</h2>
        <p className="m-0 mt-1.5 text-[15px] text-muted">{subtitle}</p>
      </div>

      {warnings.length > 0 && (
        <InfoNote tone="info">
          <ul className="m-0 flex list-disc flex-col gap-1 pl-4">
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </InfoNote>
      )}

      <div className="flex flex-wrap gap-3">
        <Button size="sm" href="/analysis/new">
          Змінити параметри аналізу
        </Button>
      </div>
    </section>
  );
}
