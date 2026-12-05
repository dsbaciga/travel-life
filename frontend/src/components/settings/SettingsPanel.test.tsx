import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import SettingsPanel from './SettingsPanel';

describe('SettingsPanel', () => {
  it('is a region labelled by its heading', () => {
    render(<SettingsPanel title="Immich" description="Photo library">Body</SettingsPanel>);
    expect(screen.getByRole('region', { name: 'Immich' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Immich' })).toBeInTheDocument();
    expect(screen.getByText('Body')).toBeInTheDocument();
  });

  it('renders the status pill and actions', () => {
    render(
      <SettingsPanel title="Immich" status={{ label: 'Connected', tone: 'on' }} actions={<button>Edit</button>} headingLevel={3} />,
    );
    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3 })).toBeInTheDocument();
  });
});
