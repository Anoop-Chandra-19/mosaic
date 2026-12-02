import { MOTION_EASE, MOTION_MS, prefersReducedMotion } from './motionTiming';

/** Whether something inside the box is already animating its height, such as a fold opening. */
function isGrowingOnItsOwn(box: HTMLElement): boolean {
  return box
    .getAnimations({ subtree: true })
    .some(
      (animation) =>
        animation.playState === 'running' &&
        animation.effect instanceof KeyframeEffect &&
        animation.effect.getKeyframes().some((frame) => 'height' in frame)
    );
}

interface Watch {
  observer: ResizeObserver;
  easing: Animation | null;
  /** How many ref callbacks hold this watch. A component may detach and reattach its ref while it renders. */
  holders: number;
}

/**
 * One watch for each box, kept when its ref is reattached. A new watch would first measure
 * the box after the change it should ease, so that change would not ease.
 */
const watches = new WeakMap<HTMLElement, Watch>();

function watchHeight(box: HTMLElement): Watch {
  let shownPx = box.offsetHeight;
  const watch: Watch = { observer: undefined!, easing: null, holders: 0 };
  watch.observer = new ResizeObserver(() => {
    const fromPx = shownPx;
    const toPx = box.offsetHeight;
    shownPx = toPx;
    if (Math.abs(toPx - fromPx) < 2 || prefersReducedMotion() || isGrowingOnItsOwn(box)) {
      return;
    }
    const easing = box.animate([{ height: `${fromPx}px` }, { height: `${toPx}px` }], {
      duration: MOTION_MS.height,
      easing: MOTION_EASE,
    });
    // The easing changes the box's size in this same frame, which makes the browser warn
    // that it could not report a resize. So the box is not watched while it eases. When
    // watching starts again, the observer reports the box's size right away, so a change
    // made during the easing still eases, starting from where this easing ended.
    watch.observer.unobserve(box);
    watch.easing = easing;
    const settle = () => {
      if (watch.easing !== easing) return;
      watch.easing = null;
      if (watch.holders > 0) watch.observer.observe(box);
    };
    easing.addEventListener('finish', settle);
    easing.addEventListener('cancel', settle);
  });
  watch.observer.observe(box);
  return watch;
}

/**
 * A ref callback for a box whose height follows its content, such as a dialog. When the
 * content changes the box's height, the box eases from the old height to the new one
 * instead of jumping. If something inside already animates its height, like a fold, the
 * change is left to that animation. Nothing waits for the easing, so it never delays input.
 */
export function easeHeightChanges(box: HTMLElement | null) {
  if (!box) return;
  let watch = watches.get(box);
  if (!watch) {
    watch = watchHeight(box);
    watches.set(box, watch);
  }
  watch.holders++;
  const held = watch;

  return () => {
    held.holders--;
    // When a ref is reattached, the new attachment runs right after the detachment, before
    // this check, so a reattached box keeps its watch.
    queueMicrotask(() => {
      if (held.holders > 0) return;
      held.observer.disconnect();
      held.easing?.cancel();
      watches.delete(box);
    });
  };
}
