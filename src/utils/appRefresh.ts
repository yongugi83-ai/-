// Cache-busting hard refresh & live build version watcher.
// Clears Service Worker precaches and forces an HTTP-cache-bypassing navigation
// WITHOUT touching localStorage, sessionStorage, or Firebase IndexedDB auth state,
// so both Google Auth and Staff PIN login sessions + current active menu stay intact.

const APP_VERSION_ENDPOINT = '/api/app-version';
const ACTIVE_TAB_STORAGE_KEY = 'civic_gym_active_tab_v1';
const AUTO_REFRESH_GUARD_KEY = 'civic_gym_auto_refreshed_version_v1';

export const CLIENT_BUILD_ID: string =
  typeof __APP_BUILD_ID__ === 'string' && __APP_BUILD_ID__
    ? __APP_BUILD_ID__
    : 'dev';

export const CLIENT_BUILD_LABEL: string =
  typeof __APP_BUILD_LABEL__ === 'string' && __APP_BUILD_LABEL__
    ? __APP_BUILD_LABEL__
    : '';

export interface ServerVersionInfo {
  version: string;
  label: string;
  mode: 'production' | 'dev';
}

export async function fetchServerAppVersion(): Promise<ServerVersionInfo | null> {
  try {
    const res = await fetch(`${APP_VERSION_ENDPOINT}?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache',
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<ServerVersionInfo>;
    if (typeof data.version !== 'string' || !data.version.trim()) return null;
    return {
      version: data.version.trim(),
      label: typeof data.label === 'string' ? data.label.trim() : '',
      mode: data.mode === 'production' ? 'production' : 'dev',
    };
  } catch {
    return null;
  }
}

export function hasAutoRefreshedForVersion(targetVersion: string): boolean {
  try {
    return (
      window.sessionStorage.getItem(AUTO_REFRESH_GUARD_KEY) === targetVersion
    );
  } catch {
    return false;
  }
}

export function markAutoRefreshedForVersion(targetVersion: string): void {
  try {
    window.sessionStorage.setItem(AUTO_REFRESH_GUARD_KEY, targetVersion);
  } catch {
    // Ignore storage errors
  }
}

export function stripCacheBustParam(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('_v')) {
      url.searchParams.delete('_v');
      window.history.replaceState(
        window.history.state,
        '',
        `${url.pathname}${url.search}${url.hash}`
      );
    }
  } catch {
    // Ignore history errors
  }
}

export async function forceHardRefreshApp(currentTab?: string): Promise<void> {
  // 0. Ensure current tab is preserved in both sessionStorage and URL query
  let preservedTab = currentTab;
  try {
    if (preservedTab) {
      window.sessionStorage.setItem(ACTIVE_TAB_STORAGE_KEY, preservedTab);
    } else {
      preservedTab =
        window.sessionStorage.getItem(ACTIVE_TAB_STORAGE_KEY) ?? undefined;
    }
  } catch {
    // Ignore storage errors
  }

  // 1. Delete all Cache Storage buckets (Workbox precache + runtime static cache)
  //    Does NOT affect localStorage, sessionStorage, or Firebase IndexedDB auth state.
  try {
    if ('caches' in window) {
      const cacheNames = await window.caches.keys();
      await Promise.all(
        cacheNames.map((name) => window.caches.delete(name).catch(() => false))
      );
    }
  } catch {
    // Ignore Cache API errors in restricted environments
  }

  // 2. Unregister stale Service Workers so the next navigation fetches fresh index.html
  //    and fresh hashed JS/CSS directly from network; registerSW() re-registers automatically.
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map((reg) => reg.unregister().catch(() => false))
      );
    }
  } catch {
    // Ignore SW unregistration errors
  }

  // 3. Navigate with cache-busting query param while preserving ?tab=...
  //    Bypasses browser HTTP disk cache, Safari/PWA cache, and CDN cache cleanly.
  try {
    const url = new URL(window.location.href);
    if (preservedTab && preservedTab !== 'today') {
      url.searchParams.set('tab', preservedTab);
    }
    url.searchParams.set('_v', String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}
