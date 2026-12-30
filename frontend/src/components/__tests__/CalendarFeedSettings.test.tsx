/**
 * CalendarFeedSettings Tests
 *
 * Test cases:
 * - CAL-UI-001: The feed URL keeps the sub-path of an absolute VITE_API_URL
 * - CAL-UI-002: With a relative VITE_API_URL the feed URL uses the page's origin
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../../services/calendarFeed.service', () => {
  const mockService = {
    getToken: vi.fn(async () => ({ token: 'abc', feedPath: '/api/calendar/abc.ics' })),
    rotateToken: vi.fn(),
    revokeToken: vi.fn(),
  };
  return { default: mockService };
});

import CalendarFeedSettings from '../CalendarFeedSettings';

const renderSettings = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <CalendarFeedSettings />
    </QueryClientProvider>
  );
};

const feedUrl = async () =>
  ((await screen.findByLabelText('Your secret feed URL')) as HTMLInputElement).value;

describe('CalendarFeedSettings', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('CAL-UI-001: keeps an absolute API URL sub-path', async () => {
    vi.stubEnv('VITE_API_URL', 'https://host.example/travel/api');
    renderSettings();

    expect(await feedUrl()).toBe('https://host.example/travel/api/calendar/abc.ics');
  });

  it('CAL-UI-002: uses the page origin when the API URL is relative', async () => {
    vi.stubEnv('VITE_API_URL', '/api');
    renderSettings();

    expect(await feedUrl()).toBe(`${window.location.origin}/api/calendar/abc.ics`);
  });
});
