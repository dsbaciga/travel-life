import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SettingsPanel from './SettingsPanel';
import { SettingsPanelCollapsibleContext } from './settingsPanelContext';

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

  it('opens and closes when collapsible, keeping the body mounted', () => {
    render(
      <SettingsPanel collapsible title="Immich" description="Photo library" status={{ label: 'Connected', tone: 'on' }}>
        <input aria-label="API key" />
      </SettingsPanel>
    );
    const toggle = screen.getByRole('button', { name: /Immich/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Connected')).toBeVisible();
    expect(screen.getByLabelText('API key')).not.toBeVisible();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('API key')).toBeVisible();
    expect(screen.getByText('Photo library')).toBeVisible();
  });

  it('is collapsible under the context, and a prop can turn it off', () => {
    render(
      <SettingsPanelCollapsibleContext.Provider value={true}>
        <SettingsPanel title="Weather">One</SettingsPanel>
        <SettingsPanel title="Maps" collapsible={false}>Two</SettingsPanel>
      </SettingsPanelCollapsibleContext.Provider>
    );
    expect(screen.getByRole('button', { name: 'Weather' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Maps' })).not.toBeInTheDocument();
    expect(screen.getByText('Two')).toBeVisible();
  });
});
