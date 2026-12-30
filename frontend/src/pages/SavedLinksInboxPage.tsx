import { useState } from "react";
import { Link } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { getApiErrorMessage } from "../lib/errors";
import { queryKeys } from "../lib/queryKeys";
import { safeHref } from "../utils/safeUrl";
import savedLinkService from "../services/savedLink.service";
import tripService from "../services/trip.service";
import {
  hasPendingMetadata,
  savedLinkDisplayTitle,
  savedLinkHostname,
  PREVIEW_POLL_INTERVAL_MS,
  type SavedLink,
} from "../types/savedLink";
import { useConfirmDialog } from "../hooks/useConfirmDialog";
import { useBulkSelection } from "../hooks/useBulkSelection";
import BulkActionBar from "../components/BulkActionBar";
import PageHeader from "../components/PageHeader";
import PendingImportsPanel from "../components/PendingImportsPanel";
import ImportsInProgressPanel from "../components/ImportsInProgressPanel";
import Icon from "../components/ui/Icon";
import { useAddAnythingStore } from "../store/addAnythingStore";
import { assignLinksToTrip, describeBulkAssign } from "../utils/savedLinkBulk";
import { ListItemSkeleton } from "../components/SkeletonLoader";

/** Matches the navbar badge's poll, so the list and the count agree. */
const INBOX_POLL_INTERVAL_MS = 60_000;

/**
 * The saved-links inbox: links that exist but have not been assigned to a trip.
 *
 * This is the triage surface for the feature. Links arrive here from the
 * "Add Link" form below and (once email ingest ships) from forwarded mail.
 * Assigning a trip moves the link onto that trip's Links tab, where it can be
 * attached to individual entities.
 */
export default function SavedLinksInboxPage() {
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();

  const [url, setUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [assigning, setAssigning] = useState<number | null>(null);
  const bulkSelection = useBulkSelection<SavedLink>();
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [isBulkAssigning, setIsBulkAssigning] = useState(false);
  const openAddAnything = useAddAnythingStore((state) => state.open);

  const { data: links, isLoading } = useQuery({
    queryKey: queryKeys.savedLinks.inbox(),
    queryFn: () => savedLinkService.getSavedLinks("none"),
    // Nothing pushes to the client: emailed links land whenever the backend's
    // IMAP poll runs, and previews are scraped in the background after a save.
    // Poll quickly while a preview is outstanding, otherwise at the same
    // cadence as the navbar's inbox badge so the two stay in step.
    refetchInterval: (query) =>
      hasPendingMetadata(query.state.data)
        ? PREVIEW_POLL_INTERVAL_MS
        : INBOX_POLL_INTERVAL_MS,
    // Overrides the client-wide 5-minute staleTime (lib/queryClientSetup.ts) so
    // returning to this page shows what has arrived since, not a cached list.
    staleTime: 0,
  });

  // Include archived trips: a link may well belong to a past trip.
  const { data: tripsResponse } = useQuery({
    queryKey: queryKeys.trips.savedLinkPicker(),
    queryFn: () => tripService.getTrips({ archived: "all", limit: 200 }),
  });
  const trips = tripsResponse?.trips;

  const refreshData = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.savedLinks.all });
    queryClient.invalidateQueries({ queryKey: queryKeys.savedLinks.inboxCount() });
  };

  const handleAdd = async () => {
    const trimmed = url.trim();
    if (!trimmed) {
      toast.error("A URL is required");
      return;
    }

    setSaving(true);
    try {
      await savedLinkService.createSavedLink({
        url: trimmed,
        notes: notes.trim() || undefined,
      });
      setUrl("");
      setNotes("");
      toast.success("Link saved — fetching preview");
      refreshData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't save link. Try again."));
    } finally {
      setSaving(false);
    }
  };

  const handleAssign = async (link: SavedLink, tripId: number) => {
    setAssigning(link.id);
    try {
      await savedLinkService.updateSavedLink(link.id, { tripId });
      toast.success("Link moved to trip");
      refreshData();
    } catch {
      toast.error("Couldn't assign link. Try again.");
    } finally {
      setAssigning(null);
    }
  };

  const handleDelete = async (link: SavedLink) => {
    const confirmed = await confirm({
      title: "Delete link",
      message: `"${savedLinkDisplayTitle(link)}" is deleted. You can't undo this.`,
      confirmLabel: "Delete link",
      variant: "danger",
    });
    if (!confirmed) return;

    try {
      await savedLinkService.deleteSavedLink(link.id);
      toast.success("Link deleted");
      refreshData();
    } catch {
      toast.error("Couldn't delete link. Try again.");
    }
  };

  /** One PATCH per link; links that fail stay selected so the user can retry them. */
  const handleBulkAssign = async (tripId: number) => {
    const ids = bulkSelection.getSelectedIds();
    const trip = trips?.find((candidate) => candidate.id === tripId);
    if (ids.length === 0 || !trip) return;

    setIsBulkAssigning(true);
    try {
      const outcome = await assignLinksToTrip(ids, tripId, (id, data) =>
        savedLinkService.updateSavedLink(id, data),
      );
      const message = describeBulkAssign(outcome, trip.title);
      if (outcome.failed.length === 0) {
        toast.success(message);
        bulkSelection.exitSelectionMode();
      } else if (outcome.succeeded.length === 0) {
        toast.error(message);
      } else {
        toast.error(message);
        bulkSelection.selectAll(
          (links ?? []).filter((link) => outcome.failed.includes(link.id)),
        );
      }
      refreshData();
    } finally {
      setIsBulkAssigning(false);
    }
  };

  const handleBulkDelete = async () => {
    const ids = bulkSelection.getSelectedIds();
    if (ids.length === 0) return;

    const confirmed = await confirm({
      title: `Delete ${ids.length} link${ids.length === 1 ? "" : "s"}`,
      message: `Delete ${ids.length} selected link${ids.length === 1 ? "" : "s"}? You can't undo this.`,
      confirmLabel: `Delete ${ids.length} link${ids.length === 1 ? "" : "s"}`,
      variant: "danger",
    });
    if (!confirmed) return;

    setIsBulkDeleting(true);
    try {
      const { deletedCount } = await savedLinkService.bulkDeleteSavedLinks(ids);
      toast.success(`Deleted ${deletedCount} links`);
      bulkSelection.exitSelectionMode();
      refreshData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't delete links. Try again."));
    } finally {
      setIsBulkDeleting(false);
    }
  };

  /**
   * Empties the inbox in one call rather than sending every id, so it also
   * clears links that arrived after this page loaded.
   */
  const handleDeleteAllUnassigned = async () => {
    const total = links?.length ?? 0;
    if (total === 0) return;

    const confirmed = await confirm({
      title: "Delete all unassigned links",
      message: `All ${total} link${total === 1 ? "" : "s"} not assigned to a trip will be permanently removed. Links already on a trip are not affected. You can't undo this.`,
      confirmLabel: `Delete ${total} unassigned link${total === 1 ? "" : "s"}`,
      variant: "danger",
    });
    if (!confirmed) return;

    setIsBulkDeleting(true);
    try {
      const { deletedCount } =
        await savedLinkService.deleteUnassignedSavedLinks();
      toast.success(`Deleted ${deletedCount} links`);
      bulkSelection.exitSelectionMode();
      refreshData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't delete links. Try again."));
    } finally {
      setIsBulkDeleting(false);
    }
  };

  return (
    <div className="min-h-screen bg-cream dark:bg-navy-900">
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-8">
      <PageHeader
        title="Inbox"
        subtitle="Saved links and imported bookings that aren't on a trip yet"
        action={{
          label: "Add anything",
          icon: "upload",
          onClick: () => openAddAnything(),
        }}
      />

      <ImportsInProgressPanel />
      <PendingImportsPanel />

      {/* Quick add: one row from `md`, since it is one short task */}
      <div className="panel mb-6">
        <div className="grid items-end gap-3 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_auto]">
          <div>
            <label className="label label-required" htmlFor="inbox-url">
              Link
            </label>
            <input
              id="inbox-url"
              type="url"
              className="input"
              placeholder="https://example.com/somewhere-worth-remembering"
              aria-describedby="inbox-url-help"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !saving) handleAdd();
              }}
            />
          </div>
          <div>
            <label className="label" htmlFor="inbox-notes">
              Notes
            </label>
            <input
              id="inbox-notes"
              type="text"
              className="input"
              placeholder="Optional"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !saving) handleAdd();
              }}
            />
          </div>
          <button
            type="button"
            className="btn-secondary !py-2.5"
            onClick={handleAdd}
            disabled={saving}
          >
            {saving ? "Saving…" : "Save link"}
          </button>
        </div>
        <p id="inbox-url-help" className="mt-2 text-xs text-slate dark:text-dusk-400">
          Tracking codes in the address are removed for you.
        </p>
      </div>

      {isLoading ? (
        <ListItemSkeleton count={3} />
      ) : !links || links.length === 0 ? (
        <InboxEmptyGuide onAdd={() => openAddAnything()} />
      ) : (
        <div className="space-y-3">
          {/* Inbox-wide actions. "Delete All Unassigned" stands apart from the
              selection flow: it clears the whole inbox, not just what's shown. */}
          <div className="flex items-center justify-end gap-2">
            {!bulkSelection.selectionMode && (
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={bulkSelection.enterSelectionMode}
              >
                Select
              </button>
            )}
            <button
              type="button"
              className="btn-link-danger-sm"
              onClick={handleDeleteAllUnassigned}
              disabled={isBulkDeleting}
            >
              Delete all unassigned
            </button>
          </div>

          {links.map((link, index) => (
            <div key={link.id} className="panel flex gap-4 min-w-0">
              {bulkSelection.selectionMode && (
                <input
                  type="checkbox"
                  checked={bulkSelection.isSelected(link.id)}
                  onChange={() => {}} // Selection handled by onClick to support shiftKey
                  onClick={(e) =>
                    bulkSelection.toggleItemSelection(
                      link.id,
                      index,
                      e.shiftKey,
                      links,
                    )
                  }
                  aria-label="Select link"
                  className="w-5 h-5 mt-1 flex-shrink-0 rounded border-primary-200 dark:border-gold/30 text-primary-600 dark:text-gold focus:ring-primary-500 dark:focus:ring-gold/50"
                />
              )}

              {link.imageUrl && (
                <img
                  src={link.imageUrl}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 object-cover rounded-lg flex-shrink-0"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              )}

              <div className="min-w-0 flex-1 lg:flex lg:items-center lg:justify-between lg:gap-6">
                <div className="min-w-0">
                  <a
                    href={safeHref(link.url)}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="font-medium text-charcoal dark:text-dusk-100 hover:text-primary-600 dark:hover:text-gold line-clamp-2 break-words [overflow-wrap:anywhere]"
                  >
                    {savedLinkDisplayTitle(link)}
                  </a>

                  <p className="text-xs text-slate dark:text-dusk-400 mt-0.5 break-words [overflow-wrap:anywhere]">
                    {savedLinkHostname(link)}
                    {link.source === "EMAIL" && " · from email"}
                  </p>

                  {link.description && (
                    <p className="text-sm text-slate dark:text-dusk-400 mt-2 line-clamp-2 break-words [overflow-wrap:anywhere]">
                      {link.description}
                    </p>
                  )}

                  {link.notes && (
                    <p className="text-sm text-charcoal dark:text-dusk-300 mt-2 italic line-clamp-2 break-words [overflow-wrap:anywhere]">
                      {link.notes}
                    </p>
                  )}

                </div>

                <div className="flex items-center gap-3 mt-3 flex-wrap lg:mt-0 lg:flex-shrink-0 lg:flex-nowrap">
                  <select
                    className="input py-1.5 text-base lg:text-sm max-w-[16rem]"
                    value=""
                    disabled={assigning === link.id}
                    onChange={(e) => {
                      const value = Number(e.target.value);
                      if (value) handleAssign(link, value);
                    }}
                    aria-label={`Assign "${savedLinkDisplayTitle(link)}" to a trip`}
                  >
                    <option value="">
                      {assigning === link.id ? "Moving…" : "Assign to trip…"}
                    </option>
                    {(trips ?? []).map((trip) => (
                      <option key={trip.id} value={trip.id}>
                        {trip.title}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className="text-xs px-2 py-1 text-red-600 dark:text-red-400 hover:underline"
                    onClick={() => handleDelete(link)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Bulk Action Bar */}
      {bulkSelection.selectionMode && (
        <BulkActionBar
          entityType="link"
          selectedCount={bulkSelection.selectedCount}
          totalCount={links?.length ?? 0}
          onSelectAll={() => bulkSelection.selectAll(links ?? [])}
          onDeselectAll={bulkSelection.deselectAll}
          onExitSelectionMode={bulkSelection.exitSelectionMode}
          onBulkDelete={handleBulkDelete}
          isDeleting={isBulkDeleting}
          customActions={
            <select
              className="input py-2 text-sm max-w-[12rem] sm:max-w-[16rem]"
              value=""
              disabled={isBulkAssigning || isBulkDeleting}
              onChange={(e) => {
                const value = Number(e.target.value);
                if (value) void handleBulkAssign(value);
              }}
              aria-label="Assign selected links to a trip"
            >
              <option value="">
                {isBulkAssigning ? "Moving…" : "Assign to trip…"}
              </option>
              {(trips ?? []).map((trip) => (
                <option key={trip.id} value={trip.id}>
                  {trip.title}
                </option>
              ))}
            </select>
          }
        />
      )}

      <ConfirmDialogComponent />
    </div>
    </div>
  );
}

/** Shown when the Inbox has nothing in it: says what can land here and how. */
function InboxEmptyGuide({ onAdd }: { onAdd: () => void }) {
  const ways: Array<{ icon: "savedLink" | "pdf" | "smartphone" | "mail"; title: string; body: React.ReactNode }> = [
    {
      icon: "savedLink",
      title: "Links",
      body: "Paste an address above, or drop a link anywhere on the page. It lands here until you pick a trip.",
    },
    {
      icon: "pdf",
      title: "PDFs and photos",
      body: "Drop a booking confirmation or a screenshot of one. Travel Life reads it and offers the details for you to accept.",
    },
    {
      icon: "smartphone",
      title: "Share from your phone",
      body: "Install Travel Life to your home screen, then pick it from the share sheet in your browser, mail or photos app.",
    },
    {
      icon: "mail",
      title: "Forward an email",
      body: (
        <>
          Forward a link to your inbox address.{" "}
          <Link
            to="/settings?tab=integrations"
            className="font-medium underline text-primary-600 dark:text-gold"
          >
            Set up email forwarding
          </Link>
          .
        </>
      ),
    },
  ];
  return (
    <section className="card" aria-labelledby="inbox-empty-title">
      <h2
        id="inbox-empty-title"
        className="font-display text-lg font-bold text-charcoal dark:text-warm-gray"
      >
        Your Inbox is empty
      </h2>
      <p className="mt-1 text-sm text-slate dark:text-dusk-400">
        Anything you save without choosing a trip waits here. Four ways to send it:
      </p>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2">
        {ways.map((way) => (
          <li key={way.title} className="flex gap-3">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-parchment text-primary-600 dark:bg-navy-900 dark:text-gold">
              <Icon name={way.icon} size={22} />
            </span>
            <span className="min-w-0">
              <span className="block font-semibold text-charcoal dark:text-warm-gray">
                {way.title}
              </span>
              <span className="block text-sm text-slate dark:text-dusk-400">
                {way.body}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-5">
        <button type="button" className="btn btn-primary" onClick={onAdd}>
          Add anything
        </button>
      </div>
    </section>
  );
}
