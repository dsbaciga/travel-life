import { Suspense, lazy } from "react";
import ErrorBoundary from "../ErrorBoundary";
import LoadingSpinner from "../LoadingSpinner";
import { SettingsPanelCollapsibleContext } from "./settingsPanelContext";

const ImmichSettings = lazy(() => import("../ImmichSettings"));
const GoogleAccountSettings = lazy(() => import("../GoogleAccountSettings"));
const WeatherSettings = lazy(() => import("../WeatherSettings"));
const AviationstackSettings = lazy(() => import("../AviationstackSettings"));
const OpenRouteServiceSettings = lazy(
  () => import("../OpenRouteServiceSettings")
);
const GoogleMapsSettings = lazy(() => import("../GoogleMapsSettings"));
const MapsAppSettings = lazy(() => import("../MapsAppSettings"));
const LlmSettings = lazy(() => import("../LlmSettings"));
const LinkIngestSettings = lazy(() => import("../LinkIngestSettings"));
const SmtpSettings = lazy(() => import("../SmtpSettings"));
const CalendarFeedSettings = lazy(() => import("../CalendarFeedSettings"));
const MobilePairingSettings = lazy(() => import("../MobilePairingSettings"));
const BrowserExtensionSettings = lazy(
  () => import("../BrowserExtensionSettings")
);
const PushNotificationSettings = lazy(
  () => import("../PushNotificationSettings")
);

export default function IntegrationsSection() {
  return (
    <ErrorBoundary>
      <Suspense
        fallback={
          <LoadingSpinner.FullPage message="Loading integrations…" />
        }
      >
        {/* Each integration is a row that opens on click, so the list can be scanned for what is set up. */}
        <SettingsPanelCollapsibleContext.Provider value={true}>
        <div className="space-y-2">
          {/* Email (SMTP) Settings */}
          <SmtpSettings />

          {/* Immich Integration */}
          <ImmichSettings />

          {/* Google account (Google Photos imports and Google Drive backups) */}
          <GoogleAccountSettings />

          {/* Weather Settings */}
          <WeatherSettings />

          {/* Aviationstack Settings */}
          <AviationstackSettings />

          {/* OpenRouteService Settings */}
          <OpenRouteServiceSettings />

          {/* Google Maps Integration */}
          <GoogleMapsSettings />

          {/* Directions & Maps (preferred external maps app) */}
          <MapsAppSettings />

          {/* LLM (AI) Settings */}
          <LlmSettings />

          {/* Saved-link email ingest */}
          <LinkIngestSettings />

          {/* Calendar Feed (iCal subscription) */}
          <CalendarFeedSettings />

          {/* Mobile companion app pairing (QR code) */}
          <MobilePairingSettings />

          {/* Save-a-link browser extension */}
          <BrowserExtensionSettings />

          {/* Push Notification Settings */}
          <PushNotificationSettings />
        </div>
        </SettingsPanelCollapsibleContext.Provider>
      </Suspense>
    </ErrorBoundary>
  );
}
