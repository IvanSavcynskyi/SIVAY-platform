import Button from '../../../components/Button/Button';
import { formatHa } from '../../../utils/format';

export default function DeleteFieldModal({ field, deleting, error, onCancel, onConfirm }) {
  if (!field) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-[rgba(16,26,36,0.5)] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-field-title"
    >
      <div className="w-full max-w-[460px] rounded-3xl border border-border-soft bg-white p-6 shadow-[0_20px_40px_rgba(13,45,32,0.18)]">
        <h2 id="delete-field-title" className="m-0 text-[20px] font-bold text-brand-text">
          Видалити поле «{field.name}»?
        </h2>
        <p className="m-0 mt-2 text-[14.5px] leading-[1.55] text-muted">
          Площа поля: <strong className="text-brand-text">{formatHa(field.areaHa)}</strong>.
          Ця дія безповоротно видалить поле разом із усіма пов’язаними ділянками та історією посівів.
        </p>

        {error && (
          <p className="m-0 mt-3 rounded-xl border border-[#f3c9c5] bg-danger-soft px-3.5 py-2.5 text-[13.5px] text-danger" role="alert">
            {error}
          </p>
        )}

        <div className="mt-5 flex flex-wrap justify-end gap-2.5">
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={deleting}>
            Скасувати
          </Button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="inline-flex h-11 cursor-pointer items-center justify-center rounded-xl border-0 bg-danger px-5 text-[15px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-progress disabled:opacity-65"
          >
            {deleting ? 'Видалення…' : 'Видалити поле'}
          </button>
        </div>
      </div>
    </div>
  );
}
