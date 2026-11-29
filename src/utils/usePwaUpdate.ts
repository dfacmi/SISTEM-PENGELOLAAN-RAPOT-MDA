import { useCallback, useEffect, useState } from 'react';

export const PWA_UPDATE_EVENT = 'siakad-mda-sw-update';

let activeRegistration: ServiceWorkerRegistration | null = null;
let waitingWorker: ServiceWorker | null = null;
let updateDetected = false;
let reloadScheduled = false;

function dispatchUpdateBanner() {
  updateDetected = true;
  window.dispatchEvent(new CustomEvent(PWA_UPDATE_EVENT));
}

function notifyUpdateAvailable(reg: ServiceWorkerRegistration) {
  activeRegistration = reg;
  if (reg.waiting) {
    waitingWorker = reg.waiting;
    dispatchUpdateBanner();
  }
}

export function registerPwaServiceWorker() {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !import.meta.env.PROD
  ) {
    return;
  }

  const hadInitialController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadScheduled) {
      window.location.reload();
      return;
    }
    if (hadInitialController) {
      dispatchUpdateBanner();
    }
  });

  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'SW_UPDATED' && hadInitialController) {
      dispatchUpdateBanner();
    }
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        activeRegistration = reg;

        if (reg.waiting && navigator.serviceWorker.controller) {
          notifyUpdateAvailable(reg);
        }

        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (
              (installing.state === 'installed' || installing.state === 'activated') &&
              (hadInitialController || Boolean(navigator.serviceWorker.controller))
            ) {
              waitingWorker = reg.waiting || (installing.state === 'installed' ? installing : null);
              dispatchUpdateBanner();
            }
          });
        });

        const checkUpdate = () => {
          reg.update().catch(() => {});
        };

        window.addEventListener('focus', checkUpdate);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkUpdate();
          }
        });
        window.setInterval(checkUpdate, 10 * 60 * 1000);
        checkUpdate();
      })
      .catch((err) => {
        console.warn('Registrasi Service Worker PWA dilewati:', err);
      });
  });
}

export function usePwaUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState<boolean>(() =>
    Boolean(waitingWorker || updateDetected)
  );
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const onUpdateEvent = () => {
      setUpdateAvailable(true);
      setDismissed(false);
    };
    window.addEventListener(PWA_UPDATE_EVENT, onUpdateEvent);
    if (
      (activeRegistration?.waiting && navigator.serviceWorker.controller) ||
      updateDetected
    ) {
      setUpdateAvailable(true);
    }
    return () => {
      window.removeEventListener(PWA_UPDATE_EVENT, onUpdateEvent);
    };
  }, []);

  const applyUpdate = useCallback(() => {
    const target = waitingWorker || activeRegistration?.waiting;
    reloadScheduled = true;
    if (target) {
      target.postMessage({ type: 'SKIP_WAITING' });
      window.setTimeout(() => {
        window.location.reload();
      }, 650);
    } else {
      window.location.reload();
    }
  }, []);

  const dismissUpdateBanner = useCallback(() => {
    setDismissed(true);
  }, []);

  return {
    updateAvailable: updateAvailable && !dismissed,
    applyUpdate,
    dismissUpdateBanner,
  };
}
