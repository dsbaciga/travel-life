/**
 * IntegrationsSection Tests
 *
 * Test cases:
 * - INTG-UI-001: The browser extension panel is offered
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// Every other panel is stubbed; only the presence of this one is under test.
vi.mock('../SmtpSettings', () => ({ default: () => null }));
vi.mock('../ImmichSettings', () => ({ default: () => null }));
vi.mock('../GoogleAccountSettings', () => ({ default: () => null }));
vi.mock('../WeatherSettings', () => ({ default: () => null }));
vi.mock('../AviationstackSettings', () => ({ default: () => null }));
vi.mock('../OpenRouteServiceSettings', () => ({ default: () => null }));
vi.mock('../GoogleMapsSettings', () => ({ default: () => null }));
vi.mock('../MapsAppSettings', () => ({ default: () => null }));
vi.mock('../LlmSettings', () => ({ default: () => null }));
vi.mock('../LinkIngestSettings', () => ({ default: () => null }));
vi.mock('../CalendarFeedSettings', () => ({ default: () => null }));
vi.mock('../MobilePairingSettings', () => ({ default: () => null }));
vi.mock('../PushNotificationSettings', () => ({ default: () => null }));
vi.mock('../BrowserExtensionSettings', () => ({
  default: () => <p>Browser extension panel</p>,
}));

import IntegrationsSection from '../settings/IntegrationsSection';

describe('IntegrationsSection', () => {
  it('INTG-UI-001: includes the browser extension settings', async () => {
    render(<IntegrationsSection />);

    expect(await screen.findByText('Browser extension panel')).toBeInTheDocument();
  });
});
