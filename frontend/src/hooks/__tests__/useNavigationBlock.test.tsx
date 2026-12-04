import { describe, it, expect, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, Link, Route, Routes, useSearchParams } from 'react-router';
import { useNavigationBlock } from '../useNavigationBlock';

function Page({ block }: { block: boolean }) {
  const blocker = useNavigationBlock(block, { ownedSearchParams: ['day', 'item'] });
  const [params, setParams] = useSearchParams();
  return (
    <div>
      <p>page a</p>
      <p data-testid="blocker">{blocker.state}</p>
      <p data-testid="day">{params.get('day') ?? 'none'}</p>
      <button type="button" onClick={() => setParams({ day: '2026-12-21' }, { replace: true })}>
        own replace
      </button>
      <button type="button" onClick={() => setParams({ day: '2026-12-21', item: 'activity-1' })}>
        own push
      </button>
      <Link to="/a?tab=budget">same page, other tab</Link>
      <Link to="/b">other page</Link>
      <button type="button" onClick={blocker.proceed}>
        proceed
      </button>
      <button type="button" onClick={blocker.reset}>
        reset
      </button>
    </div>
  );
}

function renderPage(block: boolean) {
  return render(
    <BrowserRouter>
      <Routes>
        <Route path="/a" element={<Page block={block} />} />
        <Route path="/b" element={<p>page b</p>} />
      </Routes>
    </BrowserRouter>
  );
}

/** Goes back and waits for the popstate that fires. */
async function goBack() {
  await act(async () => {
    window.history.back();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

describe('useNavigationBlock', () => {
  beforeEach(() => {
    window.history.replaceState({ idx: 0 }, '', '/a');
  });

  it('lets navigation through when nothing is dirty', async () => {
    renderPage(false);
    await userEvent.click(screen.getByText('other page'));
    expect(screen.getByText('page b')).toBeInTheDocument();
  });

  it('blocks a link to another page, and "reset" keeps the user here', async () => {
    renderPage(true);
    await userEvent.click(screen.getByText('other page'));
    expect(screen.getByTestId('blocker')).toHaveTextContent('blocked');
    expect(screen.getByText('page a')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/a');

    await userEvent.click(screen.getByText('reset'));
    expect(screen.getByTestId('blocker')).toHaveTextContent('idle');
    expect(window.location.pathname).toBe('/a');
  });

  it('follows the link after "proceed"', async () => {
    renderPage(true);
    await userEvent.click(screen.getByText('other page'));
    await userEvent.click(screen.getByText('proceed'));
    expect(await screen.findByText('page b')).toBeInTheDocument();
  });

  it('does not treat the page rewriting its own parameters as leaving', async () => {
    renderPage(true);
    await userEvent.click(screen.getByText('own replace'));
    expect(screen.getByTestId('day')).toHaveTextContent('2026-12-21');
    expect(screen.getByTestId('blocker')).toHaveTextContent('idle');
    await userEvent.click(screen.getByText('own push'));
    expect(screen.getByTestId('blocker')).toHaveTextContent('idle');
  });

  it('blocks a change to a parameter the page does not own', async () => {
    renderPage(true);
    await userEvent.click(screen.getByText('same page, other tab'));
    expect(screen.getByTestId('blocker')).toHaveTextContent('blocked');
    expect(window.location.search).toBe('');
  });

  it('keeps the page on back, and goes back after "proceed"', async () => {
    window.history.replaceState({ idx: 0 }, '', '/b');
    window.history.pushState({ idx: 1 }, '', '/a');
    renderPage(true);
    await goBack();
    await waitFor(() => expect(screen.getByTestId('blocker')).toHaveTextContent('blocked'));
    await waitFor(() => expect(window.location.pathname).toBe('/a'));
    expect(screen.getByText('page a')).toBeInTheDocument();

    await userEvent.click(screen.getByText('proceed'));
    expect(await screen.findByText('page b')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/b');
  });
});
