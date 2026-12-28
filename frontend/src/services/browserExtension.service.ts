import axios from '../lib/axios';

export interface BrowserExtensionConnection {
  id: number;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** A just-made connection. The token is returned this once and cannot be read again. */
export interface NewBrowserExtensionConnection extends BrowserExtensionConnection {
  token: string;
}

export const browserExtensionService = {
  async getConnections(): Promise<BrowserExtensionConnection[]> {
    const response = await axios.get<BrowserExtensionConnection[]>(
      '/browser-extension/connections'
    );
    return response.data;
  },

  async createConnection(name: string): Promise<NewBrowserExtensionConnection> {
    const response = await axios.post<NewBrowserExtensionConnection>(
      '/browser-extension/connections',
      { name }
    );
    return response.data;
  },

  async deleteConnection(id: number): Promise<void> {
    await axios.delete(`/browser-extension/connections/${id}`);
  },
};

export default browserExtensionService;
