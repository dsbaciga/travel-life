import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import TripLayoutSetting from '../settings/TripLayoutSetting';
import { useNavigationStore } from '../../store/navigationStore';

describe('TripLayoutSetting', () => {
  beforeEach(() => {
    useNavigationStore.setState({ layout: 'chronicle' });
  });

  it('shows the three layouts with the stored one selected, and says it is saved on this device', () => {
    render(<TripLayoutSetting />);
    expect(screen.getByRole('radio', { name: /Chronicle/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Tabs/ })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /Sidebar/ })).not.toBeChecked();
    expect(screen.getByText(/Saved on this device/)).toBeInTheDocument();
    expect(screen.getByText(/Desktop only/)).toBeInTheDocument();
  });

  it('changes the stored layout', () => {
    render(<TripLayoutSetting />);
    fireEvent.click(screen.getByRole('radio', { name: /Sidebar/ }));
    expect(useNavigationStore.getState().layout).toBe('sidebar');
  });
});
