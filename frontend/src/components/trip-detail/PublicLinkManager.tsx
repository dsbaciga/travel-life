import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import Icon from '../ui/Icon';
import Notice from '../ui/Notice';
import LoadingSpinner from '../LoadingSpinner';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import shareService, { type ShareInfo } from '../../services/share.service';
import tripService from '../../services/trip.service';

interface PublicLinkManagerProps {
  tripId: number;
  /** Only the trip's owner may manage the link. Everyone else sees nothing here. */
  isOwner: boolean;
}

const VIEWERS_SEE = [
  'Title, dates and description',
  'Places, activities, transport and stays, with times',
  'Meals and journal entries',
  'Photos stored in Travel Life (highlights first)',
];

const VIEWERS_CANNOT_SEE = [
  'Costs and budget',
  'Confirmation numbers, booking references and seat numbers',
  'Street addresses of places and stays',
  'Documents, companions and collaborators',
  'Photos kept in Immich',
];

/**
 * The public, read-only link to a trip: create, copy, regenerate and turn off. The link only
 * exists after the owner presses "Create public link"; nothing here creates one on its own.
 * Lives in the Share trip dialog, next to the people the trip is shared with.
 */
export default function PublicLinkManager({ tripId, isOwner }: PublicLinkManagerProps) {
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [busy, setBusy] = useState(false);

  // The backend sends shareToken to the owner only, so a collaborator never gets it.
  const { data: trip, isLoading, isError, refetch } = useQuery({
    queryKey: ['trip', tripId],
    queryFn: () => tripService.getTripById(tripId),
    enabled: isOwner,
  });

  if (!isOwner) return null;

  const info: ShareInfo = {
    shareEnabled: trip?.shareEnabled ?? false,
    shareToken: trip?.shareToken ?? null,
    sharePath: trip?.shareToken ? `/share/${trip.shareToken}` : null,
  };
  const shareUrl = info.shareEnabled && info.sharePath ? `${window.location.origin}${info.sharePath}` : null;

  const run = async (action: () => Promise<ShareInfo>, success: string, failure: string) => {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      await queryClient.invalidateQueries({ queryKey: ['trip', tripId] });
      await queryClient.invalidateQueries({ queryKey: ['trips'] });
    } catch {
      toast.error(failure);
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = () =>
    run(() => shareService.enableShare(tripId), 'Public link created', "Couldn't create the link. Try again.");

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Link copied');
    } catch {
      toast.error("Couldn't copy the link. Select it and copy it by hand.");
    }
  };

  const handleRotate = async () => {
    const ok = await confirm({
      title: 'Replace the public link?',
      message: 'The current link stops working right away. Anyone who has it will need the new one.',
      confirmLabel: 'Replace link',
      variant: 'warning',
    });
    if (!ok) return;
    await run(
      () => shareService.rotateShareToken(tripId),
      'New link created. The old one no longer works.',
      "Couldn't replace the link. Try again."
    );
  };

  const handleDisable = async () => {
    const ok = await confirm({
      title: 'Turn off the public link?',
      message: 'Nobody can open the trip with the link until you turn it on again. Turning it back on restores the same link.',
      confirmLabel: 'Turn off',
      variant: 'danger',
    });
    if (!ok) return;
    await run(() => shareService.disableShare(tripId), 'Public link turned off', "Couldn't turn off the link. Try again.");
  };

  return (
    <section aria-labelledby="public-link-heading" className="space-y-3">
      <ConfirmDialogComponent />
      <div>
        <h3 id="public-link-heading" className="font-semibold text-charcoal dark:text-white flex items-center gap-2">
          <Icon name="link" size={16} />
          Public link
        </h3>
        <p className="text-sm text-slate dark:text-dusk-300 mt-1">
          Anyone with the link can read this trip, without an account. They can't change anything.
        </p>
      </div>

      {isLoading ? (
        <LoadingSpinner />
      ) : isError ? (
        <Notice tone="error">
          Couldn't load the link settings.{' '}
          <button type="button" className="underline font-medium" onClick={() => refetch()}>
            Try again
          </button>
        </Notice>
      ) : shareUrl ? (
        <>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.target.select()}
              className="input flex-1 font-mono text-sm"
              aria-label="Public link"
            />
            <button type="button" onClick={handleCopy} disabled={busy} className="btn btn-primary">
              Copy link
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleRotate} disabled={busy} className="btn btn-secondary">
              Replace link
            </button>
            <button type="button" onClick={handleDisable} disabled={busy} className="btn-link-danger-sm">
              Turn off
            </button>
          </div>
        </>
      ) : (
        <div className="space-y-2">
          {info.shareToken && (
            <p className="text-sm text-slate dark:text-dusk-300">
              The link is turned off. Turning it on restores the same link; use Replace link after that to get a new one.
            </p>
          )}
          <button type="button" onClick={handleCreate} disabled={busy} className="btn btn-primary">
            {busy ? 'Working…' : info.shareToken ? 'Turn link on' : 'Create public link'}
          </button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 text-sm">
        <div>
          <p className="font-medium text-charcoal dark:text-warm-gray">Viewers can see</p>
          <ul className="mt-1 list-disc pl-5 space-y-0.5 text-slate dark:text-dusk-300">
            {VIEWERS_SEE.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="font-medium text-charcoal dark:text-warm-gray">Viewers can't see</p>
          <ul className="mt-1 list-disc pl-5 space-y-0.5 text-slate dark:text-dusk-300">
            {VIEWERS_CANNOT_SEE.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
