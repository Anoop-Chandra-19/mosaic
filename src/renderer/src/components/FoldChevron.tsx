import { CaretRightIcon } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';

/**
 * The chevron on anything that opens and closes. It points right while closed and turns to
 * point down as it opens, instead of swapping to another icon. Pass a size in `className`
 * when 12px doesn't fit.
 */
export function FoldChevron({ isOpen, className }: { isOpen: boolean; className?: string }) {
  return (
    <CaretRightIcon
      aria-hidden
      className={cn(
        'size-3 shrink-0 transition-transform duration-200 ease-settle motion-reduce:transition-none',
        isOpen && 'rotate-90',
        className
      )}
    />
  );
}
