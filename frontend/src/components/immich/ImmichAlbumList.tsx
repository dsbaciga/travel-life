import type { ImmichAlbum } from "../../types/immich";

interface ImmichAlbumListProps {
  albums: ImmichAlbum[];
  onImportAlbum?: (album: ImmichAlbum) => void;
  onBrowseAlbum: (albumId: string) => void;
}

export function ImmichAlbumList({
  albums,
  onImportAlbum,
  onBrowseAlbum,
}: ImmichAlbumListProps) {
  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-4">
        {albums.map((album) => (
          <div
            key={album.id}
            className="p-4 bg-gray-100 dark:bg-dusk-700 rounded-lg transition-colors flex flex-col"
          >
            <div className="font-semibold text-gray-900 dark:text-white mb-1 break-words">
              {album.albumName}
            </div>
            <div className="text-sm text-gray-600 dark:text-dusk-400 mb-3 flex-grow">
              {album.assetCount}{" "}
              {album.assetCount === 1 ? "photo" : "photos"}
            </div>
            <div className="flex gap-2">
              {onImportAlbum && (
                <button
                  onClick={() => onImportAlbum(album)}
                  type="button"
                  className="flex-1 px-2 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs rounded transition-colors"
                >
                  Import
                </button>
              )}
              <button
                onClick={() => onBrowseAlbum(album.id)}
                type="button"
                className="flex-1 px-2 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs rounded transition-colors"
              >
                Browse
              </button>
            </div>
          </div>
        ))}
      </div>
      {albums.length === 0 && (
        <div className="text-center py-12">
          <p className="text-gray-600 dark:text-dusk-400">No albums yet</p>
        </div>
      )}
    </>
  );
}
