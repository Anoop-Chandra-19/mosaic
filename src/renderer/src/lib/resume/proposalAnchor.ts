import { formatEntryHeading } from '@/lib/resume/entryHeading';
import type {
  AddPlace,
  OrderPlace,
  ProposalChange,
  ShowPlace,
  TextPlace,
} from '@/types/agentProposal';
import type { ResumeData, ResumeEntry, ResumeSection } from '@shared/types/resume';

export type AnchorMismatch = 'unknown-target' | 'changed-since-read';

export function findSection(doc: ResumeData, sectionId: string): ResumeSection | undefined {
  return doc.sections.find((section) => section.id === sectionId);
}

export function findEntry(
  doc: ResumeData,
  sectionId: string,
  entryId: string
): ResumeEntry | undefined {
  return findSection(doc, sectionId)?.items.find((entry) => entry.id === entryId);
}

/** Find the bullet or line at a place. Returns undefined when it isn't in the document. */
export function findTextItem(
  doc: ResumeData,
  place: TextPlace
): { text: string; selected: boolean } | undefined {
  if (place.unit === 'line') {
    const line = findEntry(doc, place.sectionId, place.lineId);
    return line && { text: line.text ?? '', selected: line.selected };
  }
  return findEntry(doc, place.sectionId, place.entryId)?.bullets.find(
    (bullet) => bullet.id === place.bulletId
  );
}

/**
 * Return the words the user sees for something that can be hidden: a bullet's or line's
 * text, an entry's heading, or a section's label.
 */
export function readShownName(doc: ResumeData, place: ShowPlace): string | undefined {
  switch (place.unit) {
    case 'bullet':
    case 'line':
      return findTextItem(doc, place)?.text;
    case 'entry': {
      const entry = findEntry(doc, place.sectionId, place.entryId);
      return entry && formatEntryHeading(entry);
    }
    case 'section':
      return findSection(doc, place.sectionId)?.label;
  }
}

/** Check whether a place is shown on the page. A section stores this in `hidden`; everything else in `selected`. */
export function isPlaceShown(doc: ResumeData, place: ShowPlace): boolean | undefined {
  switch (place.unit) {
    case 'bullet':
    case 'line':
      return findTextItem(doc, place)?.selected;
    case 'entry':
      return findEntry(doc, place.sectionId, place.entryId)?.selected;
    case 'section': {
      const section = findSection(doc, place.sectionId);
      return section && !section.hidden;
    }
  }
}

/** Return the ids in a list, in the order they are shown on the page. */
export function readOrder(doc: ResumeData, place: OrderPlace): string[] | undefined {
  switch (place.unit) {
    case 'sections':
      return [...doc.sections].sort((a, b) => a.order - b.order).map((section) => section.id);
    case 'items':
      return findSection(doc, place.sectionId)?.items.map((item) => item.id);
    case 'bullets':
      return findEntry(doc, place.sectionId, place.entryId)?.bullets.map((bullet) => bullet.id);
  }
}

/**
 * Return the ids of the bullets or lines that new text would be added to. Returns
 * undefined when that entry or lines section isn't in the document.
 */
export function readAddedAmong(doc: ResumeData, place: AddPlace): string[] | undefined {
  if (place.unit === 'line') {
    const section = findSection(doc, place.sectionId);
    return section?.layout === 'lines' ? section.items.map((item) => item.id) : undefined;
  }
  return findEntry(doc, place.sectionId, place.entryId)?.bullets.map((bullet) => bullet.id);
}

/** Check whether two lists hold the same values in the same order. */
export const isSameOrder = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

/** Check whether two lists hold the same ids, in any order. */
export const hasSameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value) => b.includes(value));

function compareText(text: string | undefined, before: string): AnchorMismatch | null {
  if (text === undefined) return 'unknown-target';
  return text === before ? null : 'changed-since-read';
}

function findMergeMismatch(
  doc: ResumeData,
  change: Extract<ProposalChange, { kind: 'merge' }>
): AnchorMismatch | null {
  const bullets = findEntry(doc, change.sectionId, change.entryId)?.bullets ?? [];
  const first = bullets.findIndex((bullet) => bullet.id === change.firstId);
  const second = bullets.findIndex((bullet) => bullet.id === change.secondId);
  if (first < 0 || second < 0) return 'unknown-target';
  // The two bullets are no longer next to each other, so they can't be merged.
  if (second !== first + 1) return 'changed-since-read';
  return isSameOrder([bullets[first].text, bullets[second].text], change.before)
    ? null
    : 'changed-since-read';
}

/**
 * Check whether a change still fits the document. A change fits when its targets exist
 * and still hold the text they held when the change was made. Edits elsewhere in the
 * document don't matter. Two kinds are checked more loosely: hiding or showing something
 * only needs it to exist, and a new order only needs the list to hold the same items.
 */
export function findAnchorMismatch(doc: ResumeData, change: ProposalChange): AnchorMismatch | null {
  switch (change.kind) {
    case 'rewrite':
      return compareText(findTextItem(doc, change.place)?.text, change.before);
    case 'split': {
      const { sectionId, entryId, bulletId } = change;
      return compareText(
        findTextItem(doc, { unit: 'bullet', sectionId, entryId, bulletId })?.text,
        change.before
      );
    }
    case 'select':
      return readShownName(doc, change.place) === undefined ? 'unknown-target' : null;
    case 'merge':
      return findMergeMismatch(doc, change);
    case 'reorder': {
      const ids = readOrder(doc, change.place);
      if (!ids) return 'unknown-target';
      return hasSameIds(ids, change.before) ? null : 'changed-since-read';
    }
    case 'add': {
      const among = readAddedAmong(doc, change.place);
      if (!among) return 'unknown-target';
      return change.afterId === null || among.includes(change.afterId)
        ? null
        : 'changed-since-read';
    }
    case 'entry': {
      const section = findSection(doc, change.sectionId);
      const hasPlace =
        !change.afterEntryId || section?.items.some((entry) => entry.id === change.afterEntryId);
      return section && hasPlace ? null : 'unknown-target';
    }
    case 'section':
      return change.afterSectionId === null || findSection(doc, change.afterSectionId)
        ? null
        : 'changed-since-read';
    case 'rename':
      return compareText(findSection(doc, change.sectionId)?.label, change.before);
  }
}

/** Check whether a change is a new section that nothing has been put into yet. */
export const isEmptyNewSection = (change: ProposalChange) =>
  change.kind === 'section' && change.contents === null;

/** Return the id of the bullet or line at a text place. A line's id is its item's id. */
export const readTextPlaceId = (place: TextPlace) =>
  place.unit === 'bullet' ? place.bulletId : place.lineId;

/** Return the id of the bullet, line, entry or section at a place that can be hidden. */
export function readShowPlaceId(place: ShowPlace): string {
  switch (place.unit) {
    case 'bullet':
    case 'line':
      return readTextPlaceId(place);
    case 'entry':
      return place.entryId;
    case 'section':
      return place.sectionId;
  }
}

/** Return what identifies a list: "sections", or the id of the section or entry that holds it. */
export function readOrderPlaceId(place: OrderPlace): string {
  if (place.unit === 'sections') return 'sections';
  return place.unit === 'bullets' ? place.entryId : place.sectionId;
}

/**
 * Return the ids of the bullets, lines, entries and sections a change modifies. Two kept
 * suggestions that modify the same id can't both apply.
 */
export function readChangedIds(change: ProposalChange): string[] {
  switch (change.kind) {
    case 'rewrite':
      return [readTextPlaceId(change.place)];
    case 'select':
      return [readShowPlaceId(change.place)];
    case 'split':
      return [change.bulletId];
    case 'merge':
      return [change.firstId, change.secondId];
    case 'reorder':
      return change.after;
    case 'rename':
      return [change.sectionId];
    case 'add':
    case 'entry':
    case 'section':
      return [];
  }
}
