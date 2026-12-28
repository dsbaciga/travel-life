import { BrowserRouter, Routes, Route, Navigate, Link, useLocation } from 'react-router';
import AppToaster from './components/AppToaster';
import React, { useEffect, useState, Suspense } from 'react';
import LoadingSpinner from './components/LoadingSpinner';
import Icon from './components/ui/Icon';
import ProtectedRoute from './components/ProtectedRoute';
import LegacyInboxRedirect from './components/LegacyInboxRedirect';
import Navbar from './components/Navbar';
import HomeTimezonePrompt from './components/HomeTimezonePrompt';
import MobileBottomNav from './components/MobileBottomNav';
import ScrollToTop from './components/ScrollToTop';
import ErrorBoundary from './components/ErrorBoundary';
import PwaStatusLayer from './components/pwa/PwaStatusLayer';
import { debugLogger } from './utils/debugLogger';
import { migrateFromLocalStorage } from './utils/authMigration';
import { cleanupExpiredDrafts } from './utils/draftStorage';
import {
  useInitializeAuth,
  useIsAuthInitialized,
  useIsAuthenticated,
} from './store/authStore';
import {
  getQueryClient,
  getQueryPersister,
  getMaxCacheAge,
  PersistQueryClientProvider,
  dehydrateQueryFilter,
} from './lib/queryClientSetup';

const CHUNK_RELOAD_SESSION_KEY = 'travel_life_chunk_reload';

function isChunkLoadError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String(err.name) : '';
  const message = 'message' in err ? String(err.message) : '';
  return (
    name === 'ChunkLoadError' ||
    message.includes('Loading chunk') ||
    message.includes('Failed to fetch dynamically imported module') ||
    message.includes('Importing a module script failed') ||
    message.includes('error loading dynamically imported module') ||
    message.includes('Load failed')
  );
}

/**
 * Wrap React.lazy so a stale chunk hash after a deploy triggers at most one
 * full-page reload per session (guarded by sessionStorage), then retries.
 */
function lazyWithRetry<T extends React.ComponentType<Record<string, unknown>>>(
  importFn: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return React.lazy(() =>
    importFn()
      .then((mod) => {
        try {
          sessionStorage.removeItem(CHUNK_RELOAD_SESSION_KEY);
        } catch {
          // Ignore storage access errors in restricted browsing contexts
        }
        return mod;
      })
      .catch((err: unknown) => {
        if (isChunkLoadError(err) && typeof window !== 'undefined') {
          try {
            if (!sessionStorage.getItem(CHUNK_RELOAD_SESSION_KEY)) {
              sessionStorage.setItem(CHUNK_RELOAD_SESSION_KEY, '1');
              window.location.reload();
            }
          } catch {
            // Avoid an infinite reload loop if sessionStorage is unavailable
          }
        }
        return importFn();
      })
  );
}

// Lazy-loaded authenticated global chrome (kept out of the entry chunk for public/login routes)
const PdfImportWatcher = lazyWithRetry(() => import('./components/PdfImportWatcher'));
const AddAnythingSheet = lazyWithRetry(() => import('./components/AddAnythingSheet'));
const GlobalDropTarget = lazyWithRetry(() => import('./components/GlobalDropTarget'));
const KeyboardShortcutsHelp = lazyWithRetry(() => import('./components/KeyboardShortcutsHelp'));

// Lazy-loaded page components for route-level code splitting
const LoginPage = lazyWithRetry(() => import('./pages/LoginPage'));
const RegisterPage = lazyWithRetry(() => import('./pages/RegisterPage'));
const AcceptInvitePage = lazyWithRetry(() => import('./pages/AcceptInvitePage'));
const TripInvitePage = lazyWithRetry(() => import('./pages/TripInvitePage'));
const PublicTripPage = lazyWithRetry(() => import('./pages/PublicTripPage'));
const DashboardPage = lazyWithRetry(() => import('./pages/DashboardPage'));
const TripsPage = lazyWithRetry(() => import('./pages/TripsPage'));
const TripFormPage = lazyWithRetry(() => import('./pages/TripFormPage'));
const TripDetailPage = lazyWithRetry(() => import('./pages/TripDetailPage'));
const TripStoryPage = lazyWithRetry(() => import('./pages/TripStoryPage'));
const PublicTripStoryPage = lazyWithRetry(() => import('./pages/PublicTripStoryPage'));
const AlbumDetailPage = lazyWithRetry(() => import('./pages/AlbumDetailPage'));
const GlobalAlbumsPage = lazyWithRetry(() => import('./pages/GlobalAlbumsPage'));
const CompanionsPage = lazyWithRetry(() => import('./pages/CompanionsPage'));
const CompanionDossierPage = lazyWithRetry(() => import('./pages/CompanionDossierPage'));
const PlacesVisitedPage = lazyWithRetry(() => import('./pages/PlacesVisitedPage'));
const TripComparisonPage = lazyWithRetry(() => import('./pages/TripComparisonPage'));
const SettingsPage = lazyWithRetry(() => import('./pages/SettingsPage'));
const LibraryPage = lazyWithRetry(() => import('./pages/LibraryPage'));
const TravelStatsPage = lazyWithRetry(() => import('./pages/TravelStatsPage'));
const TripCalendarPage = lazyWithRetry(() => import('./pages/TripCalendarPage'));
const ChecklistsPage = lazyWithRetry(() => import('./pages/ChecklistsPage'));
const SavedLinksInboxPage = lazyWithRetry(() => import('./pages/SavedLinksInboxPage'));
const ShareTargetPage = lazyWithRetry(() => import('./pages/ShareTargetPage'));
const FoodLogPage = lazyWithRetry(() => import('./pages/FoodLogPage'));
const YearInReviewPage = lazyWithRetry(() => import('./pages/YearInReviewPage'));
const ChecklistDetailPage = lazyWithRetry(() => import('./pages/ChecklistDetailPage'));
const TripSeriesListPage = lazyWithRetry(() => import('./pages/TripSeriesListPage'));
const TripSeriesPage = lazyWithRetry(() => import('./pages/TripSeriesPage'));

const STATIC_ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Home — Travel Life',
  '/trips': 'Trips — Travel Life',
  '/trips/new': 'New trip — Travel Life',
  '/trips/compare': 'Compare trips — Travel Life',
  '/library': 'Library — Travel Life',
  '/places-visited': 'Places — Travel Life',
  '/albums': 'Albums — Travel Life',
  '/food-log': 'Food log — Travel Life',
  '/travel-stats': 'Travel stats — Travel Life',
  '/year-in-review': 'Year in review — Travel Life',
  '/checklists': 'Checklists — Travel Life',
  '/companions': 'Companions — Travel Life',
  '/trip-calendar': 'Trip calendar — Travel Life',
  '/trip-series': 'Trip series — Travel Life',
  '/inbox': 'Inbox — Travel Life',
  '/share-target': 'Add — Travel Life',
  '/settings': 'Settings — Travel Life',
  '/login': 'Sign in — Travel Life',
  '/register': 'Register — Travel Life',
  '/accept-invite': 'Accept invitation — Travel Life',
  '/trip-invite': 'Trip invitation — Travel Life',
};

function resolveRouteTitle(pathname: string): string | null {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (normalized === '/') return null;
  if (STATIC_ROUTE_TITLES[normalized]) {
    return STATIC_ROUTE_TITLES[normalized];
  }
  if (/^\/trips\/[^/]+\/edit$/.test(normalized)) {
    return 'Edit trip — Travel Life';
  }
  if (/^\/trips\/[^/]+\/albums\/[^/]+$/.test(normalized)) {
    return 'Album — Travel Life';
  }
  if (/^\/checklists\/[^/]+$/.test(normalized)) {
    return 'Checklist — Travel Life';
  }
  if (/^\/trip-series\/[^/]+$/.test(normalized)) {
    return 'Trip series — Travel Life';
  }
  if (/^\/trips\/[^/]+\/story$/.test(normalized)) {
    return 'Trip story — Travel Life';
  }
  if (/^\/share\/[^/]+\/story$/.test(normalized)) {
    return null; // PublicTripStoryPage names the trip
  }
  // TripDetailPage (/trips/:id), PublicTripPage (/share/:token), and CompanionDossierPage (/companions/:id) set specific titles
  if (
    /^\/trips\/[^/]+$/.test(normalized) ||
    /^\/share\/[^/]+$/.test(normalized) ||
    /^\/companions\/[^/]+$/.test(normalized)
  ) {
    return null;
  }
  return 'Page not found — Travel Life';
}

function RouteTitleSync() {
  const { pathname } = useLocation();

  useEffect(() => {
    const title = resolveRouteTitle(pathname);
    if (title) {
      document.title = title;
    }
  }, [pathname]);

  return null;
}

function NotFoundView() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4 py-16">
      <div className="text-center max-w-md space-y-4">
        <div className="flex justify-center text-primary-600 dark:text-gold" aria-hidden="true">
          <Icon name="explore" size={48} />
        </div>
        <h1 className="text-2xl font-display font-bold text-charcoal dark:text-white">
          Page not found
        </h1>
        <p className="text-sm text-slate dark:text-dusk-400">
          This page doesn&apos;t exist or may have moved.
        </p>
        <div className="pt-2">
          <Link to="/dashboard" className="btn btn-primary inline-flex items-center gap-2">
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}

// Get the configured query client and persister for PWA offline support
const queryClient = getQueryClient();
const persister = getQueryPersister();
const maxAge = getMaxCacheAge();

function App() {
  const initializeAuth = useInitializeAuth();
  const isInitialized = useIsAuthInitialized();
  const isAuthenticated = useIsAuthenticated();
  // Toasts sit below the 64px top bar on phones so they never cover its controls.
  const [isPhone, setIsPhone] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsPhone(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Initialize auth on app mount (handles page refresh)
  useEffect(() => {
    // Migrate from localStorage to secure storage (one-time cleanup)
    migrateFromLocalStorage();
    // Clean up expired draft form data
    cleanupExpiredDrafts();
    // Initialize auth via silent refresh using httpOnly cookie
    initializeAuth();
  }, [initializeAuth]);

  // Global error handler for unhandled errors
  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      debugLogger.error('Global unhandled error', event.error, {
        component: 'App',
        operation: 'window.onerror',
        data: {
          message: event.message,
          filename: event.filename,
          lineno: event.lineno,
          colno: event.colno,
          stack: event.error?.stack,
        },
      });
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      debugLogger.error('Global unhandled promise rejection', event.reason, {
        component: 'App',
        operation: 'window.onunhandledrejection',
        data: {
          reason: event.reason,
          promise: event.promise,
        },
      });
    };

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    debugLogger.log('Global error handlers installed', { component: 'App', operation: 'setup' });
    debugLogger.log('Access window.__debugLogger.getRecentContext() to see recent debug logs', { component: 'App', operation: 'setup' });

    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  // Show loading state while checking auth
  if (!isInitialized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-cream dark:bg-navy-900">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 mx-auto"></div>
          <p className="mt-4 text-slate dark:text-warm-gray">Loading…</p>
        </div>
      </div>
    );
  }

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge,
        dehydrateOptions: {
          shouldDehydrateQuery: dehydrateQueryFilter,
        },
      }}
      onSuccess={() => {
        // Called when the cache has been restored
        debugLogger.log('Cache restored from IndexedDB', { component: 'App', operation: 'QueryPersist' });
      }}
    >
      <BrowserRouter>
        <ErrorBoundary
          onError={(error, errorInfo) => {
            debugLogger.error('ErrorBoundary caught error', error, {
              component: 'App',
              operation: 'ErrorBoundary',
              data: { componentStack: errorInfo.componentStack },
            });
          }}
        >
          <RouteTitleSync />
          <ScrollToTop />
          <AppToaster
            position={isPhone ? 'top-center' : 'top-right'}
            containerClassName="z-[100]"
            containerStyle={isPhone && isAuthenticated ? { top: 72 } : undefined}
          />
          {isAuthenticated && (
            <ErrorBoundary fallback={null}>
              <Suspense fallback={null}>
                <PdfImportWatcher />
                <AddAnythingSheet />
                <GlobalDropTarget />
                <KeyboardShortcutsHelp />
              </Suspense>
            </ErrorBoundary>
          )}
          {/* Skip to content link for accessibility */}
          <a href="#main-content" className="skip-link">
            Skip to main content
          </a>
          <Navbar />
          <HomeTimezonePrompt />
          {/* Bottom padding clears MobileBottomNav, which is h-16 plus a 2px top
              border plus its own safe-area-inset-bottom. A flat pb-16 was 2px
              short on every phone and ~36px short on one with a home indicator,
              hiding the end of every page behind the nav. */}
          <main
            id="main-content"
            className={
              isAuthenticated
                ? 'pt-16 sm:pt-20 pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:pb-0'
                : undefined
            }
            tabIndex={-1}
          >
            <Suspense fallback={<LoadingSpinner.FullPage message="Loading page…" />}>
            <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/login" element={<ErrorBoundary><LoginPage /></ErrorBoundary>} />
              <Route path="/register" element={<ErrorBoundary><RegisterPage /></ErrorBoundary>} />
              <Route path="/accept-invite" element={<ErrorBoundary><AcceptInvitePage /></ErrorBoundary>} />
              <Route path="/trip-invite" element={<ErrorBoundary><TripInvitePage /></ErrorBoundary>} />
              <Route path="/share/:token" element={<ErrorBoundary><PublicTripPage /></ErrorBoundary>} />
              <Route path="/share/:token/story" element={<ErrorBoundary><PublicTripStoryPage /></ErrorBoundary>} />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <DashboardPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/trips"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <TripsPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/trips/new"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <TripFormPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/trips/:id"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <TripDetailPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/trips/:id/story"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <TripStoryPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/trips/:id/edit"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <TripFormPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/trips/:tripId/albums/:albumId"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <AlbumDetailPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/albums"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <GlobalAlbumsPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/companions"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <CompanionsPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/companions/:id"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <CompanionDossierPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/trips/compare"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <TripComparisonPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/places-visited"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <PlacesVisitedPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/library"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <LibraryPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/travel-stats"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <TravelStatsPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/trip-calendar"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <TripCalendarPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/year-in-review"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <YearInReviewPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/checklists"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <ChecklistsPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/food-log"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <FoodLogPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              {/* Phone share-sheet landing; handles its own sign-in redirect so the payload survives it. */}
              <Route
                path="/share-target"
                element={
                  <ErrorBoundary>
                    <ShareTargetPage />
                  </ErrorBoundary>
                }
              />
              <Route
                path="/inbox"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <SavedLinksInboxPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              {/* Old address of the Inbox; notifications and bookmarks still use it. */}
              <Route path="/saved-links" element={<LegacyInboxRedirect />} />
              <Route
                path="/checklists/:id"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <ChecklistDetailPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/trip-series"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <TripSeriesListPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/trip-series/:id"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <TripSeriesPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute>
                    <ErrorBoundary>
                      <SettingsPage />
                    </ErrorBoundary>
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<NotFoundView />} />
            </Routes>
            </Suspense>
          </main>
          <MobileBottomNav />
          {/* Global offline banner + the only route to sync-conflict
              resolution. Signed-in only: both read the current user's
              offline queue. */}
          {isAuthenticated && (
            <ErrorBoundary>
              <PwaStatusLayer />
            </ErrorBoundary>
          )}
        </ErrorBoundary>
      </BrowserRouter>
    </PersistQueryClientProvider>
  );
}

export default App;
