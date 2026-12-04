import { useId } from "react";
import { useNavigationStore } from "../../store/navigationStore";
import { LAYOUT_OPTIONS } from "../../utils/tripLayoutOptions";

/**
 * Trip layout: how a trip page is laid out. The choice lives in this browser (the navigation
 * store), so it applies at once and is not shared with other devices.
 */
export default function TripLayoutSetting() {
  const layout = useNavigationStore((state) => state.layout);
  const setLayout = useNavigationStore((state) => state.setLayout);
  const groupId = useId();

  return (
    <div className="bg-white dark:bg-dusk-800 rounded-lg shadow p-6">
      <h2 id={groupId} className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
        Trip layout
      </h2>
      <p className="text-sm text-gray-600 dark:text-dusk-400 mb-4">
        How a trip page is laid out. Saved on this device, so each device can use its own.
      </p>
      <div role="radiogroup" aria-labelledby={groupId} className="flex flex-col gap-3">
        {LAYOUT_OPTIONS.map((option) => (
          <label
            key={option.value}
            className={`flex items-start gap-3 min-h-[44px] px-4 py-3 rounded-lg border cursor-pointer ${
              layout === option.value
                ? "border-blue-600 bg-blue-50 dark:bg-blue-900/20"
                : "border-gray-300 dark:border-dusk-600"
            }`}
          >
            <input
              type="radio"
              name="trip-layout"
              className="mt-1"
              value={option.value}
              checked={layout === option.value}
              onChange={() => setLayout(option.value)}
            />
            <span>
              <span className="block font-medium text-gray-900 dark:text-white">{option.label}</span>
              <span className="block text-sm text-gray-600 dark:text-dusk-400">
                {option.description}
              </span>
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
