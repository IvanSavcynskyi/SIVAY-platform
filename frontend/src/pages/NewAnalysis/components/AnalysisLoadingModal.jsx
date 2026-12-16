const STAGE_META = {
  queued: {
    title: 'Запуск аналізу',
    description: 'Запит прийнято сервером, готуємо дані для розрахунку...',
    step: 1,
  },
  fetching_prices: {
    title: 'Підготовка даних та цін',
    description: 'Отримуємо історію сівозміни ділянки та актуальні ринкові ціни...',
    step: 1,
  },
  running_ml: {
    title: 'Аналізуємо ваше поле',
    description: 'Виконуємо ML-оцінку поля, погодних умов та підбираємо найкращі культури...',
    step: 2,
  },
  completed: {
    title: 'Аналіз завершено',
    description: 'Готуємо результати рекомендацій...',
    step: 3,
  },
  failed: {
    title: 'Помилка аналізу',
    description: 'Не вдалося завершити розрахунок.',
    step: 3,
  },
};

export default function AnalysisLoadingModal({ open, progress = null }) {
  if (!open) return null;

  const stageInfo = (progress?.stage && STAGE_META[progress.stage]) || null;
  const title = stageInfo?.title || 'Аналізуємо ваше поле';
  const description =
    progress?.message ||
    stageInfo?.description ||
    'Обробляємо дані поля та визначаємо найбільш придатні культури для наступного сезону';
  const currentStep = stageInfo?.step || 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-darkest/35 px-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="analysis-loading-title"
      aria-describedby="analysis-loading-desc"
      aria-busy="true"
    >
      <div className="flex w-full max-w-[440px] flex-col items-center gap-4 rounded-3xl border-2 border-brand bg-white p-7 text-center shadow-[0_18px_36px_rgba(5,47,35,0.2)] md:p-8">
        <div
          className="h-14 w-14 animate-spin rounded-full border-4 border-brand-soft border-t-brand"
          aria-hidden="true"
        />

        <div className="flex flex-col gap-2">
          <h2 id="analysis-loading-title" className="m-0 text-[22px] font-bold leading-tight text-brand-text">
            {title}
          </h2>
          <p id="analysis-loading-desc" className="m-0 text-[15px] leading-[1.55] text-muted">
            {description}
          </p>
        </div>

        <div className="flex w-full items-center gap-2" aria-label="Етап виконання">
          {[1, 2, 3].map((step) => (
            <span
              key={step}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                step <= currentStep ? 'bg-brand' : 'bg-brand-soft'
              }`}
            />
          ))}
        </div>

        <p className="m-0 w-full rounded-xl border border-[#bbf7d0] bg-brand-tint px-4 py-2.5 text-[13px] font-medium leading-[1.45] text-brand-dark">
          Аналіз може зайняти деякий час. Будь ласка, не закривайте та не оновлюйте сторінку.
        </p>
      </div>
    </div>
  );
}
