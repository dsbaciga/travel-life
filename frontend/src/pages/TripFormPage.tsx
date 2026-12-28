import { useState, useEffect, useRef, useCallback } from 'react';
import { timezoneOptionsFor } from '../utils/timezone';
import TripLanguageSelector from '../components/TripLanguageSelector';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import tripService from '../services/trip.service';
import userService from '../services/user.service';
import companionService from '../services/companion.service';
import type { Companion } from '../types/companion';
import { TripStatus, PrivacyLevel } from '../types/trip';
import type { Trip, TripStatusType, PrivacyLevelType } from '../types/trip';
import type { TripCoverSource } from '../lib/tripCover';
import type { TravelPartnerSettings, TripTypeCategory } from '../types/user';
import toast from 'react-hot-toast';
import { useConfetti } from '../hooks/useConfetti';
import { useSetSkipNextScrollToTop } from '../store/scrollStore';
import { useUser } from '../store/authStore';
import MarkdownEditor from '../components/MarkdownEditor';
import TripCoverImageField from '../components/TripCoverImageField';
import { useNavigationBlock } from '../hooks/useNavigationBlock';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { useShowBudget } from '../hooks/useShowBudget';
import CurrencySelect from '../components/CurrencySelect';
import Icon from '../components/ui/Icon';
import ConfirmDialog from '../components/ConfirmDialog';

interface FormErrors {
  title?: string;
  endDate?: string;
}

export default function TripFormPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isEdit = !!id;
  const rawCompanionId = !isEdit ? Number(searchParams.get('companionId')) : NaN;
  const preselectedCompanionId =
    Number.isInteger(rawCompanionId) && rawCompanionId > 0 ? rawCompanionId : null;
  const [prelinkedCompanion, setPrelinkedCompanion] = useState<Companion | null>(null);
  const [companionBannerDismissed, setCompanionBannerDismissed] = useState(false);
  // The lookup of the pre-selected companion, so a save can wait for it instead of skipping the link.
  const companionLookupRef = useRef<Promise<Companion | null> | null>(null);
  const { run: runSubmit } = useSubmitLock();
  const { triggerConfetti } = useConfetti();
  const setSkipNextScrollToTop = useSetSkipNextScrollToTop();
  const currentUser = useUser();
  const originalStatusRef = useRef<TripStatusType | null>(null);

  const [loading, setLoading] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [timezone, setTimezone] = useState('');
  const showCosts = useShowBudget();
  const [defaultCurrency, setDefaultCurrency] = useState('');
  const [status, setStatus] = useState<TripStatusType>(TripStatus.PLANNING);
  const [privacyLevel, setPrivacyLevel] = useState<PrivacyLevelType>(PrivacyLevel.PRIVATE);
  const [excludeFromAutoShare, setExcludeFromAutoShare] = useState(false);
  const [tripType, setTripType] = useState<string>('');
  const [tripTypeEmoji, setTripTypeEmoji] = useState<string>('');
  const [userTripTypes, setUserTripTypes] = useState<TripTypeCategory[]>([]);
  const [travelPartnerSettings, setTravelPartnerSettings] = useState<TravelPartnerSettings | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [cover, setCover] = useState<TripCoverSource>({});
  const [isOwner, setIsOwner] = useState(false);
  /**
   * Optional fields are collapsed on a new trip and always expanded when
   * editing — an edit is a deliberate visit to change one of them.
   */
  const [showOptionalFields, setShowOptionalFields] = useState(false);
  const optionalFieldsVisible = isEdit || showOptionalFields;

  // Track initial form values for dirty state detection
  const initialValuesRef = useRef({ title: '', description: '', startDate: '', endDate: '', timezone: '', defaultCurrency: '', status: TripStatus.PLANNING as string, privacyLevel: PrivacyLevel.PRIVATE as string, tripType: '', excludeFromAutoShare: false });
  const formSavedRef = useRef(false);

  const isDirty = useCallback(() => {
    const initial = initialValuesRef.current;
    return (
      title !== initial.title ||
      description !== initial.description ||
      startDate !== initial.startDate ||
      endDate !== initial.endDate ||
      timezone !== initial.timezone ||
      defaultCurrency !== initial.defaultCurrency ||
      status !== initial.status ||
      privacyLevel !== initial.privacyLevel ||
      tripType !== initial.tripType ||
      excludeFromAutoShare !== initial.excludeFromAutoShare
    );
  }, [title, description, startDate, endDate, timezone, defaultCurrency, status, privacyLevel, tripType, excludeFromAutoShare]);

  // Warn before browser navigation (refresh, close tab) when form is dirty
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty() && !formSavedRef.current) {
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  // Block in-app navigation when form is dirty
  const blocker = useNavigationBlock(isDirty() && !formSavedRef.current);

  const loadUserTripTypes = useCallback(async () => {
    try {
      const user = await userService.getMe();
      setUserTripTypes(user.tripTypes || []);
    } catch (error) {
      console.error('Failed to load trip types:', error);
    }
  }, []);

  const loadTravelPartnerSettings = useCallback(async () => {
    try {
      const settings = await userService.getTravelPartnerSettings();
      setTravelPartnerSettings(settings);
    } catch (error) {
      console.error('Failed to load travel partner settings:', error);
    }
  }, []);

  const loadTrip = useCallback(async (tripId: number) => {
    try {
      setLoading(true);
      const trip = await tripService.getTripById(tripId);

      const extractDate = (dateVal: string | Date | null) => {
        if (!dateVal) return '';
        const dateStr = typeof dateVal === 'string' ? dateVal : dateVal.toISOString();
        return dateStr.split('T')[0];
      };

      const loadedStartDate = extractDate(trip.startDate);
      const loadedEndDate = extractDate(trip.endDate);
      const loadedTimezone = trip.timezone || '';
      const loadedTripType = trip.tripType || '';

      setTitle(trip.title);
      setDescription(trip.description || '');
      setStartDate(loadedStartDate);
      setEndDate(loadedEndDate);
      setTimezone(loadedTimezone);
      setDefaultCurrency(trip.defaultCurrency || '');
      setStatus(trip.status);
      setPrivacyLevel(trip.privacyLevel);
      setExcludeFromAutoShare(trip.excludeFromAutoShare || false);
      setTripType(loadedTripType);
      setTripTypeEmoji(trip.tripTypeEmoji || '');
      originalStatusRef.current = trip.status;
      setCover({
        coverImagePath: trip.coverImagePath,
        coverImageThumbnailPath: trip.coverImageThumbnailPath,
        coverPhoto: trip.coverPhoto,
      });

      // Only the owner is pointed at sharing
      setIsOwner(currentUser?.id === trip.userId);

      // Store initial values for dirty tracking
      initialValuesRef.current = {
        title: trip.title,
        description: trip.description || '',
        startDate: loadedStartDate,
        endDate: loadedEndDate,
        timezone: loadedTimezone,
        defaultCurrency: trip.defaultCurrency || '',
        status: trip.status,
        privacyLevel: trip.privacyLevel,
        tripType: loadedTripType,
        excludeFromAutoShare: trip.excludeFromAutoShare || false,
      };
    } catch {
      toast.error("Couldn't load trip. Try again.");
      navigate('/trips');
    } finally {
      setLoading(false);
    }
  }, [navigate, currentUser]);

  /**
   * Cover changes are saved immediately by their own endpoints (like the share link
   * controls), so they bypass the form's submit handler and dirty tracking.
   */
  const handleCoverChange = (updatedTrip: Trip) => {
    setCover({
      coverImagePath: updatedTrip.coverImagePath,
      coverImageThumbnailPath: updatedTrip.coverImageThumbnailPath,
      coverPhoto: updatedTrip.coverPhoto,
    });
    queryClient.invalidateQueries({ queryKey: ['trips'] });
    if (id) {
      queryClient.invalidateQueries({ queryKey: ['trip', parseInt(id)] });
    }
  };

  useEffect(() => {
    if (isEdit && id) {
      loadTrip(parseInt(id));
    }
    if (!isEdit) {
      loadTravelPartnerSettings();
    }
    loadUserTripTypes();
  }, [id, isEdit, loadTrip, loadTravelPartnerSettings, loadUserTripTypes]);

  useEffect(() => {
    setCompanionBannerDismissed(false);
    if (!preselectedCompanionId) {
      companionLookupRef.current = null;
      setPrelinkedCompanion(null);
      return;
    }
    let cancelled = false;
    const lookup = companionService
      .getCompanionById(preselectedCompanionId)
      .then((companion): Companion | null => {
        if (!cancelled) setPrelinkedCompanion(companion);
        return companion;
      })
      .catch((): Companion | null => {
        if (!cancelled) {
          setPrelinkedCompanion(null);
        }
        return null;
      });
    companionLookupRef.current = lookup;
    return () => {
      cancelled = true;
    };
  }, [preselectedCompanionId]);

  const validate = (): FormErrors => {
    const newErrors: FormErrors = {};
    if (!title.trim()) {
      newErrors.title = 'Title is required';
    }
    if (startDate && endDate && endDate < startDate) {
      newErrors.endDate = 'End date must be on or after start date';
    }
    return newErrors;
  };

  /** Brings the first invalid field on screen, clear of the fixed top bar and the sticky Save bar. */
  const focusFirstInvalidField = (validationErrors: FormErrors) => {
    const fieldId = (['title', 'endDate'] as const).find((key) => validationErrors[key]);
    const field = fieldId ? document.getElementById(fieldId) : null;
    if (!field) return;
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const validationErrors = validate();
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      focusFirstInvalidField(validationErrors);
      return;
    }

    return runSubmit(saveTrip);
  };

  /** Links the pre-selected companion to a trip that was just created. Never throws. */
  const linkPreselectedCompanion = async (tripId: number, companionId: number): Promise<boolean> => {
    // Wait for the lookup so we know whether this is the user's own companion, which
    // createTrip already links. If the lookup failed, still try the link by id.
    const known = prelinkedCompanion ?? (await companionLookupRef.current);
    if (known?.isMyself) return true;
    try {
      await companionService.linkCompanionToTrip(tripId, companionId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['companion-dossier'] }),
        queryClient.invalidateQueries({ queryKey: ['companions'] }),
      ]);
      return true;
    } catch {
      return false;
    }
  };

  const saveTrip = async () => {
    try {
      setLoading(true);

      // Convert dates preserving the selected date regardless of timezone
      const formatDate = (dateStr: string) => {
        if (!dateStr) return undefined;
        // Just send the date as-is (YYYY-MM-DD)
        // Backend should handle this as a date-only value
        return dateStr;
      };

      const data = {
        title,
        description: description || undefined,
        startDate: formatDate(startDate),
        endDate: formatDate(endDate),
        timezone: timezone || undefined,
        defaultCurrency: defaultCurrency || null,
        status,
        privacyLevel,
        excludeFromAutoShare,
        tripType: tripType || null,
        tripTypeEmoji: tripTypeEmoji || null,
      };

      formSavedRef.current = true;
      let createdTripId: number | null = null;

      if (isEdit && id) {
        await tripService.updateTrip(parseInt(id), data);
        toast.success('Trip updated');

        // Celebrate if trip status changed to COMPLETED
        const wasCompleted = originalStatusRef.current === TripStatus.COMPLETED;
        const isNowCompleted = status === TripStatus.COMPLETED;
        if (!wasCompleted && isNowCompleted) {
          triggerConfetti('trip');
        }
      } else {
        const created = await tripService.createTrip(data);
        createdTripId = created?.id ?? null;
        if (
          createdTripId != null &&
          preselectedCompanionId != null &&
          !companionBannerDismissed
        ) {
          const linked = await linkPreselectedCompanion(createdTripId, preselectedCompanionId);
          if (linked) {
            toast.success('Trip created');
          } else {
            toast.error(
              "Trip created, but we couldn't add your companion. You can add them from the trip's companions."
            );
          }
        } else {
          toast.success('Trip created');
        }
      }

      // Invalidate trips cache so the list refreshes
      await queryClient.invalidateQueries({ queryKey: ['trips'] });
      // Also invalidate the specific trip detail cache so header/dates update
      if (isEdit && id) {
        await queryClient.invalidateQueries({ queryKey: ['trip', parseInt(id)] });
        // The trip's currency can decide what its totals are shown in
        await queryClient.invalidateQueries({ queryKey: ['budget-summary', parseInt(id)] });
      }
      // When editing, restore trips page position; when creating, start fresh
      if (isEdit) {
        setSkipNextScrollToTop(true);
      }
      // A new trip opens on its own page; an edit goes back to the list.
      navigate(createdTripId != null ? `/trips/${createdTripId}` : '/trips');
    } catch (err: unknown) {
      formSavedRef.current = false;
      const error = err as import('axios').AxiosError<{ message?: string }>;
      toast.error(error.response?.data?.message || "Couldn't save trip. Try again.");
    } finally {
      setLoading(false);
    }
  };

  // Clear inline errors as user fixes the fields
  const handleTitleChange = (value: string) => {
    setTitle(value);
    if (errors.title && value.trim()) {
      setErrors(prev => ({ ...prev, title: undefined }));
    }
  };

  const handleStartDateChange = (value: string) => {
    setStartDate(value);
    if (value && !endDate) {
      setEndDate(value);
    }
    if (errors.endDate) {
      setErrors(prev => ({ ...prev, endDate: undefined }));
    }
  };

  const handleEndDateChange = (value: string) => {
    setEndDate(value);
    if (value && !startDate) {
      setStartDate(value);
    }
    if (errors.endDate) {
      setErrors(prev => ({ ...prev, endDate: undefined }));
    }
  };

  return (
    <div className="bg-parchment dark:bg-dusk-900 min-h-screen">
      {/* Unsaved changes confirmation dialog for in-app navigation */}
      <ConfirmDialog
        isOpen={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
        title="Discard unsaved changes?"
        message="Your edits to this trip will be lost if you leave now."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        variant="warning"
      />

      <div className="max-w-3xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-6">
          <button
            onClick={() => navigate(-1)}
            className="focus-ring inline-flex items-center gap-1 min-h-[44px] rounded-lg text-primary-700 dark:text-gold hover:underline"
          >
            <Icon name="back" size={16} />
            Back
          </button>
          {isEdit && id && (
            <button
              type="button"
              onClick={() => navigate(`/trips/${id}`)}
              className="btn btn-secondary"
            >
              <Icon name="visible" size={20} />
              View trip
            </button>
          )}
        </div>

        <div className="card border border-warm-gray dark:border-dusk-700">
          <h1 className="font-display text-2xl font-bold mb-6 text-charcoal dark:text-warm-gray">
            {isEdit ? 'Edit trip' : 'New trip'}
          </h1>

          {!isEdit && prelinkedCompanion && !prelinkedCompanion.isMyself && !companionBannerDismissed && (
            <div className="mb-5 flex items-center justify-between gap-2 rounded-xl border border-primary-200 bg-primary-50/80 px-3.5 py-2.5 text-sm text-primary-800 dark:border-gold/30 dark:bg-gold/10 dark:text-gold">
              <div className="flex items-center gap-2 min-w-0">
                <Icon name="users" size={16} className="shrink-0" />
                <span className="truncate">
                  Creating trip with <strong>{prelinkedCompanion.name}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCompanionBannerDismissed(true);
                  setSearchParams(
                    (prev) => {
                      const next = new URLSearchParams(prev);
                      next.delete('companionId');
                      return next;
                    },
                    { replace: true }
                  );
                }}
                aria-label="Don't link companion"
                className="shrink-0 rounded p-1 hover:bg-primary-100 dark:hover:bg-gold/20"
              >
                <Icon name="close" size={14} />
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6" noValidate>
            <section aria-labelledby="trip-form-basics" className="space-y-4">
              <h2
                id="trip-form-basics"
                className="eyebrow text-slate dark:text-dusk-400"
              >
                Basics
              </h2>
              <div>
                <label htmlFor="title" className="label">
                  Title *
                </label>
                <input
                  type="text"
                  id="title"
                  value={title}
                  onChange={(e) => handleTitleChange(e.target.value)}
                  className={`input scroll-mt-24 scroll-mb-44 ${errors.title ? 'border-red-500 dark:border-red-400 focus:border-red-500 dark:focus:border-red-400 focus:ring-red-500' : ''}`}
                  placeholder="Summer in Lisbon"
                  aria-invalid={!!errors.title}
                  aria-describedby={errors.title ? 'title-error' : undefined}
                />
                {errors.title && (
                  <p id="title-error" className="mt-1 text-sm text-red-600 dark:text-red-400" role="alert">
                    {errors.title}
                  </p>
                )}
              </div>

              {/* Dates sit with the name: they are what most trips start from, and still optional. */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="startDate" className="label">
                    Start date
                  </label>
                  <input
                    type="date"
                    id="startDate"
                    value={startDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    className="input"
                  />
                </div>

                <div>
                  <label htmlFor="endDate" className="label">
                    End date
                  </label>
                  <input
                    type="date"
                    id="endDate"
                    value={endDate}
                    onChange={(e) => handleEndDateChange(e.target.value)}
                    className={`input scroll-mt-24 scroll-mb-44 ${errors.endDate ? 'border-red-500 dark:border-red-400 focus:border-red-500 dark:focus:border-red-400 focus:ring-red-500' : ''}`}
                    aria-invalid={!!errors.endDate}
                    aria-describedby={errors.endDate ? 'endDate-error' : undefined}
                  />
                  {errors.endDate && (
                    <p id="endDate-error" className="mt-1 text-sm text-red-600 dark:text-red-400" role="alert">
                      {errors.endDate}
                    </p>
                  )}
                </div>
              </div>

              {/* Status as chips rather than a select: it is worth
                  answering up front, and chips show all the options
                  without opening a picker. */}
              <div>
                <span id="trip-status-label" className="label">Status</span>
                <div role="group" aria-labelledby="trip-status-label" className="flex flex-wrap gap-2">
                  {Object.values(TripStatus).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStatus(s)}
                      aria-pressed={status === s}
                      className={`chip min-h-[44px] px-4 py-2 text-sm ${status === s ? 'chip-active' : ''}`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Everything below is optional. On a new trip it stays collapsed:
                only the name is actually required, and nine expanded fields put
                the submit button ~860px down the page. */}
            {!isEdit && (
              <button
                type="button"
                onClick={() => setShowOptionalFields((shown) => !shown)}
                aria-expanded={showOptionalFields}
                aria-controls="trip-optional-fields"
                className="focus-ring flex w-full items-center justify-between gap-2 rounded-lg border border-charcoal/15 px-4 py-3 text-sm font-medium text-charcoal transition-colors hover:bg-parchment dark:border-dusk-700 dark:text-dusk-300 dark:hover:bg-dusk-900/40"
              >
                <span>
                  {showOptionalFields ? 'Hide' : 'Add'} description{showCosts ? ', currency' : ''} and more
                </span>
                <Icon name={showOptionalFields ? 'collapse' : 'expand'} size={16} />
              </button>
            )}

            {optionalFieldsVisible && (
              <div id="trip-optional-fields" className="space-y-6">
                <section
                  aria-labelledby="trip-form-details"
                  className="space-y-4 pt-5 border-t border-charcoal/10 dark:border-dusk-700"
                >
                  <h2
                    id="trip-form-details"
                    className="eyebrow text-slate dark:text-dusk-400"
                  >
                    {isEdit ? 'Details & imagery' : 'Details'}
                  </h2>

                  <div>
                    <MarkdownEditor
                      value={description}
                      onChange={setDescription}
                      rows={4}
                      placeholder="Tell us about your trip…"
                      label="Description"
                    />
                  </div>

                  {/* Cover photo needs an existing trip to attach the upload to */}
                  {isEdit && id && (
                    <TripCoverImageField
                      tripId={parseInt(id)}
                      cover={cover}
                      onChange={handleCoverChange}
                    />
                  )}
                </section>

                <section
                  aria-labelledby="trip-form-defaults"
                  className="space-y-4 pt-5 border-t border-charcoal/10 dark:border-dusk-700"
                >
                  <h2
                    id="trip-form-defaults"
                    className="eyebrow text-slate dark:text-dusk-400"
                  >
                    Planning defaults
                  </h2>

                  <div className={`grid grid-cols-1 gap-4 ${showCosts ? 'sm:grid-cols-2' : ''}`}>
                    <div>
                      <label htmlFor="timezone" className="label">
                        Timezone
                      </label>
                      <select
                        id="timezone"
                        value={timezone}
                        onChange={(e) => setTimezone(e.target.value)}
                        aria-describedby="timezone-help"
                        className="input"
                      >
                        <option value="">Use my default timezone</option>
                        {timezoneOptionsFor(timezone).map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      <p id="timezone-help" className="text-xs text-slate dark:text-dusk-400 mt-1">
                        Leave this blank to use your default timezone from Settings.
                      </p>
                    </div>

                    {showCosts && (
                      <div>
                        <label htmlFor="defaultCurrency" className="label">
                          Trip currency
                        </label>
                        <CurrencySelect
                          id="defaultCurrency"
                          value={defaultCurrency}
                          onChange={setDefaultCurrency}
                          emptyLabel={
                            currentUser?.baseCurrency ? `Use my home currency (${currentUser.baseCurrency})` : 'Use my home currency'
                          }
                          aria-describedby="defaultCurrency-help"
                        />
                        <p id="defaultCurrency-help" className="text-xs text-slate dark:text-dusk-400 mt-1">
                          New costs start in this currency; totals show in your home currency.
                        </p>
                      </div>
                    )}
                  </div>

                  <div>
                    <span className="label">Languages</span>
                    {isEdit && id ? (
                      <>
                        <TripLanguageSelector tripId={Number(id)} />
                        <p className="text-xs text-slate dark:text-dusk-400 mt-1">
                          Languages are saved as you add them. They load the phrase book here and in the mobile app.
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-slate dark:text-dusk-400">
                        Save the trip first, then edit it to add languages for the phrase book.
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {userTripTypes.length > 0 && (
                      <div>
                        <label htmlFor="tripType" className="label">
                          Trip type
                        </label>
                        <select
                          id="tripType"
                          value={tripType}
                          onChange={(e) => {
                            const selectedName = e.target.value;
                            setTripType(selectedName);
                            const found = userTripTypes.find((t) => t.name === selectedName);
                            setTripTypeEmoji(found ? found.emoji : '');
                          }}
                          aria-describedby="tripType-help"
                          className="input"
                        >
                          <option value="">No trip type</option>
                          {userTripTypes.map((t) => (
                            <option key={t.name} value={t.name}>
                              {t.emoji} {t.name}
                            </option>
                          ))}
                        </select>
                        <p id="tripType-help" className="text-xs text-slate dark:text-dusk-400 mt-1">
                          Categorize your trip. Manage trip types in Settings.
                        </p>
                      </div>
                    )}

                    <div>
                      <label htmlFor="privacyLevel" className="label">
                        Privacy
                      </label>
                      <select
                        id="privacyLevel"
                        value={privacyLevel}
                        onChange={(e) => setPrivacyLevel(e.target.value as PrivacyLevelType)}
                        className="input"
                      >
                        {Object.values(PrivacyLevel).map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* Sharing (owner only, edit mode only): everything lives in Share trip on the trip page */}
            {isEdit && isOwner && (
              <div className="p-4 bg-parchment dark:bg-dusk-900/40 border border-warm-gray dark:border-dusk-700 rounded-lg">
                <h3 className="font-medium text-charcoal dark:text-warm-gray flex items-center gap-2">
                  <Icon name="share" size={16} />
                  Sharing
                </h3>
                <p className="text-sm text-slate dark:text-dusk-400 mt-1">
                  People and the public link are managed together in Share trip.
                </p>
                <Link to={`/trips/${id}?share=1`} className="btn btn-secondary mt-3 inline-flex">
                  Open Share trip
                </Link>
              </div>
            )}

            {/* Travel Partner Auto-Share Toggle - only show for new trips when partner is set */}
            {!isEdit && travelPartnerSettings?.travelPartner && (
              <div className="p-4 bg-primary-50 dark:bg-gold/10 border border-primary-200 dark:border-gold/25 rounded-lg">
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    id="excludeFromAutoShare"
                    checked={excludeFromAutoShare}
                    onChange={(e) => setExcludeFromAutoShare(e.target.checked)}
                    className="mt-1 rounded border-warm-gray text-primary-600 focus:ring-primary-500 dark:focus:ring-gold dark:border-dusk-600 dark:bg-dusk-700"
                  />
                  <div>
                    <label htmlFor="excludeFromAutoShare" className="font-medium text-charcoal dark:text-warm-gray cursor-pointer">
                      Don't share with my travel partner
                    </label>
                    <p className="text-sm text-slate dark:text-dusk-400 mt-1">
                      This trip will not be automatically shared with{' '}
                      <span className="font-medium">{travelPartnerSettings.travelPartner.username}</span>.
                      You can still manually add them as a collaborator later.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Sticky on mobile so the primary action is reachable no matter
                how far the optional fields push the page down. Clears the
                bottom nav plus any iOS home-indicator safe area. */}
            <div className="flex gap-3 md:gap-4 pt-4 sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] md:static z-10 bg-white dark:bg-dusk-800 pb-4 md:pb-0 -mx-5 px-5 sm:-mx-6 sm:px-6 md:mx-0 md:px-0 border-t border-charcoal/10 dark:border-dusk-700 md:border-0">
              <button
                type="submit"
                className="flex-auto md:flex-1 btn btn-primary !px-4 md:!px-6 whitespace-normal md:whitespace-nowrap text-center"
                disabled={loading}
              >
                {loading ? 'Saving…' : isEdit ? 'Update trip' : 'Create trip'}
              </button>
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="flex-none md:flex-1 btn btn-secondary !px-4 md:!px-6"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
