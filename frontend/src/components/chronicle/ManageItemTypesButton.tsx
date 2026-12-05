import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import Modal from '../Modal';
import CustomItemTypeManager from '../CustomItemTypeManager';

/**
 * "Manage item types" for a custom item's type picker. The type list is the user's own and shared
 * by every trip, so it opens in its own dialog above the form instead of inside it. The dialog
 * sits beside the button, never inside a menu that unmounts when it closes.
 */
export default function ManageItemTypesButton({ className = 'btn-link-sm' }: { className?: string }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        Manage item types
      </button>
      <Modal isOpen={open} onClose={() => setOpen(false)} title="Manage item types" maxWidth="lg" zIndex={90}>
        <CustomItemTypeManager
          onUpdate={() => {
            // Renaming or deleting a type changes how every item of that type reads.
            void queryClient.invalidateQueries({ queryKey: ['customItemTypes'] });
            void queryClient.invalidateQueries({ queryKey: ['customItems'] });
          }}
        />
      </Modal>
    </>
  );
}
