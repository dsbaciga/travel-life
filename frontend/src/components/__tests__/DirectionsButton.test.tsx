/**
 * DirectionsButton: where the menu opens.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DirectionsButton from '../DirectionsButton';

vi.mock('../../services/user.service', () => ({
  default: { getMapsSettings: vi.fn().mockResolvedValue({ preferredMapsApp: null }) },
}));

const VIEWPORT = { width: 360, height: 740 };
const MENU = { width: 256, height: 280 };
const BUTTON_SIZE = 44;

/** Opens the menu with the button at (x, y) on a phone screen; returns the menu and its left edge. */
async function openAt(x: number, y: number) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(x, y, BUTTON_SIZE, BUTTON_SIZE)
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DirectionsButton destination={{ name: 'Nishiki Market', latitude: 35, longitude: 135.7 }} />
    </QueryClientProvider>
  );
  await userEvent.click(screen.getByRole('button', { name: /directions/i }));
  const menu = screen.getByRole('menu');
  return { menu, left: x + parseFloat(menu.style.left) };
}

describe('DirectionsButton menu placement', () => {
  beforeEach(() => {
    vi.stubGlobal('innerWidth', VIEWPORT.width);
    vi.stubGlobal('innerHeight', VIEWPORT.height);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(MENU.width);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(MENU.height);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ['left edge', 39],
    ['middle', 170],
    ['right edge', 308],
  ])('stays on screen with the button at the %s', async (_name, x) => {
    const { left } = await openAt(x, 200);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(left + MENU.width).toBeLessThanOrEqual(VIEWPORT.width);
  });

  it('opens downward when there is room', async () => {
    const { menu } = await openAt(39, 200);
    expect(menu).toHaveClass('top-full');
  });

  it('opens upward when the bottom tabs would cover it', async () => {
    const { menu } = await openAt(39, 600);
    expect(menu).toHaveClass('bottom-full');
  });
});
