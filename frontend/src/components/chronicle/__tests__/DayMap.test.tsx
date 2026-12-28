/**
 * DayMap
 *
 * Test cases:
 * - DMP-001: A map that fails to load leaves its surroundings rendered
 * - DMP-002: "Try again" loads the map afresh, without reloading the page
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const attempts = vi.hoisted(() => ({ fail: true, made: [] as unknown[] }));

vi.mock('../../../lib/lazyWithRetry', async () => {
  const { lazy } = await import('react');
  return {
    lazyWithRetry: (name: string, _importFn: unknown, options: unknown) => {
      attempts.made.push([name, options]);
      return lazy(() =>
        attempts.fail
          ? Promise.reject(new TypeError('Failed to fetch dynamically imported module'))
          : Promise.resolve({ default: () => <div>the map</div> })
      );
    },
  };
});

import DayMap from '../DayMap';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DayMap', () => {
  it('DMP-001 and DMP-002: fails inside its own box and recovers on Try again', async () => {
    render(
      <div>
        <input aria-label="Unsaved note" defaultValue="keep me" />
        <DayMap heightClass="h-64" items={[]} />
      </div>
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.t load the day map/i);
    expect(screen.getByLabelText('Unsaved note')).toHaveValue('keep me');
    expect(attempts.made).toEqual([['AgendaMap', { reload: false }]]);

    attempts.fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('the map')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
