import { useEffect, useId, useState } from 'react';
import toast from 'react-hot-toast';
import userService from '../services/user.service';
import { useInvalidateMapsPreferences } from '../hooks/useMapsPreferences';
import {
  MAPS_APPS,
  MAPS_APP_DESCRIPTIONS,
  MAPS_APP_LABELS,
  isMapsApp,
  type MapsApp,
} from '../lib/mapsDeepLinks';
import SettingsPanel from './settings/SettingsPanel';

const NO_PREFERENCE = 'none';

export default function MapsAppSettings() {
  const invalidateMapsPreferences = useInvalidateMapsPreferences();
  const [preferredApp, setPreferredApp] = useState<MapsApp | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const selectId = useId();

  useEffect(() => {
    let cancelled = false;

    userService
      .getMapsSettings()
      .then((settings) => {
        if (!cancelled) setPreferredApp(settings.preferredMapsApp);
      })
      .catch((error: unknown) => {
        console.error('Failed to load maps settings:', error);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleChange = async (value: string) => {
    const next: MapsApp | null = isMapsApp(value) ? value : null;
    const previous = preferredApp;

    setPreferredApp(next);
    setIsSaving(true);
    try {
      const settings = await userService.updateMapsSettings(next);
      setPreferredApp(settings.preferredMapsApp);
      invalidateMapsPreferences();
      toast.success(
        next === null
          ? 'Default maps app cleared'
          : `Default maps app set to ${MAPS_APP_LABELS[next]}`
      );
    } catch {
      setPreferredApp(previous);
      toast.error("Couldn't save maps app preference. Try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const title = 'Directions and maps';
  const description =
    'Pick the app that opens first when you tap Directions on a stop. The previous stop is filled in as the starting point.';

  if (isLoading) {
    return (
      <SettingsPanel title={title} description={description}>
        <p className="text-sm text-slate dark:text-dusk-400">Loading maps settings…</p>
      </SettingsPanel>
    );
  }

  return (
    <SettingsPanel title={title} description={description}>
      <div className="max-w-md">
        <label className="label" htmlFor={selectId}>
          Default maps app
        </label>
        <select
          id={selectId}
          value={preferredApp ?? NO_PREFERENCE}
          disabled={isSaving}
          onChange={(e) => {
            void handleChange(e.target.value);
          }}
          className="input w-full disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <option value={NO_PREFERENCE}>No preference (show all)</option>
          {MAPS_APPS.map((app) => (
            <option key={app} value={app}>
              {MAPS_APP_LABELS[app]}
            </option>
          ))}
        </select>
        <p className="text-xs text-slate dark:text-dusk-400 mt-1">
          {preferredApp === null
            ? 'Every app that can handle the route is offered, in a fixed order.'
            : MAPS_APP_DESCRIPTIONS[preferredApp]}
        </p>
      </div>

      <details className="mt-4 text-sm">
        <summary className="focus-ring cursor-pointer font-semibold text-primary-700 dark:text-teal-300">
          How the links are built
        </summary>
        <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-slate dark:text-dusk-400">
          <li>
            Coordinates are used when an item has them, otherwise its address, and
            finally its name.
          </li>
          <li>
            On iPhone and iPad the links use the native app schemes; on Android and
            desktop they use the web URLs.
          </li>
          <li>
            Citymapper, Uber and Lyft need exact coordinates, so they are only
            offered for items that have them.
          </li>
        </ul>
      </details>
    </SettingsPanel>
  );
}
