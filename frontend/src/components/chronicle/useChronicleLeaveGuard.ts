import { useEffect, useRef } from 'react';
import { useNavigationBlock } from '../../hooks/useNavigationBlock';
import { CHRONICLE_URL_PARAMS } from '../../utils/chronicleUrlState';

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  variant: 'warning';
}

/**
 * Asks before the user leaves the page while the Details panel or the Add to Day form holds edits
 * that are not saved: a link, `navigate()`, or the browser's back and forward buttons.
 *
 * The Chronicle rewrites its own URL (day, item, view, place, phase) with `replace`; those changes
 * stay on the same path and do not count as leaving. Picking another item while Details is dirty
 * is guarded separately by the inspector.
 */
export function useChronicleLeaveGuard(
  inspectorDirty: boolean,
  composerDirty: boolean,
  confirm: (options: ConfirmOptions) => Promise<boolean>
) {
  const blocker = useNavigationBlock(inspectorDirty || composerDirty, {
    ownedSearchParams: CHRONICLE_URL_PARAMS,
  });
  const { proceed, reset } = blocker;
  const blocked = blocker.state === 'blocked';
  const asking = useRef(false);
  const what = useRef('item');
  what.current = inspectorDirty ? 'item' : 'form';

  useEffect(() => {
    if (!blocked || asking.current) return;
    asking.current = true;
    void confirm({
      title: 'Discard unsaved changes?',
      message: `Your edits to this ${what.current} will be lost.`,
      confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing',
      variant: 'warning',
    }).then((discard) => {
      asking.current = false;
      if (discard) proceed();
      else reset();
    });
  }, [blocked, confirm, proceed, reset]);
}
