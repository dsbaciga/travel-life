import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';

/**
 * Open a view's create form or dialog when the URL carries `?action=new` (or another one-shot
 * action value).
 *
 * The mobile capture sheet navigates straight to a trip view with this param so "Place" and
 * "Photos" land in the add form rather than on a list the user then has to find an Add button
 * on. The param is cleared as soon as it is consumed so a refresh or back-navigation does not
 * reopen the form.
 *
 * @param openCreateForm - Callback that opens the blank create form or dialog.
 * @param options.enabled - Gate for views that cannot act yet (for example while the viewer's
 *   edit access is still loading): pass `false` and the param waits. Defaults to `true`.
 * @param options.action - The `action` value to react to. Defaults to `new`.
 *
 * @example
 * ```typescript
 * useCreateFromUrlParam(openCreateForm);
 * ```
 */
export function useCreateFromUrlParam(
  openCreateForm: () => void,
  options: { enabled?: boolean; action?: string } = {}
): void {
  const { enabled = true, action = 'new' } = options;
  const [searchParams, setSearchParams] = useSearchParams();

  // The Manager's callback identity changes between renders in several
  // Managers; holding it in a ref keeps that from re-running the effect and
  // reopening the form.
  const openRef = useRef(openCreateForm);
  openRef.current = openCreateForm;

  useEffect(() => {
    if (!enabled || searchParams.get('action') !== action) return;

    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('action');
        return next;
      },
      { replace: true }
    );

    openRef.current();
  }, [enabled, action, searchParams, setSearchParams]);
}
