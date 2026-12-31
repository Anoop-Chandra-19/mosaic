import type { ReactNode } from 'react';
import { CheckIcon } from '@phosphor-icons/react';
import { MatchedName } from '@/components/MatchedName';
import { AppCommandItem, Text } from '@/components/ui-kit';
import { cn } from '@/lib/utils';
import type { MenuModel } from './listMenuModels';

/** The animation for rows and buttons that are added while the menu is open. */
export const LATE_ROW_CLASSES =
  'fill-mode-backwards duration-160 ease-out motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1';

/** Each added row's animation starts this long after the row above it, for the first rows only. */
const LATE_ROW_STEP_MS = 14;
const LAST_STAGGERED_ROW = 8;

interface MenuRowProps {
  /** Identifies the row in the command list. It must be unique in the menu. */
  value: string;
  icon: ReactNode;
  tag?: string;
  isDisabled?: boolean;
  title?: string;
  className?: string;
  /** The row's position among the added rows, or null if it should appear without animation. */
  lateIndex?: number | null;
  onPick: () => void;
  children: ReactNode;
}

export function MenuRow({
  value,
  icon,
  tag,
  isDisabled = false,
  title,
  className,
  lateIndex = null,
  onPick,
  children,
}: MenuRowProps) {
  return (
    <AppCommandItem
      value={value}
      disabled={isDisabled}
      title={title}
      onSelect={onPick}
      style={
        lateIndex === null
          ? undefined
          : { animationDelay: `${Math.min(lateIndex, LAST_STAGGERED_ROW) * LATE_ROW_STEP_MS}ms` }
      }
      className={cn(
        'min-h-7 gap-1.75 py-0 text-support',
        // A disabled row is dimmed by its text colour, because opacity makes it hard to read.
        'aria-disabled:text-ink-muted aria-disabled:opacity-100 data-[disabled=true]:opacity-100',
        lateIndex !== null && LATE_ROW_CLASSES,
        className
      )}
    >
      <span className="grid w-3 shrink-0 place-items-center text-foreground">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {tag && (
        <Text variant="secondary" className="shrink-0 text-ink-muted">
          {tag}
        </Text>
      )}
    </AppCommandItem>
  );
}

/** Shows a model's name. OpenRouter's names start with a vendor, shown in a lighter colour. */
function ModelName({ name, query, isBare }: { name: string; query: string; isBare: boolean }) {
  const vendorEnd = name.indexOf('/') + 1;
  if (vendorEnd === 0 || query.includes('/')) return <MatchedName name={name} query={query} />;
  const ownName = name.slice(vendorEnd);
  if (isBare) return ownName;
  return (
    <>
      <span className="text-ink-muted">
        <MatchedName name={name.slice(0, vendorEnd)} query={query} />
      </span>
      <MatchedName name={ownName} query={query} />
    </>
  );
}

interface MenuModelRowProps {
  model: MenuModel;
  value: string;
  query: string;
  /** True if the row is under a vendor heading. The name is then shown without the vendor. */
  isUnderVendor?: boolean;
  lateIndex?: number | null;
  onPick: () => void;
}

export function MenuModelRow({
  model,
  value,
  query,
  isUnderVendor = false,
  lateIndex,
  onPick,
}: MenuModelRowProps) {
  return (
    <MenuRow
      value={value}
      title={model.name}
      icon={model.isCurrent && <CheckIcon aria-hidden className="size-2.75" weight="bold" />}
      tag={model.canUseTools ? undefined : 'Can’t use tools'}
      isDisabled={!model.canPick}
      lateIndex={lateIndex}
      onPick={onPick}
    >
      <span
        className={cn('font-mono text-meta', model.isCurrent && 'font-control text-foreground')}
      >
        <ModelName name={model.name} query={query} isBare={isUnderVendor} />
      </span>
      {model.isCurrent && <span className="sr-only">, in use</span>}
    </MenuRow>
  );
}
