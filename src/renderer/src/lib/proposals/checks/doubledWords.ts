import { diffTextsAsPhrases } from '@/lib/resume/changes/diffTextsAsPhrases';
import type { ProposalFlag } from '@/types/agentProposal';

interface PlacedWord {
  word: string;
  start: number;
  end: number;
}

function placeWords(text: string): PlacedWord[] {
  return [...text.matchAll(/[A-Za-z][A-Za-z'-]*/g)].map((match) => ({
    word: match[0],
    start: match.index,
    end: match.index + match[0].length,
  }));
}

/**
 * Cut a common ending off a word, so that two forms of it compare as equal. "Reduced" and
 * "reduce" both become "reduc". The result doesn't have to be a real word.
 */
function stemWord(word: string): string {
  const lower = word.toLowerCase();
  return lower.length > 4 ? lower.replace(/(ing|ed|es|e|s|d)$/, '') : lower;
}

/** Return the start and end positions in `after` of each piece of text the edit added. */
function findAddedRanges(before: string, after: string): [number, number][] {
  const ranges: [number, number][] = [];
  let at = 0;
  for (const phrase of diffTextsAsPhrases(before, after)) {
    const text = phrase.k === 'keep' ? phrase.t : phrase.ins;
    if (phrase.k === 'edit' && text) ranges.push([at, at + text.length]);
    at += text.length;
  }
  return ranges;
}

/**
 * Flag a word that appears twice in a row, in the same form or another one, such as "the
 * the" or "Reduced reduce". Only a pair with a word the edit added is flagged. A pair that
 * was already in the user's text is not.
 */
export function checkDoubledWords(before: string, after: string): ProposalFlag[] {
  const added = findAddedRanges(before, after);
  const touchesEdit = (word: PlacedWord) =>
    added.some(([start, end]) => word.start < end && word.end > start);
  const words = placeWords(after);
  const doubled: string[] = [];
  for (let index = 1; index < words.length; index++) {
    const [first, second] = [words[index - 1], words[index]];
    const isSeparatedBySpace = /^\s+$/.test(after.slice(first.end, second.start));
    if (!isSeparatedBySpace || stemWord(first.word) !== stemWord(second.word)) continue;
    if (touchesEdit(first) || touchesEdit(second)) doubled.push(`${first.word} ${second.word}`);
  }
  return doubled.length ? [{ kind: 'doubledWords', words: doubled }] : [];
}
