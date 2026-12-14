import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('../../lib/axios', () => ({ default: h }));

import googleDriveService from '../googleDrive.service';

const TEN_MINUTES = 10 * 60 * 1000;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('googleDriveService', () => {
  it('gives backup and restore a ten minute timeout', async () => {
    h.post.mockResolvedValue({ data: {} });
    await googleDriveService.createBackup();
    await googleDriveService.restoreBackup('abc', { clearExistingData: true, importPhotos: true });
    expect(h.post.mock.calls[0][2]).toEqual({ timeout: TEN_MINUTES });
    expect(h.post.mock.calls[1][0]).toBe('/google-drive/backups/abc/restore');
    expect(h.post.mock.calls[1][2]).toEqual({ timeout: TEN_MINUTES });
  });

  it('downloads as a blob with the long timeout and saves it unchanged', async () => {
    const blob = new Blob(['{"a": 1}\n'], { type: 'application/json' });
    h.get.mockResolvedValue({ data: blob });
    const create = vi.fn(() => 'blob:x');
    const revoke = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    await googleDriveService.downloadBackup('abc', 'b.json');

    expect(h.get.mock.calls[0][1]).toEqual({ responseType: 'blob', timeout: TEN_MINUTES });
    expect(create).toHaveBeenCalledWith(blob);
    expect(click).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith('blob:x');
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it("reads the server's message out of a blob error body", async () => {
    const error = {
      isAxiosError: true,
      response: { data: new Blob([JSON.stringify({ status: 'error', message: 'Not found in Drive.' })]) },
    };
    h.get.mockRejectedValue(error);
    await expect(googleDriveService.downloadBackup('abc', 'b.json')).rejects.toBe(error);
    expect(error.response.data).toEqual({ status: 'error', message: 'Not found in Drive.' });
  });
});
