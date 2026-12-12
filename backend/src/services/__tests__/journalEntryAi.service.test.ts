/**
 * Journal AI service tests
 *
 * Test cases:
 * - JEA-001: The trip summary resolves the LLM for the requesting user (their own key/endpoint counts)
 * - JEA-002: The entry enhancement resolves the LLM for the requesting user
 * - JEA-003: Not configured for that user answers 503 and never calls the model
 * - JEA-004: The trip summary needs edit access and never reaches the model without it
 * - JEA-005: Undated entries are left out; a trip with only those is a 422
 * - JEA-006: A long trip shares the budget between entries and reports truncation
 * - JEA-007: Model failures answer 502; an empty reply is an error, not a blank draft
 */
jest.mock('@prisma/client', () => ({ Prisma: {} }));

const mockPrisma = {
  trip: { findUnique: jest.fn() },
  journalEntry: { findMany: jest.fn(), findUnique: jest.fn() },
};
jest.mock('../../config/database', () => ({ __esModule: true, default: mockPrisma }));

const mockVerifyTrip = jest.fn();
const mockVerifyEntity = jest.fn();
jest.mock('../_shared/tripAccess', () => ({
  verifyTripAccessWithPermission: (...args: unknown[]) => mockVerifyTrip(...args),
  verifyEntityAccessWithPermission: (...args: unknown[]) => mockVerifyEntity(...args),
}));

class MockLlmError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
  }
}
const mockLlm = { isConfigured: jest.fn(), chat: jest.fn() };
jest.mock('../llm.service', () => ({ __esModule: true, llmService: mockLlm, LlmError: MockLlmError }));

import { journalEntryAiService } from '../journalEntryAi.service';

describe('JournalEntryAiService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockVerifyTrip.mockResolvedValue(undefined);
    mockVerifyEntity.mockResolvedValue(undefined);
    mockLlm.isConfigured.mockResolvedValue(true);
  });

  it('JEA-001: the trip summary asks the LLM service on behalf of the user', async () => {
    mockPrisma.trip.findUnique.mockResolvedValue({ title: 'Italy', startDate: null, endDate: null });
    mockPrisma.journalEntry.findMany.mockResolvedValue([
      { date: new Date('2026-06-01T00:00:00Z'), title: 'Day 1', content: 'Arrived', entryType: 'daily' },
    ]);
    mockLlm.chat.mockResolvedValue('A lovely trip.');

    const summary = await journalEntryAiService.generateTripSummary(7, 10);

    expect(summary).toEqual({ summary: 'A lovely trip.', truncated: false });
    expect(mockLlm.isConfigured).toHaveBeenCalledWith(7);
    expect(mockLlm.chat).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      expect.objectContaining({ userId: 7 })
    );
  });

  it('JEA-002: the enhancement asks the LLM service on behalf of the user', async () => {
    mockPrisma.journalEntry.findUnique.mockResolvedValue({ title: null, content: 'Sunset at the pier', mood: null });
    mockLlm.chat.mockResolvedValue('{"title": "Pier at Sunset", "mood": "grateful"}');

    const result = await journalEntryAiService.suggestEntryEnhancements(7, 33);

    expect(result).toEqual({ title: 'Pier at Sunset', mood: 'grateful' });
    expect(mockLlm.isConfigured).toHaveBeenCalledWith(7);
    expect(mockLlm.chat).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      expect.objectContaining({ userId: 7 })
    );
  });

  it('JEA-003: not configured for that user answers 503 and never calls the model', async () => {
    mockLlm.isConfigured.mockResolvedValue(false);

    await expect(journalEntryAiService.generateTripSummary(7, 10)).rejects.toMatchObject({ statusCode: 503 });
    await expect(journalEntryAiService.suggestEntryEnhancements(7, 33)).rejects.toMatchObject({ statusCode: 503 });
    expect(mockLlm.chat).not.toHaveBeenCalled();
  });

  it('JEA-004: the trip summary needs edit access', async () => {
    mockVerifyTrip.mockRejectedValue(new MockLlmError('no access', 403));

    await expect(journalEntryAiService.generateTripSummary(7, 10)).rejects.toBeTruthy();
    expect(mockVerifyTrip).toHaveBeenCalledWith(7, 10, 'edit');
    expect(mockLlm.chat).not.toHaveBeenCalled();
    expect(mockPrisma.journalEntry.findMany).not.toHaveBeenCalled();
  });

  it('JEA-005: only dated entries are sent, and none at all is a 422', async () => {
    mockPrisma.trip.findUnique.mockResolvedValue({ title: 'Italy', startDate: null, endDate: null });
    mockPrisma.journalEntry.findMany.mockResolvedValue([]);

    await expect(journalEntryAiService.generateTripSummary(7, 10)).rejects.toMatchObject({ statusCode: 422 });
    expect(mockPrisma.journalEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tripId: 10, date: { not: null } } })
    );
    expect(mockLlm.chat).not.toHaveBeenCalled();
  });

  it('JEA-006: a long trip shares the budget and reports that it was shortened', async () => {
    mockPrisma.trip.findUnique.mockResolvedValue({ title: 'Italy', startDate: null, endDate: null });
    const entries = Array.from({ length: 10 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 5, i + 1)),
      title: `Day ${i + 1}`,
      content: `Day ${i + 1} text `.repeat(1000),
      entryType: 'daily',
    }));
    mockPrisma.journalEntry.findMany.mockResolvedValue(entries);
    mockLlm.chat.mockResolvedValue('  Intro.  ');

    const result = await journalEntryAiService.generateTripSummary(7, 10);

    expect(result).toEqual({ summary: 'Intro.', truncated: true });
    const prompt = mockLlm.chat.mock.calls[0][1] as string;
    expect(prompt).toContain('[2026-06-10] Day 10');
  });

  it('JEA-007: a model failure is a 502 and an empty reply is an error', async () => {
    mockPrisma.trip.findUnique.mockResolvedValue({ title: 'Italy', startDate: null, endDate: null });
    mockPrisma.journalEntry.findMany.mockResolvedValue([
      { date: new Date('2026-06-01T00:00:00Z'), title: null, content: 'Arrived', entryType: 'daily' },
    ]);

    mockLlm.chat.mockRejectedValueOnce(new MockLlmError('rate limited', 429));
    await expect(journalEntryAiService.generateTripSummary(7, 10)).rejects.toMatchObject({ statusCode: 502 });

    mockLlm.chat.mockResolvedValueOnce('   ');
    await expect(journalEntryAiService.generateTripSummary(7, 10)).rejects.toMatchObject({ statusCode: 502 });
  });
});
