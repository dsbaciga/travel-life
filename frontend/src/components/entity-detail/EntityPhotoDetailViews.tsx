import { useState } from 'react';
import Icon from '../ui/Icon';
import MarkdownRenderer from '../MarkdownRenderer';
import { useImmichThumbnail } from '../../hooks/useImmichThumbnail';
import type { Photo, AlbumWithPhotos } from '../../types/photo';
import { useFormatDateTime } from './entityDetailHelpers';
import { DetailRow } from './EntityDetailViews';

export function PhotoDetails({ entity }: { entity: Photo }) {
  const formatDateTime = useFormatDateTime();
  const [imageError, setImageError] = useState(false);
  // Use authenticated thumbnail URL for Immich photos
  const imageUrl = useImmichThumbnail(
    entity.thumbnailPath || entity.localPath,
    entity.source
  );

  return (
    <dl className="divide-y divide-gray-200 dark:divide-dusk-700">
      {imageUrl && !imageError && (
        <div className="py-4">
          <img
            src={imageUrl}
            alt={entity.caption || 'Photo'}
            className="max-w-full max-h-64 object-contain rounded-lg mx-auto"
            onError={() => setImageError(true)}
          />
        </div>
      )}
      {!imageUrl && !imageError && (
        <div className="py-4 flex justify-center">
          <div className="w-32 h-32 bg-gray-200 dark:bg-dusk-700 rounded-lg animate-pulse" />
        </div>
      )}
      {imageError && (
        <div className="py-4 text-center text-gray-500 dark:text-dusk-400">
          <Icon name="photo" size={40} />
          <p className="mt-2 text-sm">Image could not be loaded</p>
        </div>
      )}
      <DetailRow label="Caption" value={entity.caption} />
      <DetailRow label="Taken at" value={formatDateTime(entity.takenAt)} />
      {entity.latitude && entity.longitude && (
        <DetailRow
          label="Coordinates"
          value={`${entity.latitude.toFixed(6)}, ${entity.longitude.toFixed(6)}`}
        />
      )}
      <DetailRow label="Source" value={entity.source === 'immich' ? 'Immich' : 'Uploaded'} />
    </dl>
  );
}

function AlbumPhotoPreview({ photo }: { photo: Photo }) {
  const [imageError, setImageError] = useState(false);
  // Use authenticated thumbnail URL for Immich photos
  const imageUrl = useImmichThumbnail(
    photo.thumbnailPath || photo.localPath,
    photo.source
  );

  if (imageError) {
    return (
      <div className="w-16 h-16 flex items-center justify-center bg-gray-100 dark:bg-dusk-700 rounded text-gray-400">
        <Icon name="photo" size={24} />
      </div>
    );
  }

  if (!imageUrl) {
    return (
      <div className="w-16 h-16 bg-gray-200 dark:bg-dusk-700 rounded animate-pulse" />
    );
  }

  return (
    <img
      src={imageUrl}
      alt={photo.caption || 'Photo'}
      className="w-16 h-16 object-cover rounded"
      onError={() => setImageError(true)}
    />
  );
}

export function AlbumDetails({ entity }: { entity: AlbumWithPhotos }) {
  const photoCount = entity.total ?? entity.photos?.length ?? 0;
  return (
    <dl className="divide-y divide-gray-200 dark:divide-dusk-700">
      <DetailRow label="Name" value={entity.name} />
      <DetailRow label="Description" value={entity.description ? <MarkdownRenderer content={entity.description} compact /> : null} />
      <DetailRow label="Photos" value={`${photoCount} photos`} />
      {entity.photos && entity.photos.length > 0 && (
        <div className="py-4">
          <dt className="text-sm font-medium text-gray-500 dark:text-dusk-400 mb-2">Preview</dt>
          <dd className="flex flex-wrap gap-2">
            {entity.photos.slice(0, 6).map((photoAssignment) => (
              <AlbumPhotoPreview key={photoAssignment.photo.id} photo={photoAssignment.photo} />
            ))}
            {photoCount > 6 && (
              <div className="w-16 h-16 flex items-center justify-center bg-gray-100 dark:bg-dusk-700 rounded text-sm text-gray-500 dark:text-dusk-400">
                +{photoCount - 6}
              </div>
            )}
          </dd>
        </div>
      )}
    </dl>
  );
}
