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
    const response = await axios.post<{ status: string; data: QuickCaptureLlmResponse }>(
      '/quick-capture/parse',
      input
    );
    return response.data.data;
  },
};

export default quickCaptureService;
