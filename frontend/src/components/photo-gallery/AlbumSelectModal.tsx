import type { PhotoAlbum } from '../../types/photo';
import { stripMarkdown } from '../../utils/stripMarkdown';
import Icon from '../ui/Icon';
import Modal from '../Modal';

interface AlbumSelectModalProps {
  isOpen: boolean;
  albums: PhotoAlbum[];
  selectedCount: number;
  showCreateAlbumForm: boolean;
  newAlbumName: string;
  newAlbumDescription: string;
  isAddingToAlbum: boolean;
  isCreatingAlbum: boolean;
  onClose: () => void;
  onShowCreateForm: (show: boolean) => void;
  onNewAlbumNameChange: (val: string) => void;
  onNewAlbumDescriptionChange: (val: string) => void;
  onAddToAlbum: (albumId: number) => void;
  onCreateAlbum: () => void;
}

export default function AlbumSelectModal({
  isOpen,
  albums,
  selectedCount,
  showCreateAlbumForm,
  newAlbumName,
  newAlbumDescription,
  isAddingToAlbum,
  isCreatingAlbum,
  onClose,
  onShowCreateForm,
  onNewAlbumNameChange,
  onNewAlbumDescriptionChange,
  onAddToAlbum,
  onCreateAlbum,
}: AlbumSelectModalProps) {
  const busy = isAddingToAlbum || isCreatingAlbum;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!busy) onClose();
      }}
      closeOnBackdropClick={!busy}
      closeOnEscape={!busy}
      title={showCreateAlbumForm ? 'Create new album' : 'Select album'}
      icon="album"
      maxWidth="md"
      footer={
        showCreateAlbumForm ? (
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                onShowCreateForm(false);
                onNewAlbumNameChange('');
                onNewAlbumDescriptionChange('');
              }}
              className="btn btn-secondary btn-sm"
            >
              Back
            </button>
            <button
              type="button"
              onClick={onCreateAlbum}
              disabled={!newAlbumName.trim() || busy}
              className="btn btn-primary btn-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isCreatingAlbum ? 'Creating…' : 'Create album'}
            </button>
          </div>
        ) : (
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="btn-ghost-sm">
              Cancel
            </button>
          </div>
        )
      }
    >
      {!showCreateAlbumForm ? (
        <>
          <p className="mb-4 text-sm text-slate dark:text-dusk-400">
            Add <span className="tabular-nums">{selectedCount}</span> selected photo
            {selectedCount !== 1 ? 's' : ''} to:
          </p>

          <button
            type="button"
            onClick={() => onShowCreateForm(true)}
            className="focus-ring mb-4 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-cream p-3 text-sm font-semibold text-primary-700 transition-colors hover:border-primary-300 dark:border-dusk-600 dark:bg-navy-900 dark:text-gold dark:hover:border-dusk-500"
          >
            <Icon name="add" size={16} />
            Create new album
          </button>

          <div className="max-h-96 space-y-2 overflow-y-auto">
            {albums.map((album) => (
              <button
                type="button"
                key={album.id}
                onClick={() => onAddToAlbum(album.id)}
                disabled={isAddingToAlbum}
                className="focus-ring w-full rounded-xl border border-gray-200 p-3 text-left transition-colors hover:border-primary-300 disabled:cursor-not-allowed disabled:opacity-50 dark:border-dusk-700 dark:hover:border-dusk-500"
              >
                <div className="text-sm font-semibold text-charcoal dark:text-white">
                  {album.name}
                </div>
                {album.description && (
                  <div className="mt-1 line-clamp-2 text-xs text-slate dark:text-dusk-400">
                    {stripMarkdown(album.description)}
                  </div>
                )}
                <div className="mt-1 text-xs tabular-nums text-slate dark:text-dusk-400">
                  {album._count?.photoAssignments || 0} photos
                </div>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="mb-4 text-sm text-slate dark:text-dusk-400">
            Create a new album with <span className="tabular-nums">{selectedCount}</span> selected
            photo{selectedCount !== 1 ? 's' : ''}.
          </p>
          <div className="space-y-4">
            <div>
              <label htmlFor="new-album-name" className="label">
                Album name
              </label>
              <input
                id="new-album-name"
                type="text"
                value={newAlbumName}
                onChange={(e) => onNewAlbumNameChange(e.target.value)}
                placeholder="Name this album"
                className="input"
                autoFocus
              />
            </div>
            <div>
              <label htmlFor="new-album-description" className="label">
                Description (optional)
              </label>
              <textarea
                id="new-album-description"
                value={newAlbumDescription}
                onChange={(e) => onNewAlbumDescriptionChange(e.target.value)}
                placeholder="What belongs in this album?"
                rows={3}
                className="input"
              />
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}
