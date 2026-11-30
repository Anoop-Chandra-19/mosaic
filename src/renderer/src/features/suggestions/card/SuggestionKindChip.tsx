import {
  EyeSlashIcon,
  TextHIcon,
  RowsIcon,
  ListIcon,
  ListPlusIcon,
  ArrowsOutCardinalIcon,
  PlusIcon,
  ArrowsSplitIcon,
  TextTIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import { Chip } from '@/components/ui-kit';
import type { ProposalChange } from '@/types/agentProposal';
import { labelSuggestionKind } from '../proposals/describeSuggestion';

const KIND_ICONS: Record<ProposalChange['kind'], PhosphorIcon> = {
  rewrite: TextTIcon,
  split: ArrowsSplitIcon,
  merge: ListIcon,
  reorder: ArrowsOutCardinalIcon,
  select: EyeSlashIcon,
  add: ListPlusIcon,
  entry: PlusIcon,
  section: RowsIcon,
  rename: TextHIcon,
};

/** What kind of change a suggestion is, in the assistant's amber. */
export function SuggestionKindChip({ change }: { change: ProposalChange }) {
  const Icon = KIND_ICONS[change.kind];
  return (
    <Chip tone="amber">
      <Icon />
      {labelSuggestionKind(change)}
    </Chip>
  );
}
