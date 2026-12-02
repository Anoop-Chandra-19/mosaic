import { MOTION_EASE, MOTION_EASE_IN, MOTION_MS, prefersReducedMotion } from './motionTiming';

export type PresencePhase = 'enter' | 'exit';
export interface PresenceFrame extends Keyframe {
  opacity: string;
  transform: string;
}
export type PresenceFrames = ReadonlyMap<Element, PresenceFrame>;
export type PresenceMotion = (
  element: HTMLElement,
  phase: PresencePhase,
  from?: PresenceFrames
) => Animation | Animation[] | null;

export function readPresenceFrame(element: HTMLElement): PresenceFrame {
  const style = getComputedStyle(element);
  return { opacity: style.opacity, transform: style.transform };
}

/**
 * A box pops into place and leaves along the same path. An interrupted motion continues
 * from the frame the box is showing.
 */
export const pop: PresenceMotion = (element, phase, from) => {
  if (prefersReducedMotion()) return null;
  const resting = readPresenceFrame(element);
  const offsetPx = parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.375;
  const baseTransform = resting.transform === 'none' ? '' : ` ${resting.transform}`;
  const hidden = {
    opacity: '0',
    transform: `translateY(${offsetPx}px) scale(0.98)${baseTransform}`,
  };
  const isEntering = phase === 'enter';
  const animation = element.animate(
    [from?.get(element) ?? (isEntering ? hidden : resting), isEntering ? resting : hidden],
    {
      duration: isEntering ? MOTION_MS.presenceEnter : MOTION_MS.presenceExit,
      easing: isEntering ? MOTION_EASE : MOTION_EASE_IN,
      fill: 'both',
    }
  );
  animation.id = `presence-${phase}`;
  return animation;
};

/**
 * For a box that arrives with its own CSS. When it leaves, its height, padding and borders
 * shrink to nothing while the content below moves up. The box must clip its overflow. The
 * borders shrink too, because a border would otherwise stay until the box is removed, and
 * the content below would jump at the end.
 */
export const foldAway: PresenceMotion = (element, phase) => {
  if (phase === 'enter' || prefersReducedMotion()) return null;
  const style = getComputedStyle(element);
  const animation = element.animate(
    [
      {
        height: style.height,
        paddingTop: style.paddingTop,
        paddingBottom: style.paddingBottom,
        borderTopWidth: style.borderTopWidth,
        borderBottomWidth: style.borderBottomWidth,
      },
      {
        height: '0px',
        paddingTop: '0px',
        paddingBottom: '0px',
        borderTopWidth: '0px',
        borderBottomWidth: '0px',
      },
    ],
    { duration: MOTION_MS.foldAway, easing: MOTION_EASE, fill: 'both' }
  );
  animation.id = 'presence-exit';
  return animation;
};

/** A layer over its panel slides a short way in from the start edge, and leaves the same way. */
export const coverFromStart: PresenceMotion = (element, phase, from) => {
  if (prefersReducedMotion()) return null;
  const isEntering = phase === 'enter';
  const hidden = { opacity: '0', transform: 'translateX(-0.875rem)' };
  const resting = { opacity: '1', transform: 'none' };
  const animation = element.animate(
    [from?.get(element) ?? (isEntering ? hidden : resting), isEntering ? resting : hidden],
    {
      duration: isEntering ? MOTION_MS.presenceEnter : MOTION_MS.coverExit,
      easing: isEntering ? MOTION_EASE : MOTION_EASE_IN,
      fill: 'both',
    }
  );
  animation.id = `presence-${phase}`;
  return animation;
};

/** A notice fades in and out without moving the controls around it. */
export const fade: PresenceMotion = (element, phase, from) => {
  if (prefersReducedMotion()) return null;
  const resting = readPresenceFrame(element);
  const isEntering = phase === 'enter';
  const animation = element.animate(
    [
      { opacity: from?.get(element)?.opacity ?? (isEntering ? '0' : resting.opacity) },
      { opacity: isEntering ? resting.opacity : '0' },
    ],
    {
      duration: isEntering ? MOTION_MS.presenceEnter : MOTION_MS.presenceExit,
      easing: isEntering ? MOTION_EASE : MOTION_EASE_IN,
      fill: 'both',
    }
  );
  animation.id = `presence-${phase}`;
  return animation;
};
