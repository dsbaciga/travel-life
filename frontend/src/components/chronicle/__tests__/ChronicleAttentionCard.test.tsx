import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ChronicleAttentionCard from '../ChronicleAttentionCard';
import type { ValidationIssue, ValidationResult } from '../../../types/trip';

const mocks = vi.hoisted(() => ({
  validateTrip: vi.fn(),
  dismissValidationIssue: vi.fn(),
}));

vi.mock('../../../services/trip.service', () => ({
  default: {
    validateTrip: mocks.validateTrip,
    dismissValidationIssue: mocks.dismissValidationIssue,
  },
}));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));

const issue = (extra: Partial<ValidationIssue>): ValidationIssue => ({
  id: 'x:1',
  category: 'SCHEDULE',
  type: 'x',
  message: 'message',
  isDismissed: false,
  ...extra,
});

function result(issues: ValidationIssue[]): ValidationResult {
  const byCategory = { SCHEDULE: [], ACCOMMODATIONS: [], TRANSPORTATION: [], COMPLETENESS: [], DOCUMENTS: [] } as ValidationResult['issuesByCategory'];
  issues.forEach((i) => byCategory[i.category].push(i));
  return { tripId: 10, status: 'potential_issues', issuesByCategory: byCategory, totalIssues: issues.length, activeIssues: issues.length, dismissedIssues: 0 };
}

function setup() {
  const props = {
    tripId: 10,
    days: ['2027-03-01', '2027-03-02'],
    blockDay: vi.fn((key: string) => (key === 'activity-7' ? '2027-03-02' : null)),
    onSelectBlock: vi.fn(),
    onSelectDay: vi.fn(),
    onOpenLegacyTab: vi.fn(),
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ChronicleAttentionCard {...props} />
    </QueryClientProvider>
  );
  return props;
}

const conflict = issue({
  id: 'timeline_conflict:7-9',
  type: 'timeline_conflict',
  message: 'Museum overlaps Lunch',
  affectedItems: [7, 9],
});
const lodging = issue({
  id: 'missing_lodging:2027-03-01',
  category: 'ACCOMMODATIONS',
  type: 'missing_lodging',
  message: 'No lodging for Mon, Mar 1',
  affectedItems: ['2027-03-01'],
});
const deadline = issue({
  id: 'booking_deadline:deadline:3',
  type: 'booking_deadline',
  message: 'Cancel the ryokan soon',
  affectedItems: [3],
});

describe('ChronicleAttentionCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.dismissValidationIssue.mockResolvedValue(undefined);
  });

  it('shows a count that lists the issues when opened', async () => {
    mocks.validateTrip.mockResolvedValue(result([conflict, lodging]));
    setup();
    const toggle = await screen.findByRole('button', { name: '2 things need attention' });
    expect(screen.queryByText('Museum overlaps Lunch')).not.toBeInTheDocument();
    await userEvent.click(toggle);
    expect(screen.getByText('Museum overlaps Lunch')).toBeInTheDocument();
    expect(screen.getByText('No lodging for Mon, Mar 1')).toBeInTheDocument();
  });

  it('uses the singular for one issue', async () => {
    mocks.validateTrip.mockResolvedValue(result([conflict]));
    setup();
    expect(await screen.findByRole('button', { name: '1 thing needs attention' })).toBeInTheDocument();
  });

  it('renders nothing when nothing needs attention or every issue is dismissed', async () => {
    mocks.validateTrip.mockResolvedValue(result([{ ...conflict, isDismissed: true }]));
    setup();
    await vi.waitFor(() => expect(mocks.validateTrip).toHaveBeenCalled());
    expect(screen.queryByTestId('chronicle-attention')).not.toBeInTheDocument();
  });

  it('links a conflict to its block, a missing night to its day and a deadline to its tab', async () => {
    const user = userEvent.setup();
    mocks.validateTrip.mockResolvedValue(result([conflict, lodging, deadline]));
    const props = setup();
    await user.click(await screen.findByRole('button', { name: '3 things need attention' }));

    await user.click(screen.getByRole('button', { name: /^Show in plan/ }));
    expect(props.onSelectBlock).toHaveBeenCalledWith('2027-03-02', 'activity-7');

    await user.click(screen.getByRole('button', { name: /^Go to day/ }));
    expect(props.onSelectDay).toHaveBeenCalledWith('2027-03-01');

    await user.click(screen.getByRole('button', { name: /^Open deadlines/ }));
    expect(props.onOpenLegacyTab).toHaveBeenCalledWith('deadlines');
  });

  it('dismisses with the existing API, splitting the issue id', async () => {
    const user = userEvent.setup();
    mocks.validateTrip.mockResolvedValue(result([deadline]));
    setup();
    await user.click(await screen.findByRole('button', { name: '1 thing needs attention' }));
    await user.click(screen.getByRole('button', { name: /Dismiss: Cancel the ryokan soon/ }));
    expect(mocks.dismissValidationIssue).toHaveBeenCalledWith(10, 'booking_deadline', 'deadline:3', 'SCHEDULE');
  });
});
