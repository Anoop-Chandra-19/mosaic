import type { ProposalFlag } from '@/types/agentProposal';

const SUPPORTING_ROLE =
  /\b(assisted|helped|participated|contributed|supported|was part of|part of the team|worked with|worked on|collaborated)\b/i;
const LEADING_ROLE =
  /\b(led|owned|spearheaded|drove|headed|directed|managed|architected|rewrote|built|designed|launched|delivered)\b/i;

/**
 * Flag a change that turns a supporting role in `before` into a leading role in `after`,
 * such as "Assisted in" into "Led".
 */
export function checkClaimsMore(before: string, after: string): ProposalFlag[] {
  const isPromoted =
    SUPPORTING_ROLE.test(before) &&
    !SUPPORTING_ROLE.test(after) &&
    LEADING_ROLE.test(after) &&
    !LEADING_ROLE.test(before);
  if (!isPromoted) return [];
  return [
    {
      kind: 'claimsMore',
      words: [before.match(SUPPORTING_ROLE)![0], after.match(LEADING_ROLE)![0]],
    },
  ];
}
