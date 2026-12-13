import { useQuery } from '@tanstack/react-query';
import type { Trip } from '../../../types/trip';
import photoService from '../../../services/photo.service';
import { useConfirmDialog } from '../../../hooks/useConfirmDialog';
import { useTripPhotosWorkspace } from '../../../hooks/useTripPhotosWorkspace';
import TripPhotosTab from '../../trip-detail/TripPhotosTab';

interface ChroniclePhotosViewProps {
  trip: Trip;
  totalPhotosCount: number;
}

/**
 * The Chronicle's Photos view: the trip's photo workspace (gallery, by day, map,
 * highlights, albums and the Immich browser), shown in place of the day stream.
 */
export default function ChroniclePhotosView({ trip, totalPhotosCount }: ChroniclePhotosViewProps) {
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const workspace = useTripPhotosWorkspace({ tripId: trip.id, enabled: true, loadImmichAssetIds: true });

  // Same key as the trip page's own query, so the albums are not fetched twice.
  const { data: albumsData, isLoading: areAlbumsLoading } = useQuery({
    queryKey: ['albums', trip.id],
    queryFn: () => photoService.getAlbumsByTrip(trip.id),
  });

  return (
    <>
      <h2 className="sr-only">Photos</h2>
      <TripPhotosTab
        trip={trip}
        albums={albumsData?.albums ?? []}
        areAlbumsLoading={areAlbumsLoading}
        totalPhotosCount={totalPhotosCount}
        unsortedPhotosCount={albumsData?.unsortedCount ?? 0}
        selectedAlbumId={workspace.selectedAlbumId}
        onSelectAlbum={workspace.setSelectedAlbumId}
        filteredPhotos={workspace.filteredPhotos}
        photosPagination={workspace.photosPagination}
        unsortedPagination={workspace.unsortedPagination}
        albumPhotosPagination={workspace.albumPhotosPagination}
        onPhotoSortChange={workspace.handlePhotoSortChange}
        initialSortBy={workspace.sortBy}
        initialSortOrder={workspace.sortOrder}
        existingImmichAssetIds={workspace.existingImmichAssetIds}
        existingGooglePhotosIds={workspace.existingGooglePhotosIds}
        onRefreshImmichAssetIds={workspace.refreshImmichAssetIds}
        confirm={confirm}
        openPhotoId={workspace.openPhotoId}
        onOpenPhotoHandled={workspace.handleOpenPhotoHandled}
      />
      <ConfirmDialogComponent />
    </>
  );
}
