import { describe, expect, it } from 'vitest';
import type { CollisionDescriptor } from '@dnd-kit/core';
import { boardCollisionDetection, BOARD_SCROLLER_ATTRIBUTE, BOARD_TRIAGE_DROP_ID } from '../boardCollision';

type Box = { left: number; top: number; width: number; height: number };

function withRect(el: HTMLElement, box: Box) {
  el.getBoundingClientRect = () =>
    ({
      ...box,
      right: box.left + box.width,
      bottom: box.top + box.height,
      x: box.left,
      y: box.top,
      toJSON: () => ({}),
    }) as DOMRect;
  return el;
}

function container(id: string, node: HTMLElement, disabled = false) {
  return { id, node: { current: node }, disabled, data: { current: {} }, rect: { current: null }, key: id };
}

function setup() {
  const scroller = withRect(document.createElement('div'), { left: 0, top: 0, width: 600, height: 400 });
  scroller.setAttribute(BOARD_SCROLLER_ATTRIBUTE, '');
  // Scrolled sideways: day 1 sits (hidden) under the sticky Triage column; day 2 is a plain column.
  const triage = withRect(document.createElement('section'), { left: 0, top: 0, width: 276, height: 400 });
  const hiddenDay = withRect(document.createElement('section'), { left: -100, top: 0, width: 284, height: 400 });
  const plainDay = withRect(document.createElement('section'), { left: 300, top: 0, width: 284, height: 400 });
  for (const el of [triage, hiddenDay, plainDay]) scroller.appendChild(el);
  document.body.appendChild(scroller);
  const containers = [
    container('board-day:d1', hiddenDay),
    container(BOARD_TRIAGE_DROP_ID, triage),
    container('board-day:d2', plainDay),
  ];
  return { scroller, containers };
}

function detect(
  containers: ReturnType<typeof container>[],
  pointer: { x: number; y: number } | null,
  droppableRects = new Map()
): CollisionDescriptor[] {
  return boardCollisionDetection({
    active: { id: 'drag', data: { current: {} }, rect: { current: { initial: null, translated: null } } },
    collisionRect: { left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10 },
    droppableRects,
    droppableContainers: containers,
    pointerCoordinates: pointer,
  } as never) as CollisionDescriptor[];
}

describe('boardCollisionDetection', () => {
  it('lets Triage win over a day hidden beneath it', () => {
    const { containers } = setup();
    expect(detect(containers, { x: 50, y: 100 }).map((c) => c.id)).toEqual([BOARD_TRIAGE_DROP_ID]);
  });

  it('picks the plain day under the pointer, with the container in data', () => {
    const { containers } = setup();
    const result = detect(containers, { x: 400, y: 100 });
    expect(result.map((c) => c.id)).toEqual(['board-day:d2']);
    expect(result[0].data?.droppableContainer).toBe(containers[2]);
  });

  it('finds nothing in the gap between columns', () => {
    const { containers } = setup();
    expect(detect(containers, { x: 288, y: 100 })).toEqual([]);
  });

  it('ignores a pointer outside the visible scroller', () => {
    const { containers } = setup();
    expect(detect(containers, { x: 400, y: 450 })).toEqual([]);
    expect(detect(containers, { x: 700, y: 100 })).toEqual([]);
  });

  it('ignores stale measured rects', () => {
    const { containers } = setup();
    // The measured rects still put the hidden day where it was before scrolling.
    const stale = new Map([
      ['board-day:d2', { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }],
    ]);
    expect(detect(containers, { x: 400, y: 100 }, stale).map((c) => c.id)).toEqual(['board-day:d2']);
    expect(detect(containers, { x: 50, y: 50 }, stale).map((c) => c.id)).toEqual([BOARD_TRIAGE_DROP_ID]);
  });

  it('skips disabled droppables', () => {
    const { containers } = setup();
    containers[1] = { ...containers[1], disabled: true };
    expect(detect(containers, { x: 50, y: 100 }).map((c) => c.id)).toEqual(['board-day:d1']);
  });

  it('falls back to measured rect intersection when there is no pointer', () => {
    const { containers } = setup();
    const rects = new Map([
      ['board-day:d2', { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }],
    ]);
    const result = detect(containers, null, rects);
    expect(result.map((c) => c.id)).toEqual(['board-day:d2']);
  });
});
