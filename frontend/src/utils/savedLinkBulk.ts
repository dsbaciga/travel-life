export interface BulkAssignOutcome {
  succeeded: number[];
  failed: number[];
}

const CHUNK = 5;

/**
 * Moves each link onto a trip with one PATCH per link (there is no bulk
 * endpoint), a few at a time, and reports which went through. One failure
 * never stops the rest.
 */
export async function assignLinksToTrip(
  ids: number[],
  tripId: number,
  update: (id: number, data: { tripId: number }) => Promise<unknown>
): Promise<BulkAssignOutcome> {
  const succeeded: number[] = [];
  const failed: number[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    const settled = await Promise.allSettled(chunk.map((id) => update(id, { tripId })));
    settled.forEach((result, index) => {
      (result.status === 'fulfilled' ? succeeded : failed).push(chunk[index]);
    });
  }
  return { succeeded, failed };
}

/** One sentence for the toast after a bulk move. */
export function describeBulkAssign(outcome: BulkAssignOutcome, tripTitle: string): string {
  const moved = outcome.succeeded.length;
  const total = moved + outcome.failed.length;
  const noun = (n: number) => (n === 1 ? 'link' : 'links');
  if (outcome.failed.length === 0) return `Moved ${moved} ${noun(moved)} to ${tripTitle}`;
  if (moved === 0) return `Couldn't move ${total === 1 ? 'the link' : `any of the ${total} links`}. Try again.`;
  return `Moved ${moved} of ${total} links to ${tripTitle}. ${outcome.failed.length} couldn't be moved and are still selected.`;
}
