import { createContext, useCallback, useContext } from 'react';
import useTimezoneResolver from '../../hooks/useTimezoneResolver';
import type { IconName } from '../ui/Icon';
import type { EntityType } from '../../types/entityLink';
import locationService from '../../services/location.service';
import activityService from '../../services/activity.service';
import lodgingService from '../../services/lodging.service';
import transportationService from '../../services/transportation.service';
import journalEntryService from '../../services/journalEntry.service';
import photoService from '../../services/photo.service';
import savedLinkService from '../../services/savedLink.service';
import customItemService from '../../services/customItem.service';
import pdfImportService from '../../services/pdfImport.service';
import type { PdfImport } from '../../types/pdfImport';
import type { CustomItem } from '../../types/customItem';
import type { SavedLink } from '../../types/savedLink';
import type { Location } from '../../types/location';
import type { Activity } from '../../types/activity';
import type { Lodging } from '../../types/lodging';
import type { Transportation } from '../../types/transportation';
import type { JournalEntry } from '../../types/journalEntry';
import type { Photo, AlbumWithPhotos } from '../../types/photo';

// The trip's zone, so a time with no zone of its own shows on the trip's clock
// (then the user's) instead of silently using the browser's.
export const TripTimezoneContext = createContext<string | null>(null);

// Format datetime for display
export function formatDateTimeIn(dateString: string | null | undefined, timezone: string): string {
  if (!dateString) return '';
  try {
    const date = new Date(dateString);
    const options: Intl.DateTimeFormatOptions = {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    };
    options.timeZone = timezone;
    options.timeZoneName = 'short';
    return date.toLocaleString(undefined, options);
  } catch {
    return dateString;
  }
}

export function useFormatDateTime() {
  const resolveTz = useTimezoneResolver();
  const tripTimezone = useContext(TripTimezoneContext);
  return useCallback(
    (dateString: string | null | undefined, timezone?: string | null) =>
      formatDateTimeIn(dateString, resolveTz(timezone, tripTimezone)),
    [resolveTz, tripTimezone]
  );
}

// Type icons for transportation
export const TRANSPORT_ICONS: Record<string, IconName> = {
  flight: 'flight',
  train: 'train',
  bus: 'bus',
  car: 'car',
  ferry: 'ferry',
  bicycle: 'bike',
  walk: 'walk',
  other: 'rocket',
};

// Type icons for lodging
export const LODGING_ICONS: Record<string, IconName> = {
  hotel: 'hotel',
  hostel: 'hostel',
  airbnb: 'house',
  vacation_rental: 'villa',
  camping: 'camping',
  resort: 'resort',
  motel: 'hotel',
  bed_and_breakfast: 'cottage',
  apartment: 'apartment',
  friends_family: 'users',
  other: 'lodging',
};

// Fetch entity data based on type
export async function fetchEntityData(
  entityType: EntityType,
  entityId: number
): Promise<Location | Activity | Lodging | Transportation | JournalEntry | Photo | AlbumWithPhotos | SavedLink | CustomItem | PdfImport> {
  switch (entityType) {
    case 'LOCATION':
      return locationService.getLocationById(entityId);
    case 'ACTIVITY':
      return activityService.getActivityById(entityId);
    case 'LODGING':
      return lodgingService.getLodgingById(entityId);
    case 'TRANSPORTATION':
      return transportationService.getTransportationById(entityId);
    case 'JOURNAL_ENTRY':
      return journalEntryService.getJournalEntryById(entityId);
    case 'PHOTO':
      return photoService.getPhotoById(entityId);
    case 'PHOTO_ALBUM':
      return photoService.getAlbumById(entityId);
    case 'SAVED_LINK':
      return savedLinkService.getSavedLinkById(entityId);
    case 'CUSTOM_ITEM':
      return customItemService.getCustomItemById(entityId);
    case 'PDF_IMPORT':
      return pdfImportService.getPdfImportById(entityId);
    default:
      throw new Error(`Unknown entity type: ${entityType}`);
  }
}
