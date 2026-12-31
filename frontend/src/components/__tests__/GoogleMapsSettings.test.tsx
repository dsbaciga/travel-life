import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({ getSettings: vi.fn() }));

vi.mock('../../services/googleMaps.service', () => ({
  default: { getSettings: h.getSettings },
}));
vi.mock('../../store/authStore', () => ({ useUpdateUser: () => vi.fn() }));
vi.mock('../../hooks/useConfirmDialog', () => ({
  useConfirmDialog: () => ({ confirm: vi.fn(), ConfirmDialogComponent: () => null }),
}));

import GoogleMapsSettings from '../GoogleMapsSettings';

const renderSettings = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <GoogleMapsSettings />
    </QueryClientProvider>
  );
};

const settings = (over: Record<string, unknown>) => ({
  apiKeySet: false,
  mapProvider: 'openstreetmap',
  googleMapType: 'roadmap',
  geocodingProvider: 'nominatim',
  routingProvider: 'openrouteservice',
  ...over,
});

describe('GoogleMapsSettings provider dropdowns', () => {
  it('lets the user switch back to the default when the saved value is google and there is no key', async () => {
    h.getSettings.mockResolvedValue(
      settings({ mapProvider: 'google', geocodingProvider: 'google', routingProvider: 'google' })
    );
    renderSettings();
    await waitFor(() => expect(screen.getByLabelText('Interactive maps')).toBeTruthy());
    expect((screen.getByLabelText('Interactive maps') as HTMLSelectElement).disabled).toBe(false);
    expect((document.getElementById('google-maps-geocoding-provider') as HTMLSelectElement).disabled).toBe(false);
    expect((document.getElementById('google-maps-routing-provider') as HTMLSelectElement).disabled).toBe(false);
  });

  it('keeps the dropdowns disabled when there is no key and the default is saved', async () => {
    h.getSettings.mockResolvedValue(settings({}));
    renderSettings();
    await waitFor(() => expect(screen.getByLabelText('Interactive maps')).toBeTruthy());
    expect((screen.getByLabelText('Interactive maps') as HTMLSelectElement).disabled).toBe(true);
  });
});
