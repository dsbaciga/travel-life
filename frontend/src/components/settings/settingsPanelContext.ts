import { createContext } from 'react';

/**
 * When true, every `SettingsPanel` below it is a collapsed row that opens on click
 * (unless the panel passes its own `collapsible`). The Integrations tab sets it.
 */
export const SettingsPanelCollapsibleContext = createContext(false);
