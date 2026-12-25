import { findMoves } from '@/lib/resume/changes/findMoves';
import { hasSameIds, isSameOrder, readOrderPlaceId } from '@/lib/resume/proposalAnchor';
import type { Proposal, ProposalChange, ProposalVersion } from '@/types/agentProposal';
import { readActiveVersion } from './proposalVersions';
import { isActive } from './workingCopy';

/*
 * Change the order a suggestion gives a list when the assistant reorders that list again.
 *
 * A new order holds the whole list, so it includes the moves of the orders suggested before
 * it. If each new order became its own suggestion, the user could drop the first one and
 * still get its moves by keeping the second. So a list has one suggestion for its order,
 * and a later order changes that suggestion.
 *
 * For each change, staging calls `findSuggestionToReorder`. When it returns a suggestion,
 * staging calls `changeOrder` to change one of its versions (`nextVersion.ts` decides
 * which).
 */

export type ReorderChange = Extract<ProposalChange, { kind: 'reorder' }>;

/**
 * Find the waiting or kept suggestion that last reordered the same list. Returns null when
 * there is none, or when the list has gained or lost something since. The earlier order
 * doesn't say where a new item goes, so it can't be changed to match.
 */
export function findSuggestionToReorder(
  proposals: readonly Proposal[],
  { place, before }: ReorderChange
): Proposal | null {
  const reordersTheList = (proposal: Proposal) => {
    const { change } = readActiveVersion(proposal);
    return change.kind === 'reorder' && readOrderPlaceId(change.place) === readOrderPlaceId(place);
  };
  const last = proposals.findLast(
    (proposal) => isActive(proposal) && !proposal.isStale && reordersTheList(proposal)
  );
  if (!last) return null;
  const { change } = readActiveVersion(last);
  return change.kind === 'reorder' && hasSameIds(change.before, before) ? last : null;
}

/** Return `order` with each item that `change` moved placed after the item it now follows. */
function repeatMoves(order: readonly string[], { before, after }: ReorderChange): string[] {
  return findMoves(before, after).reduce<string[]>(
    (current, { id }) => {
      const others = current.filter((each) => each !== id);
      const position = after.indexOf(id);
      const index = position === 0 ? 0 : others.indexOf(after[position - 1]) + 1;
      return others.toSpliced(index, 0, id);
    },
    [...order]
  );
}

/**
 * Return the version's change with the later order in it. `orderBefore` is the list's order
 * without this suggestion, so the card shows every move from there. Returns null when the
 * later order is that same order, because then nothing is left to suggest.
 *
 * The assistant starts from the order in the working copy, which is the kept version's. When
 * the version is a newer one that still waits, it already has moves the assistant didn't
 * start from. The later moves are then added to those.
 */
export function changeOrder(
  version: ProposalVersion,
  later: ReorderChange,
  orderBefore: readonly string[]
): ReorderChange | null {
  const { change } = version;
  if (change.kind !== 'reorder') {
    throw new Error(
      `Expected suggestion version "${version.id}" to be a "reorder", received "${change.kind}"`
    );
  }
  const after = isSameOrder(change.after, later.before)
    ? later.after
    : repeatMoves(change.after, later);
  return isSameOrder(after, orderBefore) ? null : { ...change, before: [...orderBefore], after };
}
