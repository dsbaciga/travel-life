import { BrowserRouter, Routes, Route, Navigate, Link, useLocation } from 'react-router';
import AppToaster from './components/AppToaster';
import { useEffect, useState, Suspense, type ReactNode } from 'react';
import LoadingSpinner from './components/LoadingSpinner';
import Icon from './components/ui/Icon';
import ProtectedRoute from './components/ProtectedRoute';
import LegacyInboxRedirect from './components/LegacyInboxRedirect';
import ScrollToTop from './components/ScrollToTop';
import ErrorBoundary from './components/ErrorBoundary';
import { debugLogger } from './utils/debugLogger';
import { lazyWithRetry } from './lib/lazyWithRetry';
import { migrateFromLocalStorage } from './utils/authMigration';
import { cleanupExpiredDrafts } from './utils/draftStorage';
import {
  useInitializeAuth,
  useIsAuthInitialized,
  useIsAuthenticated,
  useUser,
} from './store/authStore';
import {
  getQueryClient,
  getQueryPersister,
  getMaxCacheAge,
  PersistQueryClientProvider,
  dehydrateQueryFilter,
} from './lib/queryClientSetup';

// Lazy-loaded authenticated global chrome (kept out of the entry chunk for public/login routes)
const Navbar = lazyWithRetry('Navbar', () => import('./components/Navbar'));
const MobileBottomNav = lazyWithRetry('MobileBottomNav', () => import('./components/MobileBottomNav'));
const HomeTimezonePrompt = lazyWithRetry('HomeTimezonePrompt', () => import('./components/HomeTimezonePrompt'));
const PwaStatusLayer = lazyWithRetry('PwaStatusLayer', () => import('./components/pwa/PwaStatusLayer'));
const PdfImportWatcher = lazyWithRetry('PdfImportWatcher', () => import('./components/PdfImportWatcher'));
const AddAnythingSheet = lazyWithRetry('AddAnythingSheet', () => import('./components/AddAnythingSheet'));
const GlobalDropTarget = lazyWithRetry('GlobalDropTarget', () => import('./components/GlobalDropTarget'));
const KeyboardShortcutsHelp = lazyWithRetry('KeyboardShortcutsHelp', () => import('./components/KeyboardShortcutsHelp'));

// Lazy-loaded page components for route-level code splitting
const LoginPage = lazyWithRetry('LoginPage', () => import('./pages/LoginPage'));
const RegisterPage = lazyWithRetry('RegisterPage', () => import('./pages/RegisterPage'));
const AcceptInvitePage = lazyWithRetry('AcceptInvitePage', () => import('./pages/AcceptInvitePage'));
const TripInvitePage = lazyWithRetry('TripInvitePage', () => import('./pages/TripInvitePage'));
const PublicTripPage = lazyWithRetry('PublicTripPage', () => import('./pages/PublicTripPage'));
const DashboardPage = lazyWithRetry('DashboardPage', () => import('./pages/DashboardPage'));
const TripsPage = lazyWithRetry('TripsPage', () => import('./pages/TripsPage'));
const TripFormPage = lazyWithRetry('TripFormPage', () => import('./pages/TripFormPage'));
const TripDetailPage = lazyWithRetry('TripDetailPage', () => import('./pages/TripDetailPage'));
const TripStoryPage = lazyWithRetry('TripStoryPage', () => import('./pages/TripStoryPage'));
const PublicTripStoryPage = lazyWithRetry('PublicTripStoryPage', () => import('./pages/PublicTripStoryPage'));
const AlbumDetailPage = lazyWithRetry('AlbumDetailPage', () => import('./pages/AlbumDetailPage'));
const GlobalAlbumsPage = lazyWithRetry('GlobalAlbumsPage', () => import('./pages/GlobalAlbumsPage'));
const CompanionsPage = lazyWithRetry('CompanionsPage', () => import('./pages/CompanionsPage'));
const CompanionDossierPage = lazyWithRetry('CompanionDossierPage', () => import('./pages/CompanionDossierPage'));
const PlacesVisitedPage = lazyWithRetry('PlacesVisitedPage', () => import('./pages/PlacesVisitedPage'));
const TripComparisonPage = lazyWithRetry('TripComparisonPage', () => import('./pages/TripComparisonPage'));
const SettingsPage = lazyWithRetry('SettingsPage', () => import('./pages/SettingsPage'));
const LibraryPage = lazyWithRetry('LibraryPage', () => import('./pages/LibraryPage'));
const TravelStatsPage = lazyWithRetry('TravelStatsPage', () => import('./pages/TravelStatsPage'));
const TripCalendarPage = lazyWithRetry('TripCalendarPage', () => import('./pages/TripCalendarPage'));
const ChecklistsPage = lazyWithRetry('ChecklistsPage', () => import('./pages/ChecklistsPage'));
const SavedLinksInboxPage = lazyWithRetry('SavedLinksInboxPage', () => import('./pages/SavedLinksInboxPage'));
const ShareTargetPage = lazyWithRetry('ShareTargetPage', () => import('./pages/ShareTargetPage'));
const FoodLogPage = lazyWithRetry('FoodLogPage', () => import('./pages/FoodLogPage'));
const YearInReviewPage = lazyWithRetry('YearInReviewPage', () => import('./pages/YearInReviewPage'));
const ChecklistDetailPage = lazyWithRetry('ChecklistDetailPage', () => import('./pages/ChecklistDetailPage'));
const TripSeriesListPage = lazyWithRetry('TripSeriesListPage', () => import('./pages/TripSeriesListPage'));
const TripSeriesPage = lazyWithRetry('TripSeriesPage', () => import('./pages/TripSeriesPage'));

/** One piece of global chrome: if it fails, it disappears and the others keep working. */
function ChromeBoundary({
  name,
  fallback = null,
  children,
}: {
  name: string;
  fallback?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ErrorBoundary
      fallback={null}
      onError={(error, errorInfo) => {
        debugLogger.error(`${name} failed`, error, {
          component: 'App',
          operation: 'ErrorBoundary',
          data: { componentStack: errorInfo.componentStack },
        });
      }}
    >
      <Suspense fallback={fallback}>{children}</Suspense>
    </ErrorBoundary>
  );
}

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
  const user = useUser();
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
          // A paused mutation saved to disk comes back without its function and can't be replayed.
          shouldDehydrateMutation: () => false,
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
            <>
              <ChromeBoundary name="PdfImportWatcher">
                <PdfImportWatcher />
              </ChromeBoundary>
              <ChromeBoundary name="AddAnythingSheet">
                <AddAnythingSheet />
              </ChromeBoundary>
              <ChromeBoundary name="GlobalDropTarget">
                <GlobalDropTarget />
              </ChromeBoundary>
              <ChromeBoundary name="KeyboardShortcutsHelp">
                <KeyboardShortcutsHelp />
              </ChromeBoundary>
            </>
          )}
          {/* Skip to content link for accessibility */}
          <a href="#main-content" className="skip-link">
            Skip to main content
          </a>
          {isAuthenticated && (
            <ChromeBoundary
              name="Navbar"
              fallback={<div className="h-16" aria-hidden="true" />}
            >
              <Navbar />
            </ChromeBoundary>
          )}
          {isAuthenticated && user && !user.timezone && (
            <ChromeBoundary name="HomeTimezonePrompt">
              <HomeTimezonePrompt />
            </ChromeBoundary>
          )}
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
          {isAuthenticated && (
            <ChromeBoundary name="MobileBottomNav">
              <MobileBottomNav />
            </ChromeBoundary>
          )}
          {/* Global offline banner + the only route to sync-conflict
              resolution. Signed-in only: both read the current user's
              offline queue. */}
          {isAuthenticated && (
            <ChromeBoundary name="PwaStatusLayer">
              <PwaStatusLayer />
            </ChromeBoundary>
          )}
        </ErrorBoundary>
      </BrowserRouter>
    </PersistQueryClientProvider>
  );
}

export default App;
