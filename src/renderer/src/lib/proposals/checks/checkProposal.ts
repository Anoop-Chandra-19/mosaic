import { formatEntryHeading } from '@/lib/resume/entryHeading';
import { findEntry, findSection } from '@/lib/resume/proposalAnchor';
import type {
  AddPlace,
  EntryDraft,
  NewContentIds,
  NewEntryIds,
  ProposalChange,
  ProposalFlag,
} from '@/types/agentProposal';
import type { ResumeData } from '@shared/types/resume';
import { checkClaimsMore } from './claimsMore';
import { checkDoubledWords } from './doubledWords';
import { checkNewNames } from './newNames';
import { checkNewNumbers } from './newNumbers';
import { checkRemovedDetail } from './removedDetail';
import { checkUnfilledGap } from './unfilledGap';

type TextCheck = (before: string, after: string, requestText: string) => ProposalFlag[];

const TEXT_CHECKS: TextCheck[] = [
  checkDoubledWords,
  checkClaimsMore,
  checkNewNumbers,
  checkRemovedDetail,
  checkNewNames,
  checkUnfilledGap,
];

/**
 * Return the text around the place where new text goes: the entry's heading, dates and
 * bullets, or the section's lines. A name or number the new text repeats from there is not
 * flagged as new. This text is not passed as `before`, because adding text doesn't remove
 * any of it.
 */
function readAddedContext(doc: ResumeData, place: AddPlace): string {
  if (place.unit === 'line') {
    return (findSection(doc, place.sectionId)?.items ?? []).map((line) => line.text).join('\n');
  }
  const entry = findEntry(doc, place.sectionId, place.entryId);
  if (!entry) return '';
  return [formatEntryHeading(entry), entry.dates, ...entry.bullets.map((b) => b.text)].join('\n');
}

/**
 * Return a new entry's facts as text. Its bullets can repeat them without a flag, because
 * the user confirms each fact.
 */
const readEntryFacts = ({ frame }: EntryDraft) =>
  [formatEntryHeading(frame), frame.dates].join('\n');

/**
 * One text for the checks to read. `before` is the text it replaces, `after` is the new
 * text, and `context` is other text it can repeat without a flag. `textId` is set for a new
 * entry's bullet, so its flags show on that bullet.
 */
interface CheckedText {
  before: string;
  after: string;
  context: string;
  textId?: string;
}

/**
 * Return one text to check for each bullet of a new entry, with the entry's facts as its
 * context. Each bullet is checked separately, so a flag belongs to one bullet. `ids` is
 * undefined when the change hasn't been staged yet.
 */
const readEntryBullets = (entry: EntryDraft, ids: NewEntryIds | undefined): CheckedText[] =>
  entry.bullets.map((bullet, index) => ({
    before: '',
    after: bullet,
    context: readEntryFacts(entry),
    textId: ids?.bulletIds[index],
  }));

/** Return the ids of each entry in a new section, in order, when staging has given them. */
function readSectionEntryIds(newContentIds: NewContentIds | null): NewEntryIds[] {
  return newContentIds?.kind === 'section' && newContentIds.contents?.layout === 'entries'
    ? newContentIds.contents.entries
    : [];
}

/** Return the texts a change writes, each with the text it replaces. The list is empty when it writes none. */
function readCheckedTexts(
  doc: ResumeData,
  change: ProposalChange,
  newContentIds: NewContentIds | null
): CheckedText[] {
  switch (change.kind) {
    case 'rewrite':
      return [{ before: change.before, after: change.after, context: '' }];
    case 'merge':
      // Each bullet gets its own line. Otherwise the second one's capitalised first word
      // would look like a name in the middle of a sentence.
      return [{ before: change.before.join('\n'), after: change.after, context: '' }];
    case 'split':
      // A split writes new words only when one of its two bullets was reworded.
      return change.halves
        ? [{ before: change.before, after: change.halves.join('\n'), context: '' }]
        : [];
    case 'add':
      return [{ before: '', after: change.text, context: readAddedContext(doc, change.place) }];
    case 'entry': {
      const ids = newContentIds?.kind === 'entry' ? newContentIds.entry : undefined;
      return readEntryBullets(change, ids);
    }
    case 'section': {
      const { contents } = change;
      if (contents === null) return [];
      if (contents.layout === 'lines') {
        return [{ before: '', after: contents.lines.join('\n'), context: '' }];
      }
      const entryIds = readSectionEntryIds(newContentIds);
      return contents.entries.flatMap((entry, index) => readEntryBullets(entry, entryIds[index]));
    }
    default:
      // A renamed heading makes no claim about the user, and the other kinds write no new words.
      return [];
  }
}

/**
 * Run the checks on a change and return their flags, in the order the card lists them. Pass
 * the ids that staging gave the change, so that each flag on a new entry's bullet has that
 * bullet's id. The ids must match the change: for a change from `resolveChange`, pass the
 * ids from `resolveNewContentIds`.
 */
export function checkProposal(
  doc: ResumeData,
  change: ProposalChange,
  requestText: string,
  newContentIds: NewContentIds | null = null
): ProposalFlag[] {
  return readCheckedTexts(doc, change, newContentIds).flatMap((text) => {
    const known = [requestText, text.context].filter(Boolean).join('\n');
    const flags = TEXT_CHECKS.flatMap((check) => check(text.before, text.after, known));
    return text.textId ? flags.map((flag) => ({ ...flag, textId: text.textId })) : flags;
  });
}
