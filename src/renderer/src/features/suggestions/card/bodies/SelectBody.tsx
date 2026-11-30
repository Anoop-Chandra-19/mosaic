import { EyeIcon, EyeSlashIcon } from '@phosphor-icons/react';
import { DIFF_MARKS } from '@/features/document-diff/diffMarks';
import { cn } from '@/lib/utils';
import { BlockBody } from './BlockBody';
import { Caption, SuggestedText, TagLine } from './BodyParts';
import type { SuggestionBodyProps } from './suggestionBodyProps';

export function SelectBody(props: SuggestionBodyProps) {
  const { change } = props.version;
  if (change.kind !== 'select') return null;
  if (change.place.unit === 'entry' || change.place.unit === 'section') {
    return <BlockBody {...props} />;
  }
  return (
    <>
      <Caption>Suggested</Caption>
      <SuggestedText className={cn(!change.selected && DIFF_MARKS.removed)}>
        {change.before}
      </SuggestedText>
      <TagLine icon={change.selected ? EyeIcon : EyeSlashIcon}>
        {change.selected
          ? 'Back on the page.'
          : 'Off the page, still in your content. Show it again from the editor any time.'}
      </TagLine>
    </>
  );
}
