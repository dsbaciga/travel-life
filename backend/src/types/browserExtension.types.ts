import { z } from 'zod';

/** Name given to a connection when the caller sends none. */
export const DEFAULT_CONNECTION_NAME = 'Chrome';

/** How many browsers one user may have connected at a time. */
export const MAX_CONNECTIONS_PER_USER = 10;

export const createConnectionSchema = z.object({
  name: z.string().trim().max(100).optional(),
});

export type CreateConnectionInput = z.infer<typeof createConnectionSchema>;

/** What an extension token proves. Deliberately less than a signed-in user. */
export interface BrowserExtensionPrincipal {
  connectionId: number;
  userId: number;
}

/** A connected browser, as listed in Settings. Never carries the token or its hash. */
export interface BrowserExtensionConnectionSummary {
  id: number;
  name: string;
  createdAt: Date;
  lastUsedAt: Date | null;
}

/** A trip the extension can save links to. Dates are calendar days, YYYY-MM-DD. */
export interface ExtensionTrip {
  id: number;
  title: string;
  startDate: string | null;
  endDate: string | null;
  status: string;
}
