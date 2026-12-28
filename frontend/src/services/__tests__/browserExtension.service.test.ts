/**
 * Browser Extension Service Tests
 *
 * Test cases:
 * - BEXT-SVC-001: Lists, creates and deletes connections at the right paths
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../lib/axios', () => ({
  default: {
    get: vi.fn(async () => ({ data: [] })),
    post: vi.fn(async () => ({ data: { id: 1 } })),
    delete: vi.fn(async () => ({ data: {} })),
  },
}));

import axios from '../../lib/axios';
import browserExtensionService from '../browserExtension.service';

describe('browserExtensionService', () => {
  it('BEXT-SVC-001: calls the connection endpoints', async () => {
    await expect(browserExtensionService.getConnections()).resolves.toEqual([]);
    expect(axios.get).toHaveBeenCalledWith('/browser-extension/connections');

    await expect(browserExtensionService.createConnection('Chrome on Linux')).resolves.toEqual({
      id: 1,
    });
    expect(axios.post).toHaveBeenCalledWith('/browser-extension/connections', {
      name: 'Chrome on Linux',
    });

    await browserExtensionService.deleteConnection(4);
    expect(axios.delete).toHaveBeenCalledWith('/browser-extension/connections/4');
  });
});
