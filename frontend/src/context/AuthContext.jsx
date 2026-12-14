import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  changePassword as changeUserPassword,
  clearStoredToken,
  getCurrentUser,
  getStoredToken,
  linkGoogleAccount,
  signIn,
  signInWithGoogle,
  signOut,
  signUp,
  updateCurrentUser,
} from '../components/AuthModal/authApi';
import { AuthContext } from './authContextInstance';

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getStoredToken());
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(() => Boolean(getStoredToken()));

  const refreshUser = useCallback(async (explicitToken) => {
    const t = explicitToken || getStoredToken();
    if (!t) {
      setUser(null);
      setToken(null);
      return { ok: false, message: 'Користувач не авторизований.' };
    }

    const result = await getCurrentUser(t);
    if (result.ok && result.user) {
      setUser(result.user);
      setToken(t);
      return result;
    }

    setUser(null);
    setToken(null);
    clearStoredToken();
    return result;
  }, []);

  useEffect(() => {
    let cancelled = false;
    const initialToken = getStoredToken();

    if (initialToken) {
      getCurrentUser(initialToken)
        .then((res) => {
          if (cancelled) return;
          if (res.ok && res.user) {
            setUser(res.user);
            setToken(initialToken);
          } else {
            setUser(null);
            setToken(null);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setUser(null);
            setToken(null);
          }
        })
        .finally(() => {
          if (!cancelled) setIsLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, []);

  const applyAuthResult = useCallback(async (result) => {
    if (result.ok) {
      setToken(result.token);
      if (result.user) {
        setUser(result.user);
      } else {
        await refreshUser(result.token);
      }
    }
    return result;
  }, [refreshUser]);

  const login = useCallback(async (credentials) => {
    const result = await signIn(credentials);
    return applyAuthResult(result);
  }, [applyAuthResult]);

  const loginWithGoogle = useCallback(async (credential) => {
    const result = await signInWithGoogle(credential);
    return applyAuthResult(result);
  }, [applyAuthResult]);

  const linkGoogle = useCallback(async (payload) => {
    const result = await linkGoogleAccount(payload);
    return applyAuthResult(result);
  }, [applyAuthResult]);

  const register = useCallback(async (data) => {
    const result = await signUp(data);
    if (!result.ok) {
      return result;
    }

    const loginResult = await login({ email: data.email, password: data.password });
    if (loginResult.ok) {
      return {
        ...loginResult,
        user: loginResult.user || result.user,
        autoLoggedIn: true,
      };
    }

    return {
      ok: true,
      user: result.user,
      autoLoggedIn: false,
      loginError: loginResult.message,
    };
  }, [login]);

  const logout = useCallback(() => {
    signOut();
    setToken(null);
    setUser(null);
  }, []);

  const updateProfile = useCallback(async (profileData) => {
    const result = await updateCurrentUser(profileData, token || getStoredToken());
    if (result.ok && result.user) {
      setUser(result.user);
    } else if (result.status === 401 || result.status === 403) {
      setUser(null);
      setToken(null);
    }
    return result;
  }, [token]);

  const changePassword = useCallback(async (passwordData) => {
    const result = await changeUserPassword(passwordData, token || getStoredToken());
    if (!result.ok && (result.status === 401 || result.status === 403)) {
      setUser(null);
      setToken(null);
    }
    return result;
  }, [token]);

  const value = useMemo(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(user && token),
      isLoading,
      login,
      loginWithGoogle,
      linkGoogle,
      register,
      logout,
      refreshUser,
      updateProfile,
      changePassword,
    }),
    [user, token, isLoading, login, loginWithGoogle, linkGoogle, register, logout, refreshUser, updateProfile, changePassword]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export default AuthProvider;

