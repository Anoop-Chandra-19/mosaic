import { ArrowsOutCardinalIcon } from '@phosphor-icons/react';
import { Chip, Text } from '@/components/ui-kit';
import { findMoves } from '@/lib/resume/changes/findMoves';
import { cn } from '@/lib/utils';
import { nameReordered } from '../text/suggestionWords';
import { Caption } from './BodyParts';
import type { SuggestionBodyProps } from './suggestionBodyProps';

export function ReorderBody({ version, draft }: SuggestionBodyProps) {
  const { change } = version;
  if (change.kind !== 'reorder') return null;
  const moved = findMoves(change.before, change.after).map(({ id }) => id);
  return (
    <>
      <Caption>Suggested order</Caption>
      <div className="flex flex-col gap-1.5">
        {change.after.map((id, index) => {
          const from = change.before.indexOf(id) + 1;
          const isMoved = moved.includes(id);
          return (
            <div
              key={id}
              className={cn(
                'flex items-center gap-2.5 rounded-sm border border-line bg-pane-raised px-2.5 py-2',
                isMoved && 'border-add-line bg-add-soft'
              )}
            >
              <Text variant="meta" className="text-ink-faint">
                {index + 1}
              </Text>
              <Text variant="body" className="min-w-0 flex-1 truncate">
                {nameReordered(draft, change, id)}
              </Text>
              {isMoved && (
                <Chip tone="add">
                  <ArrowsOutCardinalIcon />
                  {from} → {index + 1}
                </Chip>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
