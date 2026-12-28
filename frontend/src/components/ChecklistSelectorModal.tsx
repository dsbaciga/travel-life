import { useState, useEffect } from 'react';
import Icon, { type IconName } from './ui/Icon';
import Modal from './Modal';
import toast from 'react-hot-toast';
import type { DefaultChecklistStatus, ChecklistType } from '../types/checklist';

interface ChecklistSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (selectedTypes: ChecklistType[]) => Promise<void>;
  availableChecklists: DefaultChecklistStatus[];
  mode: 'add' | 'remove';
}

export default function ChecklistSelectorModal({
  isOpen,
  onClose,
  onConfirm,
  availableChecklists,
  mode,
}: ChecklistSelectorModalProps) {
  const [selectedTypes, setSelectedTypes] = useState<Set<ChecklistType>>(new Set());
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Filter checklists based on mode
  const filteredChecklists = availableChecklists.filter(checklist =>
    mode === 'add' ? !checklist.exists : checklist.exists
  );

  // Reset selections when modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedTypes(new Set());
    }
  }, [isOpen]);

  const handleToggle = (type: ChecklistType) => {
    setSelectedTypes(prev => {
      const next = new Set(prev);
      if (next.has(type)) {
        next.delete(type);
      } else {
        next.add(type);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    setSelectedTypes(new Set(filteredChecklists.map(c => c.type)));
  };

  const handleDeselectAll = () => {
    setSelectedTypes(new Set());
  };

  const handleSubmit = async () => {
    if (selectedTypes.size === 0) return;

    setIsSubmitting(true);
    try {
      await onConfirm(Array.from(selectedTypes));
      onClose();
    } catch (error) {
      console.error('Failed to update checklists:', error);
      toast.error("Couldn't update checklists. Try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const getChecklistIcon = (type: ChecklistType): IconName => {
    switch (type) {
      case 'airports':
        return 'airport';
      case 'countries':
        return 'globe';
      case 'cities':
        return 'city';
      case 'us_states':
        return 'landmark';
    }
  };

  const title = mode === 'add' ? 'Add default checklists' : 'Remove default checklists';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      maxWidth="2xl"
      footer={
        <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center justify-center gap-2 whitespace-nowrap sm:justify-start">
            {filteredChecklists.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="btn-link-sm"
                >
                  Select all
                </button>
                <span className="text-slate dark:text-dusk-400" aria-hidden="true">|</span>
                <button
                  type="button"
                  onClick={handleDeselectAll}
                  className="btn-link-sm"
                >
                  Deselect all
                </button>
              </>
            )}
          </div>
          <div className="flex gap-2 [&>button]:flex-1 sm:[&>button]:flex-none">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="btn btn-secondary btn-sm"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting || selectedTypes.size === 0}
              className="btn btn-primary btn-sm"
            >
              {isSubmitting
                ? mode === 'add'
                  ? 'Adding…'
                  : 'Removing…'
                : mode === 'add'
                ? `Add ${selectedTypes.size > 0 ? `(${selectedTypes.size})` : ''}`
                : `Remove ${selectedTypes.size > 0 ? `(${selectedTypes.size})` : ''}`}
            </button>
          </div>
        </div>
      }
    >
      <p className="mb-4 text-sm text-slate dark:text-dusk-400">
        {mode === 'add'
          ? 'Select which default checklists you want to add to your account'
          : 'Select which default checklists you want to remove from your account'}
      </p>
      {filteredChecklists.length === 0 ? (
        <div className="py-8 text-center text-slate dark:text-dusk-400">
          {mode === 'add'
            ? 'All default checklists have already been added'
            : 'No default checklists to remove'}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredChecklists.map((checklist) => {
            const checkboxId = `checklist-selector-${checklist.type}`;
            return (
            <label
              key={checklist.type}
              htmlFor={checkboxId}
              className={`focus-ring block min-h-[44px] cursor-pointer rounded-xl border p-3 transition-colors ${
                selectedTypes.has(checklist.type)
                  ? 'border-primary-500/50 bg-primary-50 dark:border-gold/40 dark:bg-gold/15'
                  : 'border-gray-200 bg-cream hover:border-primary-300 dark:border-dusk-700 dark:bg-navy-900 dark:hover:border-dusk-500'
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  id={checkboxId}
                  type="checkbox"
                  checked={selectedTypes.has(checklist.type)}
                  onChange={() => handleToggle(checklist.type)}
                  className="mt-1"
                />
                <div className="flex-1">
                  <div className="mb-1 flex items-center gap-2">
                    <Icon name={getChecklistIcon(checklist.type)} size={24} />
                    <span className="font-display text-base font-semibold text-charcoal dark:text-white">
                      {checklist.name}
                    </span>
                  </div>
                  <p className="text-xs text-slate dark:text-dusk-400">
                    {checklist.description}
                  </p>
                </div>
              </div>
            </label>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
