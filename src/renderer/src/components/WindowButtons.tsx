import { useEffect, useState, useSyncExternalStore } from 'react';
import { CopyIcon, MinusIcon, SquareIcon, XIcon, type Icon } from '@phosphor-icons/react';
import type { WindowButton } from '@shared/window/windowButtonLayout';
import { AppButton } from '@/components/kit/AppButton';
import { appService } from '@/lib/services/appService';
import { cn } from '@/lib/utils';

/*
 * Minimise, maximise and close, drawn into the top bar on Linux (`app-buttons`), on the side
 * and in the order the desktop uses. They are the bar's usual ghost buttons, with a divider
 * between them and the app's controls. On hover, Close gets a soft red fill and a red icon,
 * like the app's other destructive icon buttons. While the window is not focused the icons
 * are dimmed, but a hovered button still shows at full strength.
 */

interface ButtonLook {
  label: string;
  icon: Icon;
  press: () => void;
  className?: string;
}

const CLOSE_CLASSES = 'hover:bg-del-soft hover:text-del active:bg-del-line active:text-del';

function describeButton(button: WindowButton, isMaximized: boolean): ButtonLook {
  const looks: Record<WindowButton, ButtonLook> = {
    minimize: { label: 'Minimise', icon: MinusIcon, press: appService.minimizeWindow },
    maximize: isMaximized
      ? { label: 'Restore', icon: CopyIcon, press: appService.toggleMaximizeWindow }
      : { label: 'Maximise', icon: SquareIcon, press: appService.toggleMaximizeWindow },
    close: {
      label: 'Close',
      icon: XIcon,
      press: appService.closeWindow,
      className: CLOSE_CLASSES,
    },
  };
  return looks[button];
}

/**
 * While the window is maximised, the outermost button's click area extends to the screen's
 * side and top edges, so a click in the corner still reaches it. The extra area is invisible.
 */
const CORNER_HIT_AREA_CLASSES = {
  left: "relative after:absolute after:inset-y-[-0.625rem] after:right-0 after:-left-2 after:content-[''] after:[-webkit-app-region:no-drag]",
  right:
    "relative after:absolute after:inset-y-[-0.625rem] after:-right-2 after:left-0 after:content-[''] after:[-webkit-app-region:no-drag]",
} as const;

/** Draws the window buttons on one side of the bar, or nothing when that side has none. */
export function WindowButtons({ side }: { side: 'left' | 'right' }) {
  if (window.mosaic.windowFrame !== 'app-buttons') return null;
  const buttons = window.mosaic.windowButtonLayout[side];
  if (buttons.length === 0) return null;
  return <WindowButtonGroup side={side} buttons={buttons} />;
}

function WindowButtonGroup({ side, buttons }: { side: 'left' | 'right'; buttons: WindowButton[] }) {
  const isMaximized = useIsWindowMaximized();
  const isFocused = useIsWindowFocused();
  const outermost = side === 'left' ? buttons[0] : buttons[buttons.length - 1];
  const divider = <span aria-hidden className="mx-1.5 h-4.5 w-px shrink-0 bg-line-strong" />;
  return (
    <div className="flex shrink-0 items-center">
      {side === 'right' && divider}
      <div role="group" aria-label="Window" className="flex items-center gap-0.5">
        {buttons.map((button) => {
          const look = describeButton(button, isMaximized);
          return (
            <AppButton
              key={button}
              variant="ghost"
              size="sm"
              shape="square"
              aria-label={look.label}
              title={look.label}
              onClick={look.press}
              className={cn(
                'active:bg-line-strong',
                !isFocused && 'text-ink-faint',
                look.className,
                isMaximized && button === outermost && CORNER_HIT_AREA_CLASSES[side]
              )}
            >
              <look.icon className="size-3.5" />
            </AppButton>
          );
        })}
      </div>
      {side === 'left' && divider}
    </div>
  );
}

function useIsWindowMaximized(): boolean {
  const [isMaximized, setIsMaximized] = useState(false);
  useEffect(() => {
    let isCurrent = true;
    const stopListening = appService.onWindowMaximizedChange(setIsMaximized);
    void appService.isWindowMaximized().then((answer) => {
      if (isCurrent) setIsMaximized(answer);
    });
    return () => {
      isCurrent = false;
      stopListening();
    };
  }, []);
  return isMaximized;
}

function subscribeToWindowFocus(onChange: () => void): () => void {
  window.addEventListener('focus', onChange);
  window.addEventListener('blur', onChange);
  return () => {
    window.removeEventListener('focus', onChange);
    window.removeEventListener('blur', onChange);
  };
}

/** Returns whether the window has the desktop's focus. */
function useIsWindowFocused(): boolean {
  return useSyncExternalStore(subscribeToWindowFocus, () => document.hasFocus());
}
