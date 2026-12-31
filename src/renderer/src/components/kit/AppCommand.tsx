import type { ComponentProps, ReactNode } from 'react';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { FIELD_CLASSES, LIST_ROW_CLASSES } from './controlStyles';
import { cn } from '@/lib/utils';

/*
 * Mosaic's command list is a search field over a list. The arrow keys move through the list and
 * Enter chooses a row. It is the shadcn command (cmdk), styled as the design's palette
 * (`.dt-field`, `.dt-gh`, `.dt-row`). `shouldFilter` is off, so the caller decides what matches,
 * and the list shows exactly the rows it is given, in their order.
 */

export function AppCommand({ className, ...props }: ComponentProps<typeof Command>) {
  return (
    <Command
      shouldFilter={false}
      loop
      className={cn('rounded-none bg-transparent text-ink-soft', className)}
      {...props}
    />
  );
}

/**
 * The search field across the top of a palette. It starts with a search icon, or with `leading`
 * if given, such as the choices made so far. `trailing` goes at its end.
 */
export function AppCommandInput({
  className,
  leading,
  trailing,
  ...props
}: ComponentProps<typeof CommandInput> & { leading?: ReactNode; trailing?: ReactNode }) {
  return (
    <div
      className={cn(
        'flex min-h-12 flex-wrap items-center gap-1.25 border-b border-line pr-3 *:data-[slot=command-input-wrapper]:h-12 *:data-[slot=command-input-wrapper]:min-w-35 *:data-[slot=command-input-wrapper]:flex-1 *:data-[slot=command-input-wrapper]:gap-2 *:data-[slot=command-input-wrapper]:border-0 *:data-[slot=command-input-wrapper]:pr-0 [&>[data-slot=command-input-wrapper]>svg]:size-3.5 [&>[data-slot=command-input-wrapper]>svg]:text-ink-faint [&>[data-slot=command-input-wrapper]>svg]:opacity-100',
        leading &&
          'py-2.25 pl-3 *:data-[slot=command-input-wrapper]:h-7 *:data-[slot=command-input-wrapper]:pl-0.5 [&>[data-slot=command-input-wrapper]>svg]:hidden'
      )}
    >
      {leading}
      <CommandInput
        className={cn(
          'h-7 py-0 text-title font-regular text-foreground placeholder:text-ink-faint',
          className
        )}
        {...props}
      />
      {trailing}
    </div>
  );
}

/**
 * The search as a form field, for a list that opens under it (a combobox). `trailing` goes
 * inside its end, like a field's icon button.
 */
export function AppCommandField({
  className,
  trailing,
  ...props
}: ComponentProps<typeof CommandInput> & { trailing?: ReactNode }) {
  return (
    <div className="relative *:data-[slot=command-input-wrapper]:h-auto *:data-[slot=command-input-wrapper]:border-0 *:data-[slot=command-input-wrapper]:p-0 [&>[data-slot=command-input-wrapper]>svg]:hidden">
      <CommandInput className={cn(FIELD_CLASSES, 'w-full py-0', className)} {...props} />
      {trailing && (
        <div className="absolute inset-y-0 right-0.75 flex items-center">{trailing}</div>
      )}
    </div>
  );
}

/** The search as a small field with its icon, at the top of a menu. */
export function AppCommandSearch({ className, ...props }: ComponentProps<typeof CommandInput>) {
  return (
    <div className="*:data-[slot=command-input-wrapper]:h-7 *:data-[slot=command-input-wrapper]:gap-1.75 *:data-[slot=command-input-wrapper]:rounded-sm *:data-[slot=command-input-wrapper]:border *:data-[slot=command-input-wrapper]:border-line-strong *:data-[slot=command-input-wrapper]:bg-pane *:data-[slot=command-input-wrapper]:px-2.25 *:data-[slot=command-input-wrapper]:focus-within:border-line-heavy [&>[data-slot=command-input-wrapper]>svg]:size-[0.8125rem] [&>[data-slot=command-input-wrapper]>svg]:text-ink-faint [&>[data-slot=command-input-wrapper]>svg]:opacity-100">
      <CommandInput
        className={cn(
          'h-full py-0 text-support font-regular text-foreground placeholder:text-ink-faint',
          className
        )}
        {...props}
      />
    </div>
  );
}

export function AppCommandList({ className, ...props }: ComponentProps<typeof CommandList>) {
  return (
    <CommandList
      className={cn('max-h-none min-h-0 flex-1 scroll-py-1 px-1.5 pt-1 pb-1.5', className)}
      {...props}
    />
  );
}

/** A group of rows with a small heading. The parts of `heading` are laid out in a row. */
export function AppCommandGroup({ className, ...props }: ComponentProps<typeof CommandGroup>) {
  return (
    <CommandGroup
      className={cn(
        'p-0 text-ink-soft **:[[cmdk-group-heading]]:flex **:[[cmdk-group-heading]]:items-center **:[[cmdk-group-heading]]:gap-2 **:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:pt-2.25 **:[[cmdk-group-heading]]:pb-0.75 **:[[cmdk-group-heading]]:text-eyebrow **:[[cmdk-group-heading]]:text-ink-faint **:[[cmdk-group-heading]]:uppercase',
        className
      )}
      {...props}
    />
  );
}

/** A row. The arrow keys and the pointer both highlight it, with the same look. */
export function AppCommandItem({ className, ...props }: ComponentProps<typeof CommandItem>) {
  return (
    <CommandItem
      className={cn(
        LIST_ROW_CLASSES,
        'group min-h-7.5 py-1.25 data-[selected=true]:bg-line data-[selected=true]:text-foreground',
        className
      )}
      {...props}
    />
  );
}

/** The words shown when the list is empty. */
export function AppCommandEmpty({ className, ...props }: ComponentProps<typeof CommandEmpty>) {
  return (
    <CommandEmpty
      className={cn('px-2 pt-1.5 pb-1 text-left text-support text-ink-faint', className)}
      {...props}
    />
  );
}
