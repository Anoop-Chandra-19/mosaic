import type { ComponentProps } from 'react';
import { XIcon } from '@phosphor-icons/react';
import { Dialog } from 'radix-ui';
import { AppButton } from './AppButton';
import { cn } from '@/lib/utils';

/*
 * Mosaic's dialog, the design's `.modal` over its dimmed `.scrim`. A plain dialog is
 * padded, with a close button in its corner; the larger ones (Settings, Export, Import) pass
 * `showCloseButton={false}` and no padding, and draw `DialogFrame`'s bars instead. Built on
 * Radix directly: shadcn's dialog fixes its own overlay and draws a plain close button.
 *
 * It appears at once, since it was opened to be used, and only its exit fades. The scrim
 * isn't blurred: a backdrop blur stalls the first dialog while the GPU compiles its shader,
 * and costs every frame of the fade after.
 */

export const AppDialog = Dialog.Root;

/** Centered; or near the top, for a dialog whose height changes as it is used (a palette). */
const PLACEMENT_CLASSES = {
  center: 'top-1/2 -translate-y-1/2',
  top: 'top-13',
} as const;

export function AppDialogContent({
  className,
  children,
  showCloseButton = true,
  placement = 'center',
  onEscapeKeyDown,
  ...props
}: ComponentProps<typeof Dialog.Content> & {
  showCloseButton?: boolean;
  placement?: keyof typeof PLACEMENT_CLASSES;
}) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-scrim data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
      <Dialog.Content
        className={cn(
          'fixed left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 gap-4 rounded-[0.875rem] border border-line-strong bg-background p-6 text-body text-ink-soft shadow-overlay duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 sm:max-w-lg',
          PLACEMENT_CLASSES[placement],
          className
        )}
        onEscapeKeyDown={(event) => {
          // Something inside with its own use for Esc (a field to clear, keys being
          // captured) marks itself, and gets the key instead of the dialog closing.
          if ((event.target as Element | null)?.closest('[data-keeps-escape]')) {
            event.preventDefault();
          }
          onEscapeKeyDown?.(event);
        }}
        {...props}
      >
        {children}
        {showCloseButton && (
          <Dialog.Close asChild>
            <AppButton
              variant="ghost"
              size="sm"
              shape="square"
              aria-label="Close"
              className="absolute top-3 right-3"
            >
              <XIcon className="size-4" />
            </AppButton>
          </Dialog.Close>
        )}
      </Dialog.Content>
    </Dialog.Portal>
  );
}

export function AppDialogHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-1.5', className)} {...props} />;
}

export function AppDialogFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
      {...props}
    />
  );
}

export function AppDialogTitle({ className, ...props }: ComponentProps<typeof Dialog.Title>) {
  return <Dialog.Title className={cn('text-title text-foreground', className)} {...props} />;
}

export function AppDialogDescription({
  className,
  ...props
}: ComponentProps<typeof Dialog.Description>) {
  return <Dialog.Description className={cn('text-body text-ink-muted', className)} {...props} />;
}
