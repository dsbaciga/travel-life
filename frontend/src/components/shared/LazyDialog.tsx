import { Suspense, type ReactNode } from 'react';
import toast from 'react-hot-toast';
import ErrorBoundary from '../ErrorBoundary';

interface LazyDialogProps {
  /** Close the dialog's owner state, so a failed dialog is not left half open. */
  onError: () => void;
  children: ReactNode;
}

/**
 * Wraps a dialog loaded with `React.lazy` that is opened from an always-mounted
 * surface (navbar, bottom bar, trip header).
 *
 * Its code can fail to arrive: no connection, or a new release replaced the file.
 * Without a boundary here that error reaches the one around the whole app and takes
 * the page down with it; instead the dialog closes and a toast says what to do.
 * Start the import when the surface opens so there is normally nothing to wait for.
 */
export default function LazyDialog({ onError, children }: LazyDialogProps) {
  return (
    <ErrorBoundary
      fallback={<></>}
      onError={() => {
        toast.error("Couldn't open that. Check your connection and reload the page.");
        onError();
      }}
    >
      <Suspense fallback={null}>{children}</Suspense>
    </ErrorBoundary>
  );
}
