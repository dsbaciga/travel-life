import type { ReactNode } from 'react';
import Icon from '../ui/Icon';
import MarkdownRenderer from '../MarkdownRenderer';
import type { PdfImport } from '../../types/pdfImport';
import type { CustomItem } from '../../types/customItem';
import type { SavedLink } from '../../types/savedLink';
import { savedLinkDisplayTitle } from '../../types/savedLink';
import type { Location } from '../../types/location';
import { formatOpeningHours } from '../../utils/openingHours';
import type { Activity } from '../../types/activity';
import type { Lodging } from '../../types/lodging';
import type { Transportation } from '../../types/transportation';
import type { JournalEntry } from '../../types/journalEntry';
import { formatDate } from '../../utils/dateFormat';
import { useShowBudget } from '../../hooks/useShowBudget';
import { formatCurrency } from '../../utils/formatCurrency';
import { useUnits } from '../../hooks/useUnits';
import { safeHref } from '../../utils/safeUrl';
import { getFullAssetUrl } from '../../lib/config';
import { formatBytes } from '../../services/storageManager.service';
import { LODGING_ICONS, TRANSPORT_ICONS, useFormatDateTime } from './entityDetailHelpers';

// Detail row component
export function DetailRow({ label, value, className = '' }: { label: string; value: ReactNode; className?: string }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div className={`py-2 ${className}`}>
      <dt className="text-sm font-medium text-gray-500 dark:text-dusk-400">{label}</dt>
      <dd className="mt-1 text-sm text-gray-900 dark:text-white">{value}</dd>
    </div>
  );
}

// Entity-specific detail components
export function SavedLinkDetails({ entity }: { entity: SavedLink }) {
  return (
    <dl className="divide-y divide-gray-200 dark:divide-dusk-700">
      <DetailRow label="Title" value={savedLinkDisplayTitle(entity)} />
      <DetailRow
        label="URL"
        value={
          <a
            href={safeHref(entity.url)}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="text-blue-600 hover:underline dark:text-blue-400 break-all"
          >
            {entity.url}
          </a>
        }
      />
      <DetailRow label="Site" value={entity.siteName} />
      <DetailRow label="Description" value={entity.description} />
      <DetailRow
        label="Notes"
        value={entity.notes ? <MarkdownRenderer content={entity.notes} compact /> : null}
      />
    </dl>
  );
}

export function LocationDetails({ entity }: { entity: Location }) {
  const formatDateTime = useFormatDateTime();
  return (
    <dl className="divide-y divide-gray-200 dark:divide-dusk-700">
      <DetailRow label="Name" value={entity.name} />
      <DetailRow label="Address" value={entity.address} />
      {entity.category && (
        <DetailRow
          label="Category"
          value={
            <span className="inline-flex items-center gap-1">
              {entity.category.icon && <span>{entity.category.icon}</span>}
              {entity.category.name}
            </span>
          }
        />
      )}
      {entity.parent && <DetailRow label="Parent place" value={entity.parent.name} />}
      <DetailRow label="Visit date" value={formatDateTime(entity.visitDatetime)} />
      {entity.visitDurationMinutes && (
        <DetailRow label="Duration" value={`${entity.visitDurationMinutes} minutes`} />
      )}
      {entity.openingHours && (
        <DetailRow
          label="Opening hours"
          value={
            <div>
              {formatOpeningHours(entity.openingHours).map((line, index) => (
                <div key={`${line.days}-${line.times}-${index}`}>
                  {line.days && <span className="font-medium">{line.days}: </span>}
                  {line.times}
                </div>
              ))}
              {/* Hours are wall-clock times where the place is, which is often not where the
                  reader is — say so rather than leaving them to assume their own clock. */}
              {entity.timezone && (
                <div className="text-xs text-gray-500 dark:text-dusk-400 mt-1">
                  Local time in {entity.timezone.replace(/_/g, ' ')}
                </div>
              )}
            </div>
          }
        />
      )}
      {entity.latitude && entity.longitude && (
        <DetailRow
          label="Coordinates"
          value={`${entity.latitude.toFixed(6)}, ${entity.longitude.toFixed(6)}`}
        />
      )}
      <DetailRow label="Notes" value={entity.notes ? <MarkdownRenderer content={entity.notes} compact /> : null} />
    </dl>
  );
}

export function CustomItemDetails({ entity }: { entity: CustomItem }) {
  const showCosts = useShowBudget();
  const formatDateTime = useFormatDateTime();
  return (
    <dl className="divide-y divide-gray-200 dark:divide-dusk-700">
      <DetailRow label="Name" value={entity.name} />
      <DetailRow label="Type" value={entity.type?.name} />
      {entity.allDay ? (
        <DetailRow label="Time" value="All Day" />
      ) : (
        <>
          <DetailRow label="Start time" value={formatDateTime(entity.startTime, entity.timezone)} />
          <DetailRow label="End time" value={formatDateTime(entity.endTime, entity.timezone)} />
        </>
      )}
      <DetailRow label="Place" value={entity.location?.name} />
      {showCosts && entity.cost != null && (
        <DetailRow label="Cost" value={formatCurrency(entity.cost, entity.currency)} />
      )}
      <DetailRow label="Confirmation number" value={entity.confirmationNumber} />
      {entity.url && (
        <DetailRow
          label="URL"
          value={
            <a
              href={safeHref(entity.url)}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="text-blue-600 hover:underline dark:text-blue-400 break-all"
            >
              {entity.url}
            </a>
          }
        />
      )}
      <DetailRow
        label="Notes"
        value={entity.notes ? <MarkdownRenderer content={entity.notes} compact /> : null}
      />
    </dl>
  );
}

/** The file an item was imported from: a PDF, a screenshot, or pasted text kept as a .txt file. */
export function PdfImportDetails({ entity }: { entity: PdfImport }) {
  const formatDateTime = useFormatDateTime();
  const fileUrl = getFullAssetUrl(`/uploads/${entity.storedPath}`);
  // The server sends text as a download; PDFs and images open in the browser.
  const isText = entity.storedPath.toLowerCase().endsWith('.txt');
  return (
    <>
      <dl className="divide-y divide-gray-200 dark:divide-dusk-700">
        <DetailRow label="File" value={<span className="break-words">{entity.originalName}</span>} />
        <DetailRow label="Imported" value={formatDateTime(entity.createdAt)} />
        <DetailRow label="Size" value={formatBytes(entity.fileSizeBytes, 1)} />
      </dl>
      {fileUrl && (
        <a href={fileUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary mt-4 inline-flex items-center gap-2">
          <Icon name={isText ? 'download' : 'externalLink'} size={20} />
          {isText ? 'Download the text' : 'Open the file'}
        </a>
      )}
    </>
  );
}

export function ActivityDetails({ entity }: { entity: Activity }) {
  const showCosts = useShowBudget();
  const formatDateTime = useFormatDateTime();
  return (
    <dl className="divide-y divide-gray-200 dark:divide-dusk-700">
      <DetailRow label="Name" value={entity.name} />
      <DetailRow label="Description" value={entity.description ? <MarkdownRenderer content={entity.description} compact /> : null} />
      <DetailRow label="Category" value={entity.category} />
      {entity.allDay ? (
        <DetailRow label="Time" value="All Day" />
      ) : (
        <>
          <DetailRow label="Start time" value={formatDateTime(entity.startTime, entity.timezone)} />
          <DetailRow label="End time" value={formatDateTime(entity.endTime, entity.timezone)} />
        </>
      )}
      {showCosts && entity.cost != null && (
        <DetailRow label="Cost" value={formatCurrency(entity.cost, entity.currency)} />
      )}
      <DetailRow label="Booking reference" value={entity.bookingReference} />
      {entity.bookingUrl && (
        <DetailRow
          label="Booking URL"
          value={
            <a
              href={safeHref(entity.bookingUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 dark:text-blue-400 hover:underline break-all"
            >
              {entity.bookingUrl}
            </a>
          }
        />
      )}
      <DetailRow label="Notes" value={entity.notes ? <MarkdownRenderer content={entity.notes} compact /> : null} />
    </dl>
  );
}

export function LodgingDetails({ entity }: { entity: Lodging }) {
  const showCosts = useShowBudget();
  const typeIcon = LODGING_ICONS[entity.type] || LODGING_ICONS.other;
  return (
    <dl className="divide-y divide-gray-200 dark:divide-dusk-700">
      <DetailRow label="Name" value={entity.name} />
      <DetailRow
        label="Type"
        value={
          <span className="inline-flex items-center gap-1">
            <Icon name={typeIcon} size={16} />
            <span className="capitalize">{entity.type.replace(/_/g, ' ')}</span>
          </span>
        }
      />
      <DetailRow label="Address" value={entity.address} />
      <DetailRow label="Check-in" value={formatDate(entity.checkInDate, 'full', '')} />
      <DetailRow label="Check-out" value={formatDate(entity.checkOutDate, 'full', '')} />
      <DetailRow label="Confirmation #" value={entity.confirmationNumber} />
      {showCosts && entity.cost != null && (
        <DetailRow label="Cost" value={formatCurrency(entity.cost, entity.currency)} />
      )}
      {entity.bookingUrl && (
        <DetailRow
          label="Booking URL"
          value={
            <a
              href={safeHref(entity.bookingUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 dark:text-blue-400 hover:underline break-all"
            >
              {entity.bookingUrl}
            </a>
          }
        />
      )}
      <DetailRow label="Notes" value={entity.notes ? <MarkdownRenderer content={entity.notes} compact /> : null} />
    </dl>
  );
}

export function TransportationDetails({ entity }: { entity: Transportation }) {
  const showCosts = useShowBudget();
  const formatDateTime = useFormatDateTime();
  const { formatDistance } = useUnits();
  const typeIcon = TRANSPORT_ICONS[entity.type] || TRANSPORT_ICONS.other;

  const getLocationDisplay = (
    location: { name: string } | null | undefined,
    locationName: string | null | undefined
  ): string => {
    if (location?.name) return location.name;
    if (locationName) return locationName;
    return 'Unknown';
  };

  return (
    <dl className="divide-y divide-gray-200 dark:divide-dusk-700">
      <DetailRow
        label="Type"
        value={
          <span className="inline-flex items-center gap-1">
            <Icon name={typeIcon} size={16} />
            <span className="capitalize">{entity.type}</span>
          </span>
        }
      />
      <DetailRow label="Carrier" value={entity.carrier} />
      <DetailRow label="Vehicle/Flight #" value={entity.vehicleNumber} />
      <DetailRow
        label="From"
        value={getLocationDisplay(entity.fromLocation, entity.fromLocationName)}
      />
      <DetailRow
        label="To"
        value={getLocationDisplay(entity.toLocation, entity.toLocationName)}
      />
      <DetailRow
        label="Departure"
        value={formatDateTime(entity.departureTime, entity.startTimezone)}
      />
      <DetailRow
        label="Arrival"
        value={formatDateTime(entity.arrivalTime, entity.endTimezone)}
      />
      {entity.durationMinutes && (
        <DetailRow
          label="Duration"
          value={`${Math.floor(entity.durationMinutes / 60)}h ${entity.durationMinutes % 60}m`}
        />
      )}
      {entity.calculatedDistance && (
        <DetailRow
          label="Distance"
          value={formatDistance(entity.calculatedDistance)}
        />
      )}
      <DetailRow label="Confirmation #" value={entity.confirmationNumber} />
      {showCosts && entity.cost != null && (
        <DetailRow label="Cost" value={formatCurrency(entity.cost, entity.currency)} />
      )}
      {entity.flightTracking && (
        <>
          <DetailRow label="Gate" value={entity.flightTracking.gate} />
          <DetailRow label="Terminal" value={entity.flightTracking.terminal} />
          <DetailRow label="Baggage claim" value={entity.flightTracking.baggageClaim} />
        </>
      )}
      <DetailRow label="Notes" value={entity.notes ? <MarkdownRenderer content={entity.notes} compact /> : null} />
    </dl>
  );
}

export function JournalDetails({ entity }: { entity: JournalEntry }) {
  return (
    <dl className="divide-y divide-gray-200 dark:divide-dusk-700">
      <DetailRow label="Title" value={entity.title} />
      <DetailRow label="Date" value={formatDate(entity.date, 'full', '')} />
      <DetailRow
        label="Type"
        value={<span className="capitalize">{entity.entryType.replace(/_/g, ' ')}</span>}
      />
      <DetailRow label="Mood" value={entity.mood} />
      <DetailRow label="Weather" value={entity.weatherNotes} />
      <DetailRow
        label="Content"
        value={entity.content ? <MarkdownRenderer content={entity.content} /> : null}
      />
    </dl>
  );
}
