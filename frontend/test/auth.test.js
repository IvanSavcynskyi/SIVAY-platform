import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TOKEN_KEY,
  getStoredToken,
  setStoredToken,
  clearStoredToken,
  signIn,
  signInWithGoogle,
  linkGoogleAccount,
  signUp,
  getCurrentUser,
  updateCurrentUser,
  changePassword,
  signOut,
} from '../src/components/AuthModal/authApi.js';

// Setup mock localStorage and sessionStorage in Node.js environment
const localStore = new Map();
const sessionStore = new Map();

globalThis.localStorage = {
  getItem: (key) => (localStore.has(key) ? localStore.get(key) : null),
  setItem: (key, value) => localStore.set(key, String(value)),
  removeItem: (key) => localStore.delete(key),
  clear: () => localStore.clear(),
};

globalThis.sessionStorage = {
  getItem: (key) => (sessionStore.has(key) ? sessionStore.get(key) : null),
  setItem: (key, value) => sessionStore.set(key, String(value)),
  removeItem: (key) => sessionStore.delete(key),
  clear: () => sessionStore.clear(),
};

test.beforeEach(() => {
  localStore.clear();
  sessionStore.clear();
});

test('1. Token storage: saves, retrieves, and clears token in storage', () => {

  assert.equal(getStoredToken(), null);

  setStoredToken('test_jwt_token_123');
  assert.equal(getStoredToken(), 'test_jwt_token_123');
  assert.equal(localStorage.getItem(TOKEN_KEY), 'test_jwt_token_123');
  assert.equal(sessionStorage.getItem(TOKEN_KEY), 'test_jwt_token_123');

  clearStoredToken();
  assert.equal(getStoredToken(), null);
  assert.equal(localStorage.getItem(TOKEN_KEY), null);
  assert.equal(sessionStorage.getItem(TOKEN_KEY), null);
});

test('2. signUp: formats payload to match OpenAPI UserCreate contract', async () => {
  let capturedUrl = null;
  let capturedOptions = null;

  globalThis.fetch = async (url, options) => {
    capturedUrl = url;
    capturedOptions = options;
    return {
      ok: true,
      status: 201,
      json: async () => ({
        id: 42,
        email: 'ivan@example.com',
        role: 'user',
        first_name: 'Іван',
        last_name: 'Франко',
        phone_number: null,
        date_of_birth: null,
      }),
    };
  };

  const result = await signUp({
    name: 'Іван Франко',
    email: '  ivan@example.com  ',
    password: 'password123',
  });

  assert.equal(result.ok, true);
  assert.equal(capturedUrl, '/api/v1/auth/register');
  assert.equal(capturedOptions.method, 'POST');
  assert.equal(capturedOptions.headers['Content-Type'], 'application/json');

  const parsedBody = JSON.parse(capturedOptions.body);
  assert.equal(parsedBody.email, 'ivan@example.com');
  assert.equal(parsedBody.password, 'password123');
  assert.equal(parsedBody.first_name, 'Іван');
  assert.equal(parsedBody.last_name, 'Франко');
  assert.equal(parsedBody.phone_number, null);
  assert.equal(parsedBody.date_of_birth, null);

  assert.equal(result.user.id, 42);
  assert.equal(result.user.role, 'user');
});

test('3. signUp: handles validation errors (422) and server errors (400) cleanly', async () => {
  // Test 422 Validation error
  globalThis.fetch = async () => ({
    ok: false,
    status: 422,
    json: async () => ({
      detail: [
        { loc: ['body', 'password'], msg: 'String should have at least 8 characters', type: 'string_too_short' },
      ],
    }),
  });

  const res422 = await signUp({
    name: 'Test',
    email: 'test@example.com',
    password: 'short',
  });

  assert.equal(res422.ok, false);
  assert.equal(res422.status, 422);
  assert.ok(res422.message.includes('password'));
  assert.ok(res422.message.includes('8 characters'));

  // Test 400 Already registered
  globalThis.fetch = async () => ({
    ok: false,
    status: 400,
    json: async () => ({
      detail: 'User with this email already registered',
    }),
  });

  const res400 = await signUp({
    name: 'Test',
    email: 'existing@example.com',
    password: 'password123',
  });

  assert.equal(res400.ok, false);
  assert.equal(res400.status, 400);
  assert.equal(res400.message, 'Користувач із такою електронною поштою вже зареєстрований.');
});

test('4. signIn: formats form-urlencoded body (username & password) and stores token', async () => {
  localStorage.clear();
  sessionStorage.clear();

  let loginUrl = null;
  let loginOptions = null;
  let meCalled = false;

  globalThis.fetch = async (url, options) => {
    if (url === '/api/v1/auth/login') {
      loginUrl = url;
      loginOptions = options;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          access_token: 'valid_jwt_token_abc',
          token_type: 'bearer',
        }),
      };
    }
    if (url === '/api/v1/auth/me') {
      meCalled = true;
      assert.equal(options.headers.Authorization, 'Bearer valid_jwt_token_abc');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: 10,
          email: 'taras@example.com',
          role: 'user',
          first_name: 'Тарас',
          last_name: 'Шевченко',
        }),
      };
    }
    throw new Error(`Unexpected URL ${url}`);
  };

  const result = await signIn({
    email: 'taras@example.com',
    password: 'mySecurePassword',
  });

  assert.equal(result.ok, true);
  assert.equal(loginUrl, '/api/v1/auth/login');
  assert.equal(loginOptions.method, 'POST');
  assert.equal(loginOptions.headers['Content-Type'], 'application/x-www-form-urlencoded');

  // Verify URLSearchParams
  assert.ok(loginOptions.body instanceof URLSearchParams);
  assert.equal(loginOptions.body.get('username'), 'taras@example.com');
  assert.equal(loginOptions.body.get('password'), 'mySecurePassword');

  assert.equal(result.token, 'valid_jwt_token_abc');
  assert.equal(getStoredToken(), 'valid_jwt_token_abc');
  assert.equal(meCalled, true);
  assert.equal(result.user.id, 10);
  assert.equal(result.user.first_name, 'Тарас');
});

test('5. signIn: handles 401 Incorrect credentials with localized error message', async () => {
  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({
      detail: 'Incorrect username or password',
    }),
  });

  const result = await signIn({
    email: 'wrong@example.com',
    password: 'wrongpassword',
  });

  assert.equal(result.ok, false);
  assert.equal(result.status, 401);
  assert.equal(result.message, 'Невірний email або пароль.');
  assert.equal(getStoredToken(), null);
});

test('6. getCurrentUser: sends Bearer token and clears token on 401 Unauthorized', async () => {
  setStoredToken('expired_or_invalid_token');

  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({
      detail: 'Could not validate credentials',
    }),
  });

  const result = await getCurrentUser();
  assert.equal(result.ok, false);
  assert.equal(result.status, 401);
  // Token should be automatically purged upon 401
  assert.equal(getStoredToken(), null);
});

test('7. signOut: clears tokens from storage', () => {
  setStoredToken('dummy_active_token');
  assert.equal(getStoredToken(), 'dummy_active_token');

  const res = signOut();
  assert.equal(res.ok, true);
  assert.equal(getStoredToken(), null);
});

test('8. apiRequest: provides clean user-facing messages on 502 and 500 server error', async () => {
  globalThis.fetch = async () => ({
    ok: false,
    status: 502,
    json: async () => {
      throw new Error('Not JSON');
    },
  });

  const res502 = await signUp({
    name: 'Test',
    email: 'test502@example.com',
    password: 'password123',
  });

  assert.equal(res502.ok, false);
  assert.equal(res502.status, 502);
  assert.equal(res502.message, 'Сервіс тимчасово недоступний.');

  globalThis.fetch = async () => ({
    ok: false,
    status: 500,
    json: async () => ({
      detail: 'Internal traceback detail should not leak',
    }),
  });

  const res500 = await signUp({
    name: 'Test',
    email: 'test500@example.com',
    password: 'password123',
  });

  assert.equal(res500.ok, false);
  assert.equal(res500.status, 500);
  assert.equal(res500.message, 'Помилка сервера. Спробуйте пізніше.');
});

test('9. updateCurrentUser: sends PATCH /api/v1/auth/me with normalized UserUpdate payload', async () => {
  setStoredToken('profile_jwt_token');
  let capturedUrl = null;
  let capturedOptions = null;

  globalThis.fetch = async (url, options) => {
    capturedUrl = url;
    capturedOptions = options;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        id: 7,
        email: 'olena@example.com',
        role: 'user',
        first_name: 'Олена',
        last_name: null,
        phone_number: '+380501112233',
        date_of_birth: null,
      }),
    };
  };

  const result = await updateCurrentUser({
    email: '  Olena@Example.com  ',
    first_name: '  Олена  ',
    last_name: '   ',
    phone_number: ' +380501112233 ',
    date_of_birth: '',
  });

  assert.equal(result.ok, true);
  assert.equal(capturedUrl, '/api/v1/auth/me');
  assert.equal(capturedOptions.method, 'PATCH');
  assert.equal(capturedOptions.headers['Content-Type'], 'application/json');
  assert.equal(capturedOptions.headers.Authorization, 'Bearer profile_jwt_token');

  const body = JSON.parse(capturedOptions.body);
  assert.deepEqual(body, {
    email: 'olena@example.com',
    first_name: 'Олена',
    last_name: null,
    phone_number: '+380501112233',
    date_of_birth: null,
  });
  assert.equal(result.user.first_name, 'Олена');
});

test('10. updateCurrentUser: handles 409 conflict and clears token on 401', async () => {
  setStoredToken('active_token');

  globalThis.fetch = async () => ({
    ok: false,
    status: 409,
    json: async () => ({
      detail: 'Користувач із таким email вже існує',
    }),
  });

  const res409 = await updateCurrentUser({ email: 'taken@example.com' });
  assert.equal(res409.ok, false);
  assert.equal(res409.status, 409);
  assert.equal(res409.message, 'Користувач із такою електронною поштою вже зареєстрований.');
  assert.equal(getStoredToken(), 'active_token');

  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({
      detail: 'Could not validate credentials',
    }),
  });

  const res401 = await updateCurrentUser({ email: 'me@example.com' });
  assert.equal(res401.ok, false);
  assert.equal(res401.status, 401);
  assert.equal(getStoredToken(), null);
});

test('11. changePassword: sends POST /api/v1/auth/change-password and handles 400 error', async () => {
  setStoredToken('pwd_jwt_token');
  let capturedUrl = null;
  let capturedOptions = null;

  globalThis.fetch = async (url, options) => {
    capturedUrl = url;
    capturedOptions = options;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        message: 'Пароль успішно змінено',
      }),
    };
  };

  const okRes = await changePassword({
    currentPassword: 'oldPassword123',
    newPassword: 'newPassword123',
  });

  assert.equal(okRes.ok, true);
  assert.equal(okRes.message, 'Пароль успішно змінено');
  assert.equal(capturedUrl, '/api/v1/auth/change-password');
  assert.equal(capturedOptions.method, 'POST');
  assert.equal(capturedOptions.headers.Authorization, 'Bearer pwd_jwt_token');
  assert.deepEqual(JSON.parse(capturedOptions.body), {
    current_password: 'oldPassword123',
    new_password: 'newPassword123',
  });

  globalThis.fetch = async () => ({
    ok: false,
    status: 400,
    json: async () => ({
      detail: 'Неправильний поточний пароль',
    }),
  });

  const errRes = await changePassword({
    currentPassword: 'wrongPassword',
    newPassword: 'newPassword123',
  });

  assert.equal(errRes.ok, false);
  assert.equal(errRes.status, 400);
  assert.equal(errRes.message, 'Неправильний поточний пароль');
});

test('10. signInWithGoogle: sends credential, stores JWT (not Google token), and loads profile', async () => {
  let googleOptions = null;
  let meCalled = false;

  globalThis.fetch = async (url, options) => {
    if (url === '/api/v1/auth/google') {
      googleOptions = options;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          access_token: 'google_jwt_token_123',
          token_type: 'bearer',
        }),
      };
    }
    if (url === '/api/v1/auth/me') {
      meCalled = true;
      assert.equal(options.headers.Authorization, 'Bearer google_jwt_token_123');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: 77,
          email: 'olena@example.com',
          role: 'user',
          google_connected: true,
          has_password: false,
        }),
      };
    }
    throw new Error(`Unexpected URL ${url}`);
  };

  const result = await signInWithGoogle('google_id_token_xyz');

  assert.equal(result.ok, true);
  assert.equal(googleOptions.method, 'POST');
  assert.equal(googleOptions.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(googleOptions.body), { credential: 'google_id_token_xyz' });
  assert.equal(result.token, 'google_jwt_token_123');
  assert.equal(getStoredToken(), 'google_jwt_token_123');
  assert.notEqual(getStoredToken(), 'google_id_token_xyz');
  assert.equal(meCalled, true);
  assert.equal(result.user.google_connected, true);
  assert.equal(result.user.has_password, false);
});

test('11. signInWithGoogle: returns 409 conflict without storing token and handles empty credential', async () => {
  const emptyRes = await signInWithGoogle('   ');
  assert.equal(emptyRes.ok, false);
  assert.equal(getStoredToken(), null);

  globalThis.fetch = async () => ({
    ok: false,
    status: 409,
    json: async () => ({
      detail: 'Акаунт із таким email уже існує.',
    }),
  });

  const conflictRes = await signInWithGoogle('google_id_token_xyz');
  assert.equal(conflictRes.ok, false);
  assert.equal(conflictRes.status, 409);
  assert.equal(conflictRes.message, 'Акаунт із таким email уже існує.');
  assert.equal(getStoredToken(), null);
});

test('12. linkGoogleAccount: sends credential + password, stores JWT, and handles 401', async () => {
  let linkOptions = null;

  globalThis.fetch = async (url, options) => {
    if (url === '/api/v1/auth/google/link') {
      linkOptions = options;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          access_token: 'linked_jwt_token_456',
          token_type: 'bearer',
        }),
      };
    }
    if (url === '/api/v1/auth/me') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: 10,
          email: 'taras@example.com',
          role: 'user',
          google_connected: true,
          has_password: true,
        }),
      };
    }
    throw new Error(`Unexpected URL ${url}`);
  };

  const okRes = await linkGoogleAccount({
    credential: 'google_id_token_xyz',
    password: 'existingPassword123',
  });

  assert.equal(okRes.ok, true);
  assert.equal(linkOptions.method, 'POST');
  assert.deepEqual(JSON.parse(linkOptions.body), {
    credential: 'google_id_token_xyz',
    password: 'existingPassword123',
  });
  assert.equal(getStoredToken(), 'linked_jwt_token_456');
  assert.equal(okRes.user.google_connected, true);

  clearStoredToken();

  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({
      detail: 'Неправильний пароль для підтвердження володіння акаунтом',
    }),
  });

  const errRes = await linkGoogleAccount({
    credential: 'google_id_token_xyz',
    password: 'wrongPassword',
  });

  assert.equal(errRes.ok, false);
  assert.equal(errRes.status, 401);
  assert.equal(errRes.message, 'Неправильний пароль для підтвердження володіння акаунтом');
  assert.equal(getStoredToken(), null);
});
