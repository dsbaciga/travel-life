import { Link } from 'react-router';
import { stripMarkdown } from '../utils/stripMarkdown';

interface AlbumInfo {
  id: number;
  name: string;
  description: string | null;
  _count?: {
    photoAssignments: number;
  };
}

interface AssociatedAlbumsProps {
  albums?: AlbumInfo[];
  tripId: number;
  title?: string;
}

export default function AssociatedAlbums({ albums, tripId, title = 'Associated albums' }: AssociatedAlbumsProps) {
  if (!albums || albums.length === 0) {
    return null;
  }

  return (
    <div className="mt-4">
      <h4 className="eyebrow text-slate dark:text-dusk-400 mb-2">
        {title}
      </h4>
      <div className="space-y-2">
        {albums.map((album) => (
          <Link
            key={album.id}
            to={`/trips/${tripId}/albums/${album.id}`}
            className="focus-ring block p-3 bg-white dark:bg-dusk-800 hover:bg-parchment dark:hover:bg-dusk-600 rounded-lg transition-colors border border-warm-gray dark:border-dusk-600"
          >
            <div className="flex items-center justify-between">
              <div className="flex-1 min-w-0">
                <div className="font-medium text-charcoal dark:text-warm-gray truncate">
                  {album.name}
                </div>
                {album.description && (
                  <div className="text-sm text-slate dark:text-dusk-400 truncate">
                    {stripMarkdown(album.description)}
                  </div>
                )}
              </div>
              <div className="ml-3 text-sm text-slate dark:text-dusk-400">
                {album._count?.photoAssignments || 0} photos
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
