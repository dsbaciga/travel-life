import { rectIntersection, type ClientRect, type Collision, type CollisionDetection } from '@dnd-kit/core';

/** Droppable id of the pinned "No day yet" column. */
export const BOARD_TRIAGE_DROP_ID = 'board-triage-drop';

/** Marks the board's horizontal scroller, so a pointer outside what is visible can be ignored. */
export const BOARD_SCROLLER_ATTRIBUTE = 'data-board-scroller';

function contains(rect: Pick<ClientRect, 'left' | 'right' | 'top' | 'bottom'>, x: number, y: number): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

/**
 * Collision detection for the Board. dnd-kit shifts each measured rect by the scroll of its
 * ancestors, but the Triage column is sticky and does not move with the scroll, so once the board
 * is scrolled sideways the measured rects put Triage over the wrong day. This reads each
 * droppable's live rect instead and lets Triage win wherever it covers a day.
 */
export const boardCollisionDetection: CollisionDetection = (args) => {
  const { pointerCoordinates, droppableContainers } = args;
  // No pointer (keyboard drag): the measured rects are all there is.
  if (!pointerCoordinates) return rectIntersection(args);

  const { x, y } = pointerCoordinates;
  const hits: { collision: Collision; area: number }[] = [];

  for (const container of droppableContainers) {
    if (container.disabled) continue;
    const node = container.node.current;
    if (!node) continue;

    const scroller = node.closest(`[${BOARD_SCROLLER_ATTRIBUTE}]`);
    if (scroller && !contains(scroller.getBoundingClientRect(), x, y)) continue;

    const rect = node.getBoundingClientRect();
    if (!contains(rect, x, y)) continue;

    hits.push({
      collision: { id: container.id, data: { droppableContainer: container, value: 0 } },
      area: rect.width * rect.height,
    });
  }

  const triage = hits.find((hit) => hit.collision.id === BOARD_TRIAGE_DROP_ID);
  if (triage) return [triage.collision];
  return hits.sort((a, b) => a.area - b.area).map((hit) => hit.collision);
};
