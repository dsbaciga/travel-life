import axios from '../lib/axios';
import type { QuickCapturePrefill } from '../utils/quickCaptureParser';

export interface QuickCaptureLlmResponse {
  llmConfigured: boolean;
  parsed: QuickCapturePrefill | null;
}

const quickCaptureService = {
  async parseWithLlm(input: {
    text: string;
    todayKey?: string;
    defaultCurrency?: string;
  }): Promise<QuickCaptureLlmResponse> {
    // lib/axios unwraps the { status, data } envelope, so response.data is already the payload.
    const response = await axios.post<QuickCaptureLlmResponse>('/quick-capture/parse', input);
    return response.data;
  },
};

export default quickCaptureService;
