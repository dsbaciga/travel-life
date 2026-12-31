import { createRoot } from 'react-dom/client'
import type { Workbox } from 'workbox-window'
// Font subsets use CSS unicode-range so browsers only fetch needed scripts at runtime;
// non-Latin .woff2 files are excluded from install-time precache in vite.config.ts and
// cached on demand by src/sw.ts.
import '@fontsource/crimson-pro/latin-400.css'
import '@fontsource/crimson-pro/latin-ext-400.css'
import '@fontsource/crimson-pro/vietnamese-400.css'
import '@fontsource/crimson-pro/latin-400-italic.css'
import '@fontsource/crimson-pro/latin-ext-400-italic.css'
import '@fontsource/crimson-pro/vietnamese-400-italic.css'
import '@fontsource/crimson-pro/latin-600.css'
import '@fontsource/crimson-pro/latin-ext-600.css'
import '@fontsource/crimson-pro/vietnamese-600.css'
import '@fontsource/crimson-pro/latin-700.css'
import '@fontsource/crimson-pro/latin-ext-700.css'
import '@fontsource/crimson-pro/vietnamese-700.css'
import '@fontsource/manrope/latin-400.css'
import '@fontsource/manrope/latin-ext-400.css'
import '@fontsource/manrope/vietnamese-400.css'
import '@fontsource/manrope/greek-400.css'
import '@fontsource/manrope/cyrillic-400.css'
import '@fontsource/manrope/cyrillic-ext-400.css'
import '@fontsource/manrope/latin-500.css'
import '@fontsource/manrope/latin-ext-500.css'
import '@fontsource/manrope/vietnamese-500.css'
import '@fontsource/manrope/greek-500.css'
import '@fontsource/manrope/cyrillic-500.css'
import '@fontsource/manrope/cyrillic-ext-500.css'
import '@fontsource/manrope/latin-600.css'
import '@fontsource/manrope/latin-ext-600.css'
import '@fontsource/manrope/vietnamese-600.css'
import '@fontsource/manrope/greek-600.css'
import '@fontsource/manrope/cyrillic-600.css'
import '@fontsource/manrope/cyrillic-ext-600.css'
import '@fontsource/manrope/latin-700.css'
import '@fontsource/manrope/latin-ext-700.css'
import '@fontsource/manrope/vietnamese-700.css'
import '@fontsource/manrope/greek-700.css'
import '@fontsource/manrope/cyrillic-700.css'
import '@fontsource/manrope/cyrillic-ext-700.css'
import './index.css'
import './styles/modals.css'
import './styles/print.css'
import './styles/map.css'
import App from './App.tsx'
import { installNavigationBlockListener } from './hooks/useNavigationBlock'
import { debugLogger } from './utils/debugLogger'

// Must be added before the router's own popstate listener; see the function's comment.
installNavigationBlockListener();

declare global {
  interface Window {
    workbox?: Workbox;
  }
}

// Dark is the default, but the user's stored choice wins. Applied here, before
// React mounts, so there is no light-to-dark flash on first paint. themeStore
// re-applies the same value on rehydration; both must agree or the Appearance
// toggle in Settings reads the opposite of what is on screen.
{
  let storedTheme: string | null = null;
  try {
    const raw = localStorage.getItem('theme-storage');
    if (raw) storedTheme = JSON.parse(raw)?.state?.theme ?? null;
  } catch {
    // Unparseable or unavailable storage: fall through to the dark default.
  }
  const isDark = storedTheme !== 'light';
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
}

// Register service worker for PWA functionality
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // Read now: by the time 'controlling' fires there is always a controller, so checking then
  // reloaded the page on a first visit too, wiping whatever was being typed into sign-in or sign-up.
  const hadController = navigator.serviceWorker.controller !== null;

  void import('workbox-window')
    .then(({ Workbox }) => {
      const wb = new Workbox('/sw.js');

      // Event fired when a new service worker has installed but is waiting to activate
      wb.addEventListener('waiting', () => {
        debugLogger.log('[SW] New service worker waiting to activate', {
          component: 'ServiceWorker',
          operation: 'waiting',
        });
        // Dispatch a custom event that components can listen for
        window.dispatchEvent(new CustomEvent('sw-waiting', { detail: wb }));
      });

      // Event fired when the service worker has taken control
      wb.addEventListener('controlling', () => {
        debugLogger.log('[SW] Service worker now controlling the page', {
          component: 'ServiceWorker',
          operation: 'controlling',
        });
        // Reload only if there was a previous controller (meaning this is an update)
        if (hadController) {
          window.location.reload();
        }
      });

      // Event fired when the service worker is activated
      wb.addEventListener('activated', (event) => {
        if (event.isUpdate) {
          debugLogger.log('[SW] Service worker updated', {
            component: 'ServiceWorker',
            operation: 'activated',
          });
        } else {
          debugLogger.log('[SW] Service worker activated for the first time', {
            component: 'ServiceWorker',
            operation: 'activated',
          });
        }
      });

      // Event fired if there's an error during registration
      wb.addEventListener('redundant', () => {
        console.warn('[SW] Service worker became redundant');
      });

      // Register the service worker
      wb.register()
        .then((registration) => {
          debugLogger.log('[SW] Service worker registered', {
            component: 'ServiceWorker',
            operation: 'register',
            data: { scope: registration?.scope },
          });
        })
        .catch((error) => {
          console.error('[SW] Service worker registration failed:', error);
        });

      // Expose the workbox instance globally for components to use
      window.workbox = wb;
    })
    .catch((error) => {
      console.error('[SW] Failed to load workbox-window:', error);
    });
}

createRoot(document.getElementById('root')!).render(
  <App />
)
