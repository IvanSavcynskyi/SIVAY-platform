import { useMemo, useState } from 'react';
import Button from '../../components/Button/Button';
import Icon from '../../components/Icon/Icon';
import { useAuthModal } from '../../components/AuthModal/useAuthModal';
import { useNotice } from '../../components/Notice/useNotice';
import { useAuth } from '../../context/useAuth';
import { INPUT_CLASS, InfoNote } from '../NewAnalysis/components/ui';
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

export default function Profile() {
  const { user, isAuthenticated, isLoading, refreshUser, logout } = useAuth();
  const { openAuth } = useAuthModal();
  const { showNotice } = useNotice();

  const [draftProfile, setDraftProfile] = useState(null);
  const [profileErrors, setProfileErrors] = useState({});
  const [refreshing, setRefreshing] = useState(false);

  const [passwordValues, setPasswordValues] = useState(INITIAL_PASSWORD_VALUES);
  const [passwordErrors, setPasswordErrors] = useState({});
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
    if (profileErrors[field]) {
      const nextErrors = validateProfileForm(nextValues);
      setProfileErrors((prev) => ({ ...prev, [field]: nextErrors[field] || '' }));
    }
  };

  const handleResetProfileForm = () => {
    setDraftProfile(null);
    setProfileErrors({});
  };

  const handleProfileSubmit = (event) => {
    event.preventDefault();
    const errors = validateProfileForm(profileValues);
    setProfileErrors(errors);
  };

  const handlePasswordChange = (field) => (event) => {
    const nextValues = {
      ...passwordValues,
      [field]: event.target.value,
    };
    setPasswordValues(nextValues);
    if (passwordErrors[field]) {
      const nextErrors = validatePasswordForm(nextValues);
      setPasswordErrors((prev) => ({ ...prev, [field]: nextErrors[field] || '' }));
    }
  };

  const handlePasswordSubmit = (event) => {
    event.preventDefault();
    const errors = validatePasswordForm(passwordValues);
    setPasswordErrors(errors);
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
      <main className="mx-auto max-w-[720px] px-4 py-16 text-center">
        <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl border border-border-soft bg-brand-tint text-brand-dark">
          <Icon name="user" size={30} />
        </div>
        <h1 className="m-0 text-[28px] font-bold text-brand-text md:text-[34px]">
          Особистий кабінет
        </h1>
        <p className="m-0 mt-3 text-[16px] leading-[1.55] text-muted">
          Увійдіть або зареєструйтеся, щоб переглядати дані свого профілю та керувати акаунтом SIVAY.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button size="sm" onClick={() => openAuth('signin')}>
            Увійти в акаунт
          </Button>
          <Button variant="secondary" size="sm" onClick={() => openAuth('signup')}>
            Зареєструватися
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[1440px] px-4 pt-6 pb-12 md:px-8 md:pt-9 xl:px-20 xl:pt-[42px] xl:pb-14">
      <section className="mb-6 rounded-[24px] border border-border-main bg-white p-5 shadow-card md:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <div
              className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl border border-[#bbf7d0] bg-brand-tint text-[20px] font-bold text-brand-darkest md:h-[72px] md:w-[72px] md:text-[22px]"
              aria-hidden="true"
            >
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="m-0 truncate text-[24px] font-bold tracking-[-0.02em] text-brand-text md:text-[30px]">
                  {displayName}
                </h1>
                <span className="inline-flex items-center rounded-full border border-[#bbf7d0] bg-brand-tint px-3 py-0.5 text-[12.5px] font-semibold text-brand-dark">
                  {roleLabel}
                </span>
              </div>
              <p className="m-0 mt-1 truncate text-[15px] text-muted">{user?.email}</p>
              {user?.id != null && (
                <p className="m-0 mt-1 text-[13px] text-muted">ID акаунта: #{user.id}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="secondary" size="sm" href="/fields" ready>
              Мої поля
            </Button>
            <Button variant="secondary" size="sm" href="/analysis/new" ready>
              Новий аналіз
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

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <section className="rounded-[24px] border border-border-main bg-white p-5 shadow-card md:p-7">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="m-0 text-[20px] font-bold text-brand-text">Особисті дані</h2>
              <p className="m-0 mt-1 text-[14px] text-muted">
                Актуальна інформація облікового запису, отримана з сервера.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetProfileForm}
              className="cursor-pointer rounded-lg border border-border-main bg-white px-3 py-1.5 text-[13px] font-semibold text-brand-text transition-colors hover:border-brand"
            >
              Скинути
            </button>
          </div>

          <div className="mb-5">
            <InfoNote tone="info">
              Перегляд даних підключено до <code className="font-semibold">GET /api/v1/auth/me</code>.
              Збереження змін профілю тимчасово недоступне: на сервері ще відсутній endpoint оновлення профілю (наприклад,{' '}
              <code className="font-semibold">PATCH /api/v1/auth/me</code>).
            </InfoNote>
          </div>

          <form onSubmit={handleProfileSubmit} className="flex flex-col gap-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="profile-first-name" className="text-[14px] font-semibold text-brand-text">
                  Ім’я
                </label>
                <input
                  id="profile-first-name"
                  type="text"
                  value={profileValues.first_name}
                  onChange={handleProfileChange('first_name')}
                  placeholder="Не вказано"
                  className={INPUT_CLASS}
                />
                {profileErrors.first_name && (
                  <p className="m-0 text-[13px] font-medium text-danger" role="alert">
                    {profileErrors.first_name}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="profile-last-name" className="text-[14px] font-semibold text-brand-text">
                  Прізвище
                </label>
                <input
                  id="profile-last-name"
                  type="text"
                  value={profileValues.last_name}
                  onChange={handleProfileChange('last_name')}
                  placeholder="Не вказано"
                  className={INPUT_CLASS}
                />
                {profileErrors.last_name && (
                  <p className="m-0 text-[13px] font-medium text-danger" role="alert">
                    {profileErrors.last_name}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="profile-email" className="text-[14px] font-semibold text-brand-text">
                Електронна пошта
              </label>
              <input
                id="profile-email"
                type="email"
                value={profileValues.email}
                onChange={handleProfileChange('email')}
                placeholder="name@example.com"
                className={INPUT_CLASS}
              />
              {profileErrors.email && (
                <p className="m-0 text-[13px] font-medium text-danger" role="alert">
                  {profileErrors.email}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="profile-phone" className="text-[14px] font-semibold text-brand-text">
                  Номер телефону
                </label>
                <input
                  id="profile-phone"
                  type="tel"
                  value={profileValues.phone_number}
                  onChange={handleProfileChange('phone_number')}
                  placeholder="+380..."
                  className={INPUT_CLASS}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="profile-dob" className="text-[14px] font-semibold text-brand-text">
                  Дата народження
                </label>
                <input
                  id="profile-dob"
                  type="date"
                  value={profileValues.date_of_birth}
                  onChange={handleProfileChange('date_of_birth')}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-border-soft pt-4">
              <span className="text-[13px] text-muted">
                Очікує на API оновлення профілю на бекенді
              </span>
              <Button
                type="submit"
                size="sm"
                disabled
                title="Збереження стане доступним після додавання endpoint оновлення профілю на бекенді"
              >
                Зберегти зміни
              </Button>
            </div>
          </form>
        </section>

        <section className="rounded-[24px] border border-border-main bg-white p-5 shadow-card md:p-7">
          <div className="mb-5">
            <h2 className="m-0 text-[20px] font-bold text-brand-text">Безпека та пароль</h2>
            <p className="m-0 mt-1 text-[14px] text-muted">
              Зміна пароля для захисту вашого облікового запису.
            </p>
          </div>

          <div className="mb-5">
            <InfoNote tone="info">
              Зміна пароля тимчасово недоступна: на сервері ще відсутній відповідний endpoint (наприклад,{' '}
              <code className="font-semibold">POST /api/v1/auth/change-password</code>).
            </InfoNote>
          </div>

          <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-4" noValidate>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="current-password" className="text-[14px] font-semibold text-brand-text">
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
                  className={`${INPUT_CLASS} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => togglePasswordVisibility('current')}
                  className="absolute right-3 grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted hover:text-brand-text"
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
              <label htmlFor="new-password" className="text-[14px] font-semibold text-brand-text">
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
                  className={`${INPUT_CLASS} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => togglePasswordVisibility('next')}
                  className="absolute right-3 grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted hover:text-brand-text"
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
              <label htmlFor="confirm-password" className="text-[14px] font-semibold text-brand-text">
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
                  className={`${INPUT_CLASS} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => togglePasswordVisibility('confirm')}
                  className="absolute right-3 grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted hover:text-brand-text"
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

            <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-border-soft pt-4">
              <span className="text-[13px] text-muted">
                Очікує на API зміни пароля на бекенді
              </span>
              <Button
                type="submit"
                size="sm"
                disabled
                title="Зміна пароля стане доступною після додавання відповідного endpoint на бекенді"
              >
                Змінити пароль
              </Button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
