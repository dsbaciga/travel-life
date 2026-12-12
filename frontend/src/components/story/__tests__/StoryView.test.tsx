import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import StoryView from '../StoryView';
import { buildTripStory, type StoryPhoto } from '../../../utils/tripStory';

const resolveTz = (...c: Array<string | null | undefined>) => c.find((x) => x) ?? 'UTC';
const photo: StoryPhoto = {
  id: 1,
  caption: 'Sunset',
  takenAt: '2027-05-01T12:00:00.000Z',
  starred: true,
  source: 'local',
  thumbnailPath: '/uploads/t1.jpg',
  fullPath: '/uploads/1.jpg',
};

const model = buildTripStory({
  title: 'Portugal',
  description: null,
  startDate: '2027-05-01',
  endDate: '2027-05-03',
  tripTimezone: 'UTC',
  resolveTz,
  journal: [
    { id: 9, title: null, content: 'The **trip** begins.', date: null, entryType: 'trip' },
    { id: 1, title: 'Arrival', content: 'We landed.', date: '2027-05-01' },
  ],
  photos: [photo],
  activities: [
    { id: 1, name: 'Walk', startIso: '2027-05-01T09:00:00.000Z', timezone: null, place: { key: 'a', name: 'Alfama', latitude: 38.7, longitude: -9.1 } },
    { id: 2, name: 'Walk', startIso: '2027-05-02T09:00:00.000Z', timezone: null, place: { key: 'b', name: 'Belem', latitude: null, longitude: null } },
  ],
  meals: [{ id: 1, restaurantName: 'Cervejaria', dish: 'Prawns', date: '2027-05-01', activityId: null, rating: 5, orderAgain: true }],
});

describe('StoryView', () => {
  it('tells the story day by day and folds quiet days', () => {
    render(<StoryView model={model} photos={[photo]} coverSrc={null} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Portugal' })).toBeInTheDocument();
    expect(screen.getByText('trip')).toBeInTheDocument(); // intro rendered as Markdown
    expect(screen.getByRole('heading', { name: 'Arrival' })).toBeInTheDocument();
    expect(screen.getAllByTestId('story-day')).toHaveLength(1);
    expect(screen.getByAltText('Sunset')).toHaveAttribute('loading', 'lazy');
    expect(screen.getByTestId('story-day-map')).toBeInTheDocument();
    expect(screen.getByText(/Prawns/)).toBeInTheDocument();
    expect(screen.getByTestId('story-quiet-days')).toHaveTextContent('2 quieter days');
    expect(screen.getByTestId('story-quiet-days')).toHaveTextContent('Belem');
  });

  it('says so when there is nothing to tell', () => {
    const empty = buildTripStory({
      title: 'Empty', description: null, startDate: null, endDate: null, tripTimezone: null,
      resolveTz, journal: [], photos: [], activities: [], meals: [],
    });
    render(<StoryView model={empty} photos={[]} coverSrc={null} />);
    expect(screen.getByText(/No story to tell yet/)).toBeInTheDocument();
  });

  it('shows owner-only slots only when given', () => {
    const { rerender } = render(<StoryView model={model} photos={[photo]} coverSrc={null} />);
    expect(screen.queryByText('Write this day')).not.toBeInTheDocument();
    rerender(
      <StoryView model={model} photos={[photo]} coverSrc={null} renderDayAction={() => <span>Write this day</span>} />
    );
    expect(screen.getAllByText('Write this day').length).toBeGreaterThan(0);
  });
});
