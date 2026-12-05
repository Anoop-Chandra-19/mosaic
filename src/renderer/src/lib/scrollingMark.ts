import { useEffect } from 'react';

/*
 * While a box scrolls, it carries `data-scrolling`. Chromium doesn't update which element is
 * hovered while a box scrolls, and after a mouse wheel scroll it may not update it until the
 * pointer moves. Without the mark, the row that was under the pointer would stay highlighted
 * and then jump to the row that is under it now.
 *
 * The mark is removed `SETTLE_MS` after the box's last scroll event, but only once Chromium's
 * hover is on the element actually under the pointer. Until then, the mark is checked again
 * on each frame for `HOVER_WAIT_MS`, and after that on each pointer move.
 *
 * The `hover` variant in `index.css` leaves out everything inside a marked box, so hover
 * styles stay hidden while the mark is on. Code that reacts to the pointer uses
 * `runWhenPointerSettles` and `afterScrolling`.
 */

const SETTLE_MS = 150;
const HOVER_WAIT_MS = 500;

const settleTimers = new WeakMap<Element, number>();
const waitingCalls = new WeakMap<Element, Set<() => void>>();
/** Boxes that stopped scrolling while Chromium's hover was still out of date. */
const boxesWaitingForHover = new Set<Element>();
let pointer: { x: number; y: number } | null = null;
let hoverWaitEndsAt = 0;
let isCheckingEachFrame = false;

function findScrollingBox(element: Element): Element | null {
  return element.closest('[data-scrolling]');
}

/** Returns true while a box around `element` is scrolling. */
export function isScrolling(element: Element): boolean {
  return findScrollingBox(element) !== null;
}

/**
 * Calls `run` once the box scrolling around `element` stops, or straight away when none is
 * scrolling. Returns a function that cancels the call.
 */
export function afterScrolling(element: Element, run: () => void): () => void {
  const box = findScrollingBox(element);
  if (!box) {
    run();
    return () => {};
  }
  const calls = waitingCalls.get(box) ?? new Set();
  calls.add(run);
  waitingCalls.set(box, calls);
  return () => calls.delete(run);
}

/**
 * Calls `run` for a pointer that arrived over `element`. While a box around `element`
 * scrolls, the call waits until the scrolling stops, and runs only if the pointer is still
 * over `element` then. Returns a function that cancels a waiting call.
 */
export function runWhenPointerSettles(element: Element, run: () => void): () => void {
  if (!isScrolling(element)) {
    run();
    return () => {};
  }
  return afterScrolling(element, () => {
    if (element.matches(':hover')) run();
  });
}

/**
 * Returns true when Chromium's hover is on the element under the pointer, or when the
 * pointer's position is unknown. The element under the pointer must be hovered, and nothing
 * inside it may be: an out-of-date hover on a row also hovers the box around the row.
 */
function isHoverCurrent(): boolean {
  if (!pointer) return true;
  const under = document.elementFromPoint(pointer.x, pointer.y);
  return under === null || (under.matches(':hover') && under.querySelector(':hover') === null);
}

function removeMark(box: Element): void {
  box.removeAttribute('data-scrolling');
  boxesWaitingForHover.delete(box);
  const calls = waitingCalls.get(box);
  waitingCalls.delete(box);
  for (const run of calls ?? []) run();
}

function removeMarksIfHoverIsCurrent(): void {
  if (boxesWaitingForHover.size === 0 || !isHoverCurrent()) return;
  for (const box of [...boxesWaitingForHover]) removeMark(box);
}

function checkHoverEachFrame(): void {
  removeMarksIfHoverIsCurrent();
  if (boxesWaitingForHover.size > 0 && performance.now() < hoverWaitEndsAt) {
    requestAnimationFrame(checkHoverEachFrame);
  } else {
    isCheckingEachFrame = false;
  }
}

function settle(box: Element): void {
  settleTimers.delete(box);
  if (isHoverCurrent()) {
    removeMark(box);
    return;
  }
  boxesWaitingForHover.add(box);
  hoverWaitEndsAt = performance.now() + HOVER_WAIT_MS;
  if (!isCheckingEachFrame) {
    isCheckingEachFrame = true;
    requestAnimationFrame(checkHoverEachFrame);
  }
}

function handleScroll(event: Event): void {
  const box = event.target instanceof Document ? event.target.documentElement : event.target;
  if (!(box instanceof Element)) return;
  if (!box.hasAttribute('data-scrolling')) box.setAttribute('data-scrolling', '');
  boxesWaitingForHover.delete(box);
  window.clearTimeout(settleTimers.get(box));
  settleTimers.set(
    box,
    window.setTimeout(() => settle(box), SETTLE_MS)
  );
}

/** Chromium updates its hover before it sends a pointer move, so the move can remove marks. */
function handlePointerMove(event: PointerEvent): void {
  pointer = { x: event.clientX, y: event.clientY };
  removeMarksIfHoverIsCurrent();
}

function handleWheel(event: WheelEvent): void {
  pointer = { x: event.clientX, y: event.clientY };
}

function handlePointerLeave(): void {
  pointer = null;
  removeMarksIfHoverIsCurrent();
}

/** The app shell runs this hook once. */
export function useScrollingMark(): void {
  useEffect(() => {
    const root = document.documentElement;
    const listening = { capture: true, passive: true };
    window.addEventListener('scroll', handleScroll, listening);
    window.addEventListener('pointermove', handlePointerMove, listening);
    window.addEventListener('wheel', handleWheel, listening);
    root.addEventListener('pointerleave', handlePointerLeave);
    return () => {
      window.removeEventListener('scroll', handleScroll, listening);
      window.removeEventListener('pointermove', handlePointerMove, listening);
      window.removeEventListener('wheel', handleWheel, listening);
      root.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, []);
}
