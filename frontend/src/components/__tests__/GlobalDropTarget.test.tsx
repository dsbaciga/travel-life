/**
 * Global drop and paste
 *
 * - GDT-001: A file dropped from outside opens the sheet with it
 * - GDT-002: A link dropped from outside opens the sheet with the URL
 * - GDT-003: A drop another zone already took (defaultPrevented) is left alone
 * - GDT-004: Drags that started inside the app are ignored
 * - GDT-005: Nothing happens while a dialog is open
 * - GDT-006: Paste opens the sheet only when no editable field has focus
 * - GDT-007: On a trip's Photos view, dropped images belong to the gallery
 * - GDT-008: Nothing happens when signed out
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import GlobalDropTarget from '../GlobalDropTarget';
import { useAddAnythingStore } from '../../store/addAnythingStore';
import { useAuthStore } from '../../store/authStore';

function setup(route = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <GlobalDropTarget />
      <input data-testid="field" />
      <div data-testid="body" />
    </MemoryRouter>
  );
}

const pdf = () => new File(['x'], 'trip.pdf', { type: 'application/pdf' });
const png = () => new File(['x'], 'a.png', { type: 'image/png' });

function transfer(opts: { files?: File[]; uri?: string }) {
  const files = opts.files ?? [];
  return {
    types: [...(files.length ? ['Files'] : []), ...(opts.uri ? ['text/uri-list'] : [])],
    files,
    items: files.map((f) => ({ kind: 'file', type: f.type })),
    getData: (type: string) => (type === 'text/uri-list' ? (opts.uri ?? '') : ''),
    dropEffect: 'none',
  };
}

const state = () => useAddAnythingStore.getState();

beforeEach(() => {
  useAddAnythingStore.setState({ isOpen: false, prefill: null });
  useAuthStore.setState({ isAuthenticated: true });
  document.body.innerHTML = '';
});

describe('GlobalDropTarget', () => {
  it('opens the sheet with a dropped file (GDT-001)', () => {
    const { getByTestId } = setup();
    fireEvent.drop(getByTestId('body'), { dataTransfer: transfer({ files: [pdf()] }) });
    expect(state().isOpen).toBe(true);
    expect(state().prefill?.file?.name).toBe('trip.pdf');
  });

  it('opens the sheet with a dropped link (GDT-002)', () => {
    const { getByTestId } = setup();
    fireEvent.drop(getByTestId('body'), { dataTransfer: transfer({ uri: 'https://example.com/x' }) });
    expect(state().prefill?.url).toBe('https://example.com/x');
  });

  it('shows the overlay on a wanted drag and hides it on leave', () => {
    const { getByTestId, queryByTestId } = setup();
    fireEvent.dragOver(getByTestId('body'), { dataTransfer: transfer({ files: [pdf()] }) });
    expect(queryByTestId('global-drop-overlay')).not.toBeNull();
    fireEvent.dragLeave(document, { relatedTarget: null });
    expect(queryByTestId('global-drop-overlay')).toBeNull();
  });

  it('leaves a drop that a nested zone took (GDT-003)', () => {
    const { getByTestId } = render(
      <MemoryRouter>
        <GlobalDropTarget />
        <div data-testid="zone" onDrop={(e) => e.preventDefault()} />
      </MemoryRouter>
    );
    fireEvent.drop(getByTestId('zone'), { dataTransfer: transfer({ files: [pdf()] }) });
    expect(state().isOpen).toBe(false);
  });

  it('ignores drags that started inside the app (GDT-004)', () => {
    const { getByTestId } = setup();
    fireEvent.dragStart(getByTestId('body'));
    fireEvent.drop(getByTestId('body'), { dataTransfer: transfer({ uri: 'https://example.com/x' }) });
    expect(state().isOpen).toBe(false);
  });

  it('ignores drops while a dialog is open (GDT-005)', () => {
    const { getByTestId } = setup();
    const dialog = document.createElement('div');
    dialog.setAttribute('aria-modal', 'true');
    document.body.appendChild(dialog);
    fireEvent.drop(getByTestId('body'), { dataTransfer: transfer({ files: [pdf()] }) });
    expect(state().isOpen).toBe(false);
    fireEvent.paste(document.body, { clipboardData: { files: [], getData: () => 'some text' } });
    expect(state().isOpen).toBe(false);
  });

  it('pastes only outside editable fields (GDT-006)', () => {
    const { getByTestId } = setup();
    const clipboardData = { files: [], getData: () => 'Booking confirmation text' };
    getByTestId('field').focus();
    fireEvent.paste(getByTestId('field'), { clipboardData });
    expect(state().isOpen).toBe(false);

    (document.activeElement as HTMLElement).blur();
    fireEvent.paste(getByTestId('body'), { clipboardData });
    expect(state().isOpen).toBe(true);
    expect(state().prefill?.text).toBe('Booking confirmation text');
  });

  it('leaves images to the gallery on the Photos view (GDT-007)', () => {
    const { getByTestId } = setup('/trips/5?view=photos');
    fireEvent.drop(getByTestId('body'), { dataTransfer: transfer({ files: [png()] }) });
    expect(state().isOpen).toBe(false);
    // A PDF is not a photo, so it still goes to the sheet.
    fireEvent.drop(getByTestId('body'), { dataTransfer: transfer({ files: [pdf()] }) });
    expect(state().isOpen).toBe(true);
  });

  it('does nothing when signed out (GDT-008)', () => {
    useAuthStore.setState({ isAuthenticated: false });
    const { getByTestId } = setup();
    fireEvent.drop(getByTestId('body'), { dataTransfer: transfer({ files: [pdf()] }) });
    expect(state().isOpen).toBe(false);
  });
});
