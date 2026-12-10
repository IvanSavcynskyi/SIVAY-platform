import test from 'node:test';
import assert from 'node:assert/strict';

import { NAV_LINKS } from '../src/constants/siteLinks.js';
import {
  buildProfileFormValues,
  formatUserRole,
  getUserDisplayName,
  getUserInitials,
  validatePasswordForm,
  validateProfileForm,
} from '../src/pages/Profile/lib/profileHelpers.js';

test('1. NAV_LINKS: marks profile route as ready with /profile href', () => {
  const profileLink = NAV_LINKS.find((link) => link.id === 'profile');
  assert.ok(profileLink, 'Profile link must exist in NAV_LINKS');
  assert.equal(profileLink.href, '/profile');
  assert.equal(profileLink.ready, true);
});

test('2. getUserDisplayName and getUserInitials format user identity safely', () => {
  assert.equal(getUserDisplayName(null), 'Користувач');
  assert.equal(getUserInitials(null), 'К');

  assert.equal(
    getUserDisplayName({ first_name: 'Іван', last_name: 'Франко', email: 'ivan@example.com' }),
    'Іван Франко'
  );
  assert.equal(
    getUserInitials({ first_name: 'Іван', last_name: 'Франко', email: 'ivan@example.com' }),
    'ІФ'
  );

  assert.equal(getUserDisplayName({ email: 'agro.user@example.com' }), 'agro.user');
  assert.equal(getUserInitials({ email: 'agro.user@example.com' }), 'AG');
});

test('3. formatUserRole maps known roles to Ukrainian labels', () => {
  assert.equal(formatUserRole('user'), 'Користувач');
  assert.equal(formatUserRole('admin'), 'Адміністратор');
  assert.equal(formatUserRole('agronomist'), 'agronomist');
});

test('4. buildProfileFormValues normalizes nullable user fields', () => {
  assert.deepEqual(buildProfileFormValues(null), {
    first_name: '',
    last_name: '',
    email: '',
    phone_number: '',
    date_of_birth: '',
  });

  assert.deepEqual(
    buildProfileFormValues({
      first_name: 'Олена',
      last_name: null,
      email: 'olena@example.com',
      phone_number: '+380501234567',
      date_of_birth: '1995-05-10',
    }),
    {
      first_name: 'Олена',
      last_name: '',
      email: 'olena@example.com',
      phone_number: '+380501234567',
      date_of_birth: '1995-05-10',
    }
  );
});

test('5. validateProfileForm validates email and optional name lengths', () => {
  assert.deepEqual(
    validateProfileForm({
      first_name: 'О',
      last_name: 'К',
      email: 'invalid-email',
    }),
    {
      email: 'Вкажіть коректну електронну пошту',
      first_name: 'Ім’я має містити щонайменше 2 символи',
      last_name: 'Прізвище має містити щонайменше 2 символи',
    }
  );

  assert.deepEqual(
    validateProfileForm({
      first_name: '',
      last_name: '',
      email: 'valid@example.com',
    }),
    {}
  );
});

test('6. validatePasswordForm checks current password, length, and confirmation', () => {
  assert.deepEqual(
    validatePasswordForm({
      currentPassword: '',
      newPassword: 'short',
      confirmPassword: 'other',
    }),
    {
      currentPassword: 'Введіть поточний пароль',
      newPassword: 'Пароль має містити щонайменше 8 символів',
      confirmPassword: 'Паролі не співпадають',
    }
  );

  assert.deepEqual(
    validatePasswordForm({
      currentPassword: 'oldPassword123',
      newPassword: 'newPassword123',
      confirmPassword: 'newPassword123',
    }),
    {}
  );
});
