/**
 * TagsAndCategoriesSection - cached profile
 *
 * Test cases:
 * - TCS-001: Renaming a category invalidates the cached profile
 * - TCS-002: Deleting a trip type invalidates the cached profile
 * - TCS-003: A failed delete leaves it alone
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TagsAndCategoriesSection from '../settings/TagsAndCategoriesSection';
import userService from '../../services/user.service';
import type { AutoSavedSetting } from '../../hooks/useAutoSavedSetting';

vi.mock('../../services/user.service', () => ({
  default: { renameCategory: vi.fn(), deleteTripType: vi.fn() },
}));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));
vi.mock('../EmojiPicker', () => ({ default: () => null }));

const setting = <T,>(value: T): AutoSavedSetting<T> => ({
  value,
  load: vi.fn(),
  change: vi.fn(),
  run: async (request) => {
    await request();
  },
});

function renderSection() {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(
    <QueryClientProvider client={client}>
      <TagsAndCategoriesSection
        categories={setting([{ name: 'Hiking', emoji: '🥾' }])}
        tripTypes={setting([{ name: 'Work', emoji: '💼' }])}
        tags={[]}
        onTagsChange={vi.fn()}
        onReloadTags={vi.fn()}
        confirm={vi.fn().mockResolvedValue(true)}
      />
    </QueryClientProvider>
  );
  return invalidate;
}

const me = { queryKey: ['user', 'me'] };

beforeEach(() => vi.clearAllMocks());

// Rows come in order: the one category, then the one trip type.
const button = (name: string, row: number) => screen.getAllByRole('button', { name })[row];

describe('TagsAndCategoriesSection cached profile', () => {
  it('TCS-001: renaming a category invalidates it', async () => {
    vi.mocked(userService.renameCategory).mockResolvedValue({ success: true, message: '', categories: [] });
    const invalidate = renderSection();

    await userEvent.click(button('Rename', 0));
    await userEvent.clear(screen.getByLabelText('Edit category name'));
    await userEvent.type(screen.getByLabelText('Edit category name'), 'Walking{Enter}');

    await waitFor(() => expect(invalidate).toHaveBeenCalledWith(me));
    expect(userService.renameCategory).toHaveBeenCalledWith('Hiking', 'Walking');
  });

  it('TCS-002: deleting a trip type invalidates it', async () => {
    vi.mocked(userService.deleteTripType).mockResolvedValue({ success: true, message: '', tripTypes: [] });
    const invalidate = renderSection();

    await userEvent.click(button('Delete', 1));

    await waitFor(() => expect(invalidate).toHaveBeenCalledWith(me));
    expect(userService.deleteTripType).toHaveBeenCalledWith('Work');
  });

  it('TCS-003: a failed delete does not', async () => {
    vi.mocked(userService.deleteTripType).mockRejectedValue(new Error('nope'));
    const invalidate = renderSection();

    await userEvent.click(button('Delete', 1));

    await waitFor(() => expect(userService.deleteTripType).toHaveBeenCalled());
    expect(invalidate).not.toHaveBeenCalled();
  });
});
