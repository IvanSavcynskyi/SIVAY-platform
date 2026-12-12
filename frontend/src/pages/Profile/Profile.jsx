import { useMemo, useState } from 'react';
import Button from '../../components/Button/Button';
import Icon from '../../components/Icon/Icon';
import { useAuthModal } from '../../components/AuthModal/useAuthModal';
import { useNotice } from '../../components/Notice/useNotice';
import { useAuth } from '../../context/useAuth';
import { INPUT_CLASS } from '../NewAnalysis/components/ui';
import {
  buildProfileFormValues,
  formatUserRole,
  getUserDisplayName,
  getUserInitials,
  validatePasswordForm,
  validateProfileForm,
} from './lib/profileHelpers';

const INITIAL_PASSWORD_VALUES = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
};

const FIELD_INPUT_CLASS = `${INPUT_CLASS} focus:outline-none focus:ring-2 focus:ring-brand/20`;

function FormStatusBanner({ status }) {
  if (!status?.message) return null;
  const isError = status.type === 'error';
  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={
        isError
          ? 'flex items-start gap-2.5 rounded-2xl border border-[#f3c9c5] bg-danger-soft px-4 py-3 text-[13.5px] leading-[1.5] text-danger'
          : 'flex items-start gap-2.5 rounded-2xl border border-[#bbf7d0] bg-brand-tint px-4 py-3 text-[13.5px] leading-[1.5] text-brand-darkest'
      }
    >
      <Icon
        name={isError ? 'info' : 'check-circle'}
        size={18}
        className={`mt-0.5 shrink-0 ${isError ? 'text-danger' : 'text-brand-dark'}`}
      />
      <p className="m-0">{status.message}</p>
    </div>
  );
}

export default function Profile() {
  const { user, isAuthenticated, isLoading, refreshUser, updateProfile, changePassword, logout } = useAuth();
  const { openAuth } = useAuthModal();
  const { showNotice } = useNotice();

  const [draftProfile, setDraftProfile] = useState(null);
  const [profileErrors, setProfileErrors] = useState({});
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileStatus, setProfileStatus] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const [passwordValues, setPasswordValues] = useState(INITIAL_PASSWORD_VALUES);
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState(null);
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    next: false,
    confirm: false,
  });

  const profileValues = useMemo(
    () => draftProfile ?? buildProfileFormValues(user),
    [draftProfile, user]
  );

  const displayName = useMemo(() => getUserDisplayName(user), [user]);
  const initials = useMemo(() => getUserInitials(user), [user]);
  const roleLabel = useMemo(() => formatUserRole(user?.role), [user?.role]);
  const hasLocalPassword = user?.has_password !== false;

  const handleRefreshProfile = async () => {
    setRefreshing(true);
    try {
      const result = await refreshUser();
      if (result.ok) {
        setDraftProfile(null);
        setProfileErrors({});
        showNotice('Дані профілю оновлено.');
      } else {
        showNotice(result.message || 'Не вдалося оновити дані профілю.');
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = () => {
    logout();
    showNotice('Ви успішно вийшли з акаунта.');
  };

  const handleProfileChange = (field) => (event) => {
    const nextValues = {
      ...profileValues,
      [field]: event.target.value,
    };
    setDraftProfile(nextValues);
    if (profileStatus) {
      setProfileStatus(null);
    }
    if (profileErrors[field]) {
      const nextErrors = validateProfileForm(nextValues);
      setProfileErrors((prev) => ({ ...prev, [field]: nextErrors[field] || '' }));
    }
  };

  const handleResetProfileForm = () => {
    setDraftProfile(null);
    setProfileErrors({});
    setProfileStatus(null);
  };

  const handleProfileSubmit = async (event) => {
    event.preventDefault();
    const errors = validateProfileForm(profileValues);
    setProfileErrors(errors);
    if (Object.keys(errors).length > 0) {
      setProfileStatus(null);
      return;
    }

    setProfileSaving(true);
    setProfileStatus(null);
    try {
      const result = await updateProfile(profileValues);
      if (result.ok) {
        setDraftProfile(null);
        setProfileErrors({});
        setProfileStatus({
          type: 'success',
          message: 'Особисті дані успішно оновлено.',
        });
        showNotice('Дані профілю збережено.');
      } else {
        setProfileStatus({
          type: 'error',
          message: result.message || 'Не вдалося зберегти зміни профілю.',
        });
      }
    } finally {
      setProfileSaving(false);
    }
  };

  const handlePasswordChange = (field) => (event) => {
    const nextValues = {
      ...passwordValues,
      [field]: event.target.value,
    };
    setPasswordValues(nextValues);
    if (passwordStatus) {
      setPasswordStatus(null);
    }
    if (passwordErrors[field]) {
      const nextErrors = validatePasswordForm(nextValues);
      setPasswordErrors((prev) => ({ ...prev, [field]: nextErrors[field] || '' }));
    }
  };

  const handlePasswordSubmit = async (event) => {
    event.preventDefault();
    const errors = validatePasswordForm(passwordValues);
    setPasswordErrors(errors);
    if (Object.keys(errors).length > 0) {
      setPasswordStatus(null);
      return;
    }

    setPasswordSaving(true);
    setPasswordStatus(null);
    try {
      const result = await changePassword({
        currentPassword: passwordValues.currentPassword,
        newPassword: passwordValues.newPassword,
      });
      if (result.ok) {
        setPasswordValues(INITIAL_PASSWORD_VALUES);
        setPasswordErrors({});
        setShowPasswords({ current: false, next: false, confirm: false });
        setPasswordStatus({
          type: 'success',
          message: result.message || 'Пароль успішно змінено.',
        });
        showNotice('Пароль успішно змінено.');
      } else {
        setPasswordStatus({
          type: 'error',
          message: result.message || 'Не вдалося змінити пароль.',
        });
      }
    } finally {
      setPasswordSaving(false);
    }
  };

  const togglePasswordVisibility = (key) => {
    setShowPasswords((prev) => ({ ...prev, [key]: !prev[key] }));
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
      <main className="mx-auto max-w-[720px] px-4 py-14 md:py-20">
        <section className="rounded-3xl border border-[#bbf7d0] bg-gradient-to-b from-brand-tint to-white p-8 text-center shadow-card md:p-10">
          <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-brand-soft text-brand-dark">
            <Icon name="user" size={30} />
          </div>
          <h1 className="m-0 text-[28px] font-bold text-brand-darkest md:text-[34px]">
            Особистий кабінет
          </h1>
          <p className="m-0 mx-auto mt-3 max-w-[460px] text-[16px] leading-[1.55] text-muted">
            Увійдіть або зареєструйтеся, щоб переглядати дані свого профілю та керувати акаунтом SIVAY.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Button size="sm" onClick={() => openAuth('signin')}>
              Увійти в акаунт
            </Button>
            <Button variant="secondary" size="sm" onClick={() => openAuth('signup')}>
              Зареєструватися
            </Button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[1440px] px-4 pt-6 pb-12 md:px-8 md:pt-9 xl:px-20 xl:pt-[42px] xl:pb-14">
      <section className="mb-6 rounded-3xl border border-[#bbf7d0] bg-gradient-to-br from-brand-tint via-[#e9fbf0] to-brand-soft p-5 shadow-card md:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4 md:gap-5">
            <div
              className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-brand text-[21px] font-bold text-brand-darkest shadow-button ring-4 ring-white/80 md:h-20 md:w-20 md:text-[25px]"
              aria-hidden="true"
            >
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-[12px] font-bold tracking-[0.5px] text-brand-dark uppercase">
                  Особистий кабінет
                </span>
                <span className="inline-flex items-center rounded-full border border-[#bbf7d0] bg-white/90 px-3 py-0.5 text-[12px] font-semibold text-brand-dark">
                  {roleLabel}
                </span>
                {user?.google_connected && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#bbf7d0] bg-white/90 px-3 py-0.5 text-[12px] font-semibold text-brand-dark">
                    <Icon name="check-circle" size={14} className="text-brand-dark" />
                    <span>Google підключено</span>
                  </span>
                )}
              </div>
              <h1 className="m-0 mt-1 truncate text-[26px] font-bold tracking-[-0.02em] text-brand-darkest md:text-[32px]">
                {displayName}
              </h1>
              <p className="m-0 mt-1 inline-flex max-w-full items-center gap-1.5 truncate text-[15px] text-brand-dark/90">
                <Icon name="mail" size={16} className="shrink-0 text-brand-dark" />
                <span className="truncate">{user?.email}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button size="sm" href="/analysis/new" ready arrow>
              Новий аналіз
            </Button>
            <Button variant="secondary" size="sm" href="/fields" ready>
              Мої поля
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleRefreshProfile}
              disabled={refreshing}
            >
              {refreshing ? 'Оновлення…' : 'Оновити дані'}
            </Button>
            <Button variant="secondary" size="sm" onClick={handleLogout}>
              Вийти
            </Button>
          </div>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[1.25fr_1fr]">
        <section className="rounded-3xl border border-border-soft bg-white p-5 shadow-card md:p-7">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-dark">
                <Icon name="user" size={20} />
              </span>
              <div>
                <h2 className="m-0 text-[20px] font-bold text-brand-text">Особисті дані</h2>
                <p className="m-0 mt-1 text-[14px] text-muted">
                  Основна інформація вашого облікового запису SIVAY.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleResetProfileForm}
              className="cursor-pointer bg-transparent px-1 py-1 text-[13.5px] font-semibold text-brand-dark hover:underline"
            >
              Скинути
            </button>
          </div>

          {profileStatus && (
            <div className="mb-5">
              <FormStatusBanner status={profileStatus} />
            </div>
          )}

          <form onSubmit={handleProfileSubmit} className="flex flex-col gap-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="profile-first-name" className="text-[13.5px] font-semibold text-brand-text">
                  Ім’я
                </label>
                <input
                  id="profile-first-name"
                  type="text"
                  value={profileValues.first_name}
                  onChange={handleProfileChange('first_name')}
                  placeholder="Не вказано"
                  className={FIELD_INPUT_CLASS}
                />
                {profileErrors.first_name && (
                  <p className="m-0 text-[13px] font-medium text-danger" role="alert">
                    {profileErrors.first_name}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="profile-last-name" className="text-[13.5px] font-semibold text-brand-text">
                  Прізвище
                </label>
                <input
                  id="profile-last-name"
                  type="text"
                  value={profileValues.last_name}
                  onChange={handleProfileChange('last_name')}
                  placeholder="Не вказано"
                  className={FIELD_INPUT_CLASS}
                />
                {profileErrors.last_name && (
                  <p className="m-0 text-[13px] font-medium text-danger" role="alert">
                    {profileErrors.last_name}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="profile-email" className="text-[13.5px] font-semibold text-brand-text">
                Електронна пошта
              </label>
              <input
                id="profile-email"
                type="email"
                value={profileValues.email}
                onChange={handleProfileChange('email')}
                placeholder="name@example.com"
                className={FIELD_INPUT_CLASS}
              />
              {profileErrors.email && (
                <p className="m-0 text-[13px] font-medium text-danger" role="alert">
                  {profileErrors.email}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="profile-phone" className="text-[13.5px] font-semibold text-brand-text">
                  Номер телефону
                </label>
                <input
                  id="profile-phone"
                  type="tel"
                  value={profileValues.phone_number}
                  onChange={handleProfileChange('phone_number')}
                  placeholder="+380..."
                  className={FIELD_INPUT_CLASS}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="profile-dob" className="text-[13.5px] font-semibold text-brand-text">
                  Дата народження
                </label>
                <input
                  id="profile-dob"
                  type="date"
                  value={profileValues.date_of_birth}
                  onChange={handleProfileChange('date_of_birth')}
                  className={FIELD_INPUT_CLASS}
                />
              </div>
            </div>

            <div className="mt-2 flex justify-end border-t border-border-soft pt-4">
              <Button
                type="submit"
                size="sm"
                disabled={profileSaving}
                className="w-full disabled:cursor-not-allowed disabled:opacity-55 sm:w-auto"
              >
                {profileSaving ? 'Збереження…' : 'Зберегти зміни'}
              </Button>
            </div>
          </form>
        </section>

        <section className="rounded-3xl border border-border-soft bg-white p-5 shadow-card md:p-7">
          <div className="mb-5 flex items-start gap-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-dark">
              <Icon name="lock-keyhole" size={20} />
            </span>
            <div>
              <h2 className="m-0 text-[20px] font-bold text-brand-text">Безпека та пароль</h2>
              <p className="m-0 mt-1 text-[14px] text-muted">
                Оновлення пароля для захисту вашого акаунта.
              </p>
            </div>
          </div>

          {!hasLocalPassword ? (
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#bbf7d0] bg-brand-tint px-4 py-3.5 text-[13.5px] leading-[1.5] text-brand-darkest">
              <Icon name="info" size={18} className="mt-0.5 shrink-0 text-brand-dark" />
              <p className="m-0">
                {user?.google_connected
                  ? 'Ви авторизовані через Google без локального пароля. Зміна пароля недоступна — безпека акаунта забезпечується вашим Google-профілем.'
                  : 'Для цього акаунта локальний пароль не встановлено, тому звичайна зміна пароля недоступна.'}
              </p>
            </div>
          ) : (
            <>
              {passwordStatus && (
                <div className="mb-5">
                  <FormStatusBanner status={passwordStatus} />
                </div>
              )}

              <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-4" noValidate>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="current-password" className="text-[13.5px] font-semibold text-brand-text">
                Поточний пароль
              </label>
              <div className="relative flex items-center">
                <input
                  id="current-password"
                  type={showPasswords.current ? 'text' : 'password'}
                  value={passwordValues.currentPassword}
                  onChange={handlePasswordChange('currentPassword')}
                  placeholder="Введіть поточний пароль"
                  autoComplete="current-password"
                  className={`${FIELD_INPUT_CLASS} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => togglePasswordVisibility('current')}
                  className="absolute right-3 grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-brand-tint hover:text-brand-dark"
                  aria-label={showPasswords.current ? 'Приховати пароль' : 'Показати пароль'}
                >
                  <Icon name={showPasswords.current ? 'eye-off' : 'eye'} size={18} />
                </button>
              </div>
              {passwordErrors.currentPassword && (
                <p className="m-0 text-[13px] font-medium text-danger" role="alert">
                  {passwordErrors.currentPassword}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-password" className="text-[13.5px] font-semibold text-brand-text">
                Новий пароль
              </label>
              <div className="relative flex items-center">
                <input
                  id="new-password"
                  type={showPasswords.next ? 'text' : 'password'}
                  value={passwordValues.newPassword}
                  onChange={handlePasswordChange('newPassword')}
                  placeholder="Мінімум 8 символів"
                  autoComplete="new-password"
                  className={`${FIELD_INPUT_CLASS} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => togglePasswordVisibility('next')}
                  className="absolute right-3 grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-brand-tint hover:text-brand-dark"
                  aria-label={showPasswords.next ? 'Приховати пароль' : 'Показати пароль'}
                >
                  <Icon name={showPasswords.next ? 'eye-off' : 'eye'} size={18} />
                </button>
              </div>
              {passwordErrors.newPassword && (
                <p className="m-0 text-[13px] font-medium text-danger" role="alert">
                  {passwordErrors.newPassword}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="confirm-password" className="text-[13.5px] font-semibold text-brand-text">
                Підтвердження нового пароля
              </label>
              <div className="relative flex items-center">
                <input
                  id="confirm-password"
                  type={showPasswords.confirm ? 'text' : 'password'}
                  value={passwordValues.confirmPassword}
                  onChange={handlePasswordChange('confirmPassword')}
                  placeholder="Повторіть новий пароль"
                  autoComplete="new-password"
                  className={`${FIELD_INPUT_CLASS} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => togglePasswordVisibility('confirm')}
                  className="absolute right-3 grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-brand-tint hover:text-brand-dark"
                  aria-label={showPasswords.confirm ? 'Приховати пароль' : 'Показати пароль'}
                >
                  <Icon name={showPasswords.confirm ? 'eye-off' : 'eye'} size={18} />
                </button>
              </div>
              {passwordErrors.confirmPassword && (
                <p className="m-0 text-[13px] font-medium text-danger" role="alert">
                  {passwordErrors.confirmPassword}
                </p>
              )}
            </div>

            <div className="mt-2 flex justify-end border-t border-border-soft pt-4">
              <Button
                type="submit"
                size="sm"
                disabled={passwordSaving}
                className="w-full disabled:cursor-not-allowed disabled:opacity-55 sm:w-auto"
              >
                {passwordSaving ? 'Зміна пароля…' : 'Змінити пароль'}
              </Button>
            </div>
          </form>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
