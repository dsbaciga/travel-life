import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import Icon from '../components/ui/Icon';
import Notice from '../components/ui/Notice';
import { useIsAuthenticated, useIsAuthInitialized, useIsAuthLoading } from '../store/authStore';
import { useAddAnythingStore } from '../store/addAnythingStore';
import { collectSharedPayload, purgeExpiredShares } from '../utils/shareStashClient';
import { SHARE_PATH, describeShareError } from '../utils/shareStash';

/**
 * Where the phone's share sheet lands (see the manifest's share_target and the
 * service worker). The payload was parked by the worker; this page collects it
 * and opens the Add anything sheet pre-filled. Nothing is sent until the user
 * confirms there. Signed-out visitors go to sign-in and come back to this URL,
 * so the parked payload survives the login.
 */
export default function ShareTargetPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const isAuthenticated = useIsAuthenticated();
  const isInitialized = useIsAuthInitialized();
  const isLoading = useIsAuthLoading();
  const open = useAddAnythingStore((state) => state.open);
  const id = params.get('id');
  const errorCode = params.get('error');
  const [message, setMessage] = useState<string | null>(errorCode ? describeShareError(errorCode) : null);

  useEffect(() => {
    if (!isInitialized || isLoading || !isAuthenticated) return;
    void purgeExpiredShares();
    if (!id) {
      if (!errorCode) setMessage(describeShareError('lost'));
      return;
    }
    let cancelled = false;
    void collectSharedPayload(id).then((payload) => {
      if (cancelled) return;
      if (!payload) {
        setMessage('That share has expired or was already opened. Share it again, or use Add.');
        return;
      }
      open(payload);
      navigate('/saved-links', { replace: true });
    });
    return () => {
      cancelled = true;
    };
  }, [id, errorCode, isInitialized, isLoading, isAuthenticated, open, navigate]);

  if (isInitialized && !isLoading && !isAuthenticated) {
    const back = `${SHARE_PATH}${id ? `?id=${encodeURIComponent(id)}` : ''}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(back)}`} replace />;
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-12 text-center">
      {message ? (
        <div className="space-y-4">
          <Notice tone="warning">{message}</Notice>
          <button type="button" className="btn btn-primary" onClick={() => open()}>
            <Icon name="add" className="mr-2 inline" size={18} />
            Add something
          </button>
        </div>
      ) : (
        <p className="text-slate dark:text-warm-gray/70" role="status">
          Opening what you shared…
        </p>
      )}
    </div>
  );
}
