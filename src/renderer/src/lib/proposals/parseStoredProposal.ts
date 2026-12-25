import type {
  NewContentIds,
  Proposal,
  ProposalChange,
  ProposalChangeKind,
  ProposalStatus,
} from '@/types/agentProposal';
import { isRecord } from '@shared/resume/validateResume';

/*
 * Reads one suggestion from the JSON in the database. An older version of Mosaic may have
 * written that JSON, so this checks the fields that the rest of the app expects to be there.
 * A suggestion with a missing or wrong field is refused, and the resume opens without it.
 */

type Fields = Record<string, unknown>;
type FieldsCheck = (fields: Fields) => boolean;

const isText = (value: unknown): value is string => typeof value === 'string';
const isTextOrNull = (value: unknown) => value === null || isText(value);
const isListOf = (value: unknown, isValid: (each: unknown) => boolean): value is unknown[] =>
  Array.isArray(value) && value.every(isValid);
const isTextList = (value: unknown) => isListOf(value, isText);
const isTextPair = (value: unknown) => isTextList(value) && (value as unknown[]).length === 2;

/** The ids each kind of place must have. */
const PLACE_IDS: Record<string, string[]> = {
  bullet: ['sectionId', 'entryId'],
  line: ['sectionId'],
  entry: ['sectionId', 'entryId'],
  section: ['sectionId'],
  sections: [],
  items: ['sectionId'],
  bullets: ['sectionId', 'entryId'],
};

const isPlace = (value: unknown, units: string[]): value is Fields =>
  isRecord(value) &&
  isText(value.unit) &&
  units.includes(value.unit) &&
  PLACE_IDS[value.unit].every((id) => isText(value[id]));

/** A place for text that exists already also names the bullet or the line. */
const isTextPlace = (value: unknown) =>
  isPlace(value, ['bullet', 'line']) &&
  isText(value.unit === 'bullet' ? value.bulletId : value.lineId);

const isShowPlace = (value: unknown) => isTextPlace(value) || isPlace(value, ['entry', 'section']);

const isNewEntry = (value: unknown) =>
  isRecord(value) && isRecord(value.frame) && isTextList(value.bullets);

function isSectionContents(value: unknown): boolean {
  if (value === null) return true;
  if (!isRecord(value)) return false;
  return value.layout === 'entries'
    ? isListOf(value.entries, isNewEntry)
    : value.layout === 'lines' && isTextList(value.lines);
}

const CHANGE_CHECKS: Record<ProposalChangeKind, FieldsCheck> = {
  rewrite: ({ place, before, after }) => isTextPlace(place) && isText(before) && isText(after),
  split: ({ sectionId, entryId, bulletId, before, at, halves }) =>
    [sectionId, entryId, bulletId, before].every(isText) &&
    typeof at === 'number' &&
    (halves === undefined || isTextPair(halves)),
  merge: ({ sectionId, entryId, firstId, secondId, before, after }) =>
    [sectionId, entryId, firstId, secondId, after].every(isText) && isTextPair(before),
  reorder: ({ place, before, after }) =>
    isPlace(place, ['sections', 'items', 'bullets']) && isTextList(before) && isTextList(after),
  select: ({ place, before, selected }) =>
    isShowPlace(place) && isText(before) && typeof selected === 'boolean',
  add: ({ place, afterId, text }) =>
    isPlace(place, ['bullet', 'line']) && isTextOrNull(afterId) && isText(text),
  entry: (change) => isText(change.sectionId) && isNewEntry(change),
  section: ({ afterSectionId, section, contents }) =>
    isTextOrNull(afterSectionId) &&
    isRecord(section) &&
    [section.kind, section.layout, section.label].every(isText) &&
    isSectionContents(contents),
  rename: ({ sectionId, before, after }) => [sectionId, before, after].every(isText),
};

const isChange = (value: unknown): value is ProposalChange =>
  isRecord(value) &&
  isText(value.kind) &&
  Object.hasOwn(CHANGE_CHECKS, value.kind) &&
  CHANGE_CHECKS[value.kind as ProposalChangeKind](value);

const isNewEntryIds = (value: unknown) =>
  isRecord(value) && isText(value.entryId) && isTextList(value.bulletIds);

function isNewSectionContentIds(value: unknown): boolean {
  if (value === null) return true;
  if (!isRecord(value)) return false;
  return value.layout === 'entries'
    ? isListOf(value.entries, isNewEntryIds)
    : value.layout === 'lines' && isTextList(value.lineIds);
}

const NEW_ID_CHECKS: Record<NewContentIds['kind'], FieldsCheck> = {
  split: ({ secondBulletId }) => isText(secondBulletId),
  add: ({ id }) => isText(id),
  entry: ({ entry }) => isNewEntryIds(entry),
  section: ({ sectionId, contents }) => isText(sectionId) && isNewSectionContentIds(contents),
};

const addsNewContent = (kind: ProposalChangeKind): kind is NewContentIds['kind'] =>
  Object.hasOwn(NEW_ID_CHECKS, kind);

/** A change that adds something has the ids for it. Any other change has none. */
function hasItsNewContentIds({ kind }: ProposalChange, ids: unknown): boolean {
  if (!addsNewContent(kind)) return ids === null;
  return isRecord(ids) && ids.kind === kind && NEW_ID_CHECKS[kind](ids);
}

const isFlag = (value: unknown) => isRecord(value) && isText(value.kind) && isTextList(value.words);

const isVersion = (value: unknown) =>
  isRecord(value) &&
  isText(value.id) &&
  isChange(value.change) &&
  hasItsNewContentIds(value.change, value.newContentIds) &&
  isRecord(value.review) &&
  isListOf(value.flags, isFlag) &&
  isText(value.requestText) &&
  typeof value.createdAt === 'number';

const STATUSES: readonly unknown[] = [
  'pending',
  'accepted',
  'rejected',
  'applied',
] satisfies ProposalStatus[];

function isProposal(value: unknown): value is Proposal {
  if (!isRecord(value) || !isListOf(value.versions, isVersion) || !value.versions.length) {
    return false;
  }
  const { keptVersionId } = value;
  return (
    isText(value.id) &&
    isText(value.templateId) &&
    isText(value.source) &&
    STATUSES.includes(value.status) &&
    typeof value.isStale === 'boolean' &&
    (keptVersionId === null ||
      value.versions.some((version) => isRecord(version) && version.id === keptVersionId))
  );
}

/** Returns null when the JSON isn't a suggestion this version of Mosaic can read. */
export function parseStoredProposal(body: string): Proposal | null {
  try {
    const parsed: unknown = JSON.parse(body);
    return isProposal(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
