import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import StoryView from '../StoryView';
import { buildTripStory, pickIntroEntry, type StoryPhoto } from '../../../utils/tripStory';

const loadThumbnails = vi.fn(async () => undefined);
vi.mock('../../../hooks/useImmichThumbnail', () => ({
  useImmichThumbnailCache: () => ({ getThumbnailUrl: () => null, loadThumbnails }),
}));

const resolveTz = (...c: Array<string | null | undefined>) => c.find((x) => x) ?? 'UTC';

describe('story photo loading', () => {
  it('requests only the displayed Immich photos of a 500-photo trip', () => {
    const photos: StoryPhoto[] = Array.from({ length: 500 }, (_, i) => ({
      id: i + 1,
      caption: null,
      takenAt: `2027-05-${String((i % 10) + 1).padStart(2, '0')}T12:00:00.000Z`,
      starred: false,
      source: 'immich',
      thumbnailPath: `/api/immich/assets/${i}/thumbnail`,
      fullPath: null,
    }));
    const model = buildTripStory({
      title: 'Big', description: null, startDate: '2027-05-01', endDate: '2027-05-10', tripTimezone: 'UTC',
      resolveTz, journal: [], photos, activities: [], meals: [],
    });
    render(<StoryView model={model} coverSrc={null} />);
    const requested = (loadThumbnails.mock.calls as unknown as Array<[Array<{ id: number }>]>).flatMap(
      ([list]) => list.map((p) => p.id)
    );
    const displayed = model.storyDays.flatMap((d) => d.photos.map((p) => p.id));
    expect(displayed).toHaveLength(30);
    expect(requested.sort()).toEqual([...displayed].sort());
    expect(screen.getAllByTestId('story-day')).toHaveLength(10);
  });

  it('shows other undated notes read-only and never treats them as the introduction', () => {
    const journal = [{ id: 3, title: 'Packing list', content: 'Passport!', date: null, entryType: 'daily' }];
    expect(pickIntroEntry(journal)).toBeNull();
    const model = buildTripStory({
      title: 'T', description: null, startDate: null, endDate: null, tripTimezone: null,
      resolveTz, journal, photos: [], activities: [], meals: [],
    });
    render(<StoryView model={model} coverSrc={null} />);
    expect(screen.getByText('More notes')).toBeInTheDocument();
    expect(screen.getByText('Passport!')).toBeInTheDocument();
  });
});
