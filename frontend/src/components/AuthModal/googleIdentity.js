export const GOOGLE_CLIENT_ID =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GOOGLE_CLIENT_ID?.trim()) || '';

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

let scriptPromise = null;

export function isGoogleAuthConfigured() {
  return Boolean(GOOGLE_CLIENT_ID);
}

export function loadGoogleIdentityServices() {
  if (!isGoogleAuthConfigured()) {
    return Promise.reject(new Error('MISSING_GOOGLE_CLIENT_ID'));
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('NO_BROWSER_ENV'));
  }

  if (window.google?.accounts?.id) {
    return Promise.resolve(window.google.accounts.id);
  }

  if (scriptPromise) {
    return scriptPromise;
  }

  scriptPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existingScript) {
      if (window.google?.accounts?.id) {
        resolve(window.google.accounts.id);
        return;
      }
      existingScript.addEventListener(
        'load',
        () => {
          if (window.google?.accounts?.id) {
            resolve(window.google.accounts.id);
          } else {
            scriptPromise = null;
            reject(new Error('GIS_UNAVAILABLE'));
          }
        },
        { once: true }
      );
      existingScript.addEventListener(
        'error',
        () => {
          scriptPromise = null;
          reject(new Error('GIS_LOAD_FAILED'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;

    script.onload = () => {
      if (window.google?.accounts?.id) {
        resolve(window.google.accounts.id);
      } else {
        scriptPromise = null;
        reject(new Error('GIS_UNAVAILABLE'));
      }
    };

    script.onerror = () => {
      scriptPromise = null;
      script.remove();
      reject(new Error('GIS_LOAD_FAILED'));
    };

    document.head.appendChild(script);
  });

  return scriptPromise;
}
