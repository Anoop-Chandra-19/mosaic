import {
  useEffect,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  ArrowRightIcon,
  FileTextIcon,
  InfoIcon,
  LockIcon,
  SparkleIcon,
  DownloadSimpleIcon,
  XIcon,
} from '@phosphor-icons/react';
import { AppButton, Text, textVariantClasses } from '@/components/ui-kit';
import { MosaicMark } from '@/components/MosaicMark';

import { cn } from '@/lib/utils';
import { matchesAction, useShortcutLabel } from '@/stores/shortcutBindings';
import { createBlankResume } from '@/lib/resume/blankResume';
import { createDefaultResume } from '@shared/resume/defaultResume';
import { useOverlayStore } from '@/stores/overlayStore';
import { useTemplateStore } from '@/stores/templateStore';
import { useStartResume } from './useStartResume';

/*
 * The start panel offers the ways to start a resume: blank, from an import, or from a
 * sample. It sits over the workspace instead of in a modal, because the app behind it is
 * the real one, already empty. When Mosaic opens with no templates, the panel is the only
 * way forward. When it is opened from New template, it can be closed.
 */

interface StartPanelProps {
  /** True when there are templates to go back to, so the panel can be dismissed. */
  closable: boolean;
}

export function StartPanel({ closable }: StartPanelProps) {
  const [view, setView] = useState<'routes' | 'samples'>('routes');
  const first = useTemplateStore((s) => s.templates.length === 0);
  const closeSurface = useOverlayStore((s) => s.closeSurface);
  const close = () => closeSurface('start');
  const openDialog = useOverlayStore((s) => s.openDialog);
  const start = useStartResume();
  const newTemplateKeys = useShortcutLabel('newTemplate');

  const startBlank = () =>
    start(
      'Untitled resume',
      createBlankResume(),
      first
        ? 'Created “Untitled resume”, your first template. It saves as you type.'
        : 'Created “Untitled resume”'
    );

  const startFromSample = () =>
    start('Example resume', createDefaultResume(), 'Created “Example resume” from the sample');

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Pressing New template's keys here starts a blank resume.
      if (matchesAction(event, 'newTemplate')) {
        event.preventDefault();
        void startBlank();
      }
      if (event.key === 'Escape' && closable) close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    // The workspace stays visible, dimmed and blurred, behind the card.
    <div className="absolute inset-0 z-30 flex items-center justify-center overflow-auto bg-[color-mix(in_srgb,var(--background)_78%,transparent)] p-5 backdrop-blur-[3px]">
      <section
        aria-labelledby="start-title"
        className="max-h-full w-full max-w-140 overflow-auto rounded-[0.8125rem] border border-line-strong bg-pane px-6 pt-6 pb-3.5 shadow-overlay"
      >
        {view === 'routes' ? (
          <>
            <PanelHead
              mark={<MosaicMark size="md" />}
              title={first ? 'Start your first resume' : 'Start a new resume'}
              subtitle="Mosaic keeps everything on your computer. Your drafts and history never leave it."
              onClose={closable ? close : undefined}
            />
            <div className="flex flex-col gap-1.75" onKeyDown={moveFocusWithArrows}>
              <StartRoute
                icon={FileTextIcon}
                title="Blank resume"
                description="Experience, Education and Skills, all empty."
                hint={newTemplateKeys}
                onClick={() => void startBlank()}
                autoFocus
              />
              <StartRoute
                icon={DownloadSimpleIcon}
                title="Import what you have"
                description="Word, Markdown, plain text, or a Mosaic backup from another computer."
                onClick={() => openDialog({ kind: 'import', asNewOnly: true })}
              />
              <StartRoute
                icon={SparkleIcon}
                title="Start from a sample"
                description="A finished resume to edit instead of a blank page."
                onClick={() => setView('samples')}
              />
            </div>
            <PanelFoot icon={LockIcon}>
              No account, no sync. The AI assistant is off unless you choose to set it up.
            </PanelFoot>
          </>
        ) : (
          <>
            <PanelHead
              mark={<RouteIcon icon={SparkleIcon} />}
              title="Samples"
              subtitle="Pick one and it opens as a new template, fully editable."
              onClose={closable ? close : undefined}
            />
            <div className="grid grid-cols-2 gap-2.5" onKeyDown={moveFocusWithArrows}>
              <AppButton
                variant="option"
                size="xs"
                shape="card"
                data-start-option
                onClick={() => void startFromSample()}
                onPointerMove={focusOnPointer}
                className="flex-col justify-center gap-2.25 font-control text-ink-soft"
                autoFocus
              >
                <SlotPaper />
                Example resume
              </AppButton>
              <div className={SLOT}>
                <SlotPaper />
                More coming
              </div>
            </div>
            <PanelFoot
              icon={InfoIcon}
              action={
                <AppButton variant="outline" size="xs" onClick={() => setView('routes')}>
                  Back
                </AppButton>
              }
            >
              One sample so far. More are being written.
            </PanelFoot>
          </>
        )}
      </section>
    </div>
  );
}

function PanelHead({
  mark,
  title,
  subtitle,
  onClose,
}: {
  mark: ReactNode;
  title: string;
  subtitle: string;
  onClose?: () => void;
}) {
  return (
    <div className="mb-5 flex items-start gap-3.5">
      <div className="mt-0.5 shrink-0">{mark}</div>
      <div className="min-w-0 flex-1">
        <Text as="h1" id="start-title" variant="heading" className="mb-1.25 block">
          {title}
        </Text>
        <Text as="p" variant="secondary" className="text-pretty">
          {subtitle}
        </Text>
      </div>
      {onClose && (
        <AppButton variant="ghost" size="sm" shape="square" onClick={onClose} aria-label="Close">
          <XIcon className="size-4" />
        </AppButton>
      )}
    </div>
  );
}

interface PanelFootProps {
  icon: typeof LockIcon;
  /** This is a button at the right end of the foot. */
  action?: ReactNode;
  children: ReactNode;
}

function PanelFoot({ icon: Icon, action, children }: PanelFootProps) {
  return (
    <div className="mt-4 flex items-center gap-1.75 border-t border-line pt-3 text-ink-faint">
      <Icon className="size-3 shrink-0" />
      <Text variant="secondary" className="text-ink-faint">
        {children}
      </Text>
      {action && <div className="ml-auto">{action}</div>}
    </div>
  );
}

/** Shows a route's icon. The icon turns amber while its route has focus. */
function RouteIcon({ icon: Icon }: { icon: typeof LockIcon }) {
  return (
    <span
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-[0.5625rem] border border-line-strong bg-line text-ink-soft transition-colors',
        'group-focus/route:border-amber-line group-focus/route:bg-amber-soft group-focus/route:text-amber'
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}

interface StartRouteProps {
  icon: typeof LockIcon;
  title: string;
  description: string;
  hint?: string;
  autoFocus?: boolean;
  onClick: () => void;
}

/**
 * Shows a sample that is still to come: an option's shape with a dashed outline and nothing
 * to press.
 */
const SLOT = cn(
  textVariantClasses('secondary'),
  'flex flex-col items-center gap-2.25 rounded-[0.5625rem] border border-dashed border-line-heavy p-3 text-ink-faint'
);

/**
 * The panel has one highlight, as a menu does: the amber edge marks the focused option,
 * which is the one Enter picks. Moving the pointer over an option focuses it, and the arrow
 * keys also move focus (`moveFocusWithArrows`), so hover and keyboard never disagree. Only a
 * real pointer move counts. The browser also reports a move when the layout shifts under a
 * pointer that isn't moving, and that move must not take the focus the panel opened with.
 */
const focusOnPointer = (event: ReactPointerEvent<HTMLButtonElement>) => {
  const hasMoved = event.movementX !== 0 || event.movementY !== 0;
  if (hasMoved && document.activeElement !== event.currentTarget) {
    event.currentTarget.focus({ preventScroll: true });
  }
};

/**
 * Up/Down and Left/Right move between a group's options and wrap around at the ends. Home and
 * End jump to the first and last option.
 */
function moveFocusWithArrows(event: ReactKeyboardEvent<HTMLElement>) {
  const options = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-start-option]'),
  ];
  const at = options.indexOf(document.activeElement as HTMLButtonElement);
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
  let next: number | undefined;
  if (step !== undefined) next = (at + step + options.length) % options.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = options.length - 1;
  if (next === undefined || options.length === 0) return;
  event.preventDefault();
  options[next].focus();
}

function StartRoute({ icon, title, description, hint, autoFocus, onClick }: StartRouteProps) {
  return (
    <AppButton
      variant="option"
      shape="card"
      data-start-option
      onClick={onClick}
      onPointerMove={focusOnPointer}
      autoFocus={autoFocus}
      className="group/route w-full gap-3 px-3.25"
    >
      <RouteIcon icon={icon} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Text variant="strong">{title}</Text>
        <Text variant="secondary">{description}</Text>
      </span>
      {hint && (
        <Text
          as="kbd"
          variant="caption"
          className="shrink-0 rounded-[0.3125rem] border border-line-strong px-1.25 py-0.5"
        >
          {hint}
        </Text>
      )}
      <ArrowRightIcon className="size-3.5 shrink-0 text-ink-faint" />
    </AppButton>
  );
}

/** Draws a placeholder page, with ruled lines where a resume's text would be. */
function SlotPaper() {
  return (
    <span
      aria-hidden
      className="block h-26 w-full rounded-[0.1875rem] border border-line-strong bg-[repeating-linear-gradient(var(--line)_0_0.4375rem,transparent_0.4375rem_0.5625rem)]"
    />
  );
}
