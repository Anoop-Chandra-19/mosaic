import type { ComponentProps } from 'react';
import { hasCustomTitleBar } from '@shared/window/hasCustomTitleBar';
import { cn } from '@/lib/utils';

/*
 * The bar across the top of the window: the top bar, or the suggestion review's bar while
 * the review is open. On Windows and macOS it replaces the system title bar, so it drags the
 * window and leaves room for the window buttons.
 */

/**
 * Padding that keeps the content clear of the window buttons, plus the bar's own padding.
 * The `titlebar-area-*` variables give the free space between the buttons; without a custom
 * title bar they are unset and the fallbacks leave only the bar's own padding.
 */
const WINDOW_BUTTONS_SPACE_CLASSES =
  'ps-[calc(env(titlebar-area-x,0px)_+_0.75rem)] pe-[calc(100vw_-_env(titlebar-area-x,0px)_-_env(titlebar-area-width,100vw)_+_0.625rem)]';

/** Dragging the bar moves the window; its buttons, links and fields still take clicks. */
const WINDOW_DRAG_CLASSES =
  '[-webkit-app-region:drag] [&_:is(a,button,input,select,textarea,[role=button],[role=radio],[role=tab],[tabindex])]:[-webkit-app-region:no-drag]';

export function TitleBar({ className, ...props }: ComponentProps<'header'>) {
  return (
    <header
      className={cn(
        'min-h-[3.125rem] shrink-0 border-b border-line bg-background',
        WINDOW_BUTTONS_SPACE_CLASSES,
        hasCustomTitleBar(window.mosaic.platform) && WINDOW_DRAG_CLASSES,
        className
      )}
      {...props}
    />
  );
}
