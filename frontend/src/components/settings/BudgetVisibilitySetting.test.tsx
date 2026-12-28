import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import BudgetVisibilitySetting from './BudgetVisibilitySetting';
import userService from '../../services/user.service';
import { useAuthStore } from '../../store/authStore';

vi.mock('../../services/user.service', () => ({ default: { updateSettings: vi.fn() } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

let client: QueryClient;
const renderSetting = () =>
  render(
    <QueryClientProvider client={client}>
      <BudgetVisibilitySetting />
    </QueryClientProvider>
  );
const toggle = () => screen.getByRole('switch', { name: 'Show costs and budget' });

describe('BudgetVisibilitySetting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client = new QueryClient();
    useAuthStore.setState({ user: { id: 1, username: 'u', email: 'u@x.y', avatarUrl: null } });
  });

  it('is on by default, and turning it off saves and updates the session', async () => {
    vi.mocked(userService.updateSettings).mockResolvedValue({} as never);
    client.setQueryData(['tripValidation', 3], {});
    client.setQueryData(['trip-validation-status', 3], {});
    renderSetting();
    expect(toggle()).toBeChecked();

    await userEvent.click(toggle());

    expect(userService.updateSettings).toHaveBeenCalledWith({ showBudget: false });
    await waitFor(() => expect(toggle()).not.toBeChecked());
    expect(useAuthStore.getState().user?.showBudget).toBe(false);
    // Cost warnings already loaded for a trip are asked for again.
    expect(client.getQueryState(['tripValidation', 3])?.isInvalidated).toBe(true);
    expect(client.getQueryState(['trip-validation-status', 3])?.isInvalidated).toBe(true);
  });

  it('stays on when the save fails', async () => {
    vi.mocked(userService.updateSettings).mockRejectedValue(new Error('offline'));
    renderSetting();

    await userEvent.click(toggle());

    await waitFor(() => expect(toggle()).toBeEnabled());
    expect(toggle()).toBeChecked();
  });
});
