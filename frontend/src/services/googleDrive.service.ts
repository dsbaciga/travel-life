import axios from '../lib/axios';
import type { RestoreOptions, RestoreStats } from '../types/backup';
import type {
  GoogleDriveBackup,
  GoogleDriveBackupPage,
  GoogleDriveSettings,
  UpdateGoogleDriveSettingsInput,
} from '../types/googleDrive';

// Backing up, restoring and downloading move a whole backup file through Google, which can take
// longer than the shared client's two-minute limit.
const LONG_RUNNING_TIMEOUT_MS = 10 * 60 * 1000;

const fileUrl = (fileId: string) => `/google-drive/backups/${encodeURIComponent(fileId)}`;

function readBlobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

/**
 * With `responseType: 'blob'` an error body arrives as a Blob too. Read it back into the parsed
 * `{ message }` object so `getApiErrorMessage` can show the server's words.
 */
async function parseBlobErrorBody(error: unknown): Promise<void> {
  if (typeof error !== 'object' || error === null || !('response' in error)) return;
  const response = error.response;
  if (typeof response !== 'object' || response === null || !('data' in response)) return;
  if (!(response.data instanceof Blob)) return;
  try {
    (response as { data: unknown }).data = JSON.parse(await readBlobText(response.data));
  } catch {
    (response as { data: unknown }).data = undefined;
  }
}

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

class GoogleDriveService {
  async getSettings(): Promise<GoogleDriveSettings> {
    const response = await axios.get<GoogleDriveSettings>('/google-drive/settings');
    return response.data;
  }

  async updateSettings(data: UpdateGoogleDriveSettingsInput): Promise<GoogleDriveSettings> {
    const response = await axios.put<GoogleDriveSettings>('/google-drive/settings', data);
    return response.data;
  }

  async listBackups(pageToken?: string | null): Promise<GoogleDriveBackupPage> {
    const response = await axios.get<GoogleDriveBackupPage>('/google-drive/backups', {
      params: pageToken ? { pageToken } : undefined,
    });
    return response.data;
  }

  async createBackup(): Promise<GoogleDriveBackup> {
    const response = await axios.post<GoogleDriveBackup>(
      '/google-drive/backups',
      {},
      { timeout: LONG_RUNNING_TIMEOUT_MS }
    );
    return response.data;
  }

  /** Saves the file to the browser's downloads. The bytes are kept exactly as Drive holds them. */
  async downloadBackup(fileId: string, filename: string): Promise<void> {
    try {
      const response = await axios.get<Blob>(`${fileUrl(fileId)}/download`, {
        responseType: 'blob',
        timeout: LONG_RUNNING_TIMEOUT_MS,
      });
      saveBlob(response.data, filename);
    } catch (error) {
      await parseBlobErrorBody(error);
      throw error;
    }
  }

  async restoreBackup(
    fileId: string,
    options: RestoreOptions
  ): Promise<{ message: string; stats: RestoreStats }> {
    const response = await axios.post<{ message: string; stats: RestoreStats }>(
      `${fileUrl(fileId)}/restore`,
      { options },
      { timeout: LONG_RUNNING_TIMEOUT_MS }
    );
    return response.data;
  }

  async deleteBackup(fileId: string): Promise<void> {
    await axios.delete(fileUrl(fileId));
  }
}

export const googleDriveService = new GoogleDriveService();
export default googleDriveService;
