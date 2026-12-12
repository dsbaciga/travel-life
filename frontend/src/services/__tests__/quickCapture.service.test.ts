import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../lib/axios', () => ({
  default: { post: vi.fn() },
}));

import api from '../../lib/axios';
import quickCaptureService from '../quickCapture.service';

describe('quickCaptureService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the parsed payload that lib/axios already unwrapped', async () => {
    const payload = { llmConfigured: true, parsed: { type: 'food', title: 'Ramen', cost: 14 } };
    (api.post as ReturnType<typeof vi.fn>).mockResolvedValue({ data: payload });

    const result = await quickCaptureService.parseWithLlm({ text: 'ramen 14', todayKey: '2026-10-14' });

    expect(api.post).toHaveBeenCalledWith('/quick-capture/parse', { text: 'ramen 14', todayKey: '2026-10-14' });
    expect(result).toEqual(payload);
    expect(result.parsed?.title).toBe('Ramen');
  });

  it('passes through a not-configured answer', async () => {
    (api.post as ReturnType<typeof vi.fn>).mockResolvedValue({ data: { llmConfigured: false, parsed: null } });
    await expect(quickCaptureService.parseWithLlm({ text: 'x' })).resolves.toEqual({
      llmConfigured: false,
      parsed: null,
    });
  });
});
