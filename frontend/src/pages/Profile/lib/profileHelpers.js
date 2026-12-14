import { validateEmail, validateNewPassword } from '../../../components/AuthModal/validators.js';

export function getUserDisplayName(user) {
  if (!user) return 'Користувач';
  const fullName = [user.first_name, user.last_name]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean)
    .join(' ');
  if (fullName) return fullName;
  if (typeof user.email === 'string' && user.email.trim()) {
    return user.email.trim().split('@')[0];
  }
  return 'Користувач';
}

export function getUserInitials(user) {
  if (!user) return 'К';
  const first = typeof user.first_name === 'string' ? user.first_name.trim() : '';
  const last = typeof user.last_name === 'string' ? user.last_name.trim() : '';
  if (first && last) {
    return `${first[0]}${last[0]}`.toUpperCase();
  }
  if (first) {
    return first.slice(0, 2).toUpperCase();
  }
  const email = typeof user.email === 'string' ? user.email.trim() : '';
  if (email) {
    return email.slice(0, 2).toUpperCase();
  }
  return 'К';
}

export function formatUserRole(role) {
  if (role === 'admin') return 'Адміністратор';
  if (role === 'user') return 'Користувач';
  return role || 'Користувач';
}

export function buildProfileFormValues(user) {
  return {
    first_name: user?.first_name || '',
    last_name: user?.last_name || '',
    email: user?.email || '',
    phone_number: user?.phone_number || '',
    date_of_birth: user?.date_of_birth || '',
  };
}

export function validateProfileForm(values) {
  const errors = {};
  const emailError = validateEmail(values?.email || '');
  if (emailError) {
    errors.email = emailError;
  }

  const firstName = (values?.first_name || '').trim();
  if (firstName && firstName.length < 2) {
    errors.first_name = 'Ім’я має містити щонайменше 2 символи';
  }

  const lastName = (values?.last_name || '').trim();
  if (lastName && lastName.length < 2) {
    errors.last_name = 'Прізвище має містити щонайменше 2 символи';
  }

  return errors;
}

export function validatePasswordForm(values) {
  const errors = {};
  if (!values?.currentPassword) {
    errors.currentPassword = 'Введіть поточний пароль';
  }

  const newPasswordError = validateNewPassword(values?.newPassword || '');
  if (newPasswordError) {
    errors.newPassword = newPasswordError;
  }

  if (!values?.confirmPassword) {
    errors.confirmPassword = 'Підтвердіть новий пароль';
  } else if (values.confirmPassword !== values.newPassword) {
    errors.confirmPassword = 'Паролі не співпадають';
  }

  return errors;
}
