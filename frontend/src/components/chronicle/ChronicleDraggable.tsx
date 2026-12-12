import { useDraggable } from '@dnd-kit/core';
import type { ReactNode } from 'react';
import type { ChronicleBlock } from '../../utils/dayChronicle';

export interface ChronicleDragData {
  source: 'triage' | 'stream';
  block: ChronicleBlock;
  fromDay: string | null;
}

interface ChronicleDraggableProps {
  id: string;
  data: ChronicleDragData;
  disabled?: boolean;
  children: ReactNode;
}

/**
 * Lightweight `@dnd-kit/core` wrapper for draggable Chronicle items (in the Triage tray
 * or the Plan-phase day stream). When `disabled` is true, renders children untouched so
 * click/keyboard interactions have zero overhead.
 */
export default function ChronicleDraggable({
  id,
  data,
  disabled = false,
  children,
}: ChronicleDraggableProps) {
  const { listeners, setNodeRef, isDragging } = useDraggable({
    id,
    data,
    disabled,
  });

  return (
    <div
      ref={disabled ? undefined : setNodeRef}
      {...(disabled ? {} : listeners)}
      className={disabled ? undefined : isDragging ? 'opacity-40 cursor-grabbing' : 'cursor-grab'}
    >
      {children}
    </div>
  );
}
