import { useState, type ReactNode } from 'react';
import { prefersReducedMotion } from '@/lib/motion/motionTiming';
import { cn } from '@/lib/utils';

interface FoldProps {
  isOpen: boolean;
  /** The ID the trigger's `aria-controls` points to. */
  id?: string;
  className?: string;
  children: ReactNode;
}

/**
 * A fold eases between no height and its full height, and is removed from the page once it
 * has closed. Its clipping leaves room for a field's focus ring and a row's hover fill. The
 * editor's sections and entries use it, and so do the history's folds of old snapshots.
 *
 * The fold is a flow root, so its content's top margin stays inside it and eases with it.
 * Clipping alone does not hold margins in, so a margin would show outside the closed fold
 * and disappear in one frame when the fold is removed.
 *
 * It uses plain CSS rather than Radix's collapsible content, which measures itself as it
 * mounts. A long resume mounts dozens of folds at once, and each measurement forced a layout
 * of its own. A fold that mounts open doesn't ease in; one opened later grows from nothing.
 */
export function Fold({ isOpen, id, className, children }: FoldProps) {
  const [shownOpen, setShownOpen] = useState(isOpen);
  const [hasToggled, setHasToggled] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  if (isOpen !== shownOpen) {
    setShownOpen(isOpen);
    setHasToggled(true);
    setIsClosing(!isOpen && !prefersReducedMotion());
  }
  if (!isOpen && !isClosing) return null;

  const finishClosing = (event: { target: EventTarget; currentTarget: EventTarget }) => {
    if (event.target === event.currentTarget && !isOpen) setIsClosing(false);
  };
  return (
    <div
      id={id}
      data-state={isOpen ? 'open' : 'closed'}
      inert={!isOpen}
      onTransitionEnd={finishClosing}
      onTransitionCancel={finishClosing}
      className={cn(
        'flow-root overflow-clip [overflow-clip-margin:0.375rem] [interpolate-size:allow-keywords] transition-[height] duration-200 ease-settle motion-reduce:transition-none',
        isOpen ? 'h-auto' : 'h-0',
        hasToggled && 'starting:h-0',
        className
      )}
    >
      {children}
    </div>
  );
}
