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
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-8">
        <PageHeader
          title="Settings"
          backLink={{ label: "Back to Home", href: "/dashboard" }}
          rightContent={
            <div className="text-sm text-slate dark:text-dusk-400 text-right">
              <div>
                Frontend: <span className="tabular-nums">{__APP_VERSION__}</span>
              </div>
              <div>
                Backend:{" "}
                <span className="tabular-nums">{backendVersion || "Loading…"}</span>
              </div>
            </div>
          }
        />

        {/* Mobile Dropdown - visible on small screens */}
        <div className="mb-8 md:hidden">
          <label htmlFor="mobile-tab-select" className="sr-only">
            Select a tab
          </label>
          <select
            id="mobile-tab-select"
            value={activeTab}
            onChange={(e) => {
              if (isTabType(e.target.value)) handleTabChange(e.target.value);
            }}
            className="input w-full"
          >
            <option value="account">Account</option>
            <option value="tags-categories">Tags and categories</option>
            <option value="documents">Travel documents</option>
            <option value="integrations">Integrations</option>
            <option value="invites">Invite users</option>
            <option value="backup">Backup and restore</option>
            <option value="offline">Offline &amp; storage</option>
          </select>
        </div>

        {/* Desktop Tabs - hidden on small screens */}
        <div className="mb-8 border-b border-warm-gray dark:border-dusk-700 hidden md:block">
          <nav className="-mb-px flex space-x-8" aria-label="Tabs">
            <button
              type="button"
              onClick={() => handleTabChange("account")}
              className={`
                focus-ring whitespace-nowrap py-4 px-1 min-h-[44px] border-b-2 font-medium text-sm transition-colors
                ${
                  activeTab === "account"
                    ? "border-primary-500 text-primary-600 dark:border-gold dark:text-gold"
                    : "border-transparent text-slate hover:text-charcoal hover:border-warm-gray dark:text-dusk-400 dark:hover:text-dusk-300"
                }
              `}
            >
              Account
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("tags-categories")}
              className={`
                focus-ring whitespace-nowrap py-4 px-1 min-h-[44px] border-b-2 font-medium text-sm transition-colors
                ${
                  activeTab === "tags-categories"
                    ? "border-primary-500 text-primary-600 dark:border-gold dark:text-gold"
                    : "border-transparent text-slate hover:text-charcoal hover:border-warm-gray dark:text-dusk-400 dark:hover:text-dusk-300"
                }
              `}
            >
              Tags and categories
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("documents")}
              className={`
                focus-ring whitespace-nowrap py-4 px-1 min-h-[44px] border-b-2 font-medium text-sm transition-colors
                ${
                  activeTab === "documents"
                    ? "border-primary-500 text-primary-600 dark:border-gold dark:text-gold"
                    : "border-transparent text-slate hover:text-charcoal hover:border-warm-gray dark:text-dusk-400 dark:hover:text-dusk-300"
                }
              `}
            >
              Travel documents
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("integrations")}
              className={`
                focus-ring whitespace-nowrap py-4 px-1 min-h-[44px] border-b-2 font-medium text-sm transition-colors
                ${
                  activeTab === "integrations"
                    ? "border-primary-500 text-primary-600 dark:border-gold dark:text-gold"
                    : "border-transparent text-slate hover:text-charcoal hover:border-warm-gray dark:text-dusk-400 dark:hover:text-dusk-300"
                }
              `}
            >
              Integrations
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("invites")}
              className={`
                focus-ring whitespace-nowrap py-4 px-1 min-h-[44px] border-b-2 font-medium text-sm transition-colors
                ${
                  activeTab === "invites"
                    ? "border-primary-500 text-primary-600 dark:border-gold dark:text-gold"
                    : "border-transparent text-slate hover:text-charcoal hover:border-warm-gray dark:text-dusk-400 dark:hover:text-dusk-300"
                }
              `}
            >
              Invite users
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("backup")}
              className={`
                focus-ring whitespace-nowrap py-4 px-1 min-h-[44px] border-b-2 font-medium text-sm transition-colors
                ${
                  activeTab === "backup"
                    ? "border-primary-500 text-primary-600 dark:border-gold dark:text-gold"
                    : "border-transparent text-slate hover:text-charcoal hover:border-warm-gray dark:text-dusk-400 dark:hover:text-dusk-300"
                }
              `}
            >
              Backup and restore
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("offline")}
              className={`
                focus-ring whitespace-nowrap py-4 px-1 min-h-[44px] border-b-2 font-medium text-sm transition-colors
                ${
                  activeTab === "offline"
                    ? "border-primary-500 text-primary-600 dark:border-gold dark:text-gold"
                    : "border-transparent text-slate hover:text-charcoal hover:border-warm-gray dark:text-dusk-400 dark:hover:text-dusk-300"
                }
              `}
            >
              Offline &amp; storage
            </button>
          </nav>
        </div>

        {/* Account Tab */}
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

        {/* Tags and categories Tab */}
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

        {/* Travel Documents Tab */}
        {activeTab === "documents" && (
          <div className="card">
            <ErrorBoundary>
              <Suspense
                fallback={
                  <LoadingSpinner.FullPage message="Loading documents…" />
                }
              >
                <TravelDocumentManager />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}

        {/* Loyalty Programs (sits beside Travel Documents) */}
        {activeTab === "documents" && (
          <div className="card mt-6">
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

        {/* Integrations Tab */}
        {activeTab === "integrations" && <IntegrationsSection />}

        {/* Invite Users Tab */}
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

        {/* Backup and restore Tab */}
        {activeTab === "backup" && <BackupRestoreSection confirm={confirm} />}

        {/* Offline & storage Tab */}
        {activeTab === "offline" && (
          <div className="card">
            <ErrorBoundary>
              <Suspense
                fallback={
                  <LoadingSpinner.FullPage message="Loading storage…" />
                }
              >
                <StorageManagement />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}

        <ConfirmDialogComponent />
      </div>
    </div>
  );
}
