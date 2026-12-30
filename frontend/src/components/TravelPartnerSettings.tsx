import { useState, useEffect, useCallback, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import userService from '../services/user.service';
import { queryKeys } from '../lib/queryKeys';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import { isPartnerPermission } from '../types/user';
import type {
  TravelPartnerSettings as TravelPartnerSettingsType,
  TravelPartnerRequest,
  TravelPartnerRequests,
  PartnerPermission,
  UserSearchResult,
} from '../types/user';
import toast from 'react-hot-toast';
import SettingsPanel from './settings/SettingsPanel';
import Notice from './ui/Notice';
import LoadingSpinner from './LoadingSpinner';

const EMPTY_REQUESTS: TravelPartnerRequests = { incoming: [], outgoing: [] };

const errorMessage = (err: unknown, fallback: string): string => {
  const error = err as { response?: { data?: { message?: string } } };
  return error.response?.data?.message || fallback;
};

/** Avatar or initial-circle for a user, shared by the search list and request rows. */
function UserAvatar({ user, size = 'md' }: { user: UserSearchResult; size?: 'sm' | 'md' }) {
  const dimensions = size === 'sm' ? 'w-10 h-10' : 'w-12 h-12';
  const textSize = size === 'sm' ? '' : 'text-lg';

  if (user.avatarUrl) {
    return <img src={user.avatarUrl} alt={user.username} className={`${dimensions} rounded-full`} />;
  }

  return (
    <div
      className={`${dimensions} flex-shrink-0 rounded-full bg-primary-600 text-white dark:bg-gold/20 dark:text-gold flex items-center justify-center font-semibold ${textSize}`}
    >
      {user.username.charAt(0).toUpperCase()}
    </div>
  );
}

export default function TravelPartnerSettings() {
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [isSaving, setIsSaving] = useState(false);
  const [pendingRequestId, setPendingRequestId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [permission, setPermission] = useState<PartnerPermission>('edit');
  // Opt-in to back-sharing MY existing trips. Tracked separately for the two places
  // the choice is offered: `shareOnSend` when I ask someone, `shareOnAccept` (keyed by
  // request id) when I answer someone. Both default to off — retroactive sharing is
  // never implied.
  const [shareOnSend, setShareOnSend] = useState(false);
  const [shareOnAccept, setShareOnAccept] = useState<Record<number, boolean>>({});
  const searchRef = useRef<HTMLDivElement>(null);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const {
    data: settings = null,
    isLoading: isLoadingSettings,
    isError: isSettingsError,
  } = useQuery<TravelPartnerSettingsType>({
    queryKey: queryKeys.settings.travelPartner(),
    queryFn: () => userService.getTravelPartnerSettings(),
  });

  const {
    data: requests = EMPTY_REQUESTS,
    isLoading: isLoadingRequests,
    isError: isRequestsError,
  } = useQuery<TravelPartnerRequests>({
    queryKey: queryKeys.settings.travelPartnerRequests(),
    queryFn: () => userService.getTravelPartnerRequests(),
  });

  const isLoading = isLoadingSettings || isLoadingRequests;

  const hydratedRef = useRef(false);
  useEffect(() => {
    if (settings && !hydratedRef.current) {
      hydratedRef.current = true;
      setPermission(settings.defaultPartnerPermission || 'edit');
    }
  }, [settings]);

  useEffect(() => {
    if (isSettingsError || isRequestsError) {
      toast.error("Couldn't load travel partner settings. Try again.", {
        id: 'travel-partner-load-error',
      });
    }
  }, [isSettingsError, isRequestsError]);

  // Cleanup timeout and abort controller on unmount
  useEffect(() => {
    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const reloadRequests = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.settings.travelPartnerRequests() });
  };

  const handleSearch = useCallback(async (query: string) => {
    // Require at least 3 characters to reduce unnecessary requests
    if (query.length < 3) {
      setSearchResults([]);
      setShowDropdown(false);
      return;
    }

    // Abort any previous pending request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    // Create new AbortController for this request
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    setIsSearching(true);
    try {
      const results = await userService.searchUsers(query, abortController.signal);
      // Only update state if this request wasn't aborted
      if (!abortController.signal.aborted) {
        setSearchResults(results);
        setShowDropdown(results.length > 0);
      }
    } catch (error) {
      // Ignore abort errors
      if (error instanceof Error && error.name === 'AbortError') {
        return;
      }
      console.error('Failed to search users:', error);
    } finally {
      // Only update loading state if this request wasn't aborted
      if (!abortController.signal.aborted) {
        setIsSearching(false);
      }
    }
  }, []);

  const handleSearchInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const query = e.target.value;
    setSearchQuery(query);

    // Debounce search
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    searchTimeoutRef.current = setTimeout(() => {
      handleSearch(query);
    }, 300);
  };

  /**
   * Sending a request grants nothing on its own — the partnership only exists once
   * the other user accepts.
   */
  const handleRequestPartner = async (user: UserSearchResult) => {
    setIsSaving(true);
    try {
      await userService.sendTravelPartnerRequest({
        recipientId: user.id,
        shareExistingTrips: shareOnSend,
      });
      await reloadRequests();
      setSearchQuery('');
      setSearchResults([]);
      setShowDropdown(false);
      toast.success(`Request sent to ${user.username}`);
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Couldn't send travel partner request. Try again."));
    } finally {
      setIsSaving(false);
    }
  };

  const handleAcceptRequest = async (request: TravelPartnerRequest) => {
    setPendingRequestId(request.id);
    try {
      const result = await userService.acceptTravelPartnerRequest(request.id, {
        shareExistingTrips: shareOnAccept[request.id] ?? false,
      });
      queryClient.setQueryData<TravelPartnerSettingsType>(queryKeys.settings.travelPartner(), {
        travelPartnerId: result.travelPartnerId,
        defaultPartnerPermission: result.defaultPartnerPermission,
        travelPartner: result.travelPartner,
      });
      setPermission(result.defaultPartnerPermission || 'edit');
      await reloadRequests();
      toast.success(`${request.requester.username} is now your travel partner`);

      const shared = result.sharedTripCount;
      const received = result.receivedTripCount;
      if (shared > 0 || received > 0) {
        const parts: string[] = [];
        if (shared > 0) {
          parts.push(`shared ${shared} of your trips with them`);
        }
        if (received > 0) {
          parts.push(`${received} of their trips shared with you`);
        }
        toast.success(`Existing trips: ${parts.join('; ')}`);
      }
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Couldn't accept travel partner request. Try again."));
    } finally {
      setPendingRequestId(null);
    }
  };

  const handleDeclineRequest = async (request: TravelPartnerRequest) => {
    setPendingRequestId(request.id);
    try {
      await userService.declineTravelPartnerRequest(request.id);
      await reloadRequests();
      toast.success('Request declined');
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Couldn't decline travel partner request. Try again."));
    } finally {
      setPendingRequestId(null);
    }
  };

  const handleCancelRequest = async (request: TravelPartnerRequest) => {
    setPendingRequestId(request.id);
    try {
      await userService.cancelTravelPartnerRequest(request.id);
      await reloadRequests();
      toast.success('Request cancelled');
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Couldn't cancel travel partner request. Try again."));
    } finally {
      setPendingRequestId(null);
    }
  };

  const handleRemovePartner = async () => {
    if (!settings?.travelPartner) return;

    const confirmed = await confirm({
      title: 'Remove travel partner',
      message: `Remove ${settings.travelPartner.username} as your travel partner? Your new trips will no longer be shared with them. They keep their own setting until they remove you too.`,
      confirmLabel: 'Remove partner',
      variant: 'danger',
    });

    if (!confirmed) return;

    setIsSaving(true);
    try {
      const result = await userService.updateTravelPartnerSettings({
        travelPartnerId: null,
      });
      queryClient.setQueryData(queryKeys.settings.travelPartner(), result);
      toast.success('Travel partner removed');
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Couldn't remove travel partner. Try again."));
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdatePermission = async (newPermission: PartnerPermission) => {
    setPermission(newPermission);

    // Only update if there's an existing partner
    if (!settings?.travelPartnerId) return;

    setIsSaving(true);
    try {
      const result = await userService.updateTravelPartnerSettings({
        defaultPartnerPermission: newPermission,
      });
      queryClient.setQueryData(queryKeys.settings.travelPartner(), result);
      toast.success('Permission level updated');
    } catch (err: unknown) {
      toast.error(errorMessage(err, "Couldn't update permission. Try again."));
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <SettingsPanel split title="Travel partner">
        <LoadingSpinner label="Loading travel partner settings…" className="py-6" />
      </SettingsPanel>
    );
  }

  const permissionOptions = (
    <>
      <option value="view">View only: can view trip details</option>
      <option value="edit">Edit: can add and modify trip content</option>
      <option value="admin">Admin: full access, including collaborator management</option>
    </>
  );

  return (
    <SettingsPanel
      split
      title="Travel partner"
      description="Set a default travel partner who will automatically be added as a collaborator to all new trips you create. Because it also shares their new trips with you, the other person has to accept your request before the partnership starts."
    >
      {/* Incoming requests: shown first, they need a response */}
      {requests.incoming.length > 0 && (
        <div className="mb-6 space-y-3">
          <h3 className="text-sm font-semibold text-charcoal dark:text-white">Requests for you</h3>
          {requests.incoming.map((request) => (
            <div
              key={request.id}
              className="rounded-xl border border-amber-200 bg-cream p-3 dark:border-amber-400/30 dark:bg-navy-900"
            >
              <div className="flex flex-wrap items-center gap-3">
                <UserAvatar user={request.requester} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-base font-semibold text-charcoal dark:text-white">
                    {request.requester.username}
                  </p>
                  <p className="text-sm text-charcoal dark:text-warm-gray">
                    wants to be your travel partner
                  </p>
                  {request.message && (
                    <p className="mt-1 break-words text-sm italic text-slate dark:text-dusk-400">
                      “{request.message}”
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAcceptRequest(request)}
                    disabled={pendingRequestId === request.id}
                    className="btn btn-primary btn-sm"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeclineRequest(request)}
                    disabled={pendingRequestId === request.id}
                    className="btn-ghost-sm"
                  >
                    Decline
                  </button>
                </div>
              </div>

              {/* Each side controls its own history: this checkbox only gives away
                  the current user's trips. Whether the requester's trips come the
                  other way was their choice, shown read-only below. */}
              <label className="mt-3 flex items-start gap-2 text-sm text-charcoal dark:text-warm-gray">
                <input
                  type="checkbox"
                  checked={shareOnAccept[request.id] ?? false}
                  onChange={(e) =>
                    setShareOnAccept((current) => ({
                      ...current,
                      [request.id]: e.target.checked,
                    }))
                  }
                  disabled={pendingRequestId === request.id}
                  className="mt-0.5"
                />
                <span>
                  Also share <strong>my existing trips</strong> with{' '}
                  {request.requester.username}
                </span>
              </label>

              <p className="mt-2 text-xs text-slate dark:text-dusk-400">
                {request.shareExistingTrips
                  ? `${request.requester.username} chose to share their existing trips with you.`
                  : `${request.requester.username} is not sharing their existing trips, only new ones.`}
              </p>
            </div>
          ))}
        </div>
      )}

      {settings?.travelPartner ? (
        // Partner is set - show current partner
        <div className="space-y-4">
          <div className="rounded-xl border border-gray-200 bg-cream p-3 dark:border-dusk-700 dark:bg-navy-900">
            <div className="flex items-center gap-3">
              <UserAvatar user={settings.travelPartner} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-base font-semibold text-charcoal dark:text-white">
                  {settings.travelPartner.username}
                </p>
              </div>
              <button
                type="button"
                onClick={handleRemovePartner}
                disabled={isSaving}
                className="btn-link-danger-sm shrink-0"
              >
                Remove
              </button>
            </div>
            <p className="mt-3 text-sm text-charcoal dark:text-warm-gray">
              You and {settings.travelPartner.username} are travel partners. New trips will be automatically shared.
            </p>
          </div>

          {/* Permission Level */}
          <div>
            <label htmlFor="partner-default-permission" className="label">
              Default permission for shared trips
            </label>
            <select
              id="partner-default-permission"
              value={permission}
              onChange={(e) => {
                // `e.target.value` is a plain string at runtime; ignore anything that
                // is not one of the three permissions rather than trusting a cast.
                if (isPartnerPermission(e.target.value)) {
                  handleUpdatePermission(e.target.value);
                }
              }}
              disabled={isSaving}
              className="input w-full max-w-xs"
            >
              {permissionOptions}
            </select>
          </div>
        </div>
      ) : (
        // No partner - show search
        <div className="space-y-4">
          <div ref={searchRef} className="relative">
            <label htmlFor="partner-search" className="label">
              Find a travel partner
            </label>
            <input
              id="partner-search"
              type="text"
              value={searchQuery}
              onChange={handleSearchInputChange}
              placeholder="Search by username or email…"
              className="input w-full"
            />

            {/* Search Results Dropdown */}
            {showDropdown && (
              <div className="absolute z-10 mt-1 max-h-60 w-full divide-y divide-gray-200 overflow-y-auto rounded-xl border border-gray-200 bg-white dark:divide-dusk-700 dark:border-dusk-700 dark:bg-navy-800">
                {isSearching ? (
                  <div className="p-3 text-center text-sm text-slate dark:text-dusk-400">
                    Searching…
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="p-3 text-center text-sm text-slate dark:text-dusk-400">
                    No users match
                  </div>
                ) : (
                  searchResults.map((user) => (
                    <button
                      type="button"
                      key={user.id}
                      onClick={() => handleRequestPartner(user)}
                      disabled={isSaving}
                      className="focus-ring flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-cream dark:hover:bg-navy-700"
                    >
                      <UserAvatar user={user} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate font-display text-base font-semibold text-charcoal dark:text-white">
                          {user.username}
                        </p>
                        <p className="text-xs text-slate dark:text-dusk-400">
                          Send a partner request
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Permission Level (for new partner) */}
          <div>
            <label htmlFor="partner-new-permission" className="label">
              Permission for auto-shared trips
            </label>
            <select
              id="partner-new-permission"
              value={permission}
              onChange={(e) => {
                if (isPartnerPermission(e.target.value)) {
                  setPermission(e.target.value);
                }
              }}
              className="input w-full max-w-xs"
            >
              {permissionOptions}
            </select>
            <p className="mt-1 text-xs text-slate dark:text-dusk-400">
              This permission level will be applied when trips are automatically shared.
            </p>
          </div>

          {/* Opt-in for the request being sent. Only ever shares the current user's
              own trips; the other person decides separately about theirs. */}
          <div>
            <label className="flex items-start gap-2 text-sm text-charcoal dark:text-warm-gray">
              <input
                type="checkbox"
                checked={shareOnSend}
                onChange={(e) => setShareOnSend(e.target.checked)}
                disabled={isSaving}
                className="mt-0.5"
              />
              <span>
                Also share <strong>my existing trips</strong> with them if they accept
              </span>
            </label>
            <p className="mt-1 text-xs text-slate dark:text-dusk-400">
              This shares your own past and current trips only. It does not give you access
              to theirs. They choose that for themselves when they accept. Trips you
              excluded from auto-sharing are skipped.
            </p>
          </div>
        </div>
      )}

      {/* Outgoing requests awaiting a response */}
      {requests.outgoing.length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-semibold text-charcoal dark:text-white">Requests you sent</h3>
          <ul className="mt-2 divide-y divide-gray-200 dark:divide-dusk-700">
            {requests.outgoing.map((request) => (
              <li key={request.id} className="flex items-center gap-3 py-3">
                <UserAvatar user={request.recipient} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-base font-semibold text-charcoal dark:text-white">
                    {request.recipient.username}
                  </p>
                  <p className="text-xs text-slate dark:text-dusk-400">
                    Waiting for them to accept.
                    {request.shareExistingTrips
                      ? ' Your existing trips will be shared when they accept.'
                      : ' Your existing trips will not be shared.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCancelRequest(request)}
                  disabled={pendingRequestId === request.id}
                  className="btn-link-danger-sm shrink-0"
                >
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Info box */}
      <Notice title="How travel partners work" className="mt-6">
        <ul className="mt-1 list-outside list-disc space-y-1 pl-4">
          <li>Send a request. The partnership only starts once the other person accepts.</li>
          <li>Once accepted, both of you automatically share new trips with each other.</li>
          <li>You can still exclude specific trips from auto-sharing when creating them.</li>
          <li>
            Existing trips are shared only if you tick the box. Each of you decides that for
            your own trips, so ticking it never gives you access to theirs.
          </li>
          <li>Either partner can remove the connection at any time.</li>
        </ul>
      </Notice>

      <ConfirmDialogComponent />
    </SettingsPanel>
  );
}
