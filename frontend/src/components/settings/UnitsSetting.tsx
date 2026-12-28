import { useState } from "react";
import toast from "react-hot-toast";
import userService from "../../services/user.service";
import { useInvalidateCurrentUser } from "../../hooks/useCurrentUser";
import { useUpdateUser } from "../../store/authStore";
import { useUnits } from "../../hooks/useUnits";
import type { MeasurementSystem } from "../../utils/units";
import SettingsPanel from "./SettingsPanel";

const OPTIONS: Array<{ value: MeasurementSystem; label: string; hint: string }> = [
  { value: "imperial", label: "Imperial", hint: "Miles and °F" },
  { value: "metric", label: "Metric", hint: "Kilometers and °C" },
];

/**
 * Units: imperial or metric for the distances and temperatures the app shows. Saved as soon
 * as it is chosen (like the map style toggle) and written to the session so every screen
 * switches at once, without a reload.
 */
export default function UnitsSetting() {
  const { system } = useUnits();
  const updateUser = useUpdateUser();
  const invalidateCurrentUser = useInvalidateCurrentUser();
  const [saving, setSaving] = useState(false);

  const choose = async (next: MeasurementSystem) => {
    if (next === system || saving) return;
    setSaving(true);
    try {
      await userService.updateSettings({ measurementSystem: next });
      updateUser({ measurementSystem: next });
      invalidateCurrentUser();
      toast.success(next === "imperial" ? "Using imperial units" : "Using metric units");
    } catch {
      toast.error("Couldn't save units. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsPanel
      split
      title="Units"
      description="How distances and temperatures are shown. Your trips are stored the same either way."
    >
      <div role="radiogroup" aria-label="Units" className="flex flex-wrap gap-3">
        {OPTIONS.map((option) => (
          <label
            key={option.value}
            className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border px-4 ${
              system === option.value
                ? "border-primary-500/50 bg-primary-50 dark:border-gold/40 dark:bg-gold/15"
                : "border-gray-200 dark:border-dusk-700"
            }`}
          >
            <input
              type="radio"
              className="accent-primary-600 dark:accent-gold"
              name="measurement-system"
              value={option.value}
              checked={system === option.value}
              disabled={saving}
              onChange={() => void choose(option.value)}
            />
            <span>
              <span className="block text-sm font-medium text-charcoal dark:text-warm-gray">{option.label}</span>
              <span className="block text-xs text-slate dark:text-dusk-400">{option.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </SettingsPanel>
  );
}
