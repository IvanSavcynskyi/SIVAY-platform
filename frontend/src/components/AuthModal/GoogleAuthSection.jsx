import { useEffect, useRef, useState } from 'react';
import Button from '../Button/Button';
import { useAuth } from '../../context/useAuth';
import AuthField from './AuthField';
import {
  GOOGLE_CLIENT_ID,
  isGoogleAuthConfigured,
  loadGoogleIdentityServices,
} from './googleIdentity';

export default function GoogleAuthSection({ mode = 'signin', disabled = false, onSuccess }) {
  const { loginWithGoogle, linkGoogle } = useAuth();
  const wrapperRef = useRef(null);
  const buttonContainerRef = useRef(null);
  const googleIdRef = useRef(null);
  const renderedWidthRef = useRef(0);
  const inFlightRef = useRef(false);
  const credentialHandlerRef = useRef(null);

  const [gisStatus, setGisStatus] = useState(() =>
    isGoogleAuthConfigured() ? 'loading' : 'unavailable'
  );
  const [submitting, setSubmitting] = useState(false);
  const [googleError, setGoogleError] = useState('');
  const [pendingCredential, setPendingCredential] = useState('');
  const [linkPassword, setLinkPassword] = useState('');
  const [linkError, setLinkError] = useState('');

  const handleGoogleCredential = async (response) => {
    if (inFlightRef.current || disabled) {
      return;
    }

    const credential = response?.credential;
    if (!credential) {
      setGoogleError('Не вдалося отримати дані від Google. Спробуйте ще раз.');
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    setGoogleError('');
    setLinkError('');

    try {
      const result = await loginWithGoogle(credential);
      if (result.ok) {
        setPendingCredential('');
        setLinkPassword('');
        onSuccess?.(result);
        return;
      }

      if (result.status === 409) {
        setPendingCredential(credential);
        setLinkPassword('');
        return;
      }

      setGoogleError(result.message || 'Не вдалося увійти через Google. Спробуйте ще раз.');
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  useEffect(() => {
    credentialHandlerRef.current = handleGoogleCredential;
  });

  useEffect(() => {
    if (!isGoogleAuthConfigured()) {
      return undefined;
    }

    let cancelled = false;
    renderedWidthRef.current = 0;

    const renderGoogleButton = (googleId) => {
      const container = buttonContainerRef.current;
      const wrapper = wrapperRef.current;
      if (!googleId || !container) return;

      const availableWidth = Math.floor(wrapper?.clientWidth || container.clientWidth || 0);
      const targetWidth = availableWidth > 0 ? Math.min(Math.max(availableWidth, 200), 400) : 280;

      if (
        renderedWidthRef.current > 0 &&
        Math.abs(renderedWidthRef.current - targetWidth) < 2 &&
        container.childElementCount > 0
      ) {
        return;
      }

      renderedWidthRef.current = targetWidth;
      container.innerHTML = '';
      googleId.renderButton(container, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: mode === 'signup' ? 'signup_with' : 'signin_with',
        shape: 'pill',
        locale: 'uk',
        width: targetWidth,
      });
    };

    loadGoogleIdentityServices()
      .then((googleId) => {
        if (cancelled) return;

        googleIdRef.current = googleId;
        googleId.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (response) => credentialHandlerRef.current?.(response),
        });

        renderGoogleButton(googleId);
        setGisStatus('ready');
      })
      .catch(() => {
        if (!cancelled) {
          setGisStatus('error');
        }
      });

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined' && wrapperRef.current) {
      resizeObserver = new ResizeObserver(() => {
        if (!cancelled && googleIdRef.current) {
          renderGoogleButton(googleIdRef.current);
        }
      });
      resizeObserver.observe(wrapperRef.current);
    }

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
    };
  }, [mode]);

  const handleLinkSubmit = async (event) => {
    event.preventDefault();
    if (inFlightRef.current || !pendingCredential) {
      return;
    }

    if (!linkPassword) {
      setLinkError('Введіть пароль наявного акаунта.');
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    setLinkError('');

    try {
      const result = await linkGoogle({
        credential: pendingCredential,
        password: linkPassword,
      });

      if (result.ok) {
        setPendingCredential('');
        setLinkPassword('');
        onSuccess?.(result);
        return;
      }

      if (result.status === 401 && result.message?.includes('Google')) {
        setPendingCredential('');
        setLinkPassword('');
        setGoogleError(result.message);
        return;
      }

      setLinkError(result.message || 'Не вдалося прив’язати Google-акаунт.');
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const handleCancelLink = () => {
    if (submitting) return;
    setPendingCredential('');
    setLinkPassword('');
    setLinkError('');
  };

  if (gisStatus === 'unavailable') {
    return null;
  }

  return (
    <>
      <div className="flex min-w-0 flex-col gap-2.5">
        {gisStatus === 'error' ? (
          <p className="m-0 rounded-xl border border-border-soft bg-[#f7fbf8] px-3.5 py-2.5 text-center text-[13px] leading-[1.4] text-muted">
            Вхід через Google тимчасово недоступний. Використовуйте email та пароль.
          </p>
        ) : (
          <div
            ref={wrapperRef}
            className="relative flex min-h-[44px] w-full max-w-full items-center justify-center overflow-hidden"
          >
            {gisStatus === 'loading' && (
              <div className="flex h-[44px] w-full items-center justify-center rounded-full border border-border-main bg-[#f7fbf8] text-sm font-medium text-muted">
                Завантаження Google-входу…
              </div>
            )}
            <div
              ref={buttonContainerRef}
              className={`flex w-full max-w-full items-center justify-center overflow-hidden ${
                gisStatus !== 'ready' ? 'hidden' : ''
              } ${submitting || disabled ? 'pointer-events-none opacity-60' : ''}`}
            />
          </div>
        )}

        {submitting && (
          <p className="m-0 text-center text-[13px] font-medium text-brand-dark" role="status">
            {pendingCredential ? 'Прив’язуємо Google-акаунт…' : 'Виконуємо вхід через Google…'}
          </p>
        )}

        {googleError && (
          <p
            className="m-0 rounded-xl border border-[#f4c7c3] bg-danger-soft p-3 px-3.5 text-sm leading-[1.4] text-danger"
            role="alert"
          >
            {googleError}
          </p>
        )}

        {pendingCredential && (
          <form
            onSubmit={handleLinkSubmit}
            className="flex flex-col gap-3 rounded-2xl border border-[#bbf7d0] bg-brand-tint/60 p-4"
            noValidate
          >
            <p className="m-0 text-[13.5px] leading-[1.45] text-brand-darkest">
              Акаунт із такою електронною поштою вже існує. Підтвердіть пароль наявного акаунта, щоб
              прив’язати Google і увійти.
            </p>
            <AuthField
              label="Пароль наявного акаунта"
              icon="lock-keyhole"
              name="googleLinkPassword"
              type="password"
              value={linkPassword}
              onChange={(event) => {
                setLinkPassword(event.target.value);
                if (linkError) setLinkError('');
              }}
              error={linkError}
              placeholder="Введіть пароль"
              autoComplete="current-password"
              autoFocus
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={submitting} className="flex-1">
                {submitting ? 'Прив’язуємо…' : 'Прив’язати Google'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={submitting}
                onClick={handleCancelLink}
              >
                Скасувати
              </Button>
            </div>
          </form>
        )}
      </div>

      <div className="flex items-center gap-3 text-[13px] leading-[1.4] text-muted before:h-px before:flex-1 before:bg-border-main after:h-px after:flex-1 after:bg-border-main">
        <span>або</span>
      </div>
    </>
  );
}
