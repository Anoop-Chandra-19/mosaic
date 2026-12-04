import { useId, type ReactNode } from 'react';
import { Fold } from '@/components/Fold';
import { FoldChevron } from '@/components/FoldChevron';
import { AppButton, Text } from '@/components/ui-kit';
import { formatShortDate } from '@shared/time/formatTime';
import { cn } from '@/lib/utils';
import type { VersionMeta } from '@shared/types/db';
import { versionLabel } from '@/lib/versionLabel';

/** Describes the dates a fold spans, such as "Aug 3 to Aug 28". */
function describeSpan(oldest: VersionMeta, newest: VersionMeta): string {
  const from = formatShortDate(oldest.createdAt);
  const to = formatShortDate(newest.createdAt);
  return from === to ? from : `${from} to ${to}`;
}

interface FoldRowProps {
  /** Holds the newest revision of each number in the fold, newest first. */
  numbers: VersionMeta[];
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}

/**
 * A row that holds old automatic snapshots between two named versions, and opens in place
 * to show them. The rail is thicker and dotted along the row, so it looks held rather than
 * continuous.
 */
export function FoldRow({ numbers, isOpen, onToggle, children }: FoldRowProps) {
  const newest = numbers[0];
  const oldest = numbers.at(-1)!;
  const foldId = useId();
  return (
    // A reveal uses these IDs to find the fold that holds a version.
    <li data-version-ids={numbers.map((version) => version.id).join(' ')}>
      <AppButton
        variant="ghost"
        shape="text"
        aria-expanded={isOpen}
        aria-controls={foldId}
        onClick={onToggle}
        className="group/held flex w-full items-start gap-2.5 px-0 py-1.25"
      >
        <span
          aria-hidden
          className={cn(
            // The dotted line is centred on the rail in whole pixels, like the row marks.
            'relative z-1 -my-1.25 mr-1.25 ml-1 w-0.75 shrink-0 self-stretch',
            isOpen
              ? 'bg-[repeating-linear-gradient(to_bottom,var(--ink-faint)_0_3px,transparent_3px_6px)]'
              : 'bg-[repeating-linear-gradient(to_bottom,var(--line-heavy)_0_3px,transparent_3px_6px)] group-hover/held:bg-[repeating-linear-gradient(to_bottom,var(--ink-faint)_0_3px,transparent_3px_6px)]'
          )}
        />
        <span className="min-w-0 flex-1">
          <Text variant="body" className={cn('block', isOpen ? 'text-ink-soft' : 'text-ink-muted')}>
            {numbers.length} automatic snapshots
          </Text>
          <Text variant="meta" className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="whitespace-nowrap">{describeSpan(oldest, newest)}</span>
            <span className="whitespace-nowrap">
              {versionLabel(oldest)} to {versionLabel(newest)}
            </span>
          </Text>
        </span>
        <Text
          variant="meta"
          className={cn(
            'rounded-[0.3125rem] border px-1.25 py-px whitespace-nowrap',
            isOpen ? 'border-line-heavy text-ink-soft' : 'border-line-strong text-ink-muted'
          )}
        >
          {isOpen ? 'hide' : 'open'}
        </Text>
        <FoldChevron isOpen={isOpen} className="mt-1 text-ink-faint" />
      </AppButton>
      <Fold isOpen={isOpen} id={foldId}>
        <ol className="mt-px mb-1.5 ml-5.25 border-l border-line pl-3">{children}</ol>
      </Fold>
    </li>
  );
}
