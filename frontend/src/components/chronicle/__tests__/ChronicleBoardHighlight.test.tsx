import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import ChronicleBoardView, { type ChronicleBoardViewProps } from '../ChronicleBoardView';
import type { ChronicleDragData } from '../ChronicleDraggable';
import { testBlock } from './chronicleTestBlocks';

// Every droppable reports the pointer over it, so only the highlight rules decide what lights up.
vi.mock('@dnd-kit/core', () => ({
  useDroppable: () => ({ setNodeRef: () => {}, isOver: true }),
  useDraggable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: () => {},
    isDragging: false,
    transform: null,
  }),
}));

vi.mock('../../../hooks/useUnits', () => ({
  useUnits: () => ({ formatTemperature: (v: number) => `${v}°`, formatDistance: (km: number) => `${km} km` }),
}));

const day = '2026-10-14';
const lit = (el: HTMLElement) => el.className.includes('ring-2');

function renderBoard(activeDrag: ChronicleDragData | null) {
  const props: ChronicleBoardViewProps = {
    days: [day],
    blocksByDay: new Map(),
    overlapsByDay: new Map(),
    unscheduled: [],
    summaries: new Map(),
    weatherByDay: {},
    todayKey: null,
    selectedBlock: null,
    displayCurrency: 'USD',
    canEdit: true,
    dragEnabled: true,
    getDayLabel: () => 'Day 1',
    getDayAddLabel: () => 'Add to Day 1',
    onInspectBlock: vi.fn(),
    onOpenDay: vi.fn(),
    onAddToDay: vi.fn(),
    onAddNoDay: vi.fn(),
    activeDrag,
  };
  render(<ChronicleBoardView {...props} />);
  return { triage: screen.getByTestId('board-column-triage'), column: screen.getByTestId(`board-column-${day}`) };
}

describe('Board highlighting', () => {
  it('lights Triage for a scheduled activity dragged from a day', () => {
    const { triage } = renderBoard({ source: 'stream', block: testBlock('activity-1'), fromDay: day });
    expect(lit(triage)).toBe(true);
  });

  it('does not light Triage for a flight-like kind it refuses, but keeps it a drop target', () => {
    const { triage } = renderBoard({ source: 'stream', block: testBlock('lodging-1'), fromDay: day });
    expect(lit(triage)).toBe(false);
  });

  it('does not light Triage for an item already there', () => {
    const { triage } = renderBoard({ source: 'triage', block: testBlock('activity-2'), fromDay: null });
    expect(lit(triage)).toBe(false);
  });

  it('does not light a day for its own item, but does for an item from elsewhere', () => {
    expect(lit(renderBoard({ source: 'stream', block: testBlock('activity-1'), fromDay: day }).column)).toBe(false);
    document.body.innerHTML = '';
    expect(lit(renderBoard({ source: 'triage', block: testBlock('activity-2'), fromDay: null }).column)).toBe(true);
  });
});
