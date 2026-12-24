import { findMoves } from '@/lib/resume/changes/findMoves';
import { readShowPlaceId, readTextPlaceId } from '@/lib/resume/proposalAnchor';
import type { Proposal, ProposalChange } from '@/types/agentProposal';
import type { ResumeData } from '@shared/types/resume';
import { layInProposal } from '../../proposals/apply/layInProposal';
import { planApply, type ApplyPlan } from '../../proposals/apply/planApply';
import { keepVersion, readActiveVersion, replaceVersion } from '@/lib/proposals/proposalVersions';
import {
  findUnconfirmedFacts,
  findWrittenFacts,
  resolveChange,
} from '@/lib/proposals/reviewedChange';
import { needsNumber } from '../../suggestionState';

/*
 * Build the page that Preview shows. It looks as it would print, with no marks. Preview has
 * two looks. "All suggested" treats every suggestion the user hasn't dropped as kept, so
 * they can judge all of them together. "What you kept" is exactly what Apply would produce.
 *
 * `notes` holds the text for a suggestion's row, such as why it isn't on the page. `targets`
 * holds the parts of the page to outline for each suggestion that is on it.
 */

export type PreviewLook = 'all' | 'kept';

/** The note on a suggestion's row. It says why the suggestion isn't on the page, or how it is shown there. */
export interface PreviewNote {
  isOnPage: boolean;
  text: string;
}

/** The kind of thing on the page that a target outlines. */
export type PreviewPart = 'bullet' | 'item' | 'section' | 'heading';

export interface PreviewTarget {
  part: PreviewPart;
  id: string;
}

export interface SuggestionPreview {
  doc: ResumeData;
  /** The number of suggestions on the page. When it is 0, the page is the draft unchanged. */
  landedCount: number;
  notes: Map<string, PreviewNote>;
  targets: Map<string, PreviewTarget[]>;
}

/**
 * The note for a suggestion left off the page because it still needs a number. "All
 * suggested" leaves one off only when it has no wording without a number to show instead.
 */
const HELD_NOTES: Record<PreviewLook, string> = {
  all: 'needs a number',
  kept: 'held back for its number',
};

export function buildSuggestionPreview(
  draft: ResumeData,
  proposals: readonly Proposal[],
  look: PreviewLook
): SuggestionPreview {
  const notes = new Map<string, PreviewNote>();
  const taken = look === 'all' ? proposals.map((each) => takeAsKept(each, notes)) : proposals;
  const plan = planApply(draft, taken);
  noteWhatIsLeftOut(plan, proposals, look, notes);
  return { ...layInLanded(draft, plan.landed), landedCount: plan.landed.length, notes };
}

/**
 * Return a suggestion as "All suggested" shows it: as if the user kept it. Text that still
 * needs a number uses the wording without one, and unconfirmed facts show as the assistant
 * wrote them. A dropped or out-of-date suggestion is returned unchanged.
 */
function takeAsKept(proposal: Proposal, notes: Map<string, PreviewNote>): Proposal {
  if (proposal.isStale || proposal.status === 'rejected') return proposal;
  const kept = keepVersion(proposal);
  const version = readActiveVersion(kept);
  const noteParts: string[] = [];
  const unconfirmed = findUnconfirmedFacts(version).length;
  if (unconfirmed) {
    const written = findWrittenFacts(version).length;
    noteParts.push(`with ${unconfirmed} of ${written} facts unconfirmed`);
  }
  const withoutNumbers = takeWithoutNumbers(kept);
  if (withoutNumbers) noteParts.push(withoutNumbers.note);
  if (noteParts.length) {
    notes.set(proposal.id, { isOnPage: true, text: `shown ${noteParts.join(', and ')}` });
  }
  return withoutNumbers?.proposal ?? kept;
}

/**
 * Use the wording without a number for each text that still needs its number, and return
 * the words for the preview's note. Returns null when no text needs a number.
 */
function takeWithoutNumbers(proposal: Proposal): { proposal: Proposal; note: string } | null {
  if (!needsNumber(proposal)) return null;
  const version = readActiveVersion(proposal);
  const flags = version.flags.filter((flag) => flag.kind !== 'unfilledGap');
  const { change, review } = version;
  if ((change.kind === 'rewrite' || change.kind === 'add') && change.gap) {
    return {
      proposal: replaceVersion(proposal, {
        ...version,
        flags,
        review: { ...review, isWithoutNumber: true, filledNumber: undefined },
      }),
      note: 'without its number',
    };
  }
  // Otherwise the texts are bullets of new entries, each one still needing its number.
  const bulletIds = version.flags.flatMap((flag) =>
    flag.kind === 'unfilledGap' && flag.textId ? [flag.textId] : []
  );
  if (!bulletIds.length) return null;
  const withoutNumberIds = [...(review.withoutNumberIds ?? []), ...bulletIds];
  return {
    proposal: replaceVersion(proposal, {
      ...version,
      flags,
      review: { ...review, withoutNumberIds },
    }),
    note:
      bulletIds.length === 1
        ? 'a bullet without its number'
        : `${bulletIds.length} bullets without their numbers`,
  };
}

/**
 * Add a note for each suggestion that isn't on the page, saying why. A note that names
 * another suggestion uses that suggestion's number in the list.
 */
function noteWhatIsLeftOut(
  plan: ApplyPlan,
  proposals: readonly Proposal[],
  look: PreviewLook,
  notes: Map<string, PreviewNote>
) {
  const leaveOff = (proposal: Proposal, text: string) =>
    notes.set(proposal.id, { isOnPage: false, text });
  for (const proposal of plan.held) leaveOff(proposal, HELD_NOTES[look]);
  for (const proposal of plan.stale) leaveOff(proposal, 'out of date');
  for (const { proposal, changedBy } of plan.skipped) {
    const number = proposals.findIndex((each) => each.id === changedBy?.id) + 1;
    leaveOff(
      proposal,
      number ? `can’t go with suggestion ${number}, which is shown` : 'can’t go with an earlier one'
    );
  }
  for (const proposal of plan.waiting) {
    const facts = findUnconfirmedFacts(readActiveVersion(proposal)).length;
    leaveOff(
      proposal,
      facts ? `waiting, ${facts} ${facts === 1 ? 'fact' : 'facts'} to confirm` : 'waiting'
    );
  }
}

/**
 * Apply the suggestions to the draft one at a time, in the order Apply uses, and find the
 * parts of the page each one changed. Applying them one at a time shows which ids each
 * suggestion added.
 */
function layInLanded(draft: ResumeData, landed: readonly Proposal[]) {
  const createdIdsByProposal = new Map<string, string[]>();
  let doc = draft;
  for (const proposal of landed) {
    const laidIn = layInProposal(doc, proposal);
    if (!laidIn) continue;
    doc = laidIn.doc;
    createdIdsByProposal.set(proposal.id, laidIn.createdIds);
  }
  const targets = new Map<string, PreviewTarget[]>();
  for (const proposal of landed) {
    const change = resolveChange(readActiveVersion(proposal));
    const ids = [...readAboutIds(change), ...(createdIdsByProposal.get(proposal.id) ?? [])];
    targets.set(proposal.id, [
      ...readHeadingIds(change).map((id) => ({ part: 'heading' as const, id })),
      ...ids.flatMap((id) => locateTarget(doc, id)),
    ]);
  }
  return { doc, targets };
}

/**
 * Return the ids of what a change affects in the draft, to outline it on the page. For a
 * new order of bullets, that is their entry.
 */
function readAboutIds(change: ProposalChange): string[] {
  switch (change.kind) {
    case 'rewrite':
      return [readTextPlaceId(change.place)];
    case 'select':
      return change.selected ? [readShowPlaceId(change.place)] : [];
    case 'split':
      return [change.bulletId];
    case 'merge':
      return [change.firstId];
    case 'reorder':
      if (change.place.unit === 'bullets') return [change.place.entryId];
      return change.place.unit === 'items' ? [change.place.sectionId] : [];
    default:
      return [];
  }
}

/** Return the ids of sections that a change renames or moves. Only their headings are outlined. */
function readHeadingIds(change: ProposalChange): string[] {
  if (change.kind === 'rename') return [change.sectionId];
  if (change.kind === 'reorder' && change.place.unit === 'sections') {
    return findMoves(change.before, change.after).map(({ id }) => id);
  }
  return [];
}

/**
 * Find what an id belongs to on the page: a section, an entry or line, or a bullet. Returns
 * an empty list when it is no longer on the page.
 */
function locateTarget(doc: ResumeData, id: string): PreviewTarget[] {
  for (const section of doc.sections) {
    if (section.id === id) return [{ part: 'section', id }];
    for (const item of section.items) {
      if (item.id === id) return [{ part: 'item', id }];
      if (item.bullets.some((bullet) => bullet.id === id)) return [{ part: 'bullet', id }];
    }
  }
  return [];
}
