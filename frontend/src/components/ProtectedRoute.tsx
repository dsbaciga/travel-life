import { Navigate, useLocation } from 'react-router';
import { useIsAuthenticated, useIsAuthInitialized, useIsAuthLoading } from '../store/authStore';

interface ProtectedRouteProps {
  children: React.ReactNode;
}

export default function ProtectedRoute({ children }: ProtectedRouteProps) {
  const isAuthenticated = useIsAuthenticated();
  const isInitialized = useIsAuthInitialized();
  const isLoading = useIsAuthLoading();
  const location = useLocation();

  // Wait for auth initialization before making redirect decision
  if (!isInitialized || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 mx-auto"></div>
          <p className="mt-4 text-navy-600 dark:text-dusk-200">Loading</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    // Carry the full address (query and hash too) through sign-in so a deep link survives it.
    const back = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(back)}`} replace />;
  }

  return <>{children}</>;
}
