/**
 * Library Service Tests
 *
 * - LIB-001: every query is limited to the user, and counts land under the right names
 * - LIB-002: meals include trips shared with the user, as the food log page does
 * - LIB-003: "next trip" is measured from today in the user's timezone
 */
const count = () => ({ count: jest.fn(), findMany: jest.fn().mockResolvedValue([]) });
const mockPrisma = {
  user: { findUnique: jest.fn() },
  location: count(),
  photoAlbum: count(),
  foodLogEntry: count(),
  trip: { count: jest.fn(), findFirst: jest.fn() },
  checklist: count(),
  checklistItem: count(),
  travelCompanion: count(),
  tripSeries: count(),
  photo: count(),
};
jest.mock('../../config/database', () => ({ __esModule: true, default: mockPrisma }));

import libraryService from '../library.service';

describe('libraryService.getSummary', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.user.findUnique.mockResolvedValue({ timezone: 'Pacific/Auckland' });
    mockPrisma.location.count.mockResolvedValue(7);
    mockPrisma.photoAlbum.count.mockResolvedValue(2);
    mockPrisma.foodLogEntry.count.mockResolvedValue(5);
    mockPrisma.trip.count.mockResolvedValue(4);
    mockPrisma.trip.findFirst.mockResolvedValue(null);
    mockPrisma.checklist.count.mockResolvedValue(1);
    mockPrisma.checklistItem.count.mockResolvedValueOnce(9).mockResolvedValueOnce(3);
    mockPrisma.travelCompanion.count.mockResolvedValue(6);
    mockPrisma.tripSeries.count.mockResolvedValue(8);
    mockPrisma.location.findMany.mockResolvedValue([]);
    mockPrisma.photo.findMany.mockResolvedValue([]);
  });
  afterEach(() => jest.useRealTimers());

  it('LIB-001: scopes to the user and names the counts', async () => {
    mockPrisma.photo.findMany.mockResolvedValue([
      {
        id: 1, tripId: 3, source: 'local', thumbnailPath: '/t.jpg', localPath: '/p.jpg', caption: null,
        takenAt: new Date('2026-05-04T10:00:00Z'), trip: { title: 'Italy' },
      },
    ]);
    const summary = await libraryService.getSummary(42);
    expect(summary.counts).toEqual({
      placesVisited: 7, albums: 2, meals: 5, completedTrips: 4, checklists: 1,
      checklistItems: 9, checklistItemsDone: 3, companions: 6, tripSeries: 8,
    });
    expect(summary.nextTrip).toBeNull();
    expect(summary.recentPhotos).toEqual([
      {
        id: 1, tripId: 3, source: 'local', thumbnailPath: '/t.jpg', localPath: '/p.jpg', caption: null,
        takenAt: '2026-05-04T10:00:00.000Z', tripTitle: 'Italy',
      },
    ]);
    expect(mockPrisma.location.count.mock.calls[0][0].where.trip).toEqual({ userId: 42, status: 'Completed' });
    expect(mockPrisma.photo.findMany.mock.calls[0][0].where.trip.userId).toBe(42);
    expect(mockPrisma.checklistItem.count.mock.calls[0][0].where).toEqual({ checklist: { userId: 42 } });
  });

  it('LIB-002: counts meals on shared trips too', async () => {
    await libraryService.getSummary(42);
    expect(mockPrisma.foodLogEntry.count.mock.calls[0][0].where.trip.OR).toEqual([
      { userId: 42 },
      { collaborators: { some: { userId: 42 } } },
    ]);
  });

  it("LIB-003: a trip is next only after today on the user's clock", async () => {
    // 20:00 UTC on the 26th is already the 27th in Auckland.
    jest.useFakeTimers({ now: new Date('2026-12-26T20:00:00Z') });
    mockPrisma.trip.findFirst.mockResolvedValue({
      id: 9, title: 'Banff', startDate: new Date('2027-02-13T00:00:00Z'),
    });
    const summary = await libraryService.getSummary(42);
    expect(mockPrisma.trip.findFirst.mock.calls[0][0].where.startDate).toEqual({
      gt: new Date('2026-12-27T00:00:00Z'),
    });
    expect(summary.nextTrip).toEqual({ id: 9, title: 'Banff', startDate: '2027-02-13T00:00:00.000Z' });
  });
});
