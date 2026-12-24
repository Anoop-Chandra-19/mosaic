import type {
  EntryDraft,
  EntryFact,
  NewContentIds,
  NewEntryIds,
  NumberGap,
  Proposal,
  ProposalChange,
  ProposalVersion,
} from '@/types/agentProposal';
import { isEmptyNewSection } from '@/lib/resume/proposalAnchor';
import { GAP_MARK } from './checks/unfilledGap';
import { readActiveVersion } from './proposalVersions';

export const ENTRY_FACTS: EntryFact[] = ['title', 'organization', 'location', 'dates'];

/**
 * Return the text a version writes, given the assistant's text in `after`. It is the user's
 * own wording when they wrote one, the wording without a number when they chose that, or
 * else `after` with their number in the gap.
 */
function reviewedText({ review, change }: ProposalVersion, after: string): string {
  if (review.userText !== undefined) return review.userText;
  const hasGap = change.kind === 'rewrite' || change.kind === 'add';
  if (hasGap && change.gap && review.isWithoutNumber) return change.gap.withoutNumber;
  return review.filledNumber ? after.replace(GAP_MARK, review.filledNumber) : after;
}

/**
 * A new entry that a suggestion adds, either on its own or as part of a new section. Its
 * facts include the user's corrections.
 */
export interface NewEntry {
  ids: NewEntryIds;
  draft: EntryDraft;
  /** True when the user left it out of its new section. A new entry on its own is never left out. */
  isLeftOut: boolean;
}

/** Pair each new entry in the change, as the assistant wrote it, with its ids. */
function pairEntries(
  change: ProposalChange,
  newContentIds: NewContentIds | null
): { ids: NewEntryIds; draft: EntryDraft }[] {
  if (change.kind === 'entry' && newContentIds?.kind === 'entry') {
    return [{ ids: newContentIds.entry, draft: change }];
  }
  if (
    change.kind === 'section' &&
    change.contents?.layout === 'entries' &&
    newContentIds?.kind === 'section' &&
    newContentIds.contents?.layout === 'entries'
  ) {
    const entryIds = newContentIds.contents.entries;
    return change.contents.entries.map((draft, index) => ({ ids: entryIds[index], draft }));
  }
  return [];
}

/**
 * List the new entries a version adds, in order, with the user's corrections to their
 * facts. Entries the user left out are listed too, with `isLeftOut` set.
 */
export function listNewEntries({ change, newContentIds, review }: ProposalVersion): NewEntry[] {
  const leftOutIds = review.leftOutEntryIds ?? [];
  return pairEntries(change, newContentIds).map(({ ids, draft }) => ({
    ids,
    draft: { ...draft, frame: { ...draft.frame, ...review.factEdits?.[ids.entryId] } },
    isLeftOut: leftOutIds.includes(ids.entryId),
  }));
}

const listEntriesNotLeftOut = (version: ProposalVersion) =>
  listNewEntries(version).filter((entry) => !entry.isLeftOut);

/** A bullet of a new entry, with what the user did about its number. */
export interface NewBullet {
  id: string;
  /** This is the assistant's text, or its wording without a number when the user chose that. */
  text: string;
  /** Set while the shown text still has a `{{?}}` to fill. */
  gap?: NumberGap;
  /** The number the user typed into the gap. */
  filledNumber?: string;
  /** True when the bullet has a wording without a number and the user chose it. */
  isWithoutNumber: boolean;
}

/** List a new entry's bullets with what the user did about each one's number. */
export function listNewBullets({ review }: ProposalVersion, { ids, draft }: NewEntry): NewBullet[] {
  return draft.bullets.map((assistantText, index) => {
    const id = ids.bulletIds[index];
    const gap = draft.gaps?.[id];
    const isWithoutNumber = !!gap && (review.withoutNumberIds?.includes(id) ?? false);
    const text = isWithoutNumber ? gap.withoutNumber : assistantText;
    return {
      id,
      text,
      gap: text.includes(GAP_MARK) ? gap : undefined,
      filledNumber: isWithoutNumber ? undefined : review.filledNumbers?.[id],
      isWithoutNumber,
    };
  });
}

/**
 * Return the new entry with each bullet as the user reviewed it: with the number they typed
 * in, or the wording without a number if they chose it.
 */
function resolveEntryDraft(version: ProposalVersion, entry: NewEntry): EntryDraft {
  const bullets = listNewBullets(version, entry);
  const written = bullets.map(({ text, filledNumber }) =>
    filledNumber ? text.replace(GAP_MARK, filledNumber) : text
  );
  // A bullet keeps its gap only while its text still has a {{?}} to fill.
  const gaps = Object.fromEntries(
    bullets.flatMap(({ id, gap }, index) =>
      gap && written[index].includes(GAP_MARK) ? [[id, gap]] : []
    )
  );
  return { ...entry.draft, bullets: written, gaps: Object.keys(gaps).length ? gaps : undefined };
}

/**
 * Return the change with the user's edits in it. The checks, the out-of-date check and Apply
 * all read this result, so they always work on the same text. The assistant's own `change`
 * is not modified. Entries the user left out of a new section are not in the result. Apply
 * uses it with `resolveNewContentIds`, which leaves out the ids of the same entries.
 */
export function resolveChange(version: ProposalVersion): ProposalChange {
  const { change, review } = version;
  switch (change.kind) {
    case 'rewrite': {
      const after = reviewedText(version, change.after);
      const before =
        typeof review.rebasedBefore === 'string' ? review.rebasedBefore : change.before;
      return { ...change, before, after, gap: after.includes(GAP_MARK) ? change.gap : undefined };
    }
    case 'merge': {
      const before = Array.isArray(review.rebasedBefore) ? review.rebasedBefore : change.before;
      return { ...change, before, after: reviewedText(version, change.after) };
    }
    case 'add': {
      const afterId = review.placedAfterId !== undefined ? review.placedAfterId : change.afterId;
      const text = reviewedText(version, change.text);
      return { ...change, afterId, text, gap: text.includes(GAP_MARK) ? change.gap : undefined };
    }
    case 'rename': {
      const before =
        typeof review.rebasedBefore === 'string' ? review.rebasedBefore : change.before;
      return { ...change, before, after: review.userText ?? change.after };
    }
    case 'entry': {
      const [entry] = listNewEntries(version);
      return entry ? { ...change, ...resolveEntryDraft(version, entry) } : change;
    }
    case 'section': {
      const section = { ...change.section, label: review.sectionLabel ?? change.section.label };
      const contents =
        change.contents?.layout === 'entries'
          ? {
              ...change.contents,
              entries: listEntriesNotLeftOut(version).map((entry) =>
                resolveEntryDraft(version, entry)
              ),
            }
          : change.contents;
      return { ...change, section, contents };
    }
    default:
      return change;
  }
}

/**
 * Return the ids of what the reviewed change adds. The ids of entries the user left out of
 * a new section are not included.
 */
export function resolveNewContentIds(version: ProposalVersion): NewContentIds | null {
  const ids = version.newContentIds;
  if (ids?.kind !== 'section' || ids.contents?.layout !== 'entries') return ids;
  const entries = listEntriesNotLeftOut(version).map((entry) => entry.ids);
  return { ...ids, contents: { ...ids.contents, entries } };
}

/**
 * A change ready to apply: a suggestion's change with the user's edits in it, and the ids
 * of what it adds.
 */
export interface ReviewedChange {
  proposalId: string;
  change: ProposalChange;
  newContentIds: NewContentIds | null;
}

/** Return the change of a suggestion's active version, with the user's edits in it. */
export function resolveProposal(proposal: Proposal): ReviewedChange {
  const version = readActiveVersion(proposal);
  return {
    proposalId: proposal.id,
    change: resolveChange(version),
    newContentIds: resolveNewContentIds(version),
  };
}

/**
 * Return the user's request with everything they typed in review added to it. The checks
 * then don't flag a number the user typed as new.
 */
export function reviewedRequestText({ requestText, review }: ProposalVersion): string {
  const bulletNumbers = Object.values(review.filledNumbers ?? {});
  return [requestText, review.userText, review.filledNumber, ...bulletNumbers]
    .filter(Boolean)
    .join('\n');
}

/** One fact of one new entry. */
export interface EntryFactPlace {
  entryId: string;
  fact: EntryFact;
}

/** Return the facts of a new entry that have text. The user confirms each of these. */
export const listWrittenFacts = ({ frame }: EntryDraft): EntryFact[] =>
  ENTRY_FACTS.filter((fact) => frame[fact]?.trim());

/** Check whether the user confirmed this fact of this entry. */
export const isFactConfirmed = ({ review }: ProposalVersion, { entryId, fact }: EntryFactPlace) =>
  review.confirmedFacts?.[entryId]?.includes(fact) ?? false;

/** Return the facts that have text, in every new entry the user hasn't left out. */
export function findWrittenFacts(version: ProposalVersion): EntryFactPlace[] {
  return listEntriesNotLeftOut(version).flatMap(({ ids, draft }) =>
    listWrittenFacts(draft).map((fact) => ({ entryId: ids.entryId, fact }))
  );
}

/** Return the facts that have text and aren't confirmed yet, in every new entry the user hasn't left out. */
export function findUnconfirmedFacts(version: ProposalVersion): EntryFactPlace[] {
  return findWrittenFacts(version).filter((place) => !isFactConfirmed(version, place));
}

/**
 * Check whether a version of a suggestion can be kept. It can when the suggestion is not
 * out of date, every fact in the version is confirmed, and the version isn't a new section
 * that is still empty. A number still to fill doesn't stop the keep; Apply holds the
 * suggestion back until it is filled.
 */
export function canKeepVersion(proposal: Proposal, version: ProposalVersion): boolean {
  if (proposal.isStale || isEmptyNewSection(version.change)) return false;
  return findUnconfirmedFacts(version).length === 0;
}

/** Check whether a suggestion's active version can be kept. */
export const canKeepProposal = (proposal: Proposal): boolean =>
  canKeepVersion(proposal, readActiveVersion(proposal));
