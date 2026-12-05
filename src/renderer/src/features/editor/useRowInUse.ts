import { useRef, useState, type FocusEvent, type PointerEvent } from 'react';
import { runWhenPointerSettles } from '@/lib/scrollingMark';

/**
 * Returns whether an editor row is in use: the pointer or focus is in it, or `isHeld` is
 * true (its menu is showing, or it is being dragged). A row mounts its grip and menu only
 * while it is in use. At rest they are invisible anyway, and on a long resume they were most
 * of what the editor mounted.
 *
 * While the editor scrolls, rows move under a pointer that is standing still. Mounting every
 * row that passed under it made scrolling stutter, so a row the pointer reaches while the
 * editor scrolls waits until the scrolling stops. If the pointer is still over it then, the
 * row is in use. Moving the pointer over a row always counts.
 */
export function useRowInUse(isHeld: boolean) {
  const [isPointerIn, setIsPointerIn] = useState(false);
  const [isFocusIn, setIsFocusIn] = useState(false);
  const cancelWait = useRef<(() => void) | null>(null);

  const stopWaiting = () => {
    cancelWait.current?.();
    cancelWait.current = null;
  };

  return {
    isInUse: isPointerIn || isFocusIn || isHeld,
    rowProps: {
      onPointerEnter: (event: PointerEvent) => {
        stopWaiting();
        cancelWait.current = runWhenPointerSettles(event.currentTarget, () => setIsPointerIn(true));
      },
      onPointerMove: () => setIsPointerIn(true),
      onPointerLeave: () => {
        stopWaiting();
        setIsPointerIn(false);
      },
      onFocus: () => setIsFocusIn(true),
      onBlur: (event: FocusEvent) => {
        const next = event.relatedTarget;
        if (!(next instanceof Node) || !event.currentTarget.contains(next)) setIsFocusIn(false);
      },
    },
  };
}
