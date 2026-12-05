import type { ComponentProps } from 'react';
import type { WindowFrame } from '@shared/window/windowFrame';
import { cn } from '@/lib/utils';

/*
 * The bar across the top of the window: the top bar, or the suggestion review's bar while
 * the review is open. Unless the desktop draws its own title bar (`system-title-bar`), it is
 * the window's title bar: it drags the window and makes room for the window buttons. On
 * Windows and macOS the system's buttons sit on top of it; on Linux the bars draw
 * `WindowButtons` at their ends.
 *
 * It is the `titlebar` container. The bars' contents use container queries on it to shrink
 * or hide as the window narrows.
 */

/**
 * Padding that keeps the content clear of the window buttons, plus the bar's own padding.
 * The `titlebar-area-*` variables give the free space between the system's buttons; where
 * the system draws none they are unset, and the fallbacks leave only the bar's own padding.
 */
const WINDOW_BUTTONS_SPACE_CLASSES =
  'ps-[calc(env(titlebar-area-x,0px)_+_0.75rem)] pe-[calc(100vw_-_env(titlebar-area-x,0px)_-_env(titlebar-area-width,100vw)_+_0.625rem)]';

/**
 * On a side with Mosaic's own window buttons, the padding is smaller, so the outermost button
 * sits near the window's corner.
 */
const DRAWN_BUTTONS_PADDING_CLASSES = { left: 'ps-2', right: 'pe-2' } as const;

/** Dragging the bar moves the window; its buttons, links and fields still take clicks. */
const WINDOW_DRAG_CLASSES =
  '[-webkit-app-region:drag] [&_:is(a,button,input,select,textarea,[role=button],[role=radio],[role=tab],[tabindex])]:[-webkit-app-region:no-drag]';

const IS_TITLE_BAR: Record<WindowFrame, boolean> = {
  'system-title-bar': false,
  'system-buttons': true,
  'app-buttons': true,
};

export function TitleBar({ className, ...props }: ComponentProps<'header'>) {
  const frame = window.mosaic.windowFrame;
  const drawnButtons = window.mosaic.windowButtonLayout;
  const hasDrawnButtons = frame === 'app-buttons';
  return (
    <header
      className={cn(
        '@container/titlebar min-h-[3.125rem] shrink-0 border-b border-line bg-background',
        WINDOW_BUTTONS_SPACE_CLASSES,
        hasDrawnButtons && drawnButtons.left.length > 0 && DRAWN_BUTTONS_PADDING_CLASSES.left,
        hasDrawnButtons && drawnButtons.right.length > 0 && DRAWN_BUTTONS_PADDING_CLASSES.right,
        IS_TITLE_BAR[frame] && WINDOW_DRAG_CLASSES,
        className
      )}
      {...props}
    />
  );
}
