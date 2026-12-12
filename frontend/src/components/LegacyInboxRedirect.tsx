import { Navigate, useLocation } from 'react-router';

/** `/saved-links` became `/inbox`. Keeps the query and hash (`?reviewImport=7`) that old notifications carry. */
export default function LegacyInboxRedirect() {
  const { search, hash } = useLocation();
  return <Navigate to={`/inbox${search}${hash}`} replace />;
}
