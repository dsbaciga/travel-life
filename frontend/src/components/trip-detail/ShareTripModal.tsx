import { useState, useEffect, Suspense, lazy } from "react";
import Modal from "../Modal";
import ErrorBoundary from "../ErrorBoundary";
import LoadingSpinner from "../LoadingSpinner";
import PublicLinkManager from "./PublicLinkManager";
import collaborationService from "../../services/collaboration.service";
import type { UserPermission } from "../../types/collaboration";

const CollaboratorsManager = lazy(() => import("../CollaboratorsManager"));

interface ShareTripModalProps {
  isOpen: boolean;
  tripId: number;
  tripTitle: string;
  onClose: () => void;
}

export default function ShareTripModal({
  isOpen,
  tripId,
  tripTitle,
  onClose,
}: ShareTripModalProps) {
  const [userPermission, setUserPermission] = useState<UserPermission | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (isOpen && tripId) {
      collaborationService
        .getPermissionLevel(tripId)
        .then((permission) => {
          if (!cancelled) setUserPermission(permission);
        })
        .catch(() => {
          if (!cancelled) setUserPermission(null);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [isOpen, tripId]);

  const isOwner = userPermission?.isOwner ?? false;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Share trip"
      icon="users"
      maxWidth="lg"
    >
      <div className="space-y-8">
        <section aria-labelledby="share-people-heading">
          <h3 id="share-people-heading" className="font-semibold text-charcoal dark:text-white">
            People
          </h3>
          <p className="text-sm text-slate dark:text-dusk-300 mt-1 mb-3">
            Invite people with an account to view or edit this trip.
          </p>
          <ErrorBoundary>
            <Suspense fallback={<LoadingSpinner />}>
              <CollaboratorsManager
                tripId={tripId}
                tripTitle={tripTitle}
                isOwner={isOwner}
                userPermission={userPermission?.permissionLevel ?? null}
              />
            </Suspense>
          </ErrorBoundary>
        </section>

        {/* Only the owner manages the public link; it renders nothing for anyone else. */}
        <PublicLinkManager tripId={tripId} isOwner={isOwner} />
      </div>
    </Modal>
  );
}
