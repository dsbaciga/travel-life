import { useEffect, useState, useRef, Suspense, lazy } from "react";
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
import { segmentedPanelId, segmentedTabId } from "../components/ui/segmentedIds";
import { useConfirmDialog } from "../hooks/useConfirmDialog";
import { getBrowserTimezone } from "../utils/timezone";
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

const TAB_OPTIONS: Array<SegmentedOption<TabType>> = [
  { value: "account", label: "Account" },
  { value: "tags-categories", label: "Tags and categories" },
  { value: "documents", label: "Travel documents" },
  { value: "integrations", label: "Integrations" },
  { value: "invites", label: "Invite users" },
  { value: "backup", label: "Backup and restore" },
  { value: "offline", label: "Offline & storage" },
];

function isTabType(s: string | null): s is TabType {
  return s !== null && TAB_VALUES.some((v) => v === s);
}

export default function SettingsPage() {
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [searchParams, setSearchParams] = useSearchParams();
  const updateUser = useUpdateUser();

  // Get initial tab from URL or default to 'account'
  const tabParam = searchParams.get("tab");
  const initialTab: TabType = isTabType(tabParam) ? tabParam : "account";
  const [activeTab, setActiveTab] = useState<TabType>(initialTab);

  const [categories, setCategories] = useState<ActivityCategory[]>([]);
  const [tripTypes, setTripTypes] = useState<TripTypeCategory[]>([]);
  // Categories and trip types are edited locally and only persisted by the
  // section's Save button. Rename/delete hit the server immediately (they also
  // rewrite the activities/trips using the old name), so we track which names
  // the server actually knows about — calling those endpoints for a name that
  // was only added locally would be a no-op that discards the local addition.
  const persistedCategoryNames = useRef<Set<string>>(new Set());
  const persistedTripTypeNames = useRef<Set<string>>(new Set());
  // Seeded from the browser so a user who has never picked one sees their own
  // zone preselected rather than UTC.
  const [timezone, setTimezone] = useState(getBrowserTimezone);
  // "" means no home currency chosen — budget totals then fall back to each
  // trip's own budget currency.
  const [baseCurrency, setBaseCurrency] = useState("");
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState("");
  const [tags, setTags] = useState<TripTag[]>([]);
  const [dietaryPreferences, setDietaryPreferences] = useState<string[]>([]);
  const [useCustomMapStyle, setUseCustomMapStyle] = useState(true);
  const [backendVersion, setBackendVersion] = useState<string>("");

  useEffect(() => {
    loadSettings();
    loadTags();
    loadBackendVersion();
  }, []);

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

  const loadSettings = async () => {
    try {
      const user = await userService.getMe();
      setCategories(user.activityCategories || []);
      setTripTypes(user.tripTypes || []);
      persistedCategoryNames.current = new Set(
        (user.activityCategories || []).map((c) => c.name)
      );
      persistedTripTypeNames.current = new Set(
        (user.tripTypes || []).map((t) => t.name)
      );
      setTimezone(user.timezone || getBrowserTimezone());
      setBaseCurrency(user.baseCurrency || "");
      setDietaryPreferences(user.dietaryPreferences || []);
      setUseCustomMapStyle(user.useCustomMapStyle ?? true);
      setUsername(user.username);
    } catch {
      toast.error("Couldn't load settings. Try again.");
    } finally {
      setLoading(false);
    }
  };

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

  const handleSave = async () => {
    try {
      await userService.updateSettings({
        activityCategories: categories,
        timezone,
        dietaryPreferences,
      });
      updateUser({ timezone });
      persistedCategoryNames.current = new Set(categories.map((c) => c.name));
      toast.success("Settings saved");
    } catch {
      toast.error("Couldn't save settings. Try again.");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-cream dark:bg-navy-900">
        <LoadingSpinner.FullPage message="Loading settings…" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-cream dark:bg-navy-900">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
        <PageHeader
          title="Settings"
          size="compact"
          backLink={{ label: "Back to Home", href: "/dashboard" }}
        />

        <div className="mb-4">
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

        <div
          id={segmentedPanelId(TAB_ID_BASE, activeTab)}
          role="tabpanel"
          aria-labelledby={segmentedTabId(TAB_ID_BASE, activeTab)}
        >
          {activeTab === "account" && (
            <AccountSettingsSection
              username={username}
              onUsernameChange={setUsername}
              timezone={timezone}
              onTimezoneChange={setTimezone}
              onSaveSettings={handleSave}
              baseCurrency={baseCurrency}
              onBaseCurrencyChange={setBaseCurrency}
              dietaryPreferences={dietaryPreferences}
              onDietaryPreferencesChange={setDietaryPreferences}
              useCustomMapStyle={useCustomMapStyle}
              onCustomMapStyleChange={setUseCustomMapStyle}
            />
          )}

          {activeTab === "tags-categories" && (
            <TagsAndCategoriesSection
              categories={categories}
              onCategoriesChange={setCategories}
              persistedCategoryNames={persistedCategoryNames}
              onSaveCategories={handleSave}
              tripTypes={tripTypes}
              onTripTypesChange={setTripTypes}
              persistedTripTypeNames={persistedTripTypeNames}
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

        <p className="mt-6 text-xs tabular-nums text-slate dark:text-dusk-400">
          Frontend {__APP_VERSION__} · Backend {backendVersion || "Loading…"}
        </p>

        <ConfirmDialogComponent />
      </div>
    </div>
  );
}
