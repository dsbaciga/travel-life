import { useState, useId, Suspense, lazy } from "react";
import { getBrowserTimezone, timezoneOptionsFor } from "../../utils/timezone";
import toast from "react-hot-toast";
import userService from "../../services/user.service";
import { useInvalidateCurrentUser } from "../../hooks/useCurrentUser";
import { useUpdateUser } from "../../store/authStore";
import { useTheme, useToggleTheme } from "../../store/themeStore";
import DietaryTagSelector from "../DietaryTagSelector";
import { useShowBudget } from "../../hooks/useShowBudget";
import UnitsSetting from "./UnitsSetting";
import BudgetVisibilitySetting from "./BudgetVisibilitySetting";
import LoadingSpinner from "../LoadingSpinner";
import ErrorBoundary from "../ErrorBoundary";
import { CONVERTIBLE_CURRENCIES } from "../../constants/currencies";
import { getApiErrorMessage } from "../../lib/errors";
import Switch from "../ui/Switch";
import SettingsPanel from "./SettingsPanel";
import type { AutoSavedSetting } from "../../hooks/useAutoSavedSetting";

const TravelPartnerSettings = lazy(() => import("../TravelPartnerSettings"));

interface AccountSettingsSectionProps {
  username: string;
  onUsernameChange: (username: string) => void;
  /** "" until the user picks one. */
  timezone: AutoSavedSetting<string>;
  /** "" for no home currency. */
  baseCurrency: AutoSavedSetting<string>;
  dietaryPreferences: AutoSavedSetting<string[]>;
  useCustomMapStyle: boolean;
  onCustomMapStyleChange: (val: boolean) => void;
}

export default function AccountSettingsSection({
  username,
  onUsernameChange,
  timezone,
  baseCurrency,
  dietaryPreferences,
  useCustomMapStyle,
  onCustomMapStyleChange,
}: AccountSettingsSectionProps) {
  const updateUser = useUpdateUser();
  const invalidateCurrentUser = useInvalidateCurrentUser();
  const showCosts = useShowBudget();
  const theme = useTheme();
  const toggleTheme = useToggleTheme();

  const [newUsername, setNewUsername] = useState(username);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const timezoneSelectId = useId();
  const baseCurrencySelectId = useId();
  const newUsernameId = useId();
  const currentPasswordId = useId();
  const newPasswordId = useId();
  const confirmPasswordId = useId();

  const handleUpdateUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || newUsername === username) return;

    try {
      const result = await userService.updateUsername(newUsername.trim());
      onUsernameChange(result.username);
      setNewUsername(result.username);
      updateUser({ username: result.username });
      invalidateCurrentUser();
      toast.success(result.message);
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "Couldn't update username. Try again."));
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!currentPassword || !newPassword) {
      toast.error("Fill in all password fields");
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match");
      return;
    }

    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters");
      return;
    }

    try {
      const result = await userService.updatePassword(
        currentPassword,
        newPassword
      );
      toast.success(result.message);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "Couldn't update password. Try again."));
    }
  };

  const handleToggleCustomMapStyle = async () => {
    const newValue = !useCustomMapStyle;
    onCustomMapStyleChange(newValue);
    try {
      await userService.updateSettings({
        useCustomMapStyle: newValue,
      });
      updateUser({ useCustomMapStyle: newValue });
      invalidateCurrentUser();
      toast.success(
        newValue ? "Custom map style enabled" : "Custom map style disabled"
      );
    } catch {
      onCustomMapStyleChange(!newValue);
      toast.error("Couldn't update map style preference. Try again.");
    }
  };

  return (
    <div className="space-y-4">
      {/* Appearance */}
      <SettingsPanel split title="Appearance" description="How the app and its maps look on this account.">
        <div className="divide-y divide-gray-200 dark:divide-dusk-700 lg:-my-3">
          {/* Theme Toggle */}
          <div>
            <Switch
              checked={theme === 'dark'}
              onChange={() => toggleTheme()}
              label="Dark mode"
              description="Switch between light and dark color schemes"
            />
          </div>

          {/* Custom Map Style Toggle */}
          <Switch
            checked={useCustomMapStyle}
            onChange={handleToggleCustomMapStyle}
            label="Custom map style"
            description="Use softer gray map tiles in light mode. Dark mode always uses the full-color map."
          />
        </div>
      </SettingsPanel>

      {/* Name */}
      <SettingsPanel split title="Name" description="How you appear to people you share trips with. 3 to 50 characters.">
        <form onSubmit={handleUpdateUsername} className="space-y-4">
          <div>
            <label className="label" htmlFor={newUsernameId}>
              Name
            </label>
            <input
              type="text"
              id={newUsernameId}
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              className="input w-full max-w-md"
              minLength={3}
              maxLength={50}
              required
            />
          </div>
          <button
            type="submit"
            className="btn btn-secondary btn-sm"
            disabled={!newUsername.trim() || newUsername === username}
          >
            Save name
          </button>
        </form>
      </SettingsPanel>

      {/* Password */}
      <SettingsPanel split title="Password" description="Use at least 8 characters.">
        <form onSubmit={handleUpdatePassword} className="space-y-4">
          <div>
            <label className="label" htmlFor={currentPasswordId}>
              Current password
            </label>
            <input
              type="password"
              id={currentPasswordId}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="input w-full max-w-md"
              required
            />
          </div>
          <div>
            <label className="label" htmlFor={newPasswordId}>
              New password
            </label>
            <input
              type="password"
              id={newPasswordId}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="input w-full max-w-md"
              minLength={8}
              required
            />
          </div>
          <div>
            <label className="label" htmlFor={confirmPasswordId}>
              Confirm new password
            </label>
            <input
              type="password"
              id={confirmPasswordId}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="input w-full max-w-md"
              minLength={8}
              required
            />
          </div>
          <button type="submit" className="btn btn-secondary btn-sm">
            Update password
          </button>
        </form>
      </SettingsPanel>

      {/* Timezone Setting */}
      <SettingsPanel split title="Timezone" description="Your home timezone. Trips without one of their own use it.">
        <label htmlFor={timezoneSelectId} className="sr-only">
          Timezone
        </label>
        <select
          id={timezoneSelectId}
          value={timezone.value}
          onChange={(e) => timezone.change(() => e.target.value)}
          className="input w-full max-w-md"
        >
          {!timezone.value && (
            <option value="" disabled>
              {`Not chosen yet (using ${getBrowserTimezone()})`}
            </option>
          )}
          {timezoneOptionsFor(timezone.value || getBrowserTimezone()).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </SettingsPanel>

      <UnitsSetting />

      <BudgetVisibilitySetting />

      {/* Home Currency Setting: only used by costs */}
      {showCosts && (
        <SettingsPanel
          split
          title="Home currency"
          description="Trip budgets and expenses recorded in other currencies are converted to this currency, using the exchange rate from the day each amount was spent. New costs start in it too, unless the trip has its own currency (set that when you edit the trip). Leave it unset to report each trip in its own currency."
        >
          <label htmlFor={baseCurrencySelectId} className="sr-only">
            Home currency
          </label>
          <select
            id={baseCurrencySelectId}
            value={baseCurrency.value}
            onChange={(e) => baseCurrency.change(() => e.target.value)}
            className="input w-full max-w-md"
          >
            <option value="">No home currency (use each trip&apos;s)</option>
            {CONVERTIBLE_CURRENCIES.map((currency) => (
              <option key={currency.code} value={currency.code}>
                {currency.code} — {currency.label}
              </option>
            ))}
          </select>
        </SettingsPanel>
      )}

      {/* Dietary Preferences */}
      <SettingsPanel
        split
        title="Dietary preferences"
        description="Select your dietary needs. Activities matching these preferences will be highlighted when browsing dining options."
      >
        <DietaryTagSelector
          selectedTags={dietaryPreferences.value}
          onChange={(next) => dietaryPreferences.change(() => next)}
          showSelectAll={false}
          compact
          className="max-sm:[&_span.truncate]:whitespace-normal max-sm:[&_span.truncate]:break-words max-sm:[&_span.truncate]:min-w-0"
        />
      </SettingsPanel>

      {/* Travel Partner */}
      <ErrorBoundary>
        <Suspense
          fallback={
            <LoadingSpinner.FullPage message="Loading travel partners…" />
          }
        >
          <TravelPartnerSettings />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
