export default function AnalysisLoadingModal({ open }) {
  if (!open) return null;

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
            Аналізуємо ваше поле
          </h2>
          <p id="analysis-loading-desc" className="m-0 text-[15px] leading-[1.55] text-muted">
            Обробляємо дані поля та визначаємо найбільш придатні культури для наступного сезону
          </p>
        </div>

        <p className="m-0 w-full rounded-xl border border-[#bbf7d0] bg-brand-tint px-4 py-2.5 text-[13px] font-medium leading-[1.45] text-brand-dark">
          Аналіз може зайняти деякий час. Будь ласка, не закривайте та не оновлюйте сторінку.
        </p>
      </div>
    </div>
  );
}
