export type PdfImportStatus = 'UPLOADED' | 'PARSING' | 'PARSED' | 'PARSE_FAILED' | 'NO_ENTITIES';
export type PendingEntityType = 'TRANSPORTATION' | 'LODGING' | 'ACTIVITY' | 'LOCATION';
export type PendingEntityStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';

export interface PdfImport {
  id: number;
  userId: number;
  originalName: string;
  storedPath: string;
  fileSizeBytes: number;
  status: PdfImportStatus;
  errorMessage: string | null;
  processedAt: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: { pendingEntities: number };
  /** 0 while being read, n = PDFs ahead of it in line, null/absent = not queued. */
  queuePosition?: number | null;
}

export interface PendingEntity {
  id: number;
  pdfImportId: number | null;
  userId: number;
  entityType: PendingEntityType;
  parsedData: Record<string, unknown>;
  confidence: number;
  matchedTripId: number | null;
  status: PendingEntityStatus;
  createdEntityId: number | null;
  createdEntityType: PendingEntityType | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  matchedTrip?: { id: number; title: string } | null;
}

/** Title and dates to pre-fill "Create a trip from this" (dates are local calendar days). */
export interface ImportTripSuggestion {
  title: string;
  startDate: string | null;
  endDate: string | null;
}

export type AcceptItemStatus = 'accepted' | 'already_accepted' | 'skipped' | 'failed';

export interface AcceptItemResult {
  id: number;
  status: AcceptItemStatus;
  createdEntityId?: number | null;
  createdEntityType?: PendingEntityType | null;
  error?: string;
}

export interface AcceptAllResult {
  /** Null when a new trip was made and then removed again because nothing could be added. */
  tripId: number | null;
  tripCreated: boolean;
  accepted: number;
  failed: number;
  results: AcceptItemResult[];
}

export interface AcceptAllRequest {
  tripId?: number;
  newTrip?: { title: string; startDate: string; endDate: string };
  items?: Array<{ id: number; overrides?: Record<string, unknown> }>;
}
