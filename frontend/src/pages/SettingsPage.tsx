import { useCallback, useEffect, useState, Suspense, lazy } from "react";
import { useSearchParams } from "react-router";
import toast from "react-hot-toast";
import userService from "../services/user.service";
import tagService from "../services/tag.service";
import apiService from "../services/api.service";
import type { ActivityCategory, TripTypeCategory } from "../types/user";
import type { TripTag } from "../types/tag";
import LoadingSpinner from "../components/LoadingSpinner";
import ErrorBoundary from "../components/ErrorBoundary";
import PageHeader from "../components/PageHeader";
import SegmentedControl, { type SegmentedOption } from "../components/ui/SegmentedControl";
import { segmentedPanelId } from "../components/ui/segmentedIds";
import { useConfirmDialog } from "../hooks/useConfirmDialog";
import { useAutoSavedSetting } from "../hooks/useAutoSavedSetting";
import { useInvalidateCurrentUser } from "../hooks/useCurrentUser";
import Notice from "../components/ui/Notice";
import { useUpdateUser } from "../store/authStore";
import AccountSettingsSection from "../components/settings/AccountSettingsSection";
import TagsAndCategoriesSection from "../components/settings/TagsAndCategoriesSection";
import BackupRestoreSection from "../components/settings/BackupRestoreSection";
import IntegrationsSection from "../components/settings/IntegrationsSection";

// Lazy-loaded heavy tab components (only loaded when their tab is active)
const TravelDocumentManager = lazy(
  () => import("../components/TravelDocumentManager")
);
const LoyaltyProgramManager = lazy(
  () => import("../components/LoyaltyProgramManager")
);
const InviteUsersSection = lazy(
  () => import("../components/InviteUsersSection")
);
const StorageManagement = lazy(
  () => import("../components/pwa/StorageManagement")
);

const TAB_VALUES = [
  "account",
  "tags-categories",
  "documents",
  "integrations",
  "invites",
  "backup",
  "offline",
] as const;
type TabType = (typeof TAB_VALUES)[number];

const TAB_ID_BASE = "settings";

const NAV_GROUPS: Array<{ heading: string; items: Array<SegmentedOption<TabType>> }> = [
  {
    heading: "Profile",
    items: [{ value: "account", label: "Account" }],
  },
  {
    heading: "Travel data",
    items: [
      { value: "tags-categories", label: "Tags and categories" },
      { value: "documents", label: "Travel documents" },
    ],
  },
  {
    heading: "Connections",
    items: [
      { value: "integrations", label: "Integrations" },
      { value: "invites", label: "Invite users" },
    ],
  },
  {
    heading: "System & storage",
    items: [
      { value: "backup", label: "Backup and restore" },
      { value: "offline", label: "Offline & storage" },
    ],
  },
];

const TAB_OPTIONS: Array<SegmentedOption<TabType>> = NAV_GROUPS.flatMap(
  (group) => group.items
);

function isTabType(s: string | null): s is TabType {
  return s !== null && TAB_VALUES.some((v) => v === s);
}

export default function SettingsPage() {
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [searchParams, setSearchParams] = useSearchParams();
  const updateUser = useUpdateUser();
  const invalidateCurrentUser = useInvalidateCurrentUser();

  // Get initial tab from URL or default to 'account'
  const tabParam = searchParams.get("tab");
  const initialTab: TabType = isTabType(tabParam) ? tabParam : "account";
  const [activeTab, setActiveTab] = useState<TabType>(initialTab);

  // Each of these saves as it changes. They live here, not in the sections, so a save still in
  // flight when another tab is opened reports back to the value on screen.
  const categories = useAutoSavedSetting<ActivityCategory[]>([], {
    save: async (activityCategories) => {
      await userService.updateSettings({ activityCategories });
      invalidateCurrentUser();
    },
    savedMessage: "Categories saved",
    errorMessage: "Couldn't save categories. Try again.",
  });
  const tripTypes = useAutoSavedSetting<TripTypeCategory[]>([], {
    save: async (next) => {
      await userService.updateSettings({ tripTypes: next });
      invalidateCurrentUser();
    },
    savedMessage: "Trip types saved",
    errorMessage: "Couldn't save trip types. Try again.",
  });
  // "" means never chosen: the app then follows the device's timezone.
  const timezone = useAutoSavedSetting("", {
    save: async (next) => {
      await userService.updateSettings({ timezone: next });
      updateUser({ timezone: next });
      invalidateCurrentUser();
    },
    savedMessage: "Timezone saved",
    errorMessage: "Couldn't save timezone. Try again.",
  });
  // "" means no home currency: budget totals then use each trip's own.
  const baseCurrency = useAutoSavedSetting("", {
    save: async (next) => {
      // Null (not "") clears the setting on the backend.
      await userService.updateSettings({ baseCurrency: next || null });
      updateUser({ baseCurrency: next || null });
      invalidateCurrentUser();
    },
    savedMessage: (next) => (next ? `Home currency set to ${next}` : "Home currency cleared"),
    errorMessage: "Couldn't save home currency. Try again.",
  });
  const dietaryPreferences = useAutoSavedSetting<string[]>([], {
    save: async (next) => {
      await userService.updateSettings({ dietaryPreferences: next });
      invalidateCurrentUser();
    },
    savedMessage: "Dietary preferences saved",
    errorMessage: "Couldn't save dietary preferences. Try again.",
  });
  const [loading, setLoading] = useState(true);
  // The lists above save whole, so editing them before they loaded would replace the saved ones.
  const [loadFailed, setLoadFailed] = useState(false);
  const [username, setUsername] = useState("");
  const [tags, setTags] = useState<TripTag[]>([]);
  const [useCustomMapStyle, setUseCustomMapStyle] = useState(true);
  const [backendVersion, setBackendVersion] = useState<string>("");

  useEffect(() => {
    const urlTab = searchParams.get("tab");
    if (isTabType(urlTab)) {
      setActiveTab(urlTab);
    }
  }, [searchParams]);

  // Update URL when tab changes
  const handleTabChange = (tab: TabType) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  // The desktop sidebar is sticky, so it can be used from far down a long
  // section. Start the next section at its top. ScrollToTop does not cover
  // this: it follows the pathname, and only `?tab=` changes here.
  const openSection = (tab: TabType) => {
    handleTabChange(tab);
    window.scrollTo(0, 0);
  };

  const { load: showCategories } = categories;
  const { load: showTripTypes } = tripTypes;
  const { load: showTimezone } = timezone;
  const { load: showBaseCurrency } = baseCurrency;
  const { load: showDietaryPreferences } = dietaryPreferences;

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const user = await userService.getMe();
      showCategories(user.activityCategories || []);
      showTripTypes(user.tripTypes || []);
      showTimezone(user.timezone || "");
      showBaseCurrency(user.baseCurrency || "");
      showDietaryPreferences(user.dietaryPreferences || []);
      setUseCustomMapStyle(user.useCustomMapStyle ?? true);
      setUsername(user.username);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [showCategories, showTripTypes, showTimezone, showBaseCurrency, showDietaryPreferences]);

  const loadTags = async () => {
    try {
      const allTags = await tagService.getAllTags();
      setTags(allTags);
    } catch {
      toast.error("Couldn't load tags. Try again.");
    }
  };

  const loadBackendVersion = async () => {
    try {
      const versionInfo = await apiService.getVersion();
      setBackendVersion(versionInfo.version);
    } catch (err) {
      console.error("Failed to load backend version:", err);
    }
  };

  useEffect(() => {
    loadSettings();
    loadTags();
    loadBackendVersion();
  }, [loadSettings]);

  const needsSettings = activeTab === "account" || activeTab === "tags-categories";

  if (loading) {
    return (
      <div className="min-h-screen bg-cream dark:bg-navy-900">
        <LoadingSpinner.FullPage message="Loading settings…" />
      </div>
    );
  }

  const activeTabLabel =
    TAB_OPTIONS.find((option) => option.value === activeTab)?.label ?? "Settings";

  return (
    <div className="min-h-screen bg-cream dark:bg-navy-900">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
        <PageHeader
          title="Settings"
          size="compact"
          backLink={{ label: "Back to Home", href: "/dashboard" }}
        />

        {/* Mobile / tablet horizontal tabs */}
        <div className="mb-5 lg:hidden">
          <SegmentedControl
            variant="tabs"
            fullWidth
            scrollable
            idBase={TAB_ID_BASE}
            ariaLabel="Settings sections"
            options={TAB_OPTIONS}
            value={activeTab}
            onChange={handleTabChange}
          />
        </div>

        <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8 items-start">
          {/* Desktop grouped vertical sidebar */}
          <aside className="hidden lg:block sticky top-24 space-y-5">
            <nav aria-label="Settings sections" className="space-y-5">
              {NAV_GROUPS.map((group) => (
                <div key={group.heading}>
                  <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate dark:text-dusk-400">
                    {group.heading}
                  </p>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const isActive = activeTab === item.value;
                      return (
                        <button
                          key={item.value}
                          type="button"
                          onClick={() => openSection(item.value)}
                          aria-current={isActive ? "page" : undefined}
                          className={`focus-ring w-full text-left px-3 py-2 [@media(pointer:coarse)]:min-h-[44px] rounded-lg text-sm font-body transition-colors ${
                            isActive
                              ? "bg-primary-50 dark:bg-navy-800 text-primary-700 dark:text-gold font-semibold border border-primary-200/70 dark:border-gold/25"
                              : "text-slate dark:text-warm-gray hover:bg-parchment/80 dark:hover:bg-navy-800/70 hover:text-charcoal dark:hover:text-white border border-transparent"
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
            <p className="px-3 pt-4 border-t border-charcoal/10 dark:border-dusk-700 text-xs tabular-nums text-slate dark:text-dusk-400">
              Frontend {__APP_VERSION__}
              <br />
              Backend {backendVersion || "Loading…"}
            </p>
          </aside>

          <div
            id={segmentedPanelId(TAB_ID_BASE, activeTab)}
            role="tabpanel"
            aria-label={activeTabLabel}
            className="min-w-0"
          >
            {needsSettings && loadFailed && (
              <Notice tone="error" title="Couldn't load your settings">
                <p>Nothing was changed. Check your connection, then try again.</p>
                <button type="button" onClick={loadSettings} className="btn-ghost-sm mt-2">
                  Try again
                </button>
              </Notice>
            )}

            {activeTab === "account" && !loadFailed && (
              <AccountSettingsSection
                username={username}
                onUsernameChange={setUsername}
                timezone={timezone}
                baseCurrency={baseCurrency}
                dietaryPreferences={dietaryPreferences}
                useCustomMapStyle={useCustomMapStyle}
                onCustomMapStyleChange={setUseCustomMapStyle}
              />
            )}

            {activeTab === "tags-categories" && !loadFailed && (
              <TagsAndCategoriesSection
                categories={categories}
                tripTypes={tripTypes}
                tags={tags}
                onTagsChange={setTags}
                onReloadTags={loadTags}
                confirm={confirm}
              />
            )}

            {activeTab === "documents" && (
              <div className="space-y-4">
                <ErrorBoundary>
                  <Suspense
                    fallback={
                      <LoadingSpinner.FullPage message="Loading documents…" />
                    }
                  >
                    <TravelDocumentManager />
                  </Suspense>
                </ErrorBoundary>
                <ErrorBoundary>
                  <Suspense
                    fallback={
                      <LoadingSpinner.FullPage message="Loading loyalty programs…" />
                    }
                  >
                    <LoyaltyProgramManager />
                  </Suspense>
                </ErrorBoundary>
              </div>
            )}

            {activeTab === "integrations" && <IntegrationsSection />}

            {activeTab === "invites" && (
              <ErrorBoundary>
                <Suspense
                  fallback={
                    <LoadingSpinner.FullPage message="Loading invitations…" />
                  }
                >
                  <InviteUsersSection />
                </Suspense>
              </ErrorBoundary>
            )}

            {activeTab === "backup" && <BackupRestoreSection confirm={confirm} />}

            {activeTab === "offline" && (
              <ErrorBoundary>
                <Suspense
                  fallback={
                    <LoadingSpinner.FullPage message="Loading storage…" />
                  }
                >
                  <StorageManagement />
                </Suspense>
              </ErrorBoundary>
            )}
          </div>
        </div>

        <p className="mt-6 lg:hidden text-xs tabular-nums text-slate dark:text-dusk-400">
          Frontend {__APP_VERSION__} · Backend {backendVersion || "Loading…"}
        </p>

        <ConfirmDialogComponent />
      </div>
    </div>
  );
}
