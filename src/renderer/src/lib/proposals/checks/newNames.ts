import type { ProposalFlag } from '@/types/agentProposal';
import { readSpecificWords, readWordSet } from './readSpecificWords';

/**
 * Flag names, places, tools and acronyms in `after` that are in neither `before` nor
 * `requestText`. The assistant may have made them up, and an invented employer or tool on a
 * resume can do the user real harm.
 */
export function checkNewNames(before: string, after: string, requestText: string): ProposalFlag[] {
  const known = readWordSet(`${before}\n${requestText}`);
  const fresh = readSpecificWords(after).filter((word) => !known.has(word.toLowerCase()));
  const words = [...new Set(fresh)];
  return words.length ? [{ kind: 'newNames', words }] : [];
}
