import { findAnchorMismatch, isPlaceShown, type AnchorMismatch } from '@/lib/resume/proposalAnchor';
import type { ProposalChange, ProposalChangeKind } from '@/types/agentProposal';
import type { ResumeData } from '@shared/types/resume';

export type ProposalRefusalCode =
  | AnchorMismatch
  | 'unknown-change'
  | 'empty-text'
  | 'unchanged'
  | 'bad-split'
  | 'not-a-permutation';

/** Why a change was refused. `fix` tells the model what to do instead. */
export interface ProposalRefusal {
  code: ProposalRefusalCode;
  fix: string;
}

const FIXES: Record<ProposalRefusalCode, string> = {
  'unknown-target': 'No such section, entry, bullet or line. Read the document again for its ids.',
  'changed-since-read':
    'That text changed since you read it. Read it again and propose against what it says now.',
  'unknown-change':
    'Titles, organizations, places, dates and contact details are the user’s to edit.',
  'empty-text': 'The new text is empty. To leave something off the page, propose hiding it.',
  unchanged: 'This changes nothing. Leave it out.',
  'bad-split': 'Split inside the text, so both halves keep some of it.',
  'not-a-permutation': 'A new order has the same ids as the old one, each once.',
};

/*
 * These are the only kinds of change the assistant can propose. No kind changes the facts of
 * an existing entry or the header, so only the user can edit those. A new entry does bring
 * facts, and the user confirms each one before the entry can be applied.
 */
const CHANGE_KINDS: ReadonlySet<ProposalChangeKind> = new Set<ProposalChangeKind>([
  'rewrite',
  'split',
  'merge',
  'reorder',
  'select',
  'add',
  'entry',
  'section',
  'rename',
]);

const isPermutation = (before: string[], after: string[]) =>
  before.length === after.length &&
  new Set(after).size === after.length &&
  after.every((id) => before.includes(id));

const hasText = (text: string | undefined) => !!text?.trim();

function findSectionProblem(
  change: Extract<ProposalChange, { kind: 'section' }>
): ProposalRefusalCode | null {
  if (!hasText(change.section.label)) return 'empty-text';
  const { contents } = change;
  // A section may be staged empty. The assistant fills it later in the same run.
  if (contents === null) return null;
  const isFilled =
    contents.layout === 'lines'
      ? contents.lines.some(hasText)
      : contents.entries.some(
          (entry) => Object.values(entry.frame).some(hasText) || entry.bullets.some(hasText)
        );
  return isFilled ? null : 'empty-text';
}

/**
 * Return what is wrong with the change itself, such as empty text or a change that changes
 * nothing. Returns null when nothing is wrong. Whether the change still matches the
 * document's text is checked separately, by `findAnchorMismatch`.
 */
function findShapeProblem(doc: ResumeData, change: ProposalChange): ProposalRefusalCode | null {
  switch (change.kind) {
    case 'rewrite':
    case 'rename':
      if (!hasText(change.after)) return 'empty-text';
      return change.after === change.before ? 'unchanged' : null;
    case 'split': {
      const isInside =
        Number.isInteger(change.at) && change.at > 0 && change.at < change.before.length;
      const hasHalves =
        isInside &&
        change.before.slice(0, change.at).trim() &&
        change.before.slice(change.at).trim();
      return hasHalves ? null : 'bad-split';
    }
    case 'merge':
      return hasText(change.after) ? null : 'empty-text';
    case 'reorder':
      if (!isPermutation(change.before, change.after)) return 'not-a-permutation';
      return change.after.every((id, index) => id === change.before[index]) ? 'unchanged' : null;
    case 'select':
      return isPlaceShown(doc, change.place) === change.selected ? 'unchanged' : null;
    case 'add':
      return hasText(change.text) ? null : 'empty-text';
    case 'entry':
      return Object.values(change.frame).some(hasText) || change.bullets.some(hasText)
        ? null
        : 'empty-text';
    case 'section':
      return findSectionProblem(change);
  }
}

/** Return why a change can't be staged against this document, or null when it can. */
export function validateProposal(doc: ResumeData, change: ProposalChange): ProposalRefusal | null {
  const code = !CHANGE_KINDS.has(change.kind)
    ? 'unknown-change'
    : (findAnchorMismatch(doc, change) ?? findShapeProblem(doc, change));
  return code ? { code, fix: FIXES[code] } : null;
}
