import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RecordedRouteControls from '../RecordedRouteControls';
import { recordedRouteStorageKey, useShowRecordedRoute } from '../../../hooks/useRecordedRoute';
import { useAuthStore } from '../../../store/authStore';
import { installMemoryLocalStorage } from '../../../test/memoryStorage';

describe('RecordedRouteControls', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
    useAuthStore.setState({ user: { id: 7, measurementSystem: 'imperial' } } as never);
  });

  it('shows the switch, the distance in the user units and a legend while on', () => {
    render(<RecordedRouteControls show onShowChange={vi.fn()} distanceMeters={16093} scope="day" />);
    expect(screen.getByRole('switch', { name: 'Show recorded route' })).toBeChecked();
    expect(screen.getByText(/10 mi recorded on this day/)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Map legend' })).toBeInTheDocument();
  });

  it('drops the legend when off and reports the change', async () => {
    const onChange = vi.fn();
    render(<RecordedRouteControls show={false} onShowChange={onChange} distanceMeters={1000} scope="trip" />);
    expect(screen.queryByRole('list', { name: 'Map legend' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch'));
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

function Probe() {
  const [show, setShow] = useShowRecordedRoute(7);
  return (
    <button onClick={() => setShow(!show)} aria-pressed={show}>
      toggle
    </button>
  );
}

describe('useShowRecordedRoute', () => {
  beforeEach(() => installMemoryLocalStorage());

  it('starts on and remembers a change per user', async () => {
    const { unmount } = render(<Probe />);
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button'));
    expect(localStorage.getItem(recordedRouteStorageKey(7))).toBe('0');
    unmount();
    render(<Probe />);
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'false');
  });
});
