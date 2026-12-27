/**
 * SettingsPage: choices save as they change, each on its own.
 *
 * - SPA-001: choosing a timezone sends only the timezone, with no Save button
 * - SPA-002: an account without a timezone says so, and nothing is saved for it
 * - SPA-003: adding a category saves the whole list
 * - SPA-004: when settings did not load, nothing can be edited (a save would replace the saved lists)
 * - SPA-005: the desktop sidebar shows every group, marks the active section and switches sections
 * - SPA-006: every section change from the sidebar starts at the top of the page
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SettingsPage from '../../pages/SettingsPage';
import userService from '../../services/user.service';

vi.mock('../../services/user.service', () => ({
  default: { getMe: vi.fn(), updateSettings: vi.fn().mockResolvedValue({}) },
}));
vi.mock('../../services/tag.service', () => ({ default: { getAllTags: vi.fn().mockResolvedValue([]) } }));
vi.mock('../../services/api.service', () => ({ default: { getVersion: vi.fn().mockResolvedValue({ version: '1' }) } }));
vi.mock('../TravelPartnerSettings', () => ({ default: () => null }));

// Vite defines this at build time.
vi.stubGlobal('__APP_VERSION__', '0.0.0');

const me = {
  id: 1,
  username: 'Maya',
  timezone: 'America/Denver',
  activityCategories: [{ name: 'Museum', emoji: '🏛️' }],
  tripTypes: [],
  dietaryPreferences: [],
};

function renderPage(tab = 'account') {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[`/settings?tab=${tab}`]}>
        <SettingsPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('SettingsPage autosave', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(userService.getMe).mockResolvedValue(me as never);
  });

  it('SPA-001: choosing a timezone sends only the timezone', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Timezone' }), 'Asia/Tokyo');
    await waitFor(() => expect(userService.updateSettings).toHaveBeenCalledWith({ timezone: 'Asia/Tokyo' }));
    expect(userService.updateSettings).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Save timezone' })).not.toBeInTheDocument();
  });

  it('SPA-002: an account without a timezone says so', async () => {
    vi.mocked(userService.getMe).mockResolvedValue({ ...me, timezone: null } as never);
    renderPage();
    expect(await screen.findByRole('combobox', { name: 'Timezone' })).toHaveDisplayValue(/^Not chosen yet/);
    expect(userService.updateSettings).not.toHaveBeenCalled();
  });

  it('SPA-003: adding a category saves the whole list', async () => {
    const user = userEvent.setup();
    renderPage('tags-categories');
    await user.type(await screen.findByLabelText('New category name'), 'Hiking');
    await user.click(screen.getByRole('button', { name: 'Add category' }));
    await waitFor(() =>
      expect(userService.updateSettings).toHaveBeenCalledWith({
        activityCategories: [{ name: 'Museum', emoji: '🏛️' }, { name: 'Hiking', emoji: '😀' }],
      })
    );
  });

  it('SPA-004: when settings did not load, nothing can be edited until they do', async () => {
    const user = userEvent.setup();
    vi.mocked(userService.getMe).mockRejectedValueOnce(new Error('offline'));
    renderPage('tags-categories');
    expect(await screen.findByText("Couldn't load your settings")).toBeInTheDocument();
    expect(screen.queryByLabelText('New category name')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('New category name')).toBeInTheDocument();
  });

  it('SPA-005: grouped desktop sidebar renders all groups, marks active section, and switches tabs', async () => {
    const user = userEvent.setup();
    renderPage('account');
    await screen.findByRole('combobox', { name: 'Timezone' });

    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    expect(nav).toHaveTextContent('Profile');
    expect(nav).toHaveTextContent('Travel data');
    expect(nav).toHaveTextContent('Connections');
    expect(nav).toHaveTextContent('System & storage');

    const accountBtn = screen.getByRole('button', { name: 'Account' });
    expect(accountBtn).toHaveAttribute('aria-current', 'page');

    const tagsBtn = screen.getByRole('button', { name: 'Tags and categories' });
    expect(tagsBtn).not.toHaveAttribute('aria-current');

    await user.click(tagsBtn);
    expect(tagsBtn).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByLabelText('New category name')).toBeInTheDocument();
  });

  it('SPA-006: every section change from the sidebar starts at the top of the page', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const user = userEvent.setup();
    renderPage('account');
    await screen.findByRole('combobox', { name: 'Timezone' });

    await user.click(screen.getByRole('button', { name: 'Tags and categories' }));
    await user.click(screen.getByRole('button', { name: 'Account' }));
    expect(scrollTo.mock.calls).toEqual([[0, 0], [0, 0]]);
    scrollTo.mockRestore();
  });
});
