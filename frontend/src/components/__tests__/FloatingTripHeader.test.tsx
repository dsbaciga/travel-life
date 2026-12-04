import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import FloatingTripHeader, { FLOATING_HEADER_HEIGHT_VAR } from '../FloatingTripHeader';
import type { Trip } from '../../types/trip';

let notify: (entries: Array<{ isIntersecting: boolean }>) => void = () => {};

describe('FloatingTripHeader', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: typeof notify) {
          notify = cb;
        }
        observe() {}
        disconnect() {}
      }
    );
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(69);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('publishes its height as a CSS variable while shown and clears it when hidden', () => {
    const trip = { id: 1, title: 'Japan', startDate: '2027-03-01', endDate: '2027-03-05' } as unknown as Trip;
    const ref = { current: document.createElement('div') };
    render(
      <MemoryRouter>
        <FloatingTripHeader trip={trip} observeRef={ref} />
      </MemoryRouter>
    );
    expect(document.documentElement.style.getPropertyValue(FLOATING_HEADER_HEIGHT_VAR)).toBe('');

    act(() => notify([{ isIntersecting: false }]));
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(document.documentElement.style.getPropertyValue(FLOATING_HEADER_HEIGHT_VAR)).toBe('69px');

    act(() => notify([{ isIntersecting: true }]));
    expect(document.documentElement.style.getPropertyValue(FLOATING_HEADER_HEIGHT_VAR)).toBe('');
  });

  it('follows the header element when a layout switch replaces it', () => {
    const observed: Element[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: typeof notify) {
          notify = cb;
        }
        observe(el: Element) {
          observed.push(el);
        }
        disconnect() {
          observed.length = 0;
        }
      }
    );
    const trip = { id: 1, title: 'Japan', startDate: '2027-03-01', endDate: '2027-03-05' } as unknown as Trip;
    const first = document.createElement('div');
    const second = document.createElement('div');
    const ref = { current: first };
    const ui = () => (
      <MemoryRouter>
        <FloatingTripHeader trip={trip} observeRef={ref} />
      </MemoryRouter>
    );
    const { rerender } = render(ui());
    expect(observed).toHaveLength(1);
    expect(observed[0]).toBe(first);

    ref.current = second;
    rerender(ui());
    expect(observed).toHaveLength(1);
    expect(observed[0]).toBe(second);
  });

  it('shows Back to Chronicle only when a handler is passed, and calls it', () => {
    const trip = { id: 1, title: 'Japan', startDate: '2027-03-01', endDate: '2027-03-05' } as unknown as Trip;
    const ref = { current: document.createElement('div') };
    const onBack = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <FloatingTripHeader trip={trip} observeRef={ref} />
      </MemoryRouter>
    );
    act(() => notify([{ isIntersecting: false }]));
    expect(screen.queryByRole('button', { name: /back to chronicle/i })).toBeNull();
    rerender(
      <MemoryRouter>
        <FloatingTripHeader trip={trip} observeRef={ref} onBackToChronicle={onBack} />
      </MemoryRouter>
    );
    screen.getByRole('button', { name: /back to chronicle/i }).click();
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
