import type { ProposalFlag } from '@/types/agentProposal';

/** The assistant writes this mark where its text needs a number that only the user knows. */
export const GAP_MARK = '{{?}}';

/**
 * Flag a gap that is still in the text. The suggestion can't be applied until the user fills
 * in the number or chooses the wording without one.
 */
export function checkUnfilledGap(_before: string, after: string): ProposalFlag[] {
  return after.includes(GAP_MARK) ? [{ kind: 'unfilledGap', words: [GAP_MARK] }] : [];
}
