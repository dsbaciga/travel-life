import { useNavigate } from 'react-router';
import type { Trip } from '../types/trip';
import ActionsMenu, { type ActionsMenuItem } from './ui/ActionsMenu';

interface TripActionsMenuProps {
  trip: Trip;
  onDelete?: (id: number) => void;
  onArchiveToggle?: (trip: Trip) => void;
  /** Callback before navigating away (e.g., to save scroll position) */
  onNavigateAway?: () => void;
  /** Classes for the trigger button; sized by the caller to suit its row. */
  buttonClassName?: string;
  /** Colour of the trigger icon; override it on a cover photo. */
  iconClassName?: string;
}

/** Per-trip overflow menu (Edit, Archive/Unarchive, Delete). */
export default function TripActionsMenu({
  trip,
  onDelete,
  onArchiveToggle,
  onNavigateAway,
  buttonClassName,
  iconClassName,
}: TripActionsMenuProps) {
  const navigate = useNavigate();

  const items: ActionsMenuItem[] = [
    {
      label: 'Edit',
      icon: 'edit',
      onSelect: () => {
        onNavigateAway?.();
        navigate(`/trips/${trip.id}/edit`);
      },
    },
  ];
  if (onArchiveToggle) {
    items.push({
      label: trip.archived ? 'Unarchive' : 'Archive',
      icon: 'folder',
      onSelect: () => onArchiveToggle(trip),
    });
  }
  if (onDelete) {
    items.push({ label: 'Delete', icon: 'delete', danger: true, onSelect: () => onDelete(trip.id) });
  }

  return (
    <ActionsMenu
      ariaLabel={`Actions for ${trip.title}`}
      items={items}
      buttonClassName={buttonClassName}
      iconClassName={iconClassName}
    />
  );
}
