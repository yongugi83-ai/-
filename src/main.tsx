import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import './index.css';

if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloadedForUpdate = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Only auto-reload when an existing controller is replaced by a newer SW
    if (!hadController || reloadedForUpdate) return;
    reloadedForUpdate = true;
    window.location.reload();
  });
}

let lastSwCheckAt = 0;

registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;

    const checkForUpdate = () => {
      const now = Date.now();
      if (now - lastSwCheckAt < 30_000) return;
      lastSwCheckAt = now;
      void registration.update().catch(() => {
        // Ignore transient offline update check errors
      });
    };

    // Check immediately on app launch
    checkForUpdate();

    // Check whenever the user switches back into the installed PWA
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate();
      }
    });
    window.addEventListener('focus', checkForUpdate);

    // Periodic check while left open (e.g. desk PC / kiosk)
    window.setInterval(() => {
      void registration.update().catch(() => {});
    }, 5 * 60 * 1000);
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <App />
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>
);
